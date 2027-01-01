import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AccountMutableState,
  AccountState,
  ApplicationRecord,
  CommitActionType,
  DailyTaskIntent,
  DsaPersonalTag,
  PlanOverrides,
  ProfileSettings,
  SaveStatus,
  ThemeMode,
  WorkCategory
} from '../domain/models';
import {
  CorruptedLocalStorageError,
  type BackupRestorePreview,
  type PreservedRecoveryRecord,
  type StorageAdapter
} from './StorageAdapter';
import { LocalFallbackAdapter } from './LocalFallbackAdapter';
import {
  createDefaultMutableState,
  formatCommitId,
  formatSnapshotId,
  resolveDisplayName,
  SCHEMA_VERSION
} from './bootstrap';
import { isValidIstDateString, todayIst as realTodayIst } from '../domain/date/istDate';
import {
  assignDailyTaskIntent,
  createWorkLogMutation,
  getAllActiveLogs,
  reconcileDsaProjectionsFromLogs,
  revertWorkLogMutation,
  skipDailyTaskIntent,
  unskipDailyTaskIntent,
  updateDsaProblemMetadata,
  type AssignDailyTaskInput,
  type CreateWorkLogInput
} from '../domain/logs/workLogEngine';
import {
  cancelTimerStopStage1b,
  claimTimerStopStage1,
  finalizeTimerStopStage2,
  transitionTimerPause,
  transitionTimerResume,
  transitionTimerStart,
  type FinalizeStopParams,
  type StartTimerInput
} from '../domain/timer/timerMachine';
import {
  buildRestoreChangedPaths,
  reconstructStateAtCommit
} from '../domain/history/historyEngine';
import { AccountMutableStateSchema, validateBackupJson } from '../domain/validation/schemas';
import { computeAnalyticsSnapshot, type AnalyticsSnapshot } from '../domain/analytics/metrics';
import { CANONICAL_PLAN } from '../plan';
import type { ProposedTaskItem, SmartAssignProposal } from '../domain/scheduler/smartAssign';

const LOCAL_UID = 'local-user';
const PROVISIONAL_TIMER_KEY_PREFIX = 'tracker_2027_provisional_timer_';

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

export interface QuickLogPrefill {
  kind?: WorkCategory;
  date?: string;
  durationMin?: number;
  units?: number;
  problemId?: string;
  taskId?: string;
  topicId?: string;
  notes?: string;
  label?: string;
  stopRequestId?: string;
  isFromTimerStop?: boolean;
  frozenElapsedMs?: number;
}

