import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User
} from 'firebase/auth';
import { endBefore, get, goOnline, limitToLast, orderByChild, query, ref, serverTimestamp, update } from 'firebase/database';
import { getFirebaseServices, USE_EMULATOR } from './firebase';
import {
  createDefaultProfile,
  DEFAULT_ESTIMATES,
  type ApplicationRecord,
  type AttemptRecord,
  type CustomItem,
  type DaySummary,
  type EventRecord,
  type MetaRecord,
  type PlanItemEdit,
  type Profile,
  type ProgressRecord,
  type ProgressStatus,
  type SaveStatus,
  type TaskArea,
  type TaskRecord,
  type TimerState,
  type UserData
} from '../domain/types';
import { recomputeProgressFromAttempts } from '../domain/dsa';
import {
  getWeekInfo,
  isSolvedStatus,
  listDatesInRange,
  todayIst as realTodayIst,
  type PlannedCandidate
} from '../domain/calculations';

const QUEUE_PREFIX = 'tracker_v2_offline_queue_';

interface QueuedMutation {
  id: string;
  eventId: string;
  source: string;
  path: string;
  oldValue: unknown;
  newValue: unknown;
  updates: Record<string, unknown>;
  createdAt: number;
}

/**
 * Firebase drops empty objects/lists. Normalize every open-load read safely.
 */
export function normalizeUserData(
  raw: Record<string, unknown> | null | undefined,
  googleName = ''
): UserData {
  const obj = raw ?? {};
  const rawProfile = (obj.profile ?? {}) as Partial<Profile>;
  const defaults = createDefaultProfile(googleName);
  const profile: Profile = {
    name: typeof rawProfile.name === 'string' && rawProfile.name.trim() ? rawProfile.name : googleName,
    passingYear: typeof rawProfile.passingYear === 'number' ? rawProfile.passingYear : defaults.passingYear,
    theme: rawProfile.theme === 'dark' ? 'dark' : 'light',
    weekdayMinutes: typeof rawProfile.weekdayMinutes === 'number' ? rawProfile.weekdayMinutes : defaults.weekdayMinutes,
    weekendMinutes: typeof rawProfile.weekendMinutes === 'number' ? rawProfile.weekendMinutes : defaults.weekendMinutes,
    juneAugWeekdayMinutes:
      typeof rawProfile.juneAugWeekdayMinutes === 'number'
        ? rawProfile.juneAugWeekdayMinutes
        : defaults.juneAugWeekdayMinutes,
    juneAugWeekendMinutes:
      typeof rawProfile.juneAugWeekendMinutes === 'number'
        ? rawProfile.juneAugWeekendMinutes
        : defaults.juneAugWeekendMinutes,
    estimates: {
      ...DEFAULT_ESTIMATES,
      ...(rawProfile.estimates ?? {})
    },
    updatedAt: typeof rawProfile.updatedAt === 'number' ? rawProfile.updatedAt : 0
  };

  return {
    profile,
    edits: (obj.edits as Record<string, PlanItemEdit>) ?? {},
    custom: (obj.custom as Record<string, CustomItem>) ?? {},
    tasks: (obj.tasks as Record<string, Record<string, TaskRecord>>) ?? {},
    progress: (obj.progress as Record<string, ProgressRecord>) ?? {},
    days: (obj.days as Record<string, DaySummary>) ?? {},
    applications: (obj.applications as Record<string, ApplicationRecord>) ?? {},
    timer: (obj.timer as TimerState) ?? null,
    meta: (obj.meta as MetaRecord) ?? {}
  };
}

/** Measure JSON byte size of the exact data downloaded on initial open. */
export function measureOpenPayloadBytes(data: UserData, weekDates: string[]): number {
  const weekTasks: Record<string, Record<string, TaskRecord>> = {};
  for (const d of weekDates) {
    if (data.tasks[d]) weekTasks[d] = data.tasks[d]!;
  }
  const openSlice = {
    profile: data.profile,
    edits: data.edits,
    custom: data.custom,
    progress: data.progress,
    days: data.days,
    tasks: weekTasks,
    timer: data.timer,
    meta: data.meta
  };
  return new TextEncoder().encode(JSON.stringify(openSlice)).length;
}

function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function stripUndefined<T>(val: T): T {
  if (val === undefined) return null as unknown as T;
  if (val === null || typeof val !== 'object') return val;
  if (Array.isArray(val)) return val.map(stripUndefined) as unknown as T;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
    if (v !== undefined) out[k] = stripUndefined(v);
  }
  return out as T;
}

