import type { AccountState } from '../domain/models';
import {
  CorruptedLocalStorageError,
  type StorageAdapter,
  type StorageCommitRequest
} from './StorageAdapter';
import { createInitialAccountState } from './bootstrap';
import {
  AccountStateSchema,
  createVersionedBackupJson,
  inspectStoredAccountRaw,
  validateBackupJson
} from '../domain/validation/schemas';

const STORAGE_PREFIX = 'tracker_2027_account_v1_';
export const RESET_CONFIRMATION_PHRASE = 'RESET MY DATA';

function storageKey(uid: string): string {
  return `${STORAGE_PREFIX}${uid}`;
}

export class LocalFallbackAdapter implements StorageAdapter {
  readonly mode = 'local' as const;

  async loadOrProvisionAccount(uid: string): Promise<AccountState> {
    const raw = window.localStorage.getItem(storageKey(uid));
    const inspection = inspectStoredAccountRaw(raw);

    if (inspection.status === 'empty') {
      const provisioned = createInitialAccountState(Date.now(), 'local-web');
      window.localStorage.setItem(storageKey(uid), JSON.stringify(provisioned));
      return provisioned;
    }

    if (inspection.status === 'corrupted') {
      // Preserve untouched raw bytes in localStorage and fail loudly for recovery UI
      throw new CorruptedLocalStorageError(
        inspection.errorType,
        inspection.reason,
        inspection.rawString
      );
    }

    return inspection.account;
  }

  async commitMutation(uid: string, request: StorageCommitRequest): Promise<AccountState> {
    const { nextState, commit, snapshot } = request;
    const raw = window.localStorage.getItem(storageKey(uid));
    const inspection = inspectStoredAccountRaw(raw);

    if (inspection.status === 'corrupted') {
      throw new CorruptedLocalStorageError(
        inspection.errorType,
        inspection.reason,
        inspection.rawString
      );
    }

    const current =
      inspection.status === 'valid'
        ? inspection.account
        : createInitialAccountState(Date.now(), 'local-web');

    // Idempotent retry protection: identical mutationId already committed -> return confirmed state
    const existingWithMutation = Object.values(current.commits).find(
      (c) => c.mutationId === commit.mutationId
    );
    if (existingWithMutation || current.meta.lastMutationId === commit.mutationId) {
      return current;
    }

    // Append-only and causal sequence enforcement matching planned Firebase rules
    if (current.commits[commit.id]) {
      throw new Error(`Append-only violation: commit "${commit.id}" already exists`);
    }
    if (commit.seq !== current.meta.commitCount + 1) {
      throw new Error(
        `Commit sequence conflict: expected seq=${current.meta.commitCount + 1}, got ${commit.seq}`
      );
    }
    if (commit.baseCommitId !== current.meta.lastCommitId) {
      throw new Error(
        `Commit base mismatch: expected base="${current.meta.lastCommitId}", got "${commit.baseCommitId}"`
      );
    }

    if (snapshot) {
      if (current.snapshots[snapshot.id]) {
        throw new Error(`Append-only violation: snapshot "${snapshot.id}" already exists`);
      }
      if (snapshot.commitId !== commit.id) {
        throw new Error(
          `Snapshot consistency error: snapshot.commitId="${snapshot.commitId}" !== commit.id="${commit.id}"`
        );
      }
    }

    const updated: AccountState = {
      ...nextState,
      commits: {
        ...current.commits,
        [commit.id]: commit
      },
      snapshots: snapshot
        ? {
            ...current.snapshots,
            [snapshot.id]: snapshot
          }
        : current.snapshots,
      meta: {
        schemaVersion: current.meta.schemaVersion,
        commitCount: commit.seq,
        lastCommitId: commit.id,
        lastMutationId: commit.mutationId
      }
    };

    const validated = AccountStateSchema.safeParse(updated);
    if (!validated.success) {
      const issue = validated.error.issues[0];
      throw new Error(
        `Mutation validation failed at ${issue?.path.join('.') || 'root'}: ${issue?.message ?? 'invalid payload'}`
      );
    }

    window.localStorage.setItem(storageKey(uid), JSON.stringify(validated.data));
    return validated.data as AccountState;
  }

  async exportAccountJson(uid: string): Promise<string> {
    const account = await this.loadOrProvisionAccount(uid);
    return createVersionedBackupJson(account);
  }

  exportRawData(uid: string): string | null {
    return window.localStorage.getItem(storageKey(uid));
  }

  async recoverFromBackupJson(uid: string, rawBackupJson: string): Promise<AccountState> {
    const validated = validateBackupJson(rawBackupJson);
    if (!validated.ok) {
      throw new Error(validated.error);
    }
    window.localStorage.setItem(storageKey(uid), JSON.stringify(validated.account));
    return validated.account;
  }

  async confirmResetAccount(uid: string, confirmationPhrase: string): Promise<AccountState> {
    if (confirmationPhrase.trim() !== RESET_CONFIRMATION_PHRASE) {
      throw new Error(`Confirmation must match "${RESET_CONFIRMATION_PHRASE}"`);
    }
    const fresh = createInitialAccountState(Date.now(), 'local-web');
    window.localStorage.setItem(storageKey(uid), JSON.stringify(fresh));
    return fresh;
  }
}
