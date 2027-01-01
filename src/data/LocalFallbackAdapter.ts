import type { AccountState } from '../domain/models';
import type { StorageAdapter, StorageCommitRequest } from './StorageAdapter';
import { createInitialAccountState } from './bootstrap';

const STORAGE_PREFIX = 'tracker_2027_account_v1_';

function storageKey(uid: string): string {
  return `${STORAGE_PREFIX}${uid}`;
}

export class LocalFallbackAdapter implements StorageAdapter {
  readonly mode = 'local' as const;

  async loadOrProvisionAccount(uid: string): Promise<AccountState> {
    const raw = window.localStorage.getItem(storageKey(uid));
    if (raw) {
      const parsed = JSON.parse(raw) as AccountState;
      if (parsed?.meta?.lastCommitId && parsed.commits?.[parsed.meta.lastCommitId]) {
        return parsed;
      }
    }
    const provisioned = createInitialAccountState(Date.now(), 'local-web');
    window.localStorage.setItem(storageKey(uid), JSON.stringify(provisioned));
    return provisioned;
  }

  async commitMutation(uid: string, request: StorageCommitRequest): Promise<AccountState> {
    const { nextState, commit, snapshot } = request;

    if (commit.seq !== nextState.meta.commitCount) {
      throw new Error(`Commit sequence mismatch: commit=${commit.seq} vs meta=${nextState.meta.commitCount}`);
    }
    const updated: AccountState = {
      ...nextState,
      commits: {
        ...nextState.commits,
        [commit.id]: commit
      },
      snapshots: snapshot
        ? {
            ...nextState.snapshots,
            [snapshot.id]: snapshot
          }
        : nextState.snapshots
    };

    window.localStorage.setItem(storageKey(uid), JSON.stringify(updated));
    return updated;
  }

  async exportAccountJson(uid: string): Promise<string> {
    const account = await this.loadOrProvisionAccount(uid);
    return JSON.stringify(account, null, 2);
  }

  async resetAccount(uid: string): Promise<AccountState> {
    const fresh = createInitialAccountState(Date.now(), 'local-web');
    window.localStorage.setItem(storageKey(uid), JSON.stringify(fresh));
    return fresh;
  }
}
