import type { AccountState } from '../domain/models';
import {
  CorruptedLocalStorageError,
  type BackupRestorePreview,
  type PreservedRecoveryRecord,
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

function stripEphemeralTimestamps(val: unknown): unknown {
  if (Array.isArray(val)) return val.map(stripEphemeralTimestamps);
  if (val !== null && typeof val === 'object') {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(val as Record<string, unknown>).sort()) {
      if (k === 'updatedAtMs' || k === 'createdAtMs') continue;
      out[k] = stripEphemeralTimestamps((val as Record<string, unknown>)[k]);
    }
    return out;
  }
  return val;
}
const STORAGE_PREFIX = 'tracker_2027_account_v1_';
const RECOVERY_PREFIX = 'tracker_2027_recovery_archive_v1_';
export const RESET_CONFIRMATION_PHRASE = 'RESET MY DATA';

function storageKey(uid: string): string {
  return `${STORAGE_PREFIX}${uid}`;
}

function recoveryKey(uid: string): string {
  return `${RECOVERY_PREFIX}${uid}`;
}

export class LocalFallbackAdapter implements StorageAdapter {
  readonly mode = 'local' as const;

  getPreservedRecoveryRecords(uid: string): PreservedRecoveryRecord[] {
    const raw = window.localStorage.getItem(recoveryKey(uid));
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as PreservedRecoveryRecord[]) : [];
    } catch {
      return [];
    }
  }

  private archiveRawBytes(
    uid: string,
    rawString: string,
    errorType: string,
    reason: string
  ): void {
    const existing = this.getPreservedRecoveryRecords(uid);
    // Avoid duplicating exact same preserved payload if already archived back-to-back
    if (existing.some((item) => item.rawString === rawString)) {
      return;
    }
    const nextRecord: PreservedRecoveryRecord = {
      id: `rec-${Date.now()}-${existing.length + 1}`,
      capturedAtMs: Date.now(),
      errorType,
      reason,
      rawString
    };
    window.localStorage.setItem(recoveryKey(uid), JSON.stringify([...existing, nextRecord]));
  }

  async loadOrProvisionAccount(uid: string): Promise<AccountState> {
    const raw = window.localStorage.getItem(storageKey(uid));
    const inspection = inspectStoredAccountRaw(raw);

    if (inspection.status === 'empty') {
      const provisioned = createInitialAccountState(Date.now(), 'local-web');
      window.localStorage.setItem(storageKey(uid), JSON.stringify(provisioned));
      return provisioned;
    }

    if (inspection.status === 'corrupted') {
      // Preserve untouched raw bytes in original key AND archive copy safely
      this.archiveRawBytes(uid, inspection.rawString, inspection.errorType, inspection.reason);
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

    // Idempotent retry vs conflicting payload detection on identical mutationId
    const existingWithMutation = Object.values(current.commits).find(
      (c) => c.mutationId === commit.mutationId
    );
    if (existingWithMutation) {
      const exPaths = existingWithMutation.changedPaths;
      const candPaths = commit.changedPaths;
      const exKeys = Object.keys(exPaths).sort();
      const candKeys = Object.keys(candPaths).sort();
      let pathsMatch = JSON.stringify(exKeys) === JSON.stringify(candKeys);
      if (pathsMatch) {
        for (const k of exKeys) {
          const exE = exPaths[k];
          const cE = candPaths[k];
          if (!exE || !cE) {
            pathsMatch = false;
            break;
          }
          const exAfter = JSON.stringify(stripEphemeralTimestamps(exE.after));
          const cAfter = JSON.stringify(stripEphemeralTimestamps(cE.after));
          const exBefore = JSON.stringify(stripEphemeralTimestamps(exE.before));
          const cBefore = JSON.stringify(stripEphemeralTimestamps(cE.before));
          if (exAfter !== cAfter || (cBefore !== exBefore && cBefore !== exAfter)) {
            pathsMatch = false;
            break;
          }
        }
      }
      const sameIntent =
        existingWithMutation.actionType === commit.actionType &&
        existingWithMutation.summary === commit.summary &&
        pathsMatch;
      if (sameIntent) {
        return current;
      }
      throw new Error(
        `Conflicting mutationId "${commit.mutationId}": already committed with different operation/payload`
      );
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
      if (snapshot.schemaVersion !== current.meta.schemaVersion) {
        throw new Error(
          `Snapshot schemaVersion (${snapshot.schemaVersion}) disagrees with meta.schemaVersion (${current.meta.schemaVersion})`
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

    const validated = inspectStoredAccountRaw(JSON.stringify(updated));
    if (validated.status !== 'valid') {
      throw new Error(
        validated.status === 'corrupted' ? validated.reason : 'Mutation produced empty account'
      );
    }

    const strictParsed = AccountStateSchema.safeParse(validated.account);
    if (!strictParsed.success) {
      throw new Error('Mutation failed strict AccountState validation');
    }

    window.localStorage.setItem(storageKey(uid), JSON.stringify(strictParsed.data));
    return strictParsed.data as AccountState;
  }

  async exportAccountJson(uid: string): Promise<string> {
    const account = await this.loadOrProvisionAccount(uid);
    return createVersionedBackupJson(account);
  }

  exportRawData(uid: string): string | null {
    return window.localStorage.getItem(storageKey(uid));
  }

  previewBackupRestoration(uid: string, rawBackupJson: string): BackupRestorePreview {
    const validated = validateBackupJson(rawBackupJson);
    if (!validated.ok) {
      throw new Error(validated.error);
    }
    const existingRaw = window.localStorage.getItem(storageKey(uid));
    const existingCheck = inspectStoredAccountRaw(existingRaw);

    let replacingDescription = 'No prior local storage data.';
    if (existingCheck.status === 'valid') {
      replacingDescription = `Valid existing account (${existingCheck.account.meta.commitCount} commits, lastCommitId ${existingCheck.account.meta.lastCommitId})`;
    } else if (existingCheck.status === 'corrupted') {
      replacingDescription = `Corrupted local data (${existingCheck.errorType}: ${existingCheck.reason})`;
    }

    return {
      incoming: validated.summary,
      replacingDescription,
      willArchiveExistingBytes: existingRaw !== null
    };
  }

  async recoverFromBackupJson(
    uid: string,
    rawBackupJson: string,
    confirmed: boolean
  ): Promise<AccountState> {
    if (!confirmed) {
      throw new Error('Explicit user confirmation is required before replacing local data.');
    }

    const validated = validateBackupJson(rawBackupJson);
    if (!validated.ok) {
      throw new Error(validated.error);
    }

    const existingRaw = window.localStorage.getItem(storageKey(uid));
    if (existingRaw !== null) {
      const check = inspectStoredAccountRaw(existingRaw);
      const errType = check.status === 'corrupted' ? check.errorType : 'replaced_by_backup';
      const errReason =
        check.status === 'corrupted'
          ? check.reason
          : 'Preserved prior account before confirmed backup restore';
      this.archiveRawBytes(uid, existingRaw, errType, errReason);
    }

    window.localStorage.setItem(storageKey(uid), JSON.stringify(validated.account));
    return validated.account;
  }

  async confirmResetAccount(uid: string, confirmationPhrase: string): Promise<AccountState> {
    if (confirmationPhrase.trim() !== RESET_CONFIRMATION_PHRASE) {
      throw new Error(`Confirmation must match "${RESET_CONFIRMATION_PHRASE}"`);
    }
    const existingRaw = window.localStorage.getItem(storageKey(uid));
    if (existingRaw !== null) {
      this.archiveRawBytes(
        uid,
        existingRaw,
        'reset_archived',
        'Preserved before user-confirmed destructive reset'
      );
    }
    const fresh = createInitialAccountState(Date.now(), 'local-web');
    window.localStorage.setItem(storageKey(uid), JSON.stringify(fresh));
    return fresh;
  }
}