export interface TrackerContextValue {
  account: AccountState | null;
  loading: boolean;
  loadError: string | null;
  corruptedRecovery: CorruptedRecoveryInfo | null;
  saveStatus: SaveStatus;
  saveError: string | null;
  pendingMutations: number;
  adapterMode: 'local' | 'firebase';
  displayName: string;
  todayIst: string;
  isOnline: boolean;
  analytics: AnalyticsSnapshot | null;
  quickLogPrefill: QuickLogPrefill | null;
  searchOpen: boolean;
  focusTimerOpen: boolean;
  twoDayPauseAcceptedUntil: string | null;
  openQuickLog: (prefill?: QuickLogPrefill) => void;
  closeQuickLog: () => void;
  setSearchOpen: (open: boolean) => void;
  setFocusTimerOpen: (open: boolean) => void;
  setTwoDayPauseAcceptedUntil: (dateStr: string | null) => void;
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
  logWork: (input: Omit<CreateWorkLogInput, 'id' | 'clientMutationId'> & { id?: string; clientMutationId?: string }, summary?: string) => Promise<void>;
  undoWorkLog: (yearMonth: string, logId: string, summary?: string) => Promise<void>;
  assignDailyTask: (date: string, input: Omit<AssignDailyTaskInput, 'id'> & { id?: string }) => Promise<string>;
  updateDailyTask: (date: string, taskId: string, patch: Partial<Omit<DailyTaskIntent, 'id' | 'createdAtMs'>>) => Promise<void>;
  reorderDailyTasks: (date: string, orderedTaskIds: string[]) => Promise<void>;
  removeDailyTask: (date: string, taskId: string) => Promise<void>;
  skipDailyTask: (date: string, taskId: string, reason?: string) => Promise<void>;
  unskipDailyTask: (date: string, taskId: string) => Promise<void>;
  applySmartAssign: (proposal: SmartAssignProposal, selectedItems: { date: string; item: ProposedTaskItem }[]) => Promise<void>;
  updateDsaMeta: (problemId: string, patch: { notes?: string; mistakes?: string; personalTag?: DsaPersonalTag; nextReviewDate?: string }) => Promise<void>;
  upsertApplication: (app: Omit<ApplicationRecord, 'createdAtMs' | 'updatedAtMs'> & { createdAtMs?: number }) => Promise<void>;
  deleteApplication: (appId: string) => Promise<void>;
  startTimer: (input: Omit<StartTimerInput, 'timerId' | 'ownerDeviceId' | 'ownerTabId' | 'isOffline'>) => Promise<void>;
  pauseTimer: () => Promise<void>;
  resumeTimer: () => Promise<void>;
  updateTimerNotes: (notes: string) => Promise<void>;
  discardTimer: () => Promise<void>;
  claimStopTimer: () => Promise<string>;
  cancelStopTimer: (stopRequestId: string) => Promise<void>;
  finalizeStopTimer: (params: FinalizeStopParams) => Promise<void>;
  updatePlanOverrides: (patch: Partial<PlanOverrides>, summary?: string) => Promise<void>;
  restoreDefaultPlanOverrides: () => Promise<void>;
  restoreFromCommit: (targetCommitId: string) => Promise<void>;
  applyJsonEdit: (rawMutableJson: string, confirmedPhrase: string, backupDownloaded: boolean) => Promise<void>;
  importBackupIntoHistory: (rawBackupJson: string, confirmed: boolean) => Promise<void>;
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

function getTabId(): string {
  if (typeof window === 'undefined') return 'tab-test';
  const existing = window.sessionStorage.getItem('tracker_tab_id');
  if (existing) return existing;
  const fresh = `tab-${shortId()}`;
  window.sessionStorage.setItem('tracker_tab_id', fresh);
  return fresh;
}

function resolveInitialTodayIst(override?: string): string {
  if (override && isValidIstDateString(override)) return override;
  if (typeof window !== 'undefined') {
    const param = new URLSearchParams(window.location.search).get('previewDate');
    if (param && isValidIstDateString(param)) return param;
  }
  return realTodayIst();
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

function extractMutable(state: AccountState): AccountMutableState {
  return {
    profile: state.profile,
    planOverrides: state.planOverrides,
    daily: state.daily,
    logsByMonth: state.logsByMonth,
    dsaProblems: state.dsaProblems,
    applications: state.applications,
    timer: state.timer
  };
}

export interface TrackerProviderProps {
  children: React.ReactNode;
  adapter?: StorageAdapter;
  uid?: string;
  authDisplayName?: string;
  todayIstOverride?: string;
}

export const TrackerProvider: React.FC<TrackerProviderProps> = ({
  children,
  adapter: providedAdapter,
  uid = LOCAL_UID,
  authDisplayName,
  todayIstOverride
}) => {
  const adapter = useMemo(() => providedAdapter ?? new LocalFallbackAdapter(), [providedAdapter]);
  const tabId = useMemo(() => getTabId(), []);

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
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator === 'undefined' ? true : navigator.onLine
  );

  // Unified global overlay states
  const [quickLogPrefill, setQuickLogPrefill] = useState<QuickLogPrefill | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [focusTimerOpen, setFocusTimerOpen] = useState(false);
  const [twoDayPauseAcceptedUntil, setTwoDayPauseAcceptedUntil] = useState<string | null>(null);

  const activeTodayIst = useMemo(
    () => resolveInitialTodayIst(todayIstOverride),
    [todayIstOverride]
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const loadAccount = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    setCorruptedRecovery(null);
    try {
      const loaded = await adapter.loadOrProvisionAccount(uid);
      latestAccountRef.current = loaded;
      setAccount(loaded);
      document.documentElement.setAttribute('data-theme', loaded.profile.theme);

      // Crash recovery: if timer was left in 'stopping', auto-open pinned Quick Log sheet
      if (loaded.timer.state === 'stopping' && loaded.timer.stopRequestId) {
        const derivedMin = Math.max(1, Math.round((loaded.timer.frozenElapsedMs ?? 0) / 60_000));
        setQuickLogPrefill({
          kind: loaded.timer.category ?? 'dsa_new',
          durationMin: derivedMin,
          units: 1,
          problemId: loaded.timer.activeProblemId ?? undefined,
          taskId: loaded.timer.activeTaskId ?? undefined,
          notes: loaded.timer.notes ?? undefined,
          label: loaded.timer.label ?? 'Recovered session',
          stopRequestId: loaded.timer.stopRequestId,
          isFromTimerStop: true,
          frozenElapsedMs: loaded.timer.frozenElapsedMs ?? 0
        });
      }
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
        setLoadError(err instanceof Error ? err.message : 'Failed to load account');
      }
    } finally {
      setLoading(false);
    }
  }, [adapter, uid]);

  useEffect(() => {
    void loadAccount();
  }, [loadAccount]);

  const commitChange = useCallback(
    async (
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
    ): Promise<void> => {
      pendingCountRef.current += 1;
      setPendingMutations(pendingCountRef.current);
      setSaveStatus(isOnline || adapter.mode === 'local' ? 'saving' : 'queued_offline');
      setSaveError(null);

      let taskError: unknown = null;

      const queuedTask = mutationQueueRef.current
        .catch(() => {})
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
              return;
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

          // Skip no-op empty commits gracefully (e.g. double undo already reverted)
          if (Object.keys(changedPaths).length === 0) {
            return;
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
            deviceId: adapter.mode === 'local' ? 'local-web' : 'firebase-web',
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
                payload: extractMutable(nextState)
              }
            : undefined;

          const saved = await adapter.commitMutation(uid, {
            nextState,
            commit,
            snapshot
          });
          latestAccountRef.current = saved;
          setAccount(saved);
          document.documentElement.setAttribute('data-theme', saved.profile.theme);

          // Mirror provisional offline timer marker safely in localStorage
          if (typeof window !== 'undefined') {
            if (saved.timer.syncState === 'provisional_offline' && saved.timer.state !== 'idle') {
              window.localStorage.setItem(
                `${PROVISIONAL_TIMER_KEY_PREFIX}${uid}`,
                JSON.stringify(saved.timer)
              );
            } else if (saved.timer.state === 'idle') {
              window.localStorage.removeItem(`${PROVISIONAL_TIMER_KEY_PREFIX}${uid}`);
            }
          }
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
    [adapter, isOnline, uid]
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

  const logWork = useCallback(
    async (
      input: Omit<CreateWorkLogInput, 'id' | 'clientMutationId'> & {
        id?: string;
        clientMutationId?: string;
      },
      summary?: string
    ) => {
      const logId = input.id ?? `log-${shortId()}`;
      const clientMutationId = input.clientMutationId ?? `mut-log-${shortId()}`;
      const label = summary ?? `Log ${input.units} ${input.kind.replace(/_/g, ' ')} (${input.date})`;
      await commitChange(
        'log',
        label,
        (current, nowMs) => {
          const res = createWorkLogMutation(
            current,
            {
              ...input,
              id: logId,
              clientMutationId
            },
            nowMs
          );
          if (res.deduplicated) {
            return { next: current, changedPaths: {} };
          }
          return {
            next: {
              ...current,
              logsByMonth: res.nextLogsByMonth,
              dsaProblems: res.nextDsaProblems
            },
            changedPaths: res.changedPaths
          };
        },
        { mutationId: clientMutationId }
      );
    },
    [commitChange]
  );

  const undoWorkLog = useCallback(
    async (yearMonth: string, logId: string, summary = 'Undo logged work') => {
      await commitChange('undo', summary, (current, nowMs, ctx) => {
        const res = revertWorkLogMutation(current, yearMonth, logId, ctx.commitId, nowMs);
        if (res.alreadyReverted) {
          return { next: current, changedPaths: {} };
        }
        return {
          next: {
            ...current,
            logsByMonth: res.nextLogsByMonth,
            dsaProblems: res.nextDsaProblems
          },
          changedPaths: res.changedPaths
        };
      });
    },
    [commitChange]
  );

  const assignDailyTask = useCallback(
    async (date: string, input: Omit<AssignDailyTaskInput, 'id'> & { id?: string }) => {
      const taskId = input.id ?? `task-${shortId()}`;
      await commitChange('assign', `Assign task: ${input.title}`, (current, nowMs) => {
        const res = assignDailyTaskIntent(current.daily, date, { ...input, id: taskId }, nowMs);
        return {
          next: {
            ...current,
            daily: res.nextDaily
          },
          changedPaths: res.changedPaths
        };
      });
      return taskId;
    },
    [commitChange]
  );

  const updateDailyTask = useCallback(
    async (
      date: string,
      taskId: string,
      patch: Partial<Omit<DailyTaskIntent, 'id' | 'createdAtMs'>>
    ) => {
      await commitChange('assign', `Edit task ${taskId}`, (current, nowMs) => {
        const dayTasks = current.daily[date]?.tasks ?? {};
        const existing = dayTasks[taskId];
        if (!existing) throw new Error(`Task "${date}/${taskId}" not found`);
        const updated: DailyTaskIntent = {
          ...existing,
          ...patch,
          id: existing.id,
          createdAtMs: existing.createdAtMs,
          updatedAtMs: nowMs
        };
        return {
          next: {
            ...current,
            daily: {
              ...current.daily,
              [date]: {
                tasks: {
                  ...dayTasks,
                  [taskId]: updated
                }
              }
            }
          },
          changedPaths: {
            [`daily/${date}/tasks/${taskId}`]: { before: existing, after: updated }
          }
        };
      });
    },
    [commitChange]
  );

  const reorderDailyTasks = useCallback(
    async (date: string, orderedTaskIds: string[]) => {
      await commitChange('assign', `Reorder tasks on ${date}`, (current, nowMs) => {
        const dayTasks = current.daily[date]?.tasks ?? {};
        const nextTasks: Record<string, DailyTaskIntent> = { ...dayTasks };
        const changedPaths: Record<string, { before: unknown; after: unknown }> = {};

        orderedTaskIds.forEach((tid, idx) => {
          const ex = dayTasks[tid];
          if (ex && ex.order !== idx) {
            const nextT: DailyTaskIntent = { ...ex, order: idx, updatedAtMs: nowMs };
            nextTasks[tid] = nextT;
            changedPaths[`daily/${date}/tasks/${tid}`] = { before: ex, after: nextT };
          }
        });

        return {
          next: {
            ...current,
            daily: {
              ...current.daily,
              [date]: { tasks: nextTasks }
            }
          },
          changedPaths
        };
      });
    },
    [commitChange]
  );

  const removeDailyTask = useCallback(
    async (date: string, taskId: string) => {
      await commitChange('assign', `Remove task from ${date}`, (current) => {
        const dayTasks = current.daily[date]?.tasks ?? {};
        const existing = dayTasks[taskId];
        if (!existing) return { next: current, changedPaths: {} };
        const nextTasks = { ...dayTasks };
        delete nextTasks[taskId];
        const nextDaily = { ...current.daily };
        if (Object.keys(nextTasks).length === 0) {
          delete nextDaily[date];
        } else {
          nextDaily[date] = { tasks: nextTasks };
        }
        return {
          next: {
            ...current,
            daily: nextDaily
          },
          changedPaths: {
            [`daily/${date}/tasks/${taskId}`]: { before: existing, after: null }
          }
        };
      });
    },
    [commitChange]
  );

  const skipDailyTask = useCallback(
    async (date: string, taskId: string, reason?: string) => {
      await commitChange('skip', `Skip task on ${date}`, (current, nowMs) => {
        const res = skipDailyTaskIntent(current.daily, date, taskId, reason, nowMs);
        return {
          next: { ...current, daily: res.nextDaily },
          changedPaths: res.changedPaths
        };
      });
    },
    [commitChange]
  );

  const unskipDailyTask = useCallback(
    async (date: string, taskId: string) => {
      await commitChange('assign', `Restore skipped task on ${date}`, (current, nowMs) => {
        const res = unskipDailyTaskIntent(current.daily, date, taskId, nowMs);
        return {
          next: { ...current, daily: res.nextDaily },
          changedPaths: res.changedPaths
        };
      });
    },
    [commitChange]
  );

  const applySmartAssign = useCallback(
    async (
      _proposal: SmartAssignProposal,
      selectedItems: { date: string; item: ProposedTaskItem }[]
    ) => {
      if (selectedItems.length === 0) return;
      await commitChange(
        'smart_assign',
        `Apply Smart Assign (${selectedItems.length} task${selectedItems.length === 1 ? '' : 's'})`,
        (current, nowMs) => {
          const nextDaily: AccountMutableState['daily'] = structuredClone(current.daily);
          const changedPaths: Record<string, { before: unknown; after: unknown }> = {};

          // First remove original unlocked entries for any relocated items (never touching locked tasks)
          const removedIds = new Set<string>();
          for (const { item } of selectedItems) {
            if (!item.existingMovedTaskId || !item.originalDate) continue;
            if (removedIds.has(item.existingMovedTaskId)) continue;
            const origTasks = nextDaily[item.originalDate]?.tasks;
            const origTask = origTasks?.[item.existingMovedTaskId];
            if (origTask && !origTask.locked) {
              removedIds.add(item.existingMovedTaskId);
              changedPaths[`daily/${item.originalDate}/tasks/${item.existingMovedTaskId}`] = {
                before: origTask,
                after: null
              };
              delete origTasks[item.existingMovedTaskId];
              if (Object.keys(origTasks).length === 0) {
                delete nextDaily[item.originalDate];
              }
            }
          }

          // Then place all approved proposed items deterministically
          for (const { date, item } of selectedItems) {
            const existingDay = nextDaily[date]?.tasks ?? {};
            const maxOrder = Object.values(existingDay).reduce((m, t) => Math.max(m, t.order), -1);
            const taskId = item.id || `smart-${date}-${shortId()}`;
            const { rationale: _r, existingMovedTaskId: _m, originalDate: _o, ...taskFields } = item;
            const savedTask: DailyTaskIntent = {
              ...taskFields,
              id: taskId,
              order: maxOrder + 1,
              createdAtMs: nowMs,
              updatedAtMs: nowMs
            };
            const prev = existingDay[taskId] ?? null;
            nextDaily[date] = {
              tasks: {
                ...existingDay,
                [taskId]: savedTask
              }
            };
            changedPaths[`daily/${date}/tasks/${taskId}`] = { before: prev, after: savedTask };
          }

          return {
            next: { ...current, daily: nextDaily },
            changedPaths
          };
        }
      );
    },
    [commitChange]
  );

  const updateDsaMeta = useCallback(
    async (
      problemId: string,
      patch: { notes?: string; mistakes?: string; personalTag?: DsaPersonalTag; nextReviewDate?: string }
    ) => {
      await commitChange('log', `Update notes for ${problemId.toUpperCase()}`, (current, nowMs) => {
        const res = updateDsaProblemMetadata(current.dsaProblems, problemId, patch, nowMs);
        return {
          next: { ...current, dsaProblems: res.nextDsaProblems },
          changedPaths: res.changedPaths
        };
      });
    },
    [commitChange]
  );

  const upsertApplication = useCallback(
    async (app: Omit<ApplicationRecord, 'createdAtMs' | 'updatedAtMs'> & { createdAtMs?: number }) => {
      const appId = app.id || `app-${shortId()}`;
      await commitChange(
        'application',
        `${app.createdAtMs ? 'Update' : 'Add'} application: ${app.company} (${app.stage})`,
        (current, nowMs) => {
          const prev = current.applications[appId] ?? null;
          const record: ApplicationRecord = {
            ...app,
            id: appId,
            createdAtMs: prev?.createdAtMs ?? app.createdAtMs ?? nowMs,
            updatedAtMs: nowMs
          };
          return {
            next: {
              ...current,
              applications: {
                ...current.applications,
                [appId]: record
              }
            },
            changedPaths: {
              [`applications/${appId}`]: { before: prev, after: record }
            }
          };
        }
      );
    },
    [commitChange]
  );

  const deleteApplication = useCallback(
    async (appId: string) => {
      await commitChange('application', `Remove application ${appId}`, (current) => {
        const prev = current.applications[appId];
        if (!prev) return { next: current, changedPaths: {} };
        const nextApps = { ...current.applications };
        delete nextApps[appId];
        return {
          next: { ...current, applications: nextApps },
          changedPaths: {
            [`applications/${appId}`]: { before: prev, after: null }
          }
        };
      });
    },
    [commitChange]
  );

  const startTimer = useCallback(
    async (
      input: Omit<StartTimerInput, 'timerId' | 'ownerDeviceId' | 'ownerTabId' | 'isOffline'>
    ) => {
      const timerId = `tmr-${shortId()}`;
      await commitChange('assign', `Start timer: ${input.label}`, (current, nowMs) => {
        const nextTimer = transitionTimerStart(
          current.timer,
          {
            ...input,
            timerId,
            ownerDeviceId: adapter.mode === 'local' ? 'local-web' : 'firebase-web',
            ownerTabId: tabId,
            isOffline: !isOnline
          },
          nowMs
        );
        return {
          next: { ...current, timer: nextTimer },
          changedPaths: { timer: { before: current.timer, after: nextTimer } }
        };
      });
    },
    [adapter.mode, commitChange, isOnline, tabId]
  );

  const pauseTimer = useCallback(async () => {
    await commitChange('assign', 'Pause timer', (current, nowMs) => {
      const nextTimer = transitionTimerPause(
        current.timer,
        current.timer.revision,
        current.timer.activeTimerId ?? '',
        nowMs
      );
      return {
        next: { ...current, timer: nextTimer },
        changedPaths: { timer: { before: current.timer, after: nextTimer } }
      };
    });
  }, [commitChange]);

  const resumeTimer = useCallback(async () => {
    await commitChange('assign', 'Resume timer', (current, nowMs) => {
      const nextTimer = transitionTimerResume(
        current.timer,
        current.timer.revision,
        current.timer.activeTimerId ?? '',
        nowMs
      );
      return {
        next: { ...current, timer: nextTimer },
        changedPaths: { timer: { before: current.timer, after: nextTimer } }
      };
    });
  }, [commitChange]);

  const updateTimerNotes = useCallback(
    async (notes: string) => {
      await commitChange('assign', 'Update timer notes', (current, nowMs) => {
        if (current.timer.state === 'idle') {
          return { next: current, changedPaths: {} as Record<string, { before: unknown; after: unknown }> };
        }
        const nextTimer = {
          ...current.timer,
          notes,
          revision: current.timer.revision + 1,
          updatedAtMs: nowMs
        };
        return {
          next: { ...current, timer: nextTimer },
          changedPaths: { timer: { before: current.timer, after: nextTimer } } as Record<
            string,
            { before: unknown; after: unknown }
          >
        };
      });
    },
    [commitChange]
  );

  const discardTimer = useCallback(async () => {
    await commitChange('assign', 'Discard active timer', (current, nowMs) => {
      if (current.timer.state === 'idle') {
        return { next: current, changedPaths: {} as Record<string, { before: unknown; after: unknown }> };
      }
      const nextTimer = {
        ...createDefaultMutableState(nowMs).timer,
        revision: current.timer.revision + 1,
        lastStopRequestId: current.timer.lastStopRequestId ?? null,
        lastStopLogId: current.timer.lastStopLogId ?? null,
        updatedAtMs: nowMs
      };
      return {
        next: { ...current, timer: nextTimer },
        changedPaths: { timer: { before: current.timer, after: nextTimer } } as Record<
          string,
          { before: unknown; after: unknown }
        >
      };
    });
  }, [commitChange]);

  const claimStopTimer = useCallback(async () => {
    const stopRequestId = `stop-${shortId()}`;
    await commitChange('assign', 'Claim timer stop lock', (current, nowMs) => {
      const nextTimer = claimTimerStopStage1(
        current.timer,
        current.timer.revision,
        current.timer.activeTimerId ?? '',
        stopRequestId,
        nowMs
      );
      return {
        next: { ...current, timer: nextTimer },
        changedPaths: { timer: { before: current.timer, after: nextTimer } }
      };
    });
    return stopRequestId;
  }, [commitChange]);

  const cancelStopTimer = useCallback(
    async (stopRequestId: string) => {
      await commitChange('assign', 'Cancel timer stop', (current, nowMs) => {
        const nextTimer = cancelTimerStopStage1b(
          current.timer,
          current.timer.revision,
          stopRequestId,
          nowMs
        );
        return {
          next: { ...current, timer: nextTimer },
          changedPaths: { timer: { before: current.timer, after: nextTimer } }
        };
      });
    },
    [commitChange]
  );

  const finalizeStopTimer = useCallback(
    async (params: FinalizeStopParams) => {
      await commitChange(
        'log',
        'Complete timer session',
        (current, nowMs) => {
          const res = finalizeTimerStopStage2(current, params, nowMs);
          return {
            next: {
              ...current,
              timer: res.nextTimer,
              logsByMonth: res.workLogResult.nextLogsByMonth,
              dsaProblems: res.workLogResult.nextDsaProblems
            },
            changedPaths: res.changedPaths
          };
        },
        { mutationId: `mut-stop-${params.stopRequestId}` }
      );
    },
    [commitChange]
  );

  const updatePlanOverrides = useCallback(
    async (patch: Partial<PlanOverrides>, summary = 'Update personal plan overrides') => {
      await commitChange('edit_plan', summary, (current) => {
        const nextOverrides: PlanOverrides = {
          ...current.planOverrides,
          ...patch
        };
        return {
          next: { ...current, planOverrides: nextOverrides },
          changedPaths: {
            planOverrides: { before: current.planOverrides, after: nextOverrides }
          }
        };
      });
    },
    [commitChange]
  );

  const restoreDefaultPlanOverrides = useCallback(async () => {
    await commitChange('edit_plan', 'Restore default 2027 plan overrides', (current, nowMs) => {
      const defaults = createDefaultMutableState(nowMs).planOverrides;
      return {
        next: { ...current, planOverrides: defaults },
        changedPaths: {
          planOverrides: { before: current.planOverrides, after: defaults }
        }
      };
    });
  }, [commitChange]);

  const restoreFromCommit = useCallback(
    async (targetCommitId: string) => {
      await commitChange('restore', `Restore state from ${targetCommitId}`, (current, nowMs) => {
        const beforeMutable = extractMutable(current);
        const restored = reconstructStateAtCommit(current, targetCommitId, {
          reconcileProjections: true,
          nowMs
        });
        const changedPaths = buildRestoreChangedPaths(beforeMutable, restored);
        return {
          next: {
            ...current,
            ...restored
          },
          changedPaths
        };
      });
    },
    [commitChange]
  );

  const applyJsonEdit = useCallback(
    async (rawMutableJson: string, confirmedPhrase: string, backupDownloaded: boolean) => {
      if (confirmedPhrase.trim() !== 'UNLOCK HISTORY EDITOR') {
        throw new Error('Type "UNLOCK HISTORY EDITOR" exactly to unlock.');
      }
      if (!backupDownloaded) {
        throw new Error('Save a backup snapshot first before applying advanced JSON edits.');
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(rawMutableJson);
      } catch {
        throw new Error('Edited JSON is malformed.');
      }
      const validated = AccountMutableStateSchema.safeParse(parsed);
      if (!validated.success) {
        const issue = validated.error.issues[0];
        throw new Error(`Invalid schema at ${issue?.path.join('.') || 'root'}: ${issue?.message}`);
      }

      await commitChange('json_edit', 'Apply unlocked advanced JSON edit', (current, nowMs) => {
        const beforeMutable = extractMutable(current);
        const nextMutable: AccountMutableState = {
          ...(validated.data as AccountMutableState),
          dsaProblems: reconcileDsaProjectionsFromLogs(
            getAllActiveLogs(validated.data.logsByMonth as AccountMutableState['logsByMonth']),
            validated.data.dsaProblems as AccountMutableState['dsaProblems'],
            nowMs
          )
        };
        const changedPaths = buildRestoreChangedPaths(beforeMutable, nextMutable);
        return {
          next: { ...current, ...nextMutable },
          changedPaths
        };
      });
    },
    [commitChange]
  );

  const importBackupIntoHistory = useCallback(
    async (rawBackupJson: string, confirmed: boolean) => {
      if (!confirmed) throw new Error('Explicit confirmation required before importing backup.');
      const res = validateBackupJson(rawBackupJson);
      if (!res.ok) throw new Error(res.error);
      await commitChange(
        'import',
        `Import backup (${res.summary.activeLogs} active logs, ${res.summary.commitCount} commits)`,
        (current, nowMs) => {
          const beforeMutable = extractMutable(current);
          const importedMutable = extractMutable(res.account);
          importedMutable.dsaProblems = reconcileDsaProjectionsFromLogs(
            getAllActiveLogs(importedMutable.logsByMonth),
            importedMutable.dsaProblems,
            nowMs
          );
          const changedPaths = buildRestoreChangedPaths(beforeMutable, importedMutable);
          return {
            next: { ...current, ...importedMutable },
            changedPaths
          };
        }
      );
    },
    [commitChange]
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

  const analytics = useMemo(() => {
    if (!account) return null;
    return computeAnalyticsSnapshot(CANONICAL_PLAN, account, activeTodayIst);
  }, [account, activeTodayIst]);

  const openQuickLog = useCallback((prefill: QuickLogPrefill = {}) => {
    setQuickLogPrefill(prefill);
  }, []);

  const closeQuickLog = useCallback(() => {
    setQuickLogPrefill(null);
  }, []);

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
    todayIst: activeTodayIst,
    isOnline,
    analytics,
    quickLogPrefill,
    searchOpen,
    focusTimerOpen,
    twoDayPauseAcceptedUntil,
    openQuickLog,
    closeQuickLog,
    setSearchOpen,
    setFocusTimerOpen,
    setTwoDayPauseAcceptedUntil,
    commitChange,
    updateProfile,
    setTheme,
    logWork,
    undoWorkLog,
    assignDailyTask,
    updateDailyTask,
    reorderDailyTasks,
    removeDailyTask,
    skipDailyTask,
    unskipDailyTask,
    applySmartAssign,
    updateDsaMeta,
    upsertApplication,
    deleteApplication,
    startTimer,
    pauseTimer,
    resumeTimer,
    updateTimerNotes,
    discardTimer,
    claimStopTimer,
    cancelStopTimer,
    finalizeStopTimer,
    updatePlanOverrides,
    restoreDefaultPlanOverrides,
    restoreFromCommit,
    applyJsonEdit,
    importBackupIntoHistory,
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
  if (!ctx) throw new Error('useTracker must be used inside <TrackerProvider>');
  return ctx;
}
