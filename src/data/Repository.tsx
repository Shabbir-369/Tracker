import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AccountState,
  CommitActionType,
  ProfileSettings,
  SaveStatus,
  ThemeMode
} from '../domain/models';
import {
  CorruptedLocalStorageError,
  type BackupRestorePreview,
  type PreservedRecoveryRecord,
  type StorageAdapter
} from './StorageAdapter';
import { LocalFallbackAdapter } from './LocalFallbackAdapter';
import { formatCommitId, formatSnapshotId, resolveDisplayName, SCHEMA_VERSION } from './bootstrap';

const LOCAL_UID = 'local-user';

export interface CorruptedRecoveryInfo {
  errorType:
    | 'malformed_json'
    | 'invalid_schema'
    | 'missing_commit_ref'
    | 'inconsistent_history';
  reason: string;
  rawString: string;
}

export interface CommitChangeOptions {
  mutationId?: string;
}

interface TrackerContextValue {
  account: AccountState | null;
  loading: boolean;
  loadError: string | null;
  corruptedRecovery: CorruptedRecoveryInfo | null;
  saveStatus: SaveStatus;
  saveError: string | null;
  pendingMutations: number;
  adapterMode: 'local' | 'firebase';
  displayName: string;
  commitChange: (
    actionType: CommitActionType,
    summary: string,
    applyFn: (
      current: AccountState,
      nowMs: number,
      metaContext: { commitId: string; mutationId: string; seq: number }
    ) => {
      next: AccountState;
      changedPaths: Record<string, { before: unknown; after: unknown }>;
    },
    options?: CommitChangeOptions
  ) => Promise<void>;
  updateProfile: (patch: Partial<ProfileSettings>, summary?: string) => Promise<void>;
  setTheme: (theme: ThemeMode) => Promise<void>;
  exportBackup: () => Promise<string>;
  exportRawCorruptedData: () => string | null;
  getPreservedRecoveryRecords: () => PreservedRecoveryRecord[];
  previewBackupRestoration: (rawBackupJson: string) => BackupRestorePreview;
  recoverFromBackup: (rawBackupJson: string, confirmed: boolean) => Promise<void>;
  confirmResetCorrupted: (confirmationPhrase: string) => Promise<void>;
  retryLoad: () => Promise<void>;
}

const TrackerContext = createContext<TrackerContextValue | null>(null);

function shortId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '').slice(0, 8);
  }
  return Math.random().toString(36).slice(2, 10).padEnd(8, '0');
}

function normalizeForRetryCompare(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(normalizeForRetryCompare);
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      if (key === 'updatedAtMs' || key === 'createdAtMs') continue;
      out[key] = normalizeForRetryCompare((value as Record<string, unknown>)[key]);
    }
    return out;
  }
  return value;
}

function commitsHaveSameIntent(
  existing: {
    actionType: string;
    summary: string;
    changedPaths: Record<string, { before: unknown; after: unknown }>;
  },
  candidate: {
    actionType: string;
    summary: string;
    changedPaths: Record<string, { before: unknown; after: unknown }>;
  }
): boolean {
  if (existing.actionType !== candidate.actionType || existing.summary !== candidate.summary) {
    return false;
  }
  const exKeys = Object.keys(existing.changedPaths).sort();
  const candKeys = Object.keys(candidate.changedPaths).sort();
  if (JSON.stringify(exKeys) !== JSON.stringify(candKeys)) {
    return false;
  }
  for (const key of exKeys) {
    const exEntry = existing.changedPaths[key];
    const candEntry = candidate.changedPaths[key];
    if (!exEntry || !candEntry) return false;
    const exAfter = JSON.stringify(normalizeForRetryCompare(exEntry.after));
    const candAfter = JSON.stringify(normalizeForRetryCompare(candEntry.after));
    if (exAfter !== candAfter) return false;
    const exBefore = JSON.stringify(normalizeForRetryCompare(exEntry.before));
    const candBefore = JSON.stringify(normalizeForRetryCompare(candEntry.before));
    if (candBefore !== exBefore && candBefore !== exAfter) return false;
  }
  return true;
}

export interface TrackerProviderProps {
  children: React.ReactNode;
  adapter?: StorageAdapter;
  uid?: string;
  authDisplayName?: string;
}

