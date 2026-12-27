import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import {
  onValue,
  ref,
  set,
  update,
  get,
  query,
  orderByKey,
  limitToLast,
  endBefore,
  serverTimestamp,
} from 'firebase/database';
import type { PlanChange, PlanSeed } from '../types/plan';
import type {
  CommitEntry,
  LogsCollection,
  UserDatabase,
  UserSettings,
} from '../types/logs';
import type {
  ActiveTimer,
  CurriculumProblem,
  CurriculumTree,
  SessionRecord,
  SessionRevision,
  StatusSemantic,
} from '../types/tracker';
import {
  buildMergedCurriculumAndSessions,
  buildMissingPlacementPlanAdditions,
  findDuplicateProblems,
  summarizeProblemSessions,
  type DuplicateGroup,
} from '../engine/dsa';
import { applyPlanChanges } from '../engine/scheduler';
import {
  buildFullBackupRestorePatches,
  createEmptyDatabase,
  CURRENT_SCHEMA_VERSION,
  exportDatabaseJson,
  fetchAndBuildOfficialA2Z,
  normalizeUserDatabase,
  OFFICIAL_A2Z_SOURCE,
  rebuildLatestStatusesInCurriculum,
  validateBackupJson,
  validatePlanSeed,
} from './backup';
import { getFirebaseClients } from './firebase';
import {
  enqueueOfflineMutation,
  loadOfflineQueue,
  removeOfflineMutation,
} from './offlineQueue';
import { applySaveLog, applyUndoLog, makeId, type LogInput, type UndoToken } from './saveLog';
import {
  buildCommitUpdate,
  computeStateDigest,
  mergeEditedCommitsPreservingSnapshots,
  reconstructStateAtCommit,
  stripCommitsForLocalStorage,
  stripUndefined,
} from './commits';

const WORKING_DB_KEYS = [
  'schemaVersion',
  'curriculum',
  'sessions',
  'activeTimer',
  'settings',
  'meta',
  'plan',
  'daily',
  'logs',
] as const;

const LOCAL_DB_KEY = 'placement_local_db_v1';
const LOCAL_MIGRATED_FLAG = 'placement_local_migrated_uid_v1';

function loadLocalDb(): UserDatabase {
  try {
    const raw = window.localStorage.getItem(LOCAL_DB_KEY);
    if (!raw) return createEmptyDatabase();
    const parsed = JSON.parse(raw) as Partial<UserDatabase>;
    return normalizeUserDatabase({
      ...parsed,
      meta: { ...(parsed.meta || {}), lastSnapshotTime: undefined },
    });
  } catch {
    return createEmptyDatabase();
  }
}

function saveLocalDb(db: UserDatabase): void {
  try {
    window.localStorage.setItem(LOCAL_DB_KEY, JSON.stringify(stripCommitsForLocalStorage(db)));
  } catch {
    // ignore storage quota errors
  }
}

export type SaveState = 'idle' | 'saving' | 'saved' | 'waiting' | 'failed';

export interface TrackerContextValue {
  mode: 'firebase' | 'local';
  user: User | null;
  authLoading: boolean;
  connected: boolean;
  pendingQueueCount: number;
  migratedCount: number;
  saveState: SaveState;
  lastSaveError: string | null;
  db: UserDatabase;
  historyCommits: Record<string, CommitEntry>;
  historyLoaded: boolean;
  hasMoreHistory: boolean;
  historyLoading: boolean;
  loadHistoryPage: (limit?: number, reset?: boolean) => Promise<Record<string, CommitEntry>>;
  displayName: string;
  passingYear: number;
  effectivePlan: PlanSeed | null;
  duplicateGroups: DuplicateGroup[];
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  saveLog: (input: LogInput) => Promise<UndoToken>;
  undoLog: (undo: UndoToken) => Promise<void>;
  startTimer: (params: {
    type: 'problem' | 'study';
    topicId: string;
    subtopicId: string;
    problemId?: string | null;
    topicName?: string;
    subtopicName?: string;
    problemName?: string | null;
    label?: string;
    link?: string;
    taskId?: string;
    date?: string;
    estimateMinutes?: number;
  }) => Promise<void>;
  updateTimerNotes: (notes: string) => Promise<void>;
  toggleTimerPause: () => Promise<void>;
  discardTimer: () => Promise<void>;
  clearActiveTimerAfterSave: () => Promise<void>;
  editSessionWithHistory: (
    sessionId: string,
    updates: Partial<SessionRecord>
  ) => Promise<void>;
  softDeleteSession: (sessionId: string) => Promise<void>;
  restoreSession: (sessionId: string) => Promise<void>;
  restoreToCommit: (commitId: string) => Promise<void>;
  mergeDuplicateProblems: () => Promise<number>;
  importPlanSeed: (jsonText: string) => Promise<void>;
  exportFullBackupJson: () => Promise<string>;
  restoreBackup: (jsonText: string) => Promise<void>;
  syncOfficialA2Z: () => Promise<{ totalProblems: number; totalTopics: number }>;
  rebuildAllStatuses: () => Promise<void>;
  applyCurriculumJson: (curr: CurriculumTree) => Promise<void>;
  setHistoryJsonUnlock: (unlocked: boolean) => Promise<void>;
  applyCommitsJson: (commits: Record<string, CommitEntry>) => Promise<void>;
  saveCurriculumNode: (
    kind: 'topic' | 'subtopic' | 'problem',
    ids: { tid?: string; sid?: string; pid?: string },
    payload: {
      name: string;
      difficulty?: string;
      link?: string;
      tags?: string[];
      notes?: string;
    }
  ) => Promise<void>;
  deleteCurriculumNode: (
    kind: 'topic' | 'subtopic' | 'problem',
    ids: { tid: string; sid?: string; pid?: string }
  ) => Promise<void>;
  renameStatus: (index: number, newName: string) => Promise<void>;
  addStatus: (name: string, semantic: StatusSemantic) => Promise<void>;
  deleteStatus: (index: number) => Promise<void>;
  addPlanChange: (change: Omit<PlanChange, 'id' | 'createdAt'>) => Promise<void>;
  upsertLog: <K extends keyof LogsCollection>(
    bucket: K,
    id: string,
    item: NonNullable<LogsCollection[K]>[string]
  ) => Promise<void>;
  deleteLog: <K extends keyof LogsCollection>(bucket: K, id: string) => Promise<void>;
  updateSettings: (partial: Partial<UserSettings>) => Promise<void>;
}

