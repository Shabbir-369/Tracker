import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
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
import { onValue, ref, set, update, remove } from 'firebase/database';
import type { PlanChange, PlanSeed } from '../types/plan';
import type {
  DailyLog,
  DailyTaskCompletion,
  LogsCollection,
  UserDatabase,
  UserSettings,
} from '../types/logs';
import type { ActiveTimer, ProblemStatus, SessionRecord } from '../types/tracker';
import {
  buildMissingPlacementPlanAdditions,
  extractSlug,
  indexCurriculumBySlug,
  PLACEMENT_PLAN_SUBTOPIC_ID,
  PLACEMENT_PLAN_TOPIC_ID,
} from '../engine/dsa';
import { applyPlanChanges } from '../engine/scheduler';
import {
  createEmptyDatabase,
  CURRENT_SCHEMA_VERSION,
  validateBackupJson,
  validatePlanSeed,
} from './backup';
import { getFirebaseClients } from './firebase';
import {
  enqueueOfflineMutation,
  loadOfflineQueue,
  removeOfflineMutation,
} from './offlineQueue';

const LOCAL_DB_KEY = 'placement_local_db_v1';

function makeId(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function loadLocalDb(): UserDatabase {
  try {
    const raw = window.localStorage.getItem(LOCAL_DB_KEY);
    if (!raw) return createEmptyDatabase();
    const parsed = JSON.parse(raw) as Partial<UserDatabase>;
    const base = createEmptyDatabase();
    return {
      ...base,
      ...parsed,
      settings: { ...base.settings, ...(parsed.settings || {}) },
      plan: { ...base.plan, ...(parsed.plan || {}) },
      logs: { ...base.logs, ...(parsed.logs || {}) },
    };
  } catch {
    return createEmptyDatabase();
  }
}

function saveLocalDb(db: UserDatabase): void {
  try {
    window.localStorage.setItem(LOCAL_DB_KEY, JSON.stringify(db));
  } catch {
    // ignore storage quota errors
  }
}

export interface TrackerContextValue {
  mode: 'firebase' | 'local';
  user: User | null;
  authLoading: boolean;
  connected: boolean;
  pendingQueueCount: number;
  db: UserDatabase;
  effectivePlan: PlanSeed | null;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  importPlanSeed: (jsonText: string) => Promise<void>;
  restoreBackup: (jsonText: string) => Promise<void>;
  updateDailyTask: (dateKey: string, completion: DailyTaskCompletion) => Promise<void>;
  saveRecording: (
    dateKey: string,
    recording: { done: boolean; wpm?: number; oneFix?: string }
  ) => Promise<void>;
  toggleGithubCommit: (dateKey: string, done: boolean) => Promise<void>;
  logProblemSession: (params: {
    slug: string;
    problemName: string;
    url?: string;
    status: ProblemStatus;
    durationSeconds: number;
    startedAt?: number;
    notes?: string;
    mistakeNote?: string;
    mode?: 'live' | 'manual';
  }) => Promise<void>;
  startProblemTimer: (params: {
    slug: string;
    problemName: string;
    url?: string;
  }) => Promise<void>;
  toggleTimerPause: () => Promise<void>;
  stopAndSaveTimer: (status: ProblemStatus, notes?: string, mistakeNote?: string) => Promise<void>;
  discardTimer: () => Promise<void>;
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
  const [db, setDb] = useState<UserDatabase>(() =>
    clients ? createEmptyDatabase() : loadLocalDb()
  );
  const [pendingQueueCount, setPendingQueueCount] = useState<number>(0);

  const uid = user?.uid || 'local';

  const flushQueue = useCallback(async () => {
    if (!clients || !user) return;
    const queue = loadOfflineQueue(user.uid);
    setPendingQueueCount(queue.length);
    if (queue.length === 0) return;

    for (const item of queue) {
      try {
        const targetRef = ref(clients.db, `users/${user.uid}/${item.path}`);
        if (item.op === 'set' || item.op === 'push_idempotent') {
          await set(targetRef, item.payload);
        } else if (item.op === 'update') {
          await update(targetRef, item.payload as Record<string, unknown>);
        }
        removeOfflineMutation(user.uid, item.clientMutationId);
      } catch {
        // stop flushing if still offline
        break;
      }
    }
    setPendingQueueCount(loadOfflineQueue(user.uid).length);
  }, [clients, user]);

  // Firebase Auth & Realtime Database subscriptions
  useEffect(() => {
    if (!clients) {
      setAuthLoading(false);
      return;
    }
    const unsubAuth = onAuthStateChanged(clients.auth, (u) => {
      setUser(u);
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

  useEffect(() => {
    if (!clients || !user) return;
    const userRef = ref(clients.db, `users/${user.uid}`);
    const unsub = onValue(userRef, (snap) => {
      const val = snap.val() as Partial<UserDatabase> | null;
      const base = createEmptyDatabase();
      if (!val) {
        setDb(base);
        return;
      }
      setDb({
        ...base,
        ...val,
        settings: { ...base.settings, ...(val.settings || {}) },
        plan: { ...base.plan, ...(val.plan || {}) },
        logs: { ...base.logs, ...(val.logs || {}) },
      });
    });
    void flushQueue();
    return () => unsub();
  }, [clients, user, flushQueue]);

  useEffect(() => {
    const onOnline = () => void flushQueue();
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [flushQueue]);

  // Persist local mode changes
  const commitLocal = useCallback((updater: (prev: UserDatabase) => UserDatabase) => {
    setDb((prev) => {
      const next = updater(prev);
      saveLocalDb(next);
      return next;
    });
  }, []);

  const writePath = useCallback(
    async (
      path: string,
      payload: unknown,
      op: 'set' | 'update' | 'push_idempotent' = 'set',
      mutationId?: string
    ) => {
      if (!clients || !user) return;
      const clientMutationId = mutationId || makeId('mut');
      try {
        const targetRef = ref(clients.db, `users/${user.uid}/${path}`);
        if (op === 'update') {
          await update(targetRef, payload as Record<string, unknown>);
        } else {
          await set(targetRef, payload);
        }
      } catch {
        const q = enqueueOfflineMutation(user.uid, {
          clientMutationId,
          path,
          op,
          payload,
          createdAt: Date.now(),
        });
        setPendingQueueCount(q.length);
      }
    },
    [clients, user]
  );

  const signInWithGoogle = useCallback(async () => {
    if (!clients) return;
    try {
      await signInWithPopup(clients.auth, clients.provider);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment'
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
  }, [clients]);

  const importPlanSeed = useCallback(
    async (jsonText: string) => {
      const parsed = validatePlanSeed(JSON.parse(jsonText));
      const updatedCurriculum = buildMissingPlacementPlanAdditions(db.curriculum, parsed);

      if (mode === 'local') {
        commitLocal((prev) => ({
          ...prev,
          schemaVersion: CURRENT_SCHEMA_VERSION,
          plan: { ...prev.plan, base: parsed },
          curriculum: updatedCurriculum || prev.curriculum,
        }));
      } else {
        await writePath('schemaVersion', CURRENT_SCHEMA_VERSION);
        await writePath('plan/base', parsed);
        if (updatedCurriculum) {
          await writePath('curriculum', updatedCurriculum);
        }
      }
    },
    [mode, db.curriculum, commitLocal, writePath]
  );

  const restoreBackup = useCallback(
    async (jsonText: string) => {
      const parsed = validateBackupJson(JSON.parse(jsonText));
      const base = createEmptyDatabase();
      const merged: UserDatabase = {
        ...base,
        ...parsed,
        schemaVersion: CURRENT_SCHEMA_VERSION,
        settings: { ...base.settings, ...(parsed.settings || {}) },
        plan: { ...base.plan, ...(parsed.plan || {}) },
        logs: { ...base.logs, ...(parsed.logs || {}) },
      };
      if (mode === 'local') {
        saveLocalDb(merged);
        setDb(merged);
      } else if (clients && user) {
        await set(ref(clients.db, `users/${user.uid}`), merged);
      }
    },
    [mode, clients, user]
  );

  const updateDailyTask = useCallback(
    async (dateKey: string, completion: DailyTaskCompletion) => {
      if (mode === 'local') {
        commitLocal((prev) => {
          const cur: DailyLog = prev.daily[dateKey] || {
            date: dateKey,
            tasks: {},
            minutesByArea: {},
          };
          return {
            ...prev,
            daily: {
              ...prev.daily,
              [dateKey]: {
                ...cur,
                tasks: { ...cur.tasks, [completion.taskId]: completion },
              },
            },
          };
        });
      } else {
        await writePath(`daily/${dateKey}/date`, dateKey);
        await writePath(`daily/${dateKey}/tasks/${completion.taskId}`, completion);
      }
    },
    [mode, commitLocal, writePath]
  );

  const saveRecording = useCallback(
    async (
      dateKey: string,
      recording: { done: boolean; wpm?: number; oneFix?: string }
    ) => {
      if (mode === 'local') {
        commitLocal((prev) => {
          const cur: DailyLog = prev.daily[dateKey] || {
            date: dateKey,
            tasks: {},
            minutesByArea: {},
          };
          return {
            ...prev,
            daily: {
              ...prev.daily,
              [dateKey]: { ...cur, recording },
            },
          };
        });
      } else {
        await writePath(`daily/${dateKey}/date`, dateKey);
        await writePath(`daily/${dateKey}/recording`, recording);
      }
    },
    [mode, commitLocal, writePath]
  );

  const toggleGithubCommit = useCallback(
    async (dateKey: string, done: boolean) => {
      if (mode === 'local') {
        commitLocal((prev) => {
          const cur: DailyLog = prev.daily[dateKey] || {
            date: dateKey,
            tasks: {},
            minutesByArea: {},
          };
          return {
            ...prev,
            daily: {
              ...prev.daily,
              [dateKey]: { ...cur, githubCommit: done },
            },
          };
        });
      } else {
        await writePath(`daily/${dateKey}/date`, dateKey);
        await writePath(`daily/${dateKey}/githubCommit`, done);
      }
    },
    [mode, commitLocal, writePath]
  );

  const ensureProblemInCurriculum = useCallback(
    async (slug: string, problemName: string, url?: string) => {
      const normalized = extractSlug(slug || url || problemName);
      const index = indexCurriculumBySlug(db.curriculum);
      const found = index.get(normalized);
      if (found) return found;

      const pid = `pp_${normalized.replace(/[^a-z0-9_-]/g, '_')}`;
      const now = Date.now();
      const newProblem = {
        name: problemName,
        difficulty: 'Medium',
        link: url || `https://leetcode.com/problems/${normalized}/`,
        tags: ['placement-plan'],
        notes: '',
        order: Object.keys(
          db.curriculum[PLACEMENT_PLAN_TOPIC_ID]?.subtopics?.[PLACEMENT_PLAN_SUBTOPIC_ID]
            ?.problems || {}
        ).length + 1,
        source: 'placement-plan',
        latestStatus: 'Not Touched',
        createdAt: now,
        updatedAt: now,
      };

      if (mode === 'local') {
        commitLocal((prev) => {
          const topic = prev.curriculum[PLACEMENT_PLAN_TOPIC_ID] || {
            name: 'Placement Plan',
            order: Object.keys(prev.curriculum).length + 1,
            source: 'placement-plan',
            subtopics: {},
          };
          const sub = topic.subtopics?.[PLACEMENT_PLAN_SUBTOPIC_ID] || {
            name: 'Plan Additions',
            order: 1,
            source: 'placement-plan',
            problems: {},
          };
          return {
            ...prev,
            curriculum: {
              ...prev.curriculum,
              [PLACEMENT_PLAN_TOPIC_ID]: {
                ...topic,
                subtopics: {
                  ...topic.subtopics,
                  [PLACEMENT_PLAN_SUBTOPIC_ID]: {
                    ...sub,
                    problems: {
                      ...(sub.problems || {}),
                      [pid]: newProblem,
                    },
                  },
                },
              },
            },
          };
        });
      } else {
        if (!db.curriculum[PLACEMENT_PLAN_TOPIC_ID]) {
          await writePath(`curriculum/${PLACEMENT_PLAN_TOPIC_ID}`, {
            name: 'Placement Plan',
            order: Object.keys(db.curriculum).length + 1,
            source: 'placement-plan',
            subtopics: {
              [PLACEMENT_PLAN_SUBTOPIC_ID]: {
                name: 'Plan Additions',
                order: 1,
                source: 'placement-plan',
                problems: { [pid]: newProblem },
              },
            },
          });
        } else {
          await writePath(
            `curriculum/${PLACEMENT_PLAN_TOPIC_ID}/subtopics/${PLACEMENT_PLAN_SUBTOPIC_ID}/problems/${pid}`,
            newProblem
          );
        }
      }

      return {
        topicId: PLACEMENT_PLAN_TOPIC_ID,
        topicName: 'Placement Plan',
        subtopicId: PLACEMENT_PLAN_SUBTOPIC_ID,
        subtopicName: 'Plan Additions',
        problemId: pid,
        problem: newProblem,
        slug: normalized,
      };
    },
    [db.curriculum, mode, commitLocal, writePath]
  );

  const logProblemSession = useCallback<TrackerContextValue['logProblemSession']>(
    async (params) => {
      const target = await ensureProblemInCurriculum(
        params.slug,
        params.problemName,
        params.url
      );
      const now = Date.now();
      const sessionId = makeId('sess');
      const session: SessionRecord = {
        type: 'problem',
        mode: params.mode || 'manual',
        problemId: target.problemId,
        topicId: target.topicId,
        subtopicId: target.subtopicId,
        topicName: target.topicName,
        subtopicName: target.subtopicName,
        problemName: target.problem.name,
        status: params.status,
        startedAt: params.startedAt ?? now,
        durationSeconds: Math.max(60, params.durationSeconds),
        notes: params.notes || '',
        mistakeNote: params.mistakeNote || '',
        clientMutationId: sessionId,
        createdAt: now,
        updatedAt: now,
      };

      if (mode === 'local') {
        commitLocal((prev) => {
          const curTopic = prev.curriculum[target.topicId];
          const curSub = curTopic?.subtopics?.[target.subtopicId];
          const curProb = curSub?.problems?.[target.problemId];
          const nextCurr =
            curTopic && curSub && curProb
              ? {
                  ...prev.curriculum,
                  [target.topicId]: {
                    ...curTopic,
                    subtopics: {
                      ...curTopic.subtopics,
                      [target.subtopicId]: {
                        ...curSub,
                        problems: {
                          ...curSub.problems,
                          [target.problemId]: { ...curProb, latestStatus: params.status },
                        },
                      },
                    },
                  },
                }
              : prev.curriculum;
          return {
            ...prev,
            curriculum: nextCurr,
            sessions: { ...prev.sessions, [sessionId]: session },
          };
        });
      } else {
        await writePath(`sessions/${sessionId}`, session, 'push_idempotent', sessionId);
        await writePath(
          `curriculum/${target.topicId}/subtopics/${target.subtopicId}/problems/${target.problemId}/latestStatus`,
          params.status
        );
      }
    },
    [ensureProblemInCurriculum, mode, commitLocal, writePath]
  );

  const startProblemTimer = useCallback<TrackerContextValue['startProblemTimer']>(
    async (params) => {
      const target = await ensureProblemInCurriculum(
        params.slug,
        params.problemName,
        params.url
      );
      const now = Date.now();
      const timer: ActiveTimer = {
        sessionDraftId: makeId('draft'),
        type: 'problem',
        topicId: target.topicId,
        subtopicId: target.subtopicId,
        problemId: target.problemId,
        topicName: target.topicName,
        subtopicName: target.subtopicName,
        problemName: target.problem.name,
        status: 'Attempted',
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
        await writePath('activeTimer', timer);
      }
    },
    [ensureProblemInCurriculum, mode, commitLocal, writePath]
  );

  const toggleTimerPause = useCallback(async () => {
    const t = db.activeTimer;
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
      await writePath('activeTimer', next);
    }
  }, [db.activeTimer, mode, commitLocal, writePath]);

  const stopAndSaveTimer = useCallback(
    async (status: ProblemStatus, notes = '', mistakeNote = '') => {
      const t = db.activeTimer;
      if (!t) return;
      const now = Date.now();
      const elapsed =
        t.elapsedBeforeRun +
        (!t.isPaused && t.runningSince ? Math.floor((now - t.runningSince) / 1000) : 0);

      await logProblemSession({
        slug: extractSlug(t.problemName || ''),
        problemName: t.problemName || 'DSA Problem',
        status,
        durationSeconds: Math.max(60, elapsed),
        startedAt: t.startedAt,
        notes,
        mistakeNote,
        mode: 'live',
      });

      if (mode === 'local') {
        commitLocal((prev) => ({ ...prev, activeTimer: null }));
      } else if (clients && user) {
        await remove(ref(clients.db, `users/${user.uid}/activeTimer`));
      }
    },
    [db.activeTimer, logProblemSession, mode, commitLocal, clients, user]
  );

  const discardTimer = useCallback(async () => {
    if (mode === 'local') {
      commitLocal((prev) => ({ ...prev, activeTimer: null }));
    } else if (clients && user) {
      await remove(ref(clients.db, `users/${user.uid}/activeTimer`));
    }
  }, [mode, commitLocal, clients, user]);

  const addPlanChange = useCallback(
    async (change: Omit<PlanChange, 'id' | 'createdAt'>) => {
      const id = makeId('chg');
      const full: PlanChange = { ...change, id, createdAt: Date.now() };
      if (mode === 'local') {
        commitLocal((prev) => ({
          ...prev,
          plan: {
            ...prev.plan,
            changes: { ...prev.plan.changes, [id]: full },
          },
        }));
      } else {
        await writePath(`plan/changes/${id}`, full);
      }
    },
    [mode, commitLocal, writePath]
  );

  const upsertLog = useCallback<TrackerContextValue['upsertLog']>(
    async (bucket, id, item) => {
      if (mode === 'local') {
        commitLocal((prev) => ({
          ...prev,
          logs: {
            ...prev.logs,
            [bucket]: {
              ...(prev.logs[bucket] || {}),
              [id]: item,
            },
          },
        }));
      } else {
        await writePath(`logs/${bucket}/${id}`, item);
      }
    },
    [mode, commitLocal, writePath]
  );

  const deleteLog = useCallback<TrackerContextValue['deleteLog']>(
    async (bucket, id) => {
      if (mode === 'local') {
        commitLocal((prev) => {
          const copy = { ...(prev.logs[bucket] || {}) } as Record<string, unknown>;
          delete copy[id];
          return {
            ...prev,
            logs: { ...prev.logs, [bucket]: copy },
          };
        });
      } else if (clients && user) {
        await remove(ref(clients.db, `users/${user.uid}/logs/${bucket}/${id}`));
      }
    },
    [mode, commitLocal, clients, user]
  );

  const updateSettings = useCallback(
    async (partial: Partial<UserSettings>) => {
      if (mode === 'local') {
        commitLocal((prev) => ({
          ...prev,
          settings: { ...prev.settings, ...partial },
        }));
      } else {
        await writePath('settings', partial, 'update');
      }
    },
    [mode, commitLocal, writePath]
  );

  const effectivePlan = useMemo(() => {
    if (!db.plan.base) return null;
    return applyPlanChanges(db.plan.base, db.plan.changes);
  }, [db.plan.base, db.plan.changes]);

  const value: TrackerContextValue = {
    mode,
    user,
    authLoading,
    connected,
    pendingQueueCount,
    db,
    effectivePlan,
    signInWithGoogle,
    signOutUser,
    importPlanSeed,
    restoreBackup,
    updateDailyTask,
    saveRecording,
    toggleGithubCommit,
    logProblemSession,
    startProblemTimer,
    toggleTimerPause,
    stopAndSaveTimer,
    discardTimer,
    addPlanChange,
    upsertLog,
    deleteLog,
    updateSettings,
  };

  void uid;
  return <TrackerContext.Provider value={value}>{children}</TrackerContext.Provider>;
}

export function useTracker(): TrackerContextValue {
  const ctx = useContext(TrackerContext);
  if (!ctx) {
    throw new Error('useTracker must be used within TrackerProvider');
  }
  return ctx;
}
