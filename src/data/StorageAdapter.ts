import type { AccountState, CommitEntry, SnapshotEntry } from '../domain/models';
import type { ValidatedBackupPreview } from '../domain/validation/schemas';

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

export interface PreservedRecoveryRecord {
  id: string;
  capturedAtMs: number;
  errorType: string;
  reason: string;
  rawString: string;
}

export interface BackupRestorePreview {
  incoming: ValidatedBackupPreview;
  replacingDescription: string;
  willArchiveExistingBytes: boolean;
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
  getPreservedRecoveryRecords(uid: string): PreservedRecoveryRecord[];
  previewBackupRestoration(uid: string, rawBackupJson: string): BackupRestorePreview;
  recoverFromBackupJson(
    uid: string,
    rawBackupJson: string,
    confirmed: boolean
  ): Promise<AccountState>;
  confirmResetAccount(uid: string, confirmationPhrase: string): Promise<AccountState>;
}
