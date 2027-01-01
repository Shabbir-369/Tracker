import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type {
  AccountState,
  CommitActionType,
  ProfileSettings,
  SaveStatus,
  ThemeMode
} from '../domain/models';
import type { StorageAdapter } from './StorageAdapter';
import { LocalFallbackAdapter } from './LocalFallbackAdapter';
import { formatCommitId, formatSnapshotId, resolveDisplayName, SCHEMA_VERSION } from './bootstrap';

const LOCAL_UID = 'local-user';

interface TrackerContextValue {
  account: AccountState | null;
  loading: boolean;
  loadError: string | null;
  saveStatus: SaveStatus;
  saveError: string | null;
  adapterMode: 'local' | 'firebase';
  displayName: string;
  updateProfile: (patch: Partial<ProfileSettings>, summary?: string) => Promise<void>;
  setTheme: (theme: ThemeMode) => Promise<void>;
  exportBackup: () => Promise<string>;
  retryLoad: () => Promise<void>;
}

const TrackerContext = createContext<TrackerContextValue | null>(null);

function shortId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '').slice(0, 8);
  }
  return Math.random().toString(36).slice(2, 10).padEnd(8, '0');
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
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);

  const loadAccount = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const loaded = await adapter.loadOrProvisionAccount(uid);
      setAccount(loaded);
      document.documentElement.setAttribute('data-theme', loaded.profile.theme);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to load local account data');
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

  const commitChange = useCallback(
    async (
      actionType: CommitActionType,
      summary: string,
      applyFn: (current: AccountState, nowMs: number) => {
        next: AccountState;
        changedPaths: Record<string, { before: unknown; after: unknown }>;
      }
    ) => {
      if (!account) return;
      setSaveStatus('saving');
      setSaveError(null);
      try {
        const nowMs = Date.now();
        const suffix = shortId();
        const nextSeq = account.meta.commitCount + 1;
        const commitId = formatCommitId(nextSeq, suffix);
        const mutationId = `mut-${String(nextSeq).padStart(6, '0')}-${suffix}`;
        const { next, changedPaths } = applyFn(account, nowMs);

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
          baseCommitId: account.meta.lastCommitId,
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
        setAccount(saved);
        setSaveStatus('saved');
      } catch (err) {
        setSaveStatus('failed');
        setSaveError(err instanceof Error ? err.message : 'Failed to save change');
        throw err;
      }
    },
    [account, adapter, uid]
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

  const displayName = useMemo(
    () => resolveDisplayName(account?.profile.name, authDisplayName),
    [account?.profile.name, authDisplayName]
  );

  const value: TrackerContextValue = {
    account,
    loading,
    loadError,
    saveStatus,
    saveError,
    adapterMode: adapter.mode,
    displayName,
    updateProfile,
    setTheme,
    exportBackup,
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
