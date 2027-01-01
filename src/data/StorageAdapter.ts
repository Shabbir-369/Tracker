import type { AccountState, CommitEntry, SnapshotEntry } from '../domain/models';

export class CorruptedLocalStorageError extends Error {
  readonly errorType:
    | 'malformed_json'
    | 'invalid_schema'
    | 'missing_commit_ref'
    | 'inconsistent_history';
  readonly rawString: string;

  constructor(
    errorType:
      | 'malformed_json'
      | 'invalid_schema'
      | 'missing_commit_ref'
      | 'inconsistent_history',
    message: string,
    rawString: string
  ) {
    super(message);
    this.name = 'CorruptedLocalStorageError';
    this.errorType = errorType;
    this.rawString = rawString;
  }
}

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
  exportRawData(uid: string): string | null;
  recoverFromBackupJson(uid: string, rawBackupJson: string): Promise<AccountState>;
  confirmResetAccount(uid: string, confirmationPhrase: string): Promise<AccountState>;
}