const TrackerContext = createContext<TrackerContextValue | null>(null);

export function TrackerProvider({ children }: { children: ReactNode }) {
  const clients = useMemo(() => getFirebaseClients(), []);
  const mode: 'firebase' | 'local' = clients ? 'firebase' : 'local';

  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(!!clients);
  const [connected, setConnected] = useState<boolean>(!clients);
  const [db, setDbState] = useState<UserDatabase>(() =>
    clients ? createEmptyDatabase() : loadLocalDb()
  );
  const dbRef = useRef<UserDatabase>(db);
  const inflightMutationsRef = useRef<number>(0);
  const flushingQueueRef = useRef<boolean>(false);
  const setDb = useCallback(
    (updater: UserDatabase | ((prev: UserDatabase) => UserDatabase)) => {
      if (typeof updater === 'function') {
        setDbState((prev) => {
          const next = updater(prev);
          dbRef.current = next;
          return next;
        });
      } else {
        dbRef.current = updater;
        setDbState(updater);
      }
    },
    []
  );
  const [remoteLoaded, setRemoteLoaded] = useState<boolean>(!clients);
  const [pendingQueueCount, setPendingQueueCount] = useState<number>(0);
  const [migratedCount, setMigratedCount] = useState<number>(0);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [lastSaveError, setLastSaveError] = useState<string | null>(null);
  const [historyCommits, setHistoryCommits] = useState<Record<string, CommitEntry>>({});
  const [historyLoaded, setHistoryLoaded] = useState<boolean>(false);
  const [hasMoreHistory, setHasMoreHistory] = useState<boolean>(false);
  const [historyLoading, setHistoryLoading] = useState<boolean>(false);

  useEffect(() => {
    (
      window as unknown as { __PLACEMENT_BACKUP_SNAPSHOT__?: UserDatabase }
    ).__PLACEMENT_BACKUP_SNAPSHOT__ = db;
  }, [db]);

  const flushQueue = useCallback(async () => {
    if (!clients || !user || flushingQueueRef.current) return;
    const queue = loadOfflineQueue(user.uid);
    setPendingQueueCount(queue.length);
    if (queue.length === 0) return;

    flushingQueueRef.current = true;
    setSaveState('saving');
    setLastSaveError(null);
    let fatalError: string | null = null;
    try {
      for (const item of queue) {
        try {
          const targetRef = ref(clients.db, `users/${user.uid}/${item.path}`);
          if (item.op === 'set' || item.op === 'push_idempotent') {
            await set(targetRef, item.payload);
          } else if (item.op === 'update') {
            await update(targetRef, item.payload as Record<string, unknown>);
          }
          removeOfflineMutation(user.uid, item.clientMutationId);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          if (/invalid key|contains undefined|permission_denied/i.test(msg)) {
            // Drop permanently malformed queued patches (e.g. from older versions)
            removeOfflineMutation(user.uid, item.clientMutationId);
            fatalError = msg;
            continue;
          }
          break;
        }
      }
      const remaining = loadOfflineQueue(user.uid);
      setPendingQueueCount(remaining.length);
      if (remaining.length > 0) {
        setSaveState('waiting');
      } else if (fatalError) {
        setSaveState('failed');
        setLastSaveError(fatalError);
      } else {
        setSaveState('saved');
      }
    } finally {
      flushingQueueRef.current = false;
    }
  }, [clients, user]);

  useEffect(() => {
    if (!clients) {
      setAuthLoading(false);
      return;
    }
    const unsubAuth = onAuthStateChanged(clients.auth, (u) => {
      setUser(u);
      if (!u) {
        setDb(createEmptyDatabase());
        setRemoteLoaded(false);
      }
      setAuthLoading(false);
    });
    const unsubConn = onValue(ref(clients.db, '.info/connected'), (snap) => {
      const isOnline = !!snap.val();
      setConnected(isOnline);
      if (isOnline) void flushQueue();
    });
    return () => {
      unsubAuth();
      unsubConn();
    };
  }, [clients, flushQueue]);

  // Migrate any local data (sessions, daily, plan, activeTimer) into Firebase without duplicates
  useEffect(() => {
    if (!clients || !user) return;
    const migratedFor = window.localStorage.getItem(LOCAL_MIGRATED_FLAG);
    if (migratedFor === user.uid) return;

    const migrateLocalToFirebase = async () => {
      const local = loadLocalDb();
      const hasLocalSessions = Object.keys(local.sessions || {}).length > 0;
      const hasLocalDaily = Object.keys(local.daily || {}).length > 0;
      const hasLocalPlan = !!local.plan?.base;
      const hasLocalTimer = !!local.activeTimer;

      if (!hasLocalSessions && !hasLocalDaily && !hasLocalPlan && !hasLocalTimer) {
        window.localStorage.setItem(LOCAL_MIGRATED_FLAG, user.uid);
        return;
      }

      const [sessSnap, planSnap, dailySnap, timerSnap] = await Promise.all([
        get(ref(clients.db, `users/${user.uid}/sessions`)),
        get(ref(clients.db, `users/${user.uid}/plan`)),
        get(ref(clients.db, `users/${user.uid}/daily`)),
        get(ref(clients.db, `users/${user.uid}/activeTimer`)),
      ]);
      const remote: Partial<UserDatabase> = {
        sessions: (sessSnap.val() as UserDatabase['sessions']) || {},
        plan: (planSnap.val() as UserDatabase['plan']) || { base: null, changes: {} },
        daily: (dailySnap.val() as UserDatabase['daily']) || {},
        activeTimer: (timerSnap.val() as UserDatabase['activeTimer']) || null,
      };
      const patches: Record<string, unknown> = {};
      let moved = 0;

      // Merge sessions without duplicating clientMutationIds
      const existingMutationIds = new Set(
        Object.values(remote.sessions || {})
          .map((s) => s?.clientMutationId)
          .filter(Boolean)
      );
      for (const [sid, s] of Object.entries(local.sessions || {})) {
        if (remote.sessions?.[sid]) continue;
        if (s.clientMutationId && existingMutationIds.has(s.clientMutationId)) continue;
        patches[`sessions/${sid}`] = s;
        moved++;
      }

      if (hasLocalPlan && !remote.plan?.base) {
        patches['plan/base'] = local.plan.base;
        moved++;
      }
      for (const [cid, ch] of Object.entries(local.plan?.changes || {})) {
        if (!remote.plan?.changes?.[cid]) {
          patches[`plan/changes/${cid}`] = ch;
          moved++;
        }
      }
      for (const [dKey, dLog] of Object.entries(local.daily || {})) {
        if (!remote.daily?.[dKey]) {
          patches[`daily/${dKey}`] = dLog;
          moved++;
        }
      }
      if (hasLocalTimer && !remote.activeTimer) {
        patches['activeTimer'] = local.activeTimer;
        moved++;
      }

      if (Object.keys(patches).length > 0) {
        await update(ref(clients.db, `users/${user.uid}`), stripUndefined(patches));
        setMigratedCount(moved);
      }
      window.localStorage.setItem(LOCAL_MIGRATED_FLAG, user.uid);
    };

    void migrateLocalToFirebase();
  }, [clients, user]);

  // Subscribe ONLY to working state nodes on open (never download commits/ or history/)
  useEffect(() => {
    if (!clients || !user) return;
    setRemoteLoaded(false);
    setHistoryCommits({});
    setHistoryLoaded(false);
    setHasMoreHistory(false);
    const loadedKeys = new Set<string>();
    const unsubs: (() => void)[] = [];

    for (const key of WORKING_DB_KEYS) {
      const childRef = ref(clients.db, `users/${user.uid}/${key}`);
      const unsub = onValue(childRef, (snap) => {
        const val = snap.val();
        setDb((prev) => {
          const nextRaw: Record<string, unknown> = { ...prev };
          if (key === 'schemaVersion') {
            nextRaw.schemaVersion = typeof val === 'number' ? val : 1;
          } else if (key === 'activeTimer') {
            nextRaw.activeTimer = val ?? null;
          } else {
            nextRaw[key] = val ?? {};
          }
          return normalizeUserDatabase(nextRaw);
        });
        loadedKeys.add(key);
        if (loadedKeys.size === WORKING_DB_KEYS.length) {
          setRemoteLoaded(true);
        }
      });
      unsubs.push(unsub);
    }
    void flushQueue();
    return () => unsubs.forEach((u) => u());
  }, [clients, user, flushQueue]);

  useEffect(() => {
    const onOnline = () => void flushQueue();
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [flushQueue]);

  const commitLocal = useCallback((updater: (prev: UserDatabase) => UserDatabase) => {
    setSaveState('saving');
    setLastSaveError(null);
    setDb((prev) => {
      const next = updater(prev);
      saveLocalDb(next);
      return next;
    });
    setSaveState('saved');
  }, []);

  const applyPatches = useCallback(
    async (patches: Record<string, unknown>, mutationId?: string) => {
      if (!clients || !user || Object.keys(patches).length === 0) return;
      const clientMutationId = mutationId || makeId('mut');
      const cleanPatches = stripUndefined(patches);
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        const q = enqueueOfflineMutation(user.uid, {
          clientMutationId,
          path: '',
          op: 'update',
          payload: cleanPatches,
          createdAt: Date.now(),
        });
        setPendingQueueCount(q.length);
        setSaveState('waiting');
        setLastSaveError(null);
        return;
      }
      setSaveState('saving');
      setLastSaveError(null);
      try {
        await update(ref(clients.db, `users/${user.uid}`), cleanPatches);
        setSaveState('saved');
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (/permission_denied|invalid key|contains undefined|invalid_argument/i.test(msg)) {
          setSaveState('failed');
          setLastSaveError(msg);
          throw err;
        }
        const q = enqueueOfflineMutation(user.uid, {
          clientMutationId,
          path: '',
          op: 'update',
          payload: cleanPatches,
          createdAt: Date.now(),
        });
        setPendingQueueCount(q.length);
        setSaveState('waiting');
      }
    },
    [clients, user]
  );

  const commitMutation = useCallback(
    async (
      message: string,
      patches: Record<string, unknown>,
      opts: { forceSnapshot?: boolean; mutationId?: string } = {}
    ) => {
      const prevDb = dbRef.current;
      const { nextDb, commitEntry, rtdbPatches } = buildCommitUpdate(prevDb, message, patches, {
        forceSnapshot: opts.forceSnapshot,
      });
      if (mode === 'local') {
        setSaveState('saving');
        setLastSaveError(null);
        saveLocalDb(nextDb);
        setDb(nextDb);
        setSaveState('saved');
      } else {
        if (!user) {
          const msg = 'Sign in with Google first to save changes.';
          setSaveState('failed');
          setLastSaveError(msg);
          throw new Error(msg);
        }
        // Keep runtime db light (without growing unbounded commits map)
        const { commits: _omit, ...lightNext } = nextDb;
        void _omit;
        setDb(lightNext as UserDatabase);
        if (historyLoaded) {
          setHistoryCommits((prev) => ({ ...prev, [commitEntry.id]: commitEntry }));
        }
        inflightMutationsRef.current++;
        try {
          await applyPatches(rtdbPatches, opts.mutationId);
        } catch (err) {
          setDb(prevDb);
          throw err;
        } finally {
          inflightMutationsRef.current = Math.max(0, inflightMutationsRef.current - 1);
        }
      }
    },
    [mode, user, historyLoaded, applyPatches, setDb]
  );

  // Detect external edits (e.g. Firebase Console) or missing baseline snapshot ONLY after settled remoteLoaded
  useEffect(() => {
    if (authLoading || !remoteLoaded) return;
    if (mode === 'firebase' && !user) return;
    const timer = window.setTimeout(() => {
      if (inflightMutationsRef.current > 0) return;
      const cur = dbRef.current;
      const hasCommits = (cur.meta?.lastCommitSeq || 0) > 0 || Object.keys(cur.commits || {}).length > 0;
      const currentDigest = computeStateDigest(cur);
      const savedDigest = cur.meta?.lastCommitDigest;

      if (!hasCommits && (Object.keys(cur.sessions || {}).length > 0 || !!cur.plan?.base)) {
        void commitMutation('Baseline snapshot', {}, { forceSnapshot: true });
      } else if (savedDigest && savedDigest !== currentDigest) {
        void commitMutation(
          'External edit detected (outside app UI)',
          {},
          { forceSnapshot: true }
        );
      }
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [authLoading, remoteLoaded, mode, user, db, commitMutation]);

  const loadHistoryPage = useCallback(
    async (limit = 30, reset = false): Promise<Record<string, CommitEntry>> => {
      if (mode === 'local') {
        const localCommits = db.commits || {};
        setHistoryCommits(localCommits);
        setHistoryLoaded(true);
        setHasMoreHistory(false);
        return localCommits;
      }
      if (!clients || !user) return {};
      setHistoryLoading(true);
      try {
        const commitsRef = ref(clients.db, `users/${user.uid}/commits`);
        const loadedKeys = reset ? [] : Object.keys(historyCommits).sort();
        const oldestKey = loadedKeys[0];
        const q = oldestKey
          ? query(commitsRef, orderByKey(), endBefore(oldestKey), limitToLast(limit + 1))
          : query(commitsRef, orderByKey(), limitToLast(limit + 1));
        const snap = await get(q);
        const raw = (snap.val() as Record<string, CommitEntry> | null) || {};
        const sortedKeys = Object.keys(raw).sort();
        const hasMore = sortedKeys.length > limit;
        const pageKeys = hasMore ? sortedKeys.slice(1) : sortedKeys;
        const pageEntries: Record<string, CommitEntry> = {};
        for (const k of pageKeys) {
          pageEntries[k] = raw[k]!;
        }
        const merged = reset ? pageEntries : { ...historyCommits, ...pageEntries };
        setHistoryCommits(merged);
        setHasMoreHistory(hasMore);
        setHistoryLoaded(true);
        return merged;
      } finally {
        setHistoryLoading(false);
      }
    },
    [mode, db.commits, clients, user, historyCommits]
  );

  const signInWithGoogle = useCallback(async () => {
    if (!clients) return;
    try {
      await signInWithPopup(clients.auth, clients.provider);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment' ||
        code === 'auth/internal-error'
      ) {
        await signInWithRedirect(clients.auth, clients.provider);
      } else {
        throw err;
      }
    }
  }, [clients]);

  const signOutUser = useCallback(async () => {
    if (!clients) return;
    await signOut(clients.auth);
    setDb(createEmptyDatabase());
  }, [clients]);

  const saveLog = useCallback(
    async (input: LogInput): Promise<UndoToken> => {
      const { undo, patches } = applySaveLog(dbRef.current, input);
      const label =
        input.kind === 'dsa'
          ? `Log DSA: ${input.problemName} (${input.status})`
          : input.kind === 'task_status'
            ? `Task ${input.taskId}: ${input.status}`
            : input.kind === 'add_todo'
              ? `Add todo: ${input.todo.title}`
              : input.kind === 'remove_task'
                ? `Remove task from ${input.date}`
                : input.kind === 'reorder_tasks'
                  ? `Reorder tasks on ${input.date}`
                  : input.kind === 'set_day_budget'
                    ? `Set available time on ${input.date}`
                    : input.kind === 'apply_week_split'
                      ? 'Apply Split my week'
                      : input.kind === 'apply_restart_day'
                        ? `Apply light restart on ${input.date}`
                        : `Log ${input.kind}`;
      await commitMutation(label, patches, {
        mutationId: undo.sessionId || undo.logId,
      });
      return undo;
    },
    [commitMutation]
  );

  const undoLog = useCallback(
    async (undo: UndoToken) => {
      const { patches } = applyUndoLog(dbRef.current, undo);
      await commitMutation('Undo last log', patches);
    },
    [commitMutation]
  );

  const startTimer = useCallback<TrackerContextValue['startTimer']>(
    async (params) => {
      if (db.activeTimer) {
        throw new Error('A live timer is already running.');
      }
      const now = Date.now();
      const timer: ActiveTimer = {
        sessionDraftId: makeId('draft'),
        type: params.type,
        topicId: params.topicId,
        subtopicId: params.subtopicId,
        problemId: params.problemId ?? null,
        topicName: params.topicName || '',
        subtopicName: params.subtopicName || '',
        problemName: params.problemName ?? null,
        label: params.label || '',
        link: params.link || '',
        taskId: params.taskId,
        date: params.date,
        estimateMinutes: params.estimateMinutes,
        status: null,
        notes: '',
        startedAt: now,
        elapsedBeforeRun: 0,
        runningSince: now,
        isPaused: false,
        updatedAt: now,
      };
      if (mode === 'local') {
        commitLocal((prev) => ({ ...prev, activeTimer: timer }));
      } else {
        const prevTimer = dbRef.current.activeTimer;
        setDb((prev) => ({ ...prev, activeTimer: timer }));
        try {
          await applyPatches({ activeTimer: timer });
        } catch (err) {
          setDb((prev) => ({ ...prev, activeTimer: prevTimer }));
          throw err;
        }
      }
    },
    [db.activeTimer, mode, commitLocal, applyPatches, setDb]
  );

  const updateTimerNotes = useCallback(
    async (notes: string) => {
      const t = dbRef.current.activeTimer;
      if (!t) return;
      const next: ActiveTimer = { ...t, notes, updatedAt: Date.now() };
      if (mode === 'local') {
        commitLocal((prev) => ({ ...prev, activeTimer: next }));
      } else {
        setDb((prev) => ({ ...prev, activeTimer: next }));
        await applyPatches({ 'activeTimer/notes': notes, 'activeTimer/updatedAt': next.updatedAt });
      }
    },
    [mode, commitLocal, applyPatches, setDb]
  );

  const toggleTimerPause = useCallback(async () => {
    const t = dbRef.current.activeTimer;
    if (!t) return;
    const now = Date.now();
    const next: ActiveTimer = t.isPaused
      ? { ...t, isPaused: false, runningSince: now, updatedAt: now }
      : {
          ...t,
          elapsedBeforeRun:
            t.elapsedBeforeRun +
            (t.runningSince ? Math.floor((now - t.runningSince) / 1000) : 0),
          isPaused: true,
          runningSince: null,
          updatedAt: now,
        };
    if (mode === 'local') {
      commitLocal((prev) => ({ ...prev, activeTimer: next }));
    } else {
      setDb((prev) => ({ ...prev, activeTimer: next }));
      await applyPatches({ activeTimer: next });
    }
  }, [mode, commitLocal, applyPatches, setDb]);

  const clearActiveTimerAfterSave = useCallback(async () => {
    if (mode === 'local') {
      commitLocal((prev) => ({ ...prev, activeTimer: null }));
    } else if (clients && user) {
      setDb((prev) => ({ ...prev, activeTimer: null }));
      await applyPatches({ activeTimer: null });
    }
  }, [mode, commitLocal, clients, user, applyPatches, setDb]);

  const discardTimer = clearActiveTimerAfterSave;

  const editSessionWithHistory = useCallback(
    async (sessionId: string, updates: Partial<SessionRecord>) => {
      const existing = db.sessions[sessionId];
      if (!existing) return;
      const now = Date.now();
      const revId = makeId('rev');
      const revision: SessionRevision = { ...existing, revisedAt: now };
      const updated: SessionRecord = { ...existing, ...updates, updatedAt: now };

      const nextSessions = { ...db.sessions, [sessionId]: updated };
      const nextCurr = rebuildLatestStatusesInCurriculum(
        db.curriculum,
        nextSessions,
        db.settings.statusSemantics,
        db.settings.statuses[0] || 'Not Touched'
      );

      await commitMutation(`Edit session: ${existing.problemName || existing.label || sessionId}`, {
        [`sessions/${sessionId}`]: updated,
        [`history/${sessionId}/${revId}`]: revision,
        curriculum: nextCurr,
      });
    },
    [db.sessions, db.curriculum, db.settings, commitMutation]
  );

  const softDeleteSession = useCallback(
    async (sessionId: string) => {
      const existing = db.sessions[sessionId];
      if (!existing || existing.deletedAt) return;
      const now = Date.now();
      const nextSessions = {
        ...db.sessions,
        [sessionId]: { ...existing, deletedAt: now },
      };
      const nextCurr = rebuildLatestStatusesInCurriculum(
        db.curriculum,
        nextSessions,
        db.settings.statusSemantics,
        db.settings.statuses[0] || 'Not Touched'
      );
      await commitMutation(`Trash session: ${existing.problemName || existing.label || sessionId}`, {
        [`sessions/${sessionId}/deletedAt`]: now,
        curriculum: nextCurr,
      });
    },
    [db.sessions, db.curriculum, db.settings, commitMutation]
  );

  const restoreSession = useCallback(
    async (sessionId: string) => {
      const existing = db.sessions[sessionId];
      if (!existing || !existing.deletedAt) return;
      const restored = { ...existing, deletedAt: null };
      const nextSessions = { ...db.sessions, [sessionId]: restored };
      const nextCurr = rebuildLatestStatusesInCurriculum(
        db.curriculum,
        nextSessions,
        db.settings.statusSemantics,
        db.settings.statuses[0] || 'Not Touched'
      );
      await commitMutation(`Restore session: ${existing.problemName || existing.label || sessionId}`, {
        [`sessions/${sessionId}/deletedAt`]: null,
        curriculum: nextCurr,
      });
    },
    [db.sessions, db.curriculum, db.settings, commitMutation]
  );

  const restoreToCommit = useCallback(
    async (commitId: string) => {
      let pool: Record<string, CommitEntry> =
        mode === 'firebase' ? { ...historyCommits } : { ...(db.commits || {}) };
      const fallbacks = { planBase: db.plan.base, curriculum: db.curriculum };
      let reconstructed = reconstructStateAtCommit(pool, commitId, fallbacks);

      if (!reconstructed && mode === 'firebase' && clients && user) {
        const commitsRef = ref(clients.db, `users/${user.uid}/commits`);
        let beforeKey: string | undefined = Object.keys(pool).sort()[0];
        for (let page = 0; page < 20 && !reconstructed; page++) {
          const q = beforeKey
            ? query(commitsRef, orderByKey(), endBefore(beforeKey), limitToLast(30))
            : query(commitsRef, orderByKey(), limitToLast(30));
          const snap = await get(q);
          const batch = (snap.val() as Record<string, CommitEntry> | null) || {};
          const keys = Object.keys(batch).sort();
          if (keys.length === 0) break;
          pool = { ...pool, ...batch };
          reconstructed = reconstructStateAtCommit(pool, commitId, fallbacks);
          beforeKey = keys[0];
        }
      }

      if (!reconstructed) {
        throw new Error('Could not reconstruct state for that commit.');
      }
      const norm = normalizeUserDatabase(reconstructed);
      const targetCommit = pool[commitId];
      const patches: Record<string, unknown> = {
        curriculum: norm.curriculum,
        sessions: norm.sessions,
        'plan/base': norm.plan.base,
        daily: norm.daily,
        logs: norm.logs,
        settings: norm.settings,
      };
      // plan/changes/$changeId is append-only under database.rules.json; add missing changes or compensating reverts
      const curChanges = dbRef.current.plan?.changes || {};
      const targetChanges = norm.plan.changes || {};
      for (const [cid, ch] of Object.entries(targetChanges)) {
        if (!curChanges[cid]) {
          patches[`plan/changes/${cid}`] = ch;
        }
      }
      const getFieldVal = (changesMap: Record<string, PlanChange>, field: string): unknown => {
        const sorted = Object.values(changesMap)
          .filter((c) => c.field === field)
          .sort((a, b) => Number(a.createdAt) - Number(b.createdAt));
        if (sorted.length > 0) return sorted[sorted.length - 1]!.newValue;
        // Fallback to value in norm.plan.base
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        let cursor: any = norm.plan.base;
        for (const part of field.split('.')) {
          if (cursor && typeof cursor === 'object' && part in cursor) cursor = cursor[part];
          else return undefined;
        }
        return cursor;
      };
      const allFields = new Set([
        ...Object.values(curChanges).map((c) => c.field),
        ...Object.values(targetChanges).map((c) => c.field),
      ]);
      const nowRev = Date.now();
      let revIdx = 0;
      for (const field of allFields) {
        const curVal = getFieldVal(curChanges, field);
        const tgtVal = getFieldVal(targetChanges, field);
        if (JSON.stringify(curVal) !== JSON.stringify(tgtVal) && tgtVal !== undefined) {
          const revId = makeId(`chg_rst_${revIdx++}`);
          patches[`plan/changes/${revId}`] = {
            id: revId,
            date: new Date(nowRev).toISOString().slice(0, 10),
            field,
            oldValue: (curVal as string | number) ?? '',
            newValue: tgtVal as string | number,
            reason: `Restore to #${targetCommit?.seq ?? '?'}`,
            createdAt: nowRev + revIdx,
          } satisfies PlanChange;
        }
      }
      await commitMutation(
        `Restore to #${targetCommit?.seq ?? '?'} (${targetCommit?.message ?? commitId})`,
        patches
      );
    },
    [mode, historyCommits, db.commits, db.plan.base, db.curriculum, db.settings, clients, user, commitMutation]
  );

  const duplicateGroups = useMemo(
    () => findDuplicateProblems(db.curriculum, db.sessions),
    [db.curriculum, db.sessions]
  );

  const mergeDuplicateProblems = useCallback(async () => {
    if (duplicateGroups.length === 0) return 0;
    const { curriculum, sessions } = buildMergedCurriculumAndSessions(
      db.curriculum,
      db.sessions,
      duplicateGroups,
      db.settings.statusSemantics,
      db.settings.statuses[0] || 'Not Touched'
    );
    await commitMutation(`Merge ${duplicateGroups.length} duplicate problem group(s)`, {
      curriculum,
      sessions,
    });
    return duplicateGroups.length;
  }, [duplicateGroups, db.curriculum, db.sessions, db.settings, commitMutation]);

  const importPlanSeed = useCallback(
    async (jsonText: string) => {
      const parsed = validatePlanSeed(JSON.parse(jsonText));
      const updatedCurriculum = buildMissingPlacementPlanAdditions(
        db.curriculum,
        parsed,
        db.settings.statuses[0] || 'Not Touched'
      );
      const patches: Record<string, unknown> = {
        schemaVersion: CURRENT_SCHEMA_VERSION,
        'plan/base': parsed,
      };
      if (updatedCurriculum) patches['curriculum'] = updatedCurriculum;
      await commitMutation('Import plan-seed.json', patches);
    },
    [db.curriculum, db.settings.statuses, commitMutation]
  );

  const exportFullBackupJson = useCallback(async (): Promise<string> => {
    const now = Date.now();
    if (mode === 'local') {
      const nextDb: UserDatabase = {
        ...db,
        meta: { ...db.meta, lastBackupAt: now },
      };
      commitLocal(() => nextDb);
      return exportDatabaseJson(nextDb, displayName);
    }
    if (!clients || !user) {
      throw new Error('Sign in with Google first to export your Firebase backup.');
    }
    const [commitsSnap, histSnap] = await Promise.all([
      get(ref(clients.db, `users/${user.uid}/commits`)),
      get(ref(clients.db, `users/${user.uid}/history`)),
    ]);
    await applyPatches({ 'meta/lastBackupAt': now });
    const fullDb: UserDatabase = {
      ...db,
      commits: (commitsSnap.val() as Record<string, CommitEntry> | null) || {},
      history: (histSnap.val() as UserDatabase['history'] | null) || {},
      meta: { ...db.meta, lastBackupAt: now },
    };
    setDb((prev) => ({ ...prev, meta: { ...prev.meta, lastBackupAt: now } }));
    return exportDatabaseJson(fullDb, db.settings.profile?.name?.trim() || user.displayName?.trim() || '');
  }, [mode, db, commitLocal, clients, user, applyPatches]);

  const restoreBackup = useCallback(
    async (jsonText: string) => {
      const parsed = validateBackupJson(JSON.parse(jsonText));
      if (mode === 'local') {
        const { nextDb } = buildFullBackupRestorePatches(db, parsed);
        saveLocalDb(nextDb);
        setDb(nextDb);
        setHistoryCommits(nextDb.commits || {});
        setSaveState('saved');
        return;
      }
      if (!clients || !user) {
        throw new Error('Sign in with Google first to restore a backup.');
      }
      const [commitsSnap, histSnap] = await Promise.all([
        get(ref(clients.db, `users/${user.uid}/commits`)),
        get(ref(clients.db, `users/${user.uid}/history`)),
      ]);
      const existingCommits = (commitsSnap.val() as Record<string, CommitEntry> | null) || {};
      const existingHist = (histSnap.val() as UserDatabase['history'] | null) || {};
      const existingCommitIds = new Set(Object.keys(existingCommits));
      const existingHistoryKeys = new Set<string>();
      for (const [sid, revs] of Object.entries(existingHist)) {
        for (const revId of Object.keys(revs || {})) {
          existingHistoryKeys.add(`${sid}/${revId}`);
        }
      }
      const existingPlanChangeIds = new Set(Object.keys(db.plan?.changes || {}));

      const { nextDb, rtdbPatches } = buildFullBackupRestorePatches(
        { ...db, commits: existingCommits, history: existingHist },
        parsed,
        existingCommitIds,
        existingHistoryKeys,
        existingPlanChangeIds
      );
      await applyPatches(rtdbPatches);
      const { commits: _omitC, ...lightDb } = nextDb;
      void _omitC;
      setDb(lightDb as UserDatabase);
      if (historyLoaded) {
        setHistoryCommits(nextDb.commits || {});
      }
    },
    [mode, db, clients, user, applyPatches, historyLoaded]
  );

  const syncOfficialA2Z = useCallback(async () => {
    const res = await fetchAndBuildOfficialA2Z(
      db.curriculum,
      db.settings.statuses[0] || 'Not Touched'
    );
    const meta = {
      curriculumInitialized: true,
      curriculumSource: {
        source: OFFICIAL_A2Z_SOURCE,
        totalProblems: res.totalProblems,
        totalTopics: res.totalTopics,
        syncedAt: Date.now(),
      },
    };
    await commitMutation(`Sync official A2Z (${res.totalProblems} problems)`, {
      curriculum: res.curriculum,
      'meta/curriculumInitialized': true,
      'meta/curriculumSource': meta.curriculumSource,
    });
    return { totalProblems: res.totalProblems, totalTopics: res.totalTopics };
  }, [db.curriculum, db.settings.statuses, commitMutation]);

  const rebuildAllStatuses = useCallback(async () => {
    const nextCurr = rebuildLatestStatusesInCurriculum(
      db.curriculum,
      db.sessions,
      db.settings.statusSemantics,
      db.settings.statuses[0] || 'Not Touched'
    );
    await commitMutation('Rebuild latest statuses', { curriculum: nextCurr });
  }, [db.curriculum, db.sessions, db.settings, commitMutation]);

  const applyCurriculumJson = useCallback(
    async (curr: CurriculumTree) => {
      await commitMutation('Apply Curriculum JSON editor', {
        curriculum: curr,
        'meta/curriculumInitialized': true,
        'meta/historyUnlockAt': null,
      });
    },
    [commitMutation]
  );

  const setHistoryJsonUnlock = useCallback(
    async (unlocked: boolean) => {
      if (mode === 'local') {
        const ts = unlocked ? Date.now() : null;
        commitLocal((prev) => ({
          ...prev,
          meta: { ...prev.meta, historyUnlockAt: ts },
        }));
      } else {
        await applyPatches({
          'meta/historyUnlockAt': unlocked ? serverTimestamp() : null,
        });
      }
    },
    [mode, commitLocal, applyPatches]
  );

  const applyCommitsJson = useCallback(
    async (commits: Record<string, CommitEntry>) => {
      if (!commits || typeof commits !== 'object' || Array.isArray(commits)) {
        throw new Error('History commits JSON must be an object keyed by commit ID.');
      }
      const prevPool = { ...(db.commits || {}), ...historyCommits };
      const merged = mergeEditedCommitsPreservingSnapshots(prevPool, commits);
      if (mode === 'local') {
        commitLocal((prev) => ({
          ...prev,
          commits: merged,
          meta: { ...prev.meta, historyUnlockAt: null },
        }));
        setHistoryCommits(merged);
        return;
      }
      const patches: Record<string, unknown> = {
        'meta/historyUnlockAt': null,
      };
      for (const oldId of Object.keys(prevPool)) {
        if (!(oldId in merged)) {
          patches[`commits/${oldId}`] = null;
        }
      }
      for (const [cid, entry] of Object.entries(merged)) {
        patches[`commits/${cid}`] = entry;
      }
      setHistoryCommits(merged);
      setDb((prev) => ({
        ...prev,
        meta: { ...prev.meta, historyUnlockAt: null },
      }));
      await applyPatches(patches);
    },
    [mode, db.commits, historyCommits, commitLocal, applyPatches]
  );

  const saveCurriculumNode = useCallback<TrackerContextValue['saveCurriculumNode']>(
    async (kind, ids, payload) => {
      const now = Date.now();
      const nextCurr: CurriculumTree = JSON.parse(JSON.stringify(db.curriculum)) as CurriculumTree;
      if (kind === 'topic') {
        const tid = ids.tid || makeId('t');
        const ex = nextCurr[tid];
        nextCurr[tid] = {
          name: payload.name.trim(),
          order: ex?.order ?? Object.keys(nextCurr).length + 1,
          source: ex?.source,
          subtopics: ex?.subtopics || {},
          createdAt: ex?.createdAt || now,
          updatedAt: now,
        };
      } else if (kind === 'subtopic' && ids.tid) {
        const t = nextCurr[ids.tid];
        if (!t) return;
        t.subtopics = t.subtopics || {};
        const sid = ids.sid || makeId('s');
        const ex = t.subtopics[sid];
        t.subtopics[sid] = {
          name: payload.name.trim(),
          order: ex?.order ?? Object.keys(t.subtopics).length + 1,
          source: ex?.source,
          problems: ex?.problems || {},
          createdAt: ex?.createdAt || now,
          updatedAt: now,
        };
      } else if (kind === 'problem' && ids.tid && ids.sid) {
        const s = nextCurr[ids.tid]?.subtopics?.[ids.sid];
        if (!s) return;
        s.problems = s.problems || {};
        const pid = ids.pid || makeId('p');
        const ex = s.problems[pid];
        const prob: CurriculumProblem = {
          name: payload.name.trim(),
          difficulty: payload.difficulty || ex?.difficulty || 'Medium',
          link: payload.link ?? ex?.link ?? '',
          youtubeUrl: ex?.youtubeUrl,
          tags: payload.tags ?? ex?.tags ?? [],
          notes: payload.notes ?? ex?.notes ?? '',
          order: ex?.order ?? Object.keys(s.problems).length + 1,
          source: ex?.source,
          sourceId: ex?.sourceId,
          latestStatus:
            ex?.latestStatus || db.settings.statuses[0] || 'Not Touched',
          createdAt: ex?.createdAt || now,
          updatedAt: now,
        };
        s.problems[pid] = prob;
      }

      if (mode === 'local') {
        commitLocal((prev) => ({ ...prev, curriculum: nextCurr }));
      } else {
        await applyPatches({ curriculum: nextCurr, 'meta/curriculumInitialized': true });
      }
    },
    [db.curriculum, db.settings.statuses, mode, commitLocal, applyPatches]
  );

  const deleteCurriculumNode = useCallback<TrackerContextValue['deleteCurriculumNode']>(
    async (kind, ids) => {
      const nextCurr: CurriculumTree = JSON.parse(JSON.stringify(db.curriculum)) as CurriculumTree;
      if (kind === 'topic') {
        delete nextCurr[ids.tid];
      } else if (kind === 'subtopic' && ids.sid) {
        delete nextCurr[ids.tid]?.subtopics?.[ids.sid];
      } else if (kind === 'problem' && ids.sid && ids.pid) {
        delete nextCurr[ids.tid]?.subtopics?.[ids.sid]?.problems?.[ids.pid];
      }
      await commitMutation(`Delete ${kind}`, { curriculum: nextCurr });
    },
    [db.curriculum, commitMutation]
  );

  const renameStatus = useCallback(
    async (index: number, newName: string) => {
      const trimmed = newName.trim();
      const oldName = db.settings.statuses[index];
      if (!oldName || !trimmed || oldName === trimmed) return;
      if (db.settings.statuses.includes(trimmed)) {
        throw new Error('Status already exists.');
      }

      const nextStatuses = [...db.settings.statuses];
      nextStatuses[index] = trimmed;

      const nextSemantics = { ...db.settings.statusSemantics };
      if (oldName in nextSemantics) {
        nextSemantics[trimmed] = nextSemantics[oldName]!;
        delete nextSemantics[oldName];
      }

      const nextSessions = { ...db.sessions };
      for (const [sid, s] of Object.entries(nextSessions)) {
        if (s.status === oldName) {
          nextSessions[sid] = { ...s, status: trimmed };
        }
      }

      const nextCurr = rebuildLatestStatusesInCurriculum(
        db.curriculum,
        nextSessions,
        nextSemantics,
        nextStatuses[0] || 'Not Touched'
      );

      if (mode === 'local') {
        commitLocal((prev) => ({
          ...prev,
          settings: {
            ...prev.settings,
            statuses: nextStatuses,
            statusSemantics: nextSemantics,
          },
          sessions: nextSessions,
          curriculum: nextCurr,
        }));
      } else {
        await applyPatches({
          'settings/statuses': nextStatuses,
          'settings/statusSemantics': nextSemantics,
          sessions: nextSessions,
          curriculum: nextCurr,
        });
      }
    },
    [db.settings, db.sessions, db.curriculum, mode, commitLocal, applyPatches]
  );

  const addStatus = useCallback(
    async (name: string, semantic: StatusSemantic) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      if (db.settings.statuses.includes(trimmed)) {
        throw new Error('Status already exists.');
      }
      const nextStatuses = [...db.settings.statuses, trimmed];
      const nextSemantics = { ...db.settings.statusSemantics, [trimmed]: semantic };
      if (mode === 'local') {
        commitLocal((prev) => ({
          ...prev,
          settings: {
            ...prev.settings,
            statuses: nextStatuses,
            statusSemantics: nextSemantics,
          },
        }));
      } else {
        await applyPatches({
          'settings/statuses': nextStatuses,
          'settings/statusSemantics': nextSemantics,
        });
      }
    },
    [db.settings, mode, commitLocal, applyPatches]
  );

  const deleteStatus = useCallback(
    async (index: number) => {
      const target = db.settings.statuses[index];
      if (!target || index === 0) {
        throw new Error('Default status cannot be deleted.');
      }
      const usedInSessions = Object.values(db.sessions || {}).some(
        (s) => !s.deletedAt && s.status === target
      );
      if (usedInSessions) {
        throw new Error('Cannot delete a status still used by active sessions.');
      }
      const nextStatuses = db.settings.statuses.filter((_, i) => i !== index);
      const nextSemantics = { ...db.settings.statusSemantics };
      delete nextSemantics[target];
      if (mode === 'local') {
        commitLocal((prev) => ({
          ...prev,
          settings: {
            ...prev.settings,
            statuses: nextStatuses,
            statusSemantics: nextSemantics,
          },
        }));
      } else {
        await applyPatches({
          'settings/statuses': nextStatuses,
          'settings/statusSemantics': nextSemantics,
        });
      }
    },
    [db.settings, db.sessions, mode, commitLocal, applyPatches]
  );

  const addPlanChange = useCallback(
    async (change: Omit<PlanChange, 'id' | 'createdAt'>) => {
      const id = makeId('chg');
      const full: PlanChange = { ...change, id, createdAt: Date.now() };
      await commitMutation(`Plan change: ${change.field}`, {
        [`plan/changes/${id}`]: full,
      });
    },
    [commitMutation]
  );

  const upsertLog = useCallback<TrackerContextValue['upsertLog']>(
    async (bucket, id, item) => {
      await commitMutation(`Update ${bucket}/${id}`, {
        [`logs/${bucket}/${id}`]: item,
      });
    },
    [commitMutation]
  );

  const deleteLog = useCallback<TrackerContextValue['deleteLog']>(
    async (bucket, id) => {
      await commitMutation(`Delete ${bucket}/${id}`, {
        [`logs/${bucket}/${id}`]: null,
      });
    },
    [commitMutation]
  );

  const updateSettings = useCallback(
    async (partial: Partial<UserSettings>) => {
      const patches: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(partial)) {
        patches[`settings/${k}`] = v;
      }
      await commitMutation('Update settings', patches);
    },
    [commitMutation]
  );

  const effectivePlan = useMemo(() => {
    if (!db.plan.base) return null;
    return applyPlanChanges(db.plan.base, db.plan.changes);
  }, [db.plan.base, db.plan.changes]);

  void summarizeProblemSessions;

  const displayName =
    db.settings.profile?.name?.trim() || user?.displayName?.trim() || '';
  const passingYear = db.settings.profile?.passingYear || 2028;

  const value: TrackerContextValue = {
    mode,
    user,
    authLoading,
    connected,
    pendingQueueCount,
    migratedCount,
    saveState,
    lastSaveError,
    db,
    historyCommits,
    historyLoaded,
    hasMoreHistory,
    historyLoading,
    loadHistoryPage,
    displayName,
    passingYear,
    effectivePlan,
    duplicateGroups,
    signInWithGoogle,
    signOutUser,
    saveLog,
    undoLog,
    startTimer,
    updateTimerNotes,
    toggleTimerPause,
    discardTimer,
    clearActiveTimerAfterSave,
    editSessionWithHistory,
    softDeleteSession,
    restoreSession,
    restoreToCommit,
    mergeDuplicateProblems,
    importPlanSeed,
    exportFullBackupJson,
    restoreBackup,
    syncOfficialA2Z,
    rebuildAllStatuses,
    applyCurriculumJson,
    setHistoryJsonUnlock,
    applyCommitsJson,
    saveCurriculumNode,
    deleteCurriculumNode,
    renameStatus,
    addStatus,
    deleteStatus,
    addPlanChange,
    upsertLog,
    deleteLog,
    updateSettings,
  };

  return <TrackerContext.Provider value={value}>{children}</TrackerContext.Provider>;
}

export function useTracker(): TrackerContextValue {
  const ctx = useContext(TrackerContext);
  if (!ctx) {
    throw new Error('useTracker must be used within TrackerProvider');
  }
  return ctx;
}
