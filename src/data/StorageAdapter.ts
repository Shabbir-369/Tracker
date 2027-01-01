import type { AccountState, CommitEntry, SnapshotEntry } from '../domain/models';

export interface StorageCommitRequest {
  nextState: AccountState;
  commit: CommitEntry;
  snapshot?: SnapshotEntry;
}

export interface StorageAdapter {
  readonly mode: 'local' | 'firebase';
  loadOrProvisionAccount(uid: string): Promise<AccountState>;
  commitMutation(uid: string, request: StorageCommitRequest): Promise<AccountState>;
  exportAccountJson(uid: string): Promise<string>;
  resetAccount(uid: string): Promise<AccountState>;
}