export const TrackerProvider: React.FC<TrackerProviderProps> = ({
  children,
  adapter: providedAdapter,
  uid = LOCAL_UID,
  authDisplayName
}) => {
  const adapter = useMemo(() => providedAdapter ?? new LocalFallbackAdapter(), [providedAdapter]);

  const [account, setAccount] = useState<AccountState | null>(null);
  const latestAccountRef = useRef<AccountState | null>(null);
  const mutationQueueRef = useRef<Promise<void>>(Promise.resolve());
  const pendingCountRef = useRef(0);

  const [pendingMutations, setPendingMutations] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [corruptedRecovery, setCorruptedRecovery] = useState<CorruptedRecoveryInfo | null>(null);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);

  const loadAccount = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    setCorruptedRecovery(null);
    try {
      const loaded = await adapter.loadOrProvisionAccount(uid);
      latestAccountRef.current = loaded;
      setAccount(loaded);
      document.documentElement.setAttribute('data-theme', loaded.profile.theme);
    } catch (err) {
      latestAccountRef.current = null;
      setAccount(null);
      if (err instanceof CorruptedLocalStorageError) {
        setCorruptedRecovery({
          errorType: err.errorType,
          reason: err.message,
          rawString: err.rawString
        });
      } else {
        setLoadError(err instanceof Error ? err.message : 'Failed to load local account data');
      }
    } finally {
      setLoading(false);
    }
  }, [adapter, uid]);

  useEffect(() => {
    void loadAccount();
  }, [loadAccount]);

  useEffect(() => {
    if (account?.profile.theme) {
      document.documentElement.setAttribute('data-theme', account.profile.theme);
    }
  }, [account?.profile.theme]);

  const commitChange: TrackerContextValue['commitChange'] = useCallback(
    (actionType, summary, applyFn, options) => {
      pendingCountRef.current += 1;
      setPendingMutations(pendingCountRef.current);
      setSaveStatus('saving');
      setSaveError(null);

      let taskError: unknown = null;

      const queuedTask = mutationQueueRef.current
        .catch(() => {
          // Previous queued failure does not block later retries against latest confirmed state
        })
        .then(async () => {
          const current = latestAccountRef.current;
          if (!current) {
            throw new Error('Account state is not loaded');
          }

          const nowMs = Date.now();
          const suffix = shortId();
          const nextSeq = current.meta.commitCount + 1;
          const commitId = formatCommitId(nextSeq, suffix);
          const mutationId =
            options?.mutationId ?? `mut-${String(nextSeq).padStart(6, '0')}-${suffix}`;

          const { next, changedPaths } = applyFn(current, nowMs, {
            commitId,
            mutationId,
            seq: nextSeq
          });

          // Enforce consistent mutation intent check against commits with same mutationId
          const existingWithMutation = Object.values(current.commits).find(
            (c) => c.mutationId === mutationId
          );
          if (existingWithMutation) {
            if (
              commitsHaveSameIntent(existingWithMutation, {
                actionType,
                summary,
                changedPaths
              })
            ) {
              return; // True identical retry: return previously confirmed state without extra commit
            }
            throw new Error(
              `Conflicting mutationId "${mutationId}": already committed with different action, summary, or payload`
            );
          }

          if (current.meta.lastMutationId === mutationId) {
            throw new Error(
              `Conflicting mutationId "${mutationId}": matches lastMutationId without matching commit intent`
            );
          }

          const nextState: AccountState = {
            ...next,
            meta: {
              ...next.meta,
              commitCount: nextSeq,
              lastCommitId: commitId,
              lastMutationId: mutationId
            }
          };

          const commit = {
            id: commitId,
            seq: nextSeq,
            timestampMs: nowMs,
            deviceId: 'local-web',
            actionType,
            summary,
            mutationId,
            baseCommitId: current.meta.lastCommitId,
            changedPaths
          };

          const shouldCreateSnapshot = nextSeq % 25 === 0;
          const snapshot = shouldCreateSnapshot
            ? {
                id: formatSnapshotId(nextSeq, suffix),
                createdAtMs: nowMs,
                commitId,
                schemaVersion: SCHEMA_VERSION,
                payload: {
                  profile: nextState.profile,
                  planOverrides: nextState.planOverrides,
                  daily: nextState.daily,
                  logsByMonth: nextState.logsByMonth,
                  dsaProblems: nextState.dsaProblems,
                  applications: nextState.applications,
                  timer: nextState.timer
                }
              }
            : undefined;

          const saved = await adapter.commitMutation(uid, {
            nextState,
            commit,
            snapshot
          });
          latestAccountRef.current = saved;
          setAccount(saved);
        })
        .catch((err) => {
          taskError = err;
          setSaveError(err instanceof Error ? err.message : 'Failed to save change');
        })
        .finally(() => {
          pendingCountRef.current = Math.max(0, pendingCountRef.current - 1);
          setPendingMutations(pendingCountRef.current);
          if (taskError) {
            setSaveStatus('failed');
          } else if (pendingCountRef.current === 0) {
            setSaveStatus('saved');
          }
        });

      mutationQueueRef.current = queuedTask;

      return queuedTask.then(() => {
        if (taskError) {
          throw taskError;
        }
      });
    },
    [adapter, uid]
  );

  const updateProfile = useCallback(
    async (patch: Partial<ProfileSettings>, summary = 'Update profile settings') => {
      await commitChange('profile', summary, (current, nowMs) => {
        const nextProfile: ProfileSettings = {
          ...current.profile,
          ...patch,
          timezone: 'Asia/Kolkata',
          updatedAtMs: nowMs
        };
        return {
          next: {
            ...current,
            profile: nextProfile
          },
          changedPaths: {
            profile: { before: current.profile, after: nextProfile }
          }
        };
      });
    },
    [commitChange]
  );

  const setTheme = useCallback(
    async (theme: ThemeMode) => {
      await updateProfile({ theme }, `Switch theme to ${theme}`);
    },
    [updateProfile]
  );

  const exportBackup = useCallback(async () => {
    return adapter.exportAccountJson(uid);
  }, [adapter, uid]);

  const exportRawCorruptedData = useCallback(() => {
    return adapter.exportRawData(uid);
  }, [adapter, uid]);

  const getPreservedRecoveryRecords = useCallback(() => {
    return adapter.getPreservedRecoveryRecords(uid);
  }, [adapter, uid]);

  const previewBackupRestoration = useCallback(
    (rawBackupJson: string) => {
      return adapter.previewBackupRestoration(uid, rawBackupJson);
    },
    [adapter, uid]
  );

  const recoverFromBackup = useCallback(
    async (rawBackupJson: string, confirmed: boolean) => {
      const recovered = await adapter.recoverFromBackupJson(uid, rawBackupJson, confirmed);
      latestAccountRef.current = recovered;
      setAccount(recovered);
      setCorruptedRecovery(null);
      setSaveStatus('saved');
      document.documentElement.setAttribute('data-theme', recovered.profile.theme);
    },
    [adapter, uid]
  );

  const confirmResetCorrupted = useCallback(
    async (confirmationPhrase: string) => {
      const fresh = await adapter.confirmResetAccount(uid, confirmationPhrase);
      latestAccountRef.current = fresh;
      setAccount(fresh);
      setCorruptedRecovery(null);
      setSaveStatus('saved');
      document.documentElement.setAttribute('data-theme', fresh.profile.theme);
    },
    [adapter, uid]
  );

  const displayName = useMemo(
    () => resolveDisplayName(account?.profile.name, authDisplayName),
    [account?.profile.name, authDisplayName]
  );

  const value: TrackerContextValue = {
    account,
    loading,
    loadError,
    corruptedRecovery,
    saveStatus,
    saveError,
    pendingMutations,
    adapterMode: adapter.mode,
    displayName,
    commitChange,
    updateProfile,
    setTheme,
    exportBackup,
    exportRawCorruptedData,
    getPreservedRecoveryRecords,
    previewBackupRestoration,
    recoverFromBackup,
    confirmResetCorrupted,
    retryLoad: loadAccount
  };

  return <TrackerContext.Provider value={value}>{children}</TrackerContext.Provider>;
};

export function useTracker(): TrackerContextValue {
  const ctx = useContext(TrackerContext);
  if (!ctx) {
    throw new Error('useTracker must be used within a TrackerProvider');
  }
  return ctx;
}