function readOfflineQueue(uid: string): QueuedMutation[] {
  try {
    const raw = window.localStorage.getItem(`${QUEUE_PREFIX}${uid}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as QueuedMutation[]) : [];
  } catch {
    return [];
  }
}

function writeOfflineQueue(uid: string, queue: QueuedMutation[]): void {
  try {
    // Store ONLY pending data mutations — NEVER events history in localStorage
    if (queue.length === 0) {
      window.localStorage.removeItem(`${QUEUE_PREFIX}${uid}`);
    } else {
      window.localStorage.setItem(`${QUEUE_PREFIX}${uid}`, JSON.stringify(queue));
    }
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export interface LogSheetPrefill {
  sourceId?: string;
  taskId?: string;
  date?: string;
  title?: string;
  area?: TaskArea;
  minutes?: number;
  status?: ProgressStatus;
  fromTimer?: boolean;
}

export interface StoreContextValue {
  user: User | null;
  authLoading: boolean;
  dataLoading: boolean;
  loadError: string | null;
  data: UserData;
  saveStatus: SaveStatus;
  saveError: string | null;
  today: string;
  isEmulator: boolean;
  isPreview: boolean;
  logSheet: LogSheetPrefill | null;
  searchOpen: boolean;
  openLogSheet: (prefill?: LogSheetPrefill) => void;
  closeLogSheet: () => void;
  setSearchOpen: (open: boolean) => void;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  reload: () => Promise<void>;
  updateProfile: (patch: Partial<Profile>) => Promise<void>;
  addTask: (date: string, task: { sourceId?: string; title: string; area: TaskArea; minutes: number; origin: 'auto' | 'manual'; url?: string }) => Promise<string>;
  applyDayPlan: (date: string, items: PlannedCandidate[]) => Promise<void>;
  toggleTaskDone: (date: string, task: TaskRecord) => Promise<void>;
  skipTask: (date: string, task: TaskRecord, reason: string) => Promise<void>;
  moveTaskToDate: (fromDate: string, toDate: string, task: TaskRecord) => Promise<void>;
  editTask: (date: string, taskId: string, patch: Partial<TaskRecord>) => Promise<void>;
  removeTask: (date: string, taskId: string) => Promise<void>;
  logProgress: (input: {
    sourceId: string;
    taskId?: string;
    date: string;
    area: TaskArea;
    status: ProgressStatus;
    minutes: number;
    note?: string;
    mistake?: string;
    isResolve?: boolean;
  }) => Promise<void>;
  addCustomDsaProblem: (input: { title: string; topic?: string; url?: string; minutes?: number }) => Promise<string>;
  addCustomPlanItem: (input: { title: string; area: TaskArea; minutes?: number; note?: string }) => Promise<string>;
  updatePlanEdit: (itemId: string, patch: Partial<Omit<PlanItemEdit, 'updatedAt'>>) => Promise<void>;
  resetPlanEdit: (itemId: string) => Promise<void>;
  updateAttempt: (sourceId: string, attemptId: string, patch: Partial<Omit<AttemptRecord, 'id'>>) => Promise<void>;
  removeAttempt: (sourceId: string, attemptId: string) => Promise<AttemptRecord | null>;
  restoreAttempt: (sourceId: string, attempt: AttemptRecord) => Promise<void>;
  startTimer: (input: { sourceId?: string; taskId?: string; date?: string; title: string; area: TaskArea; estimateMinutes?: number }) => Promise<void>;
  pauseTimer: () => Promise<void>;
  resumeTimer: () => Promise<void>;
  discardTimer: () => Promise<void>;
  clearTimerAfterLog: () => Promise<void>;
  loadApplications: () => Promise<Record<string, ApplicationRecord>>;
  saveApplication: (app: Omit<ApplicationRecord, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) => Promise<string>;
  deleteApplication: (id: string) => Promise<void>;
  loadEventsPage: (limit?: number, beforeTime?: number) => Promise<EventRecord[]>;
  logDayMetrics: (date: string, patch: { aptitudeAccuracy?: number | null; mockScore?: number | null; fillerWpm?: number | null }) => Promise<void>;
  recordBackupAt: () => Promise<void>;
  restoreBackupJson: (rawJson: string) => Promise<void>;
  restoreToEvent: (event: EventRecord) => Promise<void>;
  unlockHistoryFor10Min: () => Promise<void>;
  saveRawJson: (section: EditableJsonSection, rawJson: string, historyUnlocked: boolean) => Promise<void>;
}

export type EditableJsonSection =
  | 'profile'
  | 'edits'
  | 'custom'
  | 'tasks'
  | 'progress'
  | 'days'
  | 'applications'
  | 'timer'
  | 'events';

function applyPathValue(root: UserData, path: string, value: unknown): UserData {
  const parts = path.split('/').filter(Boolean);
  if (parts.length === 0) return root;
  const clone = JSON.parse(JSON.stringify(root)) as Record<string, unknown>;
  let cursor = clone;
  for (let i = 0; i < parts.length - 1; i++) {
    const k = parts[i]!;
    if (!cursor[k] || typeof cursor[k] !== 'object') {
      cursor[k] = {};
    }
    cursor = cursor[k] as Record<string, unknown>;
  }
  const leaf = parts[parts.length - 1]!;
  if (value === null || value === undefined) {
    delete cursor[leaf];
  } else {
    cursor[leaf] = value;
  }
  return clone as unknown as UserData;
}

function flattenMapUpdates(
  prefix: string,
  prevMap: Record<string, unknown> | null | undefined,
  nextMap: Record<string, unknown> | null | undefined,
  out: Record<string, unknown>
): void {
  const prevKeys = Object.keys(prevMap ?? {});
  const nextKeys = Object.keys(nextMap ?? {});
  const nextSet = new Set(nextKeys);
  for (const k of prevKeys) {
    if (!nextSet.has(k)) {
      out[`${prefix}/${k}`] = null;
    }
  }
  for (const k of nextKeys) {
    out[`${prefix}/${k}`] = nextMap![k];
  }
}

function flattenTasksUpdates(
  prevTasks: Record<string, Record<string, TaskRecord>> | null | undefined,
  nextTasks: Record<string, Record<string, TaskRecord>> | null | undefined,
  out: Record<string, unknown>
): void {
  const dates = new Set([...Object.keys(prevTasks ?? {}), ...Object.keys(nextTasks ?? {})]);
  for (const d of dates) {
    flattenMapUpdates(`tasks/${d}`, prevTasks?.[d], nextTasks?.[d], out);
  }
}

const StoreContext = createContext<StoreContextValue | null>(null);

export interface StoreProviderProps {
  children: React.ReactNode;
  overrideDate?: string;
  /** Optional synthetic preview mode for visual scenario testing without touching Firebase. */
  previewData?: { userLabel: string; data: UserData; today: string; previewEvents?: EventRecord[] };
}

export const StoreProvider: React.FC<StoreProviderProps> = ({ children, overrideDate, previewData }) => {
  const services = useMemo(() => (previewData ? null : getFirebaseServices()), [previewData]);
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(!previewData);
  const [dataLoading, setDataLoading] = useState(!previewData);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [data, setData] = useState<UserData>(
    previewData ? previewData.data : normalizeUserData(null)
  );
  const dataRef = useRef<UserData>(data);
  const flushingRef = useRef(false);
  const mutationChainRef = useRef<Promise<unknown>>(Promise.resolve());
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [logSheet, setLogSheet] = useState<LogSheetPrefill | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);

  const today = useMemo(() => {
    if (previewData) return previewData.today;
    if (overrideDate && /^\d{4}-\d{2}-\d{2}$/.test(overrideDate)) return overrideDate;
    if (typeof window !== 'undefined') {
      const p = new URLSearchParams(window.location.search).get('date');
      if (p && /^\d{4}-\d{2}-\d{2}$/.test(p)) return p;
    }
    return realTodayIst();
  }, [overrideDate, previewData]);

  useEffect(() => {
    dataRef.current = data;
    document.documentElement.setAttribute('data-theme', data.profile.theme);
  }, [data]);

  const loadInitialOpenSlice = useCallback(
    async (activeUser: User) => {
      if (!services) return;
      setDataLoading(true);
      setLoadError(null);
      try {
        const uid = activeUser.uid;
        const base = `v2/users/${uid}`;
        const week = getWeekInfo(today);
        const weekDates = listDatesInRange(week.start, week.end);

        // Load ONLY profile, edits, custom, progress, days, this week's tasks, timer, meta
        // Applications and events are loaded lazily on their own screens!
        const [profileSnap, editsSnap, customSnap, progressSnap, daysSnap, timerSnap, metaSnap, ...weekTaskSnaps] =
          await Promise.all([
            get(ref(services.db, `${base}/profile`)),
            get(ref(services.db, `${base}/edits`)),
            get(ref(services.db, `${base}/custom`)),
            get(ref(services.db, `${base}/progress`)),
            get(ref(services.db, `${base}/days`)),
            get(ref(services.db, `${base}/timer`)),
            get(ref(services.db, `${base}/meta`)),
            ...weekDates.map((d) => get(ref(services.db, `${base}/tasks/${d}`)))
          ]);

        const tasks: Record<string, Record<string, TaskRecord>> = {};
        weekDates.forEach((d, idx) => {
          const val = weekTaskSnaps[idx]?.val() as Record<string, TaskRecord> | null;
          if (val) tasks[d] = val;
        });

        const normalized = normalizeUserData(
          {
            profile: profileSnap.val(),
            edits: editsSnap.val(),
            custom: customSnap.val(),
            progress: progressSnap.val(),
            days: daysSnap.val(),
            tasks,
            timer: timerSnap.val(),
            meta: metaSnap.val()
          },
          activeUser.displayName ?? ''
        );

        dataRef.current = normalized;
        setData(normalized);
        setSaveStatus('saved');
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : 'Could not load your data.');
      } finally {
        setDataLoading(false);
      }
    },
    [services, today]
  );

  // Flush offline queued mutations once when back online (guarded by flushingRef mutex)
  const flushOfflineQueue = useCallback(
    async (activeUser: User, force = false) => {
      if (!services || (!force && !navigator.onLine) || flushingRef.current) return;
      const queue = readOfflineQueue(activeUser.uid);
      if (queue.length === 0) return;

      flushingRef.current = true;
      setSaveStatus('waiting');
      goOnline(services.db);
      const remaining: QueuedMutation[] = [];
      try {
        for (const item of queue) {
          try {
            const atomic: Record<string, unknown> = {
              ...item.updates,
              [`events/${item.eventId}`]: {
                id: item.eventId,
                time: serverTimestamp(),
                path: item.path,
                source: item.source,
                oldValue: stripUndefined(item.oldValue),
                newValue: stripUndefined(item.newValue)
              }
            };
            await update(ref(services.db, `v2/users/${activeUser.uid}`), atomic);
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            // If a duplicate online/reconnect flush already wrote this eventId, treat as synced once.
            if (msg.includes('PERMISSION_DENIED') || msg.includes('permission_denied')) {
              const alreadySnap = await get(
                ref(services.db, `v2/users/${activeUser.uid}/events/${item.eventId}`)
              ).catch(() => null);
              if (alreadySnap?.exists()) {
                continue;
              }
            }
            setSaveError(msg);
            remaining.push(item);
          }
        }
        writeOfflineQueue(activeUser.uid, remaining);
        setSaveStatus(remaining.length === 0 ? 'saved' : 'failed');
      } finally {
        flushingRef.current = false;
      }
    },
    [services]
  );

  useEffect(() => {
    if (!services || !user) return;
    const onOnline = () => {
      goOnline(services.db);
      void flushOfflineQueue(user, true);
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [services, user, flushOfflineQueue]);

  useEffect(() => {
    if (!services) return;
    const unsub = onAuthStateChanged(services.auth, (nextUser) => {
      setUser(nextUser);
      setAuthLoading(false);
      if (nextUser) {
        void loadInitialOpenSlice(nextUser).then(() => flushOfflineQueue(nextUser));
      } else {
        setData(normalizeUserData(null));
        setDataLoading(false);
      }
    });
    return () => unsub();
  }, [services, loadInitialOpenSlice, flushOfflineQueue]);

  /**
   * Single atomic save function used by every screen:
   * writes data + matching event under v2/users/{uid}/ in one atomic update().
   */
  const commitAtomic = useCallback(
    async (
      path: string,
      oldValue: unknown,
      newValue: unknown,
      source: string,
      updates: Record<string, unknown>,
      optimisticNext: UserData
    ) => {
      if (previewData) {
        dataRef.current = optimisticNext;
        setData(optimisticNext);
        setSaveStatus('saved');
        return;
      }
      if (!services || !user) {
        setSaveStatus('failed');
        setSaveError('Not signed in.');
        return;
      }

      const eventId = makeId('ev');
      const cleanedUpdates: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(updates)) {
        cleanedUpdates[k] = stripUndefined(v);
      }

      // Queue offline cleanly without putting events into localStorage
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        const queued: QueuedMutation = {
          id: makeId('q'),
          eventId,
          source,
          path,
          oldValue: stripUndefined(oldValue),
          newValue: stripUndefined(newValue),
          updates: cleanedUpdates,
          createdAt: Date.now()
        };
        const nextQueue = [...readOfflineQueue(user.uid), queued];
        writeOfflineQueue(user.uid, nextQueue);
        dataRef.current = optimisticNext;
        setData(optimisticNext);
        setSaveStatus('waiting');
        setSaveError(null);
        return;
      }

      const run = mutationChainRef.current.then(async () => {
        setSaveStatus('waiting');
        setSaveError(null);

        try {
          const atomic: Record<string, unknown> = {
            ...cleanedUpdates,
            [`events/${eventId}`]: {
              id: eventId,
              time: serverTimestamp(),
              path,
              source,
              oldValue: stripUndefined(oldValue),
              newValue: stripUndefined(newValue)
            }
          };
          await update(ref(services.db, `v2/users/${user.uid}`), atomic);
          dataRef.current = optimisticNext;
          setData(optimisticNext);
          setSaveStatus('saved');
        } catch (err) {
          // Failed save NEVER looks saved!
          setSaveStatus('failed');
          setSaveError(err instanceof Error ? err.message : 'Save failed.');
          throw err;
        }
      });
      mutationChainRef.current = run.catch(() => {});
      await run;
    },
    [previewData, services, user]
  );

  const updateProfile = useCallback(
    async (patch: Partial<Profile>) => {
      const prev = dataRef.current;
      const nextProfile: Profile = { ...prev.profile, ...patch, updatedAt: Date.now() };
      await commitAtomic(
        'profile',
        prev.profile,
        nextProfile,
        'profile',
        { profile: nextProfile },
        { ...prev, profile: nextProfile }
      );
    },
    [commitAtomic]
  );

  const addTask = useCallback(
    async (
      date: string,
      input: { sourceId?: string; title: string; area: TaskArea; minutes: number; origin: 'auto' | 'manual'; url?: string }
    ) => {
      const prev = dataRef.current;
      const dayTasks = prev.tasks[date] ?? {};
      const maxOrder = Object.values(dayTasks).reduce((m, t) => Math.max(m, t.order), -1);
      const id = makeId('t');
      const task: TaskRecord = {
        id,
        ...(input.sourceId ? { sourceId: input.sourceId } : {}),
        title: input.title.trim(),
        area: input.area,
        minutes: Math.max(1, Math.round(input.minutes)),
        order: maxOrder + 1,
        state: 'todo',
        origin: input.origin,
        ...(input.url ? { url: input.url } : {}),
        createdAt: Date.now()
      };
      const nextTasks = { ...prev.tasks, [date]: { ...dayTasks, [id]: task } };
      await commitAtomic(
        `tasks/${date}/${id}`,
        null,
        task,
        'today.addTask',
        { [`tasks/${date}/${id}`]: task },
        { ...prev, tasks: nextTasks }
      );
      return id;
    },
    [commitAtomic]
  );

  const applyDayPlan = useCallback(
    async (date: string, items: PlannedCandidate[]) => {
      const prev = dataRef.current;
      const existing = prev.tasks[date] ?? {};
      const updates: Record<string, unknown> = {};
      const nextDay: Record<string, TaskRecord> = {};

      // Keep ALL manual tasks and ALL touched (done/skipped) auto tasks; replace only untouched auto tasks!
      for (const [id, t] of Object.entries(existing)) {
        if (t.origin === 'manual' || t.state !== 'todo') {
          nextDay[id] = t;
        } else {
          updates[`tasks/${date}/${id}`] = null;
        }
      }

      let nextOrder = Object.values(nextDay).reduce((m, t) => Math.max(m, t.order), -1) + 1;
      for (const c of items) {
        const id = makeId('t');
        const rec: TaskRecord = {
          id,
          ...(c.sourceId ? { sourceId: c.sourceId } : {}),
          title: c.title,
          area: c.area,
          minutes: c.minutes,
          order: nextOrder++,
          state: 'todo',
          origin: 'auto',
          ...(c.url ? { url: c.url } : {}),
          createdAt: Date.now()
        };
        nextDay[id] = rec;
        updates[`tasks/${date}/${id}`] = rec;
      }

      await commitAtomic(
        `tasks/${date}`,
        existing,
        nextDay,
        'today.planMyDay',
        updates,
        { ...prev, tasks: { ...prev.tasks, [date]: nextDay } }
      );
    },
    [commitAtomic]
  );

  const toggleTaskDone = useCallback(
    async (date: string, task: TaskRecord) => {
      const prev = dataRef.current;
      const nextState: 'todo' | 'done' = task.state === 'done' ? 'todo' : 'done';
      const nextTask: TaskRecord = { ...task, state: nextState };
      const curDay = prev.days[date] ?? { minutes: 0, completedCount: 0 };
      const deltaCount = nextState === 'done' ? 1 : -1;
      const deltaMin = nextState === 'done' ? task.minutes : -task.minutes;
      const nextDaySummary: DaySummary = {
        minutes: Math.max(0, curDay.minutes + deltaMin),
        completedCount: Math.max(0, curDay.completedCount + deltaCount)
      };

      const updates: Record<string, unknown> = {
        [`tasks/${date}/${task.id}`]: nextTask,
        [`days/${date}`]: nextDaySummary
      };

      const nextProgress = { ...prev.progress };
      if (task.sourceId && (task.area === 'dsa' || task.area === 'resolve')) {
        const existingP = prev.progress[task.sourceId];
        if (nextState === 'done') {
          const isNewSolve = task.area === 'dsa' && !isSolvedStatus(existingP?.status);
          const nextP: ProgressRecord = {
            status: existingP?.status === 'solved' ? 'solved' : task.area === 'dsa' ? 'solved' : existingP?.status ?? 'solved',
            firstSolvedDate: existingP?.firstSolvedDate ?? (isNewSolve ? date : undefined),
            lastDate: date,
            attempts: (existingP?.attempts ?? 0) + 1,
            minutes: (existingP?.minutes ?? 0) + task.minutes,
            ...(existingP?.note ? { note: existingP.note } : {}),
            ...(existingP?.mistake ? { mistake: existingP.mistake } : {}),
            reSolveDates:
              task.area === 'resolve' && existingP?.firstSolvedDate && date > existingP.firstSolvedDate
                ? [...new Set([...(existingP.reSolveDates ?? []), date])]
                : existingP?.reSolveDates,
            updatedAt: Date.now()
          };
          nextProgress[task.sourceId] = nextP;
          updates[`progress/${task.sourceId}`] = nextP;
        } else if (existingP) {
          // Symmetric undo: revert progress entry cleanly when toggling done -> todo
          const nextAttempts = Math.max(0, existingP.attempts - 1);
          const nextMinutes = Math.max(0, existingP.minutes - task.minutes);
          const nextResolves = (existingP.reSolveDates ?? []).filter((d) => !(task.area === 'resolve' && d === date));
          if (nextAttempts === 0 && nextResolves.length === 0 && !existingP.note && !existingP.mistake) {
            delete nextProgress[task.sourceId];
            updates[`progress/${task.sourceId}`] = null;
          } else {
            const reverted: ProgressRecord = {
              ...existingP,
              status:
                task.area === 'dsa' && existingP.firstSolvedDate === date && nextAttempts === 0
                  ? 'unseen'
                  : existingP.status,
              attempts: nextAttempts,
              minutes: nextMinutes,
              ...(nextResolves.length > 0 ? { reSolveDates: nextResolves } : {}),
              ...(task.area === 'dsa' && existingP.firstSolvedDate === date && nextAttempts === 0
                ? { firstSolvedDate: undefined }
                : {}),
              updatedAt: Date.now()
            };
            if (task.area === 'dsa' && existingP.firstSolvedDate === date && nextAttempts === 0) {
              delete reverted.firstSolvedDate;
            }
            if (nextResolves.length === 0) {
              delete reverted.reSolveDates;
            }
            nextProgress[task.sourceId] = reverted;
            updates[`progress/${task.sourceId}`] = reverted;
          }
        }
      }

      await commitAtomic(
        `tasks/${date}/${task.id}`,
        task,
        nextTask,
        nextState === 'done' ? 'task.done' : 'task.undo',
        updates,
        {
          ...prev,
          tasks: { ...prev.tasks, [date]: { ...(prev.tasks[date] ?? {}), [task.id]: nextTask } },
          days: { ...prev.days, [date]: nextDaySummary },
          progress: nextProgress
        }
      );
    },
    [commitAtomic]
  );

  const skipTask = useCallback(
    async (date: string, task: TaskRecord, reason: string) => {
      const prev = dataRef.current;
      const nextTask: TaskRecord = { ...task, state: 'skipped', skipReason: reason.trim() || 'Skipped' };
      await commitAtomic(
        `tasks/${date}/${task.id}`,
        task,
        nextTask,
        'task.skip',
        { [`tasks/${date}/${task.id}`]: nextTask },
        { ...prev, tasks: { ...prev.tasks, [date]: { ...(prev.tasks[date] ?? {}), [task.id]: nextTask } } }
      );
    },
    [commitAtomic]
  );

  const moveTaskToDate = useCallback(
    async (fromDate: string, toDate: string, task: TaskRecord) => {
      const prev = dataRef.current;
      const fromDay = { ...(prev.tasks[fromDate] ?? {}) };
      delete fromDay[task.id];
      const toDay = { ...(prev.tasks[toDate] ?? {}) };
      const maxOrder = Object.values(toDay).reduce((m, t) => Math.max(m, t.order), -1);
      const moved: TaskRecord = { ...task, order: maxOrder + 1 };
      toDay[task.id] = moved;

      await commitAtomic(
        `tasks/${fromDate}/${task.id}`,
        task,
        { movedTo: toDate },
        'task.move',
        {
          [`tasks/${fromDate}/${task.id}`]: null,
          [`tasks/${toDate}/${task.id}`]: moved
        },
        { ...prev, tasks: { ...prev.tasks, [fromDate]: fromDay, [toDate]: toDay } }
      );
    },
    [commitAtomic]
  );

  const editTask = useCallback(
    async (date: string, taskId: string, patch: Partial<TaskRecord>) => {
      const prev = dataRef.current;
      const oldTask = prev.tasks[date]?.[taskId];
      if (!oldTask) return;
      const nextTask: TaskRecord = { ...oldTask, ...patch, id: oldTask.id };
      await commitAtomic(
        `tasks/${date}/${taskId}`,
        oldTask,
        nextTask,
        'task.edit',
        { [`tasks/${date}/${taskId}`]: nextTask },
        { ...prev, tasks: { ...prev.tasks, [date]: { ...(prev.tasks[date] ?? {}), [taskId]: nextTask } } }
      );
    },
    [commitAtomic]
  );

  const removeTask = useCallback(
    async (date: string, taskId: string) => {
      const prev = dataRef.current;
      const oldTask = prev.tasks[date]?.[taskId];
      if (!oldTask) return;
      const dayCopy = { ...(prev.tasks[date] ?? {}) };
      delete dayCopy[taskId];
      await commitAtomic(
        `tasks/${date}/${taskId}`,
        oldTask,
        null,
        'task.remove',
        { [`tasks/${date}/${taskId}`]: null },
        { ...prev, tasks: { ...prev.tasks, [date]: dayCopy } }
      );
    },
    [commitAtomic]
  );

  const logProgress = useCallback(
    async (input: {
      sourceId: string;
      taskId?: string;
      date: string;
      area: TaskArea;
      status: ProgressStatus;
      minutes: number;
      note?: string;
      mistake?: string;
      isResolve?: boolean;
    }) => {
      const prev = dataRef.current;
      const existing = prev.progress[input.sourceId];
      const alreadySolved = isSolvedStatus(existing?.status);
      const nowSolved = isSolvedStatus(input.status);
      const firstSolvedDate = existing?.firstSolvedDate ?? (nowSolved ? input.date : undefined);
      const reSolveDates =
        nowSolved && alreadySolved && firstSolvedDate && input.date > firstSolvedDate
          ? [...new Set([...(existing?.reSolveDates ?? []), input.date])]
          : existing?.reSolveDates;

      const mins = Math.max(0, Math.round(input.minutes));
      const newAttempt: AttemptRecord = {
        id: makeId('att'),
        date: input.date,
        status: input.status,
        minutes: mins,
        ...(input.note ? { note: input.note } : {}),
        ...(input.mistake ? { mistake: input.mistake } : {}),
        ...(input.isResolve || (alreadySolved && firstSolvedDate && input.date > firstSolvedDate)
          ? { isResolve: true }
          : {})
      };
      const nextAttemptLog = [...(existing?.attemptLog ?? []), newAttempt];

      const nextProg: ProgressRecord = {
        status: input.status,
        ...(firstSolvedDate ? { firstSolvedDate } : {}),
        lastDate: input.date,
        attempts: Math.max((existing?.attempts ?? 0) + 1, nextAttemptLog.length),
        minutes: (existing?.minutes ?? 0) + mins,
        ...(input.note !== undefined ? { note: input.note } : existing?.note ? { note: existing.note } : {}),
        ...(input.mistake !== undefined ? { mistake: input.mistake } : existing?.mistake ? { mistake: existing.mistake } : {}),
        ...(reSolveDates?.length ? { reSolveDates } : {}),
        attemptLog: nextAttemptLog,
        updatedAt: Date.now()
      };

      const curDay = prev.days[input.date] ?? { minutes: 0, completedCount: 0 };
      const nextDay: DaySummary = {
        minutes: curDay.minutes + mins,
        completedCount: curDay.completedCount + (nowSolved || input.status === 'done' ? 1 : 0)
      };

      const updates: Record<string, unknown> = {
        [`progress/${input.sourceId}`]: nextProg,
        [`days/${input.date}`]: nextDay
      };
      const nextTasks = { ...prev.tasks };
      if (input.taskId && prev.tasks[input.date]?.[input.taskId]) {
        const t = prev.tasks[input.date]![input.taskId]!;
        const nt: TaskRecord = { ...t, state: nowSolved || input.status === 'done' ? 'done' : t.state };
        nextTasks[input.date] = { ...(prev.tasks[input.date] ?? {}), [input.taskId]: nt };
        updates[`tasks/${input.date}/${input.taskId}`] = nt;
      }

      await commitAtomic(
        `progress/${input.sourceId}`,
        existing ?? null,
        nextProg,
        'log',
        updates,
        {
          ...prev,
          progress: { ...prev.progress, [input.sourceId]: nextProg },
          days: { ...prev.days, [input.date]: nextDay },
          tasks: nextTasks
        }
      );
    },
    [commitAtomic]
  );

  const addCustomDsaProblem = useCallback(
    async (input: { title: string; topic?: string; url?: string; minutes?: number }) => {
      const prev = dataRef.current;
      const id = makeId('custom-dsa');
      const item: CustomItem = {
        id,
        title: input.title.trim(),
        area: 'dsa',
        minutes: Math.max(1, Math.round(input.minutes ?? prev.profile.estimates.newProblem)),
        ...(input.url?.trim() ? { url: input.url.trim() } : {}),
        ...(input.topic?.trim() ? { note: input.topic.trim() } : {}),
        createdAt: Date.now()
      };
      await commitAtomic(
        `custom/${id}`,
        null,
        item,
        'dsa.addCustom',
        { [`custom/${id}`]: item },
        { ...prev, custom: { ...prev.custom, [id]: item } }
      );
      return id;
    },
    [commitAtomic]
  );

  const updateAttempt = useCallback(
    async (sourceId: string, attemptId: string, patch: Partial<Omit<AttemptRecord, 'id'>>) => {
      const prev = dataRef.current;
      const existing = prev.progress[sourceId];
      if (!existing) return;
      const baseLog: AttemptRecord[] =
        existing.attemptLog && existing.attemptLog.length > 0
          ? existing.attemptLog
          : [
              {
                id: `legacy-${sourceId}`,
                date: existing.lastDate ?? existing.firstSolvedDate ?? today,
                status: existing.status,
                minutes: existing.minutes,
                ...(existing.note ? { note: existing.note } : {}),
                ...(existing.mistake ? { mistake: existing.mistake } : {})
              }
            ];
      const nextLog = baseLog.map((a) => (a.id === attemptId ? { ...a, ...patch, id: a.id } : a));
      const nextProg = recomputeProgressFromAttempts(nextLog, existing.note, existing.mistake);
      if (!nextProg) return;
      await commitAtomic(
        `progress/${sourceId}`,
        existing,
        nextProg,
        'dsa.attemptEdit',
        { [`progress/${sourceId}`]: nextProg },
        { ...prev, progress: { ...prev.progress, [sourceId]: nextProg } }
      );
    },
    [commitAtomic, today]
  );

  const addCustomPlanItem = useCallback(
    async (input: { title: string; area: TaskArea; minutes?: number; note?: string }) => {
      const prev = dataRef.current;
      const id = makeId('custom-plan');
      const item: CustomItem = {
        id,
        title: input.title.trim(),
        area: input.area,
        minutes: Math.max(1, Math.round(input.minutes ?? 30)),
        ...(input.note?.trim() ? { note: input.note.trim() } : {}),
        createdAt: Date.now()
      };
      await commitAtomic(
        `custom/${id}`,
        null,
        item,
        'plan.addCustom',
        { [`custom/${id}`]: item },
        { ...prev, custom: { ...prev.custom, [id]: item } }
      );
      return id;
    },
    [commitAtomic]
  );

  const updatePlanEdit = useCallback(
    async (itemId: string, patch: Partial<Omit<PlanItemEdit, 'updatedAt'>>) => {
      const prev = dataRef.current;
      const oldEdit = prev.edits[itemId] ?? null;
      const nextEdit: PlanItemEdit = { ...(oldEdit ?? {}), ...patch, updatedAt: Date.now() };
      await commitAtomic(
        `edits/${itemId}`,
        oldEdit,
        nextEdit,
        'plan.edit',
        { [`edits/${itemId}`]: nextEdit },
        { ...prev, edits: { ...prev.edits, [itemId]: nextEdit } }
      );
    },
    [commitAtomic]
  );

  const resetPlanEdit = useCallback(
    async (itemId: string) => {
      const prev = dataRef.current;
      const oldEdit = prev.edits[itemId] ?? null;
      if (!oldEdit) return;
      const nextEdits = { ...prev.edits };
      delete nextEdits[itemId];
      await commitAtomic(
        `edits/${itemId}`,
        oldEdit,
        null,
        'plan.resetEdit',
        { [`edits/${itemId}`]: null },
        { ...prev, edits: nextEdits }
      );
    },
    [commitAtomic]
  );

  const removeAttempt = useCallback(
    async (sourceId: string, attemptId: string): Promise<AttemptRecord | null> => {
      const prev = dataRef.current;
      const existing = prev.progress[sourceId];
      if (!existing) return null;
      const baseLog: AttemptRecord[] =
        existing.attemptLog && existing.attemptLog.length > 0
          ? existing.attemptLog
          : [
              {
                id: `legacy-${sourceId}`,
                date: existing.lastDate ?? existing.firstSolvedDate ?? today,
                status: existing.status,
                minutes: existing.minutes,
                ...(existing.note ? { note: existing.note } : {}),
                ...(existing.mistake ? { mistake: existing.mistake } : {})
              }
            ];
      const removed = baseLog.find((a) => a.id === attemptId) ?? null;
      const nextLog = baseLog.filter((a) => a.id !== attemptId);
      const nextProg = recomputeProgressFromAttempts(nextLog);
      const nextProgressMap = { ...prev.progress };
      if (nextProg) {
        nextProgressMap[sourceId] = nextProg;
      } else {
        delete nextProgressMap[sourceId];
      }
      await commitAtomic(
        `progress/${sourceId}`,
        existing,
        nextProg,
        'dsa.attemptRemove',
        { [`progress/${sourceId}`]: nextProg },
        { ...prev, progress: nextProgressMap }
      );
      return removed;
    },
    [commitAtomic, today]
  );

  const restoreAttempt = useCallback(
    async (sourceId: string, attempt: AttemptRecord) => {
      const prev = dataRef.current;
      const existing = prev.progress[sourceId] ?? null;
      const baseLog: AttemptRecord[] = existing?.attemptLog ? [...existing.attemptLog] : [];
      if (!baseLog.some((a) => a.id === attempt.id)) {
        baseLog.push(attempt);
      }
      const nextProg = recomputeProgressFromAttempts(baseLog, existing?.note, existing?.mistake);
      if (!nextProg) return;
      await commitAtomic(
        `progress/${sourceId}`,
        existing,
        nextProg,
        'dsa.attemptRestore',
        { [`progress/${sourceId}`]: nextProg },
        { ...prev, progress: { ...prev.progress, [sourceId]: nextProg } }
      );
    },
    [commitAtomic]
  );

  const startTimer = useCallback(
    async (input: { sourceId?: string; taskId?: string; date?: string; title: string; area: TaskArea; estimateMinutes?: number }) => {
      const prev = dataRef.current;
      const nextTimer: TimerState = {
        running: true,
        paused: false,
        ...(input.sourceId ? { sourceId: input.sourceId } : {}),
        ...(input.taskId ? { taskId: input.taskId } : {}),
        date: input.date ?? today,
        title: input.title,
        area: input.area,
        ...(input.estimateMinutes ? { estimateMinutes: input.estimateMinutes } : {}),
        startedAt: Date.now(),
        accumulatedMs: 0,
        updatedAt: Date.now()
      };
      await commitAtomic('timer', prev.timer, nextTimer, 'timer.start', { timer: nextTimer }, { ...prev, timer: nextTimer });
    },
    [commitAtomic, today]
  );

  const pauseTimer = useCallback(async () => {
    const prev = dataRef.current;
    if (!prev.timer || !prev.timer.running || prev.timer.paused) return;
    const elapsed = prev.timer.accumulatedMs + (prev.timer.startedAt ? Math.max(0, Date.now() - prev.timer.startedAt) : 0);
    const nextTimer: TimerState = { ...prev.timer, paused: true, startedAt: null, accumulatedMs: elapsed, updatedAt: Date.now() };
    await commitAtomic('timer', prev.timer, nextTimer, 'timer.pause', { timer: nextTimer }, { ...prev, timer: nextTimer });
  }, [commitAtomic]);

  const resumeTimer = useCallback(async () => {
    const prev = dataRef.current;
    if (!prev.timer || !prev.timer.paused) return;
    const nextTimer: TimerState = { ...prev.timer, paused: false, startedAt: Date.now(), updatedAt: Date.now() };
    await commitAtomic('timer', prev.timer, nextTimer, 'timer.resume', { timer: nextTimer }, { ...prev, timer: nextTimer });
  }, [commitAtomic]);

  const discardTimer = useCallback(async () => {
    const prev = dataRef.current;
    await commitAtomic('timer', prev.timer, null, 'timer.discard', { timer: null }, { ...prev, timer: null });
  }, [commitAtomic]);

  const clearTimerAfterLog = useCallback(async () => {
    const prev = dataRef.current;
    await commitAtomic('timer', prev.timer, null, 'timer.stop', { timer: null }, { ...prev, timer: null });
  }, [commitAtomic]);

  const loadApplications = useCallback(async () => {
    if (!services || !user) return dataRef.current.applications;
    const snap = await get(ref(services.db, `v2/users/${user.uid}/applications`));
    const apps = (snap.val() as Record<string, ApplicationRecord>) ?? {};
    setData((prev) => ({ ...prev, applications: apps }));
    return apps;
  }, [services, user]);

  const saveApplication = useCallback(
    async (input: Omit<ApplicationRecord, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }) => {
      const prev = dataRef.current;
      const id = input.id ?? makeId('app');
      const existing = prev.applications[id] ?? null;
      const now = Date.now();
      const record: ApplicationRecord = {
        ...input,
        id,
        company: input.company.trim(),
        role: input.role.trim(),
        createdAt: existing?.createdAt ?? now,
        updatedAt: now
      };
      await commitAtomic(
        `applications/${id}`,
        existing,
        record,
        existing ? 'app.update' : 'app.create',
        { [`applications/${id}`]: record },
        { ...prev, applications: { ...prev.applications, [id]: record } }
      );
      return id;
    },
    [commitAtomic]
  );

  const deleteApplication = useCallback(
    async (id: string) => {
      const prev = dataRef.current;
      const existing = prev.applications[id];
      if (!existing) return;
      const next = { ...prev.applications };
      delete next[id];
      await commitAtomic(
        `applications/${id}`,
        existing,
        null,
        'app.delete',
        { [`applications/${id}`]: null },
        { ...prev, applications: next }
      );
    },
    [commitAtomic]
  );

  const loadEventsPage = useCallback(
    async (limit = 30, beforeTime?: number): Promise<EventRecord[]> => {
      if (previewData) {
        const list = [...(previewData.previewEvents ?? [])].sort((a, b) => b.time - a.time);
        const filtered = typeof beforeTime === 'number' ? list.filter((e) => e.time < beforeTime) : list;
        return filtered.slice(0, limit);
      }
      if (!services || !user) return [];
      const baseRef = ref(services.db, `v2/users/${user.uid}/events`);
      const q =
        typeof beforeTime === 'number'
          ? query(baseRef, orderByChild('time'), endBefore(beforeTime), limitToLast(limit))
          : query(baseRef, orderByChild('time'), limitToLast(limit));
      const snap = await get(q);
      const all = Object.values((snap.val() as Record<string, EventRecord>) ?? {});
      all.sort((a, b) => b.time - a.time);
      return all;
    },
    [previewData, services, user]
  );

  const logDayMetrics = useCallback(
    async (
      date: string,
      patch: { aptitudeAccuracy?: number | null; mockScore?: number | null; fillerWpm?: number | null }
    ) => {
      const prev = dataRef.current;
      const cur = prev.days[date] ?? { minutes: 0, completedCount: 0 };
      const next: DaySummary = { ...cur };
      if (patch.aptitudeAccuracy !== undefined) {
        if (patch.aptitudeAccuracy === null) delete next.aptitudeAccuracy;
        else next.aptitudeAccuracy = patch.aptitudeAccuracy;
      }
      if (patch.mockScore !== undefined) {
        if (patch.mockScore === null) delete next.mockScore;
        else next.mockScore = patch.mockScore;
      }
      if (patch.fillerWpm !== undefined) {
        if (patch.fillerWpm === null) delete next.fillerWpm;
        else next.fillerWpm = patch.fillerWpm;
      }
      await commitAtomic(
        `days/${date}`,
        cur,
        next,
        'progress.metrics',
        { [`days/${date}`]: next },
        { ...prev, days: { ...prev.days, [date]: next } }
      );
    },
    [commitAtomic]
  );

  const recordBackupAt = useCallback(async () => {
    const prev = dataRef.current;
    const now = Date.now();
    const nextMeta: MetaRecord = { ...prev.meta, lastBackupAt: now };
    if (previewData) {
      dataRef.current = { ...prev, meta: nextMeta };
      setData(dataRef.current);
      return;
    }
    if (!services || !user) return;
    await update(ref(services.db, `v2/users/${user.uid}/meta`), { lastBackupAt: now });
    dataRef.current = { ...prev, meta: nextMeta };
    setData(dataRef.current);
  }, [previewData, services, user]);

  const restoreBackupJson = useCallback(
    async (rawJson: string) => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(rawJson);
      } catch {
        throw new Error('Invalid JSON file.');
      }
      if (!parsed || typeof parsed !== 'object') {
        throw new Error('Backup must be a JSON object.');
      }
      const wrapper = parsed as Record<string, unknown>;
      const payload = (wrapper.data && typeof wrapper.data === 'object' ? wrapper.data : wrapper) as Record<string, unknown>;
      const googleName = user?.displayName ?? dataRef.current.profile.name ?? '';
      const normalized = normalizeUserData(payload, googleName);
      const prev = dataRef.current;
      const next: UserData = {
        ...normalized,
        meta: prev.meta
      };
      const updates: Record<string, unknown> = {
        profile: next.profile,
        timer: next.timer
      };
      flattenMapUpdates('edits', prev.edits, next.edits, updates);
      flattenMapUpdates('custom', prev.custom, next.custom, updates);
      flattenTasksUpdates(prev.tasks, next.tasks, updates);
      flattenMapUpdates('progress', prev.progress, next.progress, updates);
      flattenMapUpdates('days', prev.days, next.days, updates);
      flattenMapUpdates('applications', prev.applications, next.applications, updates);

      await commitAtomic(
        'profile',
        { restored: false },
        { restored: true, exportedAt: typeof wrapper.exportedAt === 'string' ? wrapper.exportedAt : null },
        'settings.restoreBackup',
        updates,
        next
      );
    },
    [commitAtomic, user]
  );

  const restoreToEvent = useCallback(
    async (event: EventRecord) => {
      const allowedRoots = ['profile', 'edits', 'custom', 'tasks', 'progress', 'days', 'applications', 'timer'];
      const root = event.path.split('/')[0] ?? '';
      if (!allowedRoots.includes(root)) {
        throw new Error(`Cannot restore unsupported path "${event.path}".`);
      }
      const prev = dataRef.current;
      const next = applyPathValue(prev, event.path, event.oldValue ?? null);
      const parts = event.path.split('/').filter(Boolean);
      const updates: Record<string, unknown> = {};
      if (parts.length === 2 && parts[0] === 'tasks') {
        const d = parts[1]!;
        flattenMapUpdates(`tasks/${d}`, prev.tasks[d], next.tasks[d], updates);
      } else if (parts.length === 1 && ['edits', 'custom', 'progress', 'days', 'applications'].includes(parts[0]!)) {
        const sec = parts[0]! as 'edits' | 'custom' | 'progress' | 'days' | 'applications';
        flattenMapUpdates(sec, prev[sec], next[sec], updates);
      } else if (parts.length === 1 && parts[0] === 'tasks') {
        flattenTasksUpdates(prev.tasks, next.tasks, updates);
      } else {
        updates[event.path] = event.oldValue ?? null;
      }
      // Restoring adds a NEW event so forward history is never lost.
      await commitAtomic(
        event.path,
        event.newValue ?? null,
        event.oldValue ?? null,
        `history.restore:${event.id}`,
        updates,
        next
      );
    },
    [commitAtomic]
  );

  const unlockHistoryFor10Min = useCallback(async () => {
    const prev = dataRef.current;
    if (previewData) {
      const nextMeta: MetaRecord = { ...prev.meta, historyUnlockAt: Date.now() };
      dataRef.current = { ...prev, meta: nextMeta };
      setData(dataRef.current);
      return;
    }
    if (!services || !user) throw new Error('Not signed in.');
    await update(ref(services.db, `v2/users/${user.uid}/meta`), {
      historyUnlockAt: serverTimestamp()
    });
    const nextMeta: MetaRecord = { ...prev.meta, historyUnlockAt: Date.now() };
    dataRef.current = { ...prev, meta: nextMeta };
    setData(dataRef.current);
  }, [previewData, services, user]);

  const saveRawJson = useCallback(
    async (section: EditableJsonSection, rawJson: string, historyUnlocked: boolean) => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(rawJson);
      } catch {
        throw new Error('Invalid JSON syntax.');
      }
      if (section === 'events') {
        const unlockedAt = dataRef.current.meta.historyUnlockAt ?? 0;
        const withinWindow = unlockedAt + 600_000 > Date.now();
        if (!historyUnlocked || !withinWindow) {
          throw new Error('History is locked. Type UNLOCK first to edit events.');
        }
        if (parsed !== null && typeof parsed !== 'object') {
          throw new Error('Events must be a JSON object or null.');
        }
        if (previewData) {
          previewData.previewEvents = parsed
            ? Object.values(parsed as Record<string, EventRecord>)
            : [];
          return;
        }
        if (!services || !user) throw new Error('Not signed in.');
        const evSnap = await get(ref(services.db, `v2/users/${user.uid}/events`));
        const prevEvents = (evSnap.val() as Record<string, unknown>) ?? {};
        const evUpdates: Record<string, unknown> = {};
        flattenMapUpdates('events', prevEvents, (parsed as Record<string, unknown>) ?? {}, evUpdates);
        await update(ref(services.db, `v2/users/${user.uid}`), evUpdates);
        return;
      }

      if (section !== 'timer' && (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed))) {
        throw new Error(`${section} must be a JSON object.`);
      }
      const prev = dataRef.current;
      const oldVal = prev[section];
      const next = { ...prev, [section]: parsed } as UserData;
      const updates: Record<string, unknown> = {};
      if (section === 'tasks') {
        flattenTasksUpdates(prev.tasks, parsed as Record<string, Record<string, TaskRecord>>, updates);
      } else if (['edits', 'custom', 'progress', 'days', 'applications'].includes(section)) {
        flattenMapUpdates(
          section,
          prev[section as 'edits' | 'custom' | 'progress' | 'days' | 'applications'],
          parsed as Record<string, unknown>,
          updates
        );
      } else {
        updates[section] = parsed;
      }
      await commitAtomic(
        section,
        oldVal,
        parsed,
        'settings.jsonEditor',
        updates,
        next
      );
    },
    [commitAtomic, previewData, services, user]
  );

  const signInWithGoogle = useCallback(async () => {
    if (!services) return;
    await signInWithPopup(services.auth, new GoogleAuthProvider());
  }, [services]);

  const signOut = useCallback(async () => {
    if (!services) return;
    await firebaseSignOut(services.auth);
  }, [services]);

  const reload = useCallback(async () => {
    if (user) await loadInitialOpenSlice(user);
  }, [user, loadInitialOpenSlice]);

  const value: StoreContextValue = {
    user,
    authLoading,
    dataLoading,
    loadError,
    data,
    saveStatus,
    saveError,
    today,
    isEmulator: USE_EMULATOR,
    isPreview: Boolean(previewData),
    logSheet,
    searchOpen,
    openLogSheet: (p = {}) => setLogSheet(p),
    closeLogSheet: () => setLogSheet(null),
    setSearchOpen,
    signInWithGoogle,
    signOut,
    reload,
    updateProfile,
    addTask,
    applyDayPlan,
    toggleTaskDone,
    skipTask,
    moveTaskToDate,
    editTask,
    removeTask,
    logProgress,
    addCustomDsaProblem,
    addCustomPlanItem,
    updatePlanEdit,
    resetPlanEdit,
    updateAttempt,
    removeAttempt,
    restoreAttempt,
    startTimer,
    pauseTimer,
    resumeTimer,
    discardTimer,
    clearTimerAfterLog,
    loadApplications,
    saveApplication,
    deleteApplication,
    loadEventsPage,
    logDayMetrics,
    recordBackupAt,
    restoreBackupJson,
    restoreToEvent,
    unlockHistoryFor10Min,
    saveRawJson
  };

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
};

export function useStore(): StoreContextValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used within StoreProvider');
  return ctx;
}
