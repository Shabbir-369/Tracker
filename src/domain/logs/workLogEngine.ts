import type {
  AccountMutableState,
  AllocationOrigin,
  DailyTaskIntent,
  DsaPersonalTag,
  DsaProblemMeta,
  DsaProblemStatus,
  WorkCategory,
  WorkLog
} from '../models';
import { getYearMonth, isValidIstDateString } from '../date/istDate';

export function getAllLogs(logsByMonth: Record<string, Record<string, WorkLog>>): WorkLog[] {
  const out: WorkLog[] = [];
  for (const monthLogs of Object.values(logsByMonth)) {
    for (const log of Object.values(monthLogs)) {
      out.push(log);
    }
  }
  return out;
}

export function getAllActiveLogs(logsByMonth: Record<string, Record<string, WorkLog>>): WorkLog[] {
  return getAllLogs(logsByMonth).filter((log) => log.status === 'active');
}

export function getActiveLogsInRange(
  logsByMonth: Record<string, Record<string, WorkLog>>,
  startDate: string,
  endDate: string
): WorkLog[] {
  return getAllActiveLogs(logsByMonth).filter(
    (log) => log.date >= startDate && log.date <= endDate
  );
}

/**
 * Recompute derived DSA problem projections strictly from authoritative active WorkLogs,
 * preserving user metadata (notes, mistakes, personalTag, nextReviewDate).
 * Never lets unlogged status tags inflate completed progress.
 */
export function reconcileDsaProjectionsFromLogs(
  activeLogs: readonly WorkLog[],
  existingMeta: Record<string, DsaProblemMeta>,
  nowMs: number
): Record<string, DsaProblemMeta> {
  const grouped = new Map<string, WorkLog[]>();
  for (const log of activeLogs) {
    if (log.status !== 'active' || !log.problemId) continue;
    const arr = grouped.get(log.problemId) ?? [];
    arr.push(log);
    grouped.set(log.problemId, arr);
  }

  const allProblemIds = new Set([...Object.keys(existingMeta), ...grouped.keys()]);
  const reconciled: Record<string, DsaProblemMeta> = {};

  for (const pid of allProblemIds) {
    const prev = existingMeta[pid];
    const logs = (grouped.get(pid) ?? []).slice().sort((a, b) => a.createdAtMs - b.createdAtMs);
    const newLogs = logs.filter((l) => l.kind === 'dsa_new' && l.units > 0);
    const resolveLogs = logs.filter((l) => l.kind === 'dsa_resolve' && l.units > 0);
    const totalMinutes = logs.reduce((acc, l) => acc + l.durationMin, 0);
    const lastLogAtMs = logs.length > 0 ? logs[logs.length - 1]!.createdAtMs : 0;

    let cachedStatus: DsaProblemStatus = 'not_touched';
    if (newLogs.length > 0) {
      cachedStatus = 'solved';
    } else if (logs.some((l) => l.kind === 'dsa_new' && l.units === 0)) {
      cachedStatus = 'attempted';
    }
    if (prev?.personalTag === 'revisit') {
      cachedStatus = 'revisit';
    }

    reconciled[pid] = {
      problemId: pid,
      ...(prev?.notes !== undefined ? { notes: prev.notes } : {}),
      ...(prev?.mistakes !== undefined ? { mistakes: prev.mistakes } : {}),
      ...(prev?.personalTag !== undefined ? { personalTag: prev.personalTag } : {}),
      ...(prev?.nextReviewDate !== undefined ? { nextReviewDate: prev.nextReviewDate } : {}),
      cachedStatusFromLogs: cachedStatus,
      cachedResolveCount: resolveLogs.reduce((acc, l) => acc + l.units, 0),
      cachedTotalMinutes: totalMinutes,
      cachedLastLogAtMs: lastLogAtMs,
      updatedAtMs: prev ? prev.updatedAtMs : nowMs
    };
  }

  return reconciled;
}

export interface CreateWorkLogInput {
  id: string;
  kind: WorkCategory;
  date: string;
  durationMin: number;
  units: number;
  problemId?: string;
  taskId?: string;
  topicId?: string;
  fillerWpm?: number;
  accuracyPct?: number;
  scoreOutOf10?: number;
  notes?: string;
  timerStopRequestId?: string;
  clientMutationId: string;
}

export interface CreateWorkLogResult {
  deduplicated: boolean;
  log: WorkLog;
  nextLogsByMonth: Record<string, Record<string, WorkLog>>;
  nextDsaProblems: Record<string, DsaProblemMeta>;
  changedPaths: Record<string, { before: unknown; after: unknown }>;
}

/**
 * Authoritative WorkLog creation: validates fields, enforces clientMutationId
 * idempotency, and updates derived DSA problem projections in one operation.
 */
export function createWorkLogMutation(
  state: AccountMutableState,
  input: CreateWorkLogInput,
  nowMs: number
): CreateWorkLogResult {
  if (!isValidIstDateString(input.date)) {
    throw new Error(`Invalid WorkLog calendar date "${input.date}"`);
  }
  if (input.durationMin < 0 || input.durationMin > 1440) {
    throw new Error(`WorkLog durationMin out of range: ${input.durationMin}`);
  }
  if (input.units < 0 || input.units > 500) {
    throw new Error(`WorkLog units out of range: ${input.units}`);
  }
  if (!input.clientMutationId.trim()) {
    throw new Error('WorkLog requires a non-empty clientMutationId');
  }

  // Validate taskId relationship (reject orphaned tasks or category mismatches)
  if (input.taskId) {
    let matchedTask: DailyTaskIntent | undefined;
    for (const dayObj of Object.values(state.daily)) {
      if (dayObj.tasks[input.taskId]) {
        matchedTask = dayObj.tasks[input.taskId];
        break;
      }
    }
    if (!matchedTask) {
      throw new Error(`Orphaned WorkLog task reference: taskId "${input.taskId}" not found in daily/`);
    }
    if (matchedTask.category !== input.kind) {
      throw new Error(
        `Inconsistent WorkLog category "${input.kind}" for task "${input.taskId}" (category="${matchedTask.category}")`
      );
    }
  }

  // Idempotency vs conflicting payload check across ALL business intent fields
  const existingLogs = getAllLogs(state.logsByMonth);
  const existingByMut = existingLogs.find((l) => l.clientMutationId === input.clientMutationId);
  if (existingByMut) {
    const matchesSamePayload =
      existingByMut.kind === input.kind &&
      existingByMut.date === input.date &&
      existingByMut.durationMin === input.durationMin &&
      existingByMut.units === input.units &&
      (existingByMut.problemId ?? null) === (input.problemId ?? null) &&
      (existingByMut.taskId ?? null) === (input.taskId ?? null) &&
      (existingByMut.topicId ?? null) === (input.topicId ?? null) &&
      (existingByMut.notes ?? null) === (input.notes ?? null) &&
      (existingByMut.fillerWpm ?? null) === (input.fillerWpm ?? null) &&
      (existingByMut.accuracyPct ?? null) === (input.accuracyPct ?? null) &&
      (existingByMut.scoreOutOf10 ?? null) === (input.scoreOutOf10 ?? null) &&
      (existingByMut.timerStopRequestId ?? null) === (input.timerStopRequestId ?? null);

    if (matchesSamePayload) {
      return {
        deduplicated: true,
        log: existingByMut,
        nextLogsByMonth: state.logsByMonth,
        nextDsaProblems: state.dsaProblems,
        changedPaths: {}
      };
    }

    throw new Error(
      `Conflicting duplicate clientMutationId "${input.clientMutationId}": payload disagrees with existing WorkLog "${existingByMut.id}"`
    );
  }

  const ym = getYearMonth(input.date);
  const existingMonthLogs = state.logsByMonth[ym] ?? {};
  const existingSameId = existingMonthLogs[input.id];
  if (existingSameId) {
    if (existingSameId.clientMutationId === input.clientMutationId) {
      return {
        deduplicated: true,
        log: existingSameId,
        nextLogsByMonth: state.logsByMonth,
        nextDsaProblems: state.dsaProblems,
        changedPaths: {}
      };
    }
    throw new Error(`Duplicate WorkLog id "${input.id}" with different mutationId`);
  }

  const log: WorkLog = {
    id: input.id,
    kind: input.kind,
    date: input.date,
    durationMin: input.durationMin,
    units: input.units,
    status: 'active',
    ...(input.problemId ? { problemId: input.problemId } : {}),
    ...(input.taskId ? { taskId: input.taskId } : {}),
    ...(input.topicId ? { topicId: input.topicId } : {}),
    ...(input.fillerWpm !== undefined ? { fillerWpm: input.fillerWpm } : {}),
    ...(input.accuracyPct !== undefined ? { accuracyPct: input.accuracyPct } : {}),
    ...(input.scoreOutOf10 !== undefined ? { scoreOutOf10: input.scoreOutOf10 } : {}),
    ...(input.notes ? { notes: input.notes } : {}),
    ...(input.timerStopRequestId ? { timerStopRequestId: input.timerStopRequestId } : {}),
    clientMutationId: input.clientMutationId,
    createdAtMs: nowMs
  };

  const nextLogsByMonth: Record<string, Record<string, WorkLog>> = {
    ...state.logsByMonth,
    [ym]: {
      ...existingMonthLogs,
      [log.id]: log
    }
  };

  const allActive = getAllActiveLogs(nextLogsByMonth);
  const nextDsaProblems = log.problemId
    ? reconcileDsaProjectionsFromLogs(allActive, state.dsaProblems, nowMs)
    : state.dsaProblems;

  const changedPaths: Record<string, { before: unknown; after: unknown }> = {
    [`logsByMonth/${ym}/${log.id}`]: { before: null, after: log }
  };
  if (log.problemId) {
    changedPaths[`dsaProblems/${log.problemId}`] = {
      before: state.dsaProblems[log.problemId] ?? null,
      after: nextDsaProblems[log.problemId]
    };
  }

  return {
    deduplicated: false,
    log,
    nextLogsByMonth,
    nextDsaProblems,
    changedPaths
  };
}

export interface RevertWorkLogResult {
  alreadyReverted: boolean;
  revertedLog: WorkLog;
  nextLogsByMonth: Record<string, Record<string, WorkLog>>;
  nextDsaProblems: Record<string, DsaProblemMeta>;
  changedPaths: Record<string, { before: unknown; after: unknown }>;
}

/**
 * Safely revert a WorkLog by transitioning status active -> reverted once,
 * keeping original metrics intact and recomputing derived projections.
 * Re-reverting an already-reverted log is an idempotent no-op.
 */
export function revertWorkLogMutation(
  state: AccountMutableState,
  yearMonth: string,
  logId: string,
  commitId: string,
  nowMs: number
): RevertWorkLogResult {
  const monthLogs = state.logsByMonth[yearMonth];
  const existing = monthLogs?.[logId];
  if (!existing) {
    throw new Error(`WorkLog "${yearMonth}/${logId}" does not exist`);
  }

  if (existing.status === 'reverted') {
    return {
      alreadyReverted: true,
      revertedLog: existing,
      nextLogsByMonth: state.logsByMonth,
      nextDsaProblems: state.dsaProblems,
      changedPaths: {}
    };
  }

  const revertedLog: WorkLog = {
    ...existing,
    status: 'reverted',
    revertedAtMs: nowMs,
    revertedByCommitId: commitId
  };

  const nextLogsByMonth: Record<string, Record<string, WorkLog>> = {
    ...state.logsByMonth,
    [yearMonth]: {
      ...monthLogs,
      [logId]: revertedLog
    }
  };

  const allActive = getAllActiveLogs(nextLogsByMonth);
  const nextDsaProblems = revertedLog.problemId
    ? reconcileDsaProjectionsFromLogs(allActive, state.dsaProblems, nowMs)
    : state.dsaProblems;

  const changedPaths: Record<string, { before: unknown; after: unknown }> = {
    [`logsByMonth/${yearMonth}/${logId}`]: { before: existing, after: revertedLog }
  };
  if (revertedLog.problemId) {
    changedPaths[`dsaProblems/${revertedLog.problemId}`] = {
      before: state.dsaProblems[revertedLog.problemId] ?? null,
      after: nextDsaProblems[revertedLog.problemId]
    };
  }

  return {
    alreadyReverted: false,
    revertedLog,
    nextLogsByMonth,
    nextDsaProblems,
    changedPaths
  };
}

export type DerivedTaskStatus = 'todo' | 'in_progress' | 'done' | 'skipped';

export interface DerivedTaskCompletion {
  completedUnits: number;
  targetUnits: number;
  status: DerivedTaskStatus;
  linkedLogs: WorkLog[];
}

/**
 * Derive task completion strictly from active WorkLogs linked to this task.
 * A skipped task always has status 'skipped' and 0 completed work if no logs exist.
 */
export function computeTaskCompletion(
  task: DailyTaskIntent,
  activeLogs: readonly WorkLog[]
): DerivedTaskCompletion {
  const linkedLogs = activeLogs.filter((l) => l.status === 'active' && l.taskId === task.id);
  const completedUnits = linkedLogs.reduce((acc, l) => acc + l.units, 0);

  if (task.skippedAtMs) {
    return {
      completedUnits,
      targetUnits: task.targetUnits,
      status: 'skipped',
      linkedLogs
    };
  }

  const status: DerivedTaskStatus =
    completedUnits >= task.targetUnits
      ? 'done'
      : completedUnits > 0
        ? 'in_progress'
        : 'todo';

  return {
    completedUnits,
    targetUnits: task.targetUnits,
    status,
    linkedLogs
  };
}

export interface AssignDailyTaskInput {
  id: string;
  sourcePlanRef?: string;
  category: WorkCategory;
  title: string;
  estimatedMin: number;
  targetUnits: number;
  priority: 'low' | 'medium' | 'high';
  locked?: boolean;
  isCustom: boolean;
  allocationOrigin: AllocationOrigin;
  dependsOnRefs?: string[];
  notes?: string;
  scheduledPeriodLabel?: string;
}

/** Persists user task assignment intent cleanly without requiring or creating a WorkLog. */
export function assignDailyTaskIntent(
  daily: AccountMutableState['daily'],
  date: string,
  input: AssignDailyTaskInput,
  nowMs: number
): {
  task: DailyTaskIntent;
  nextDaily: AccountMutableState['daily'];
  changedPaths: Record<string, { before: unknown; after: unknown }>;
} {
  if (!isValidIstDateString(date)) {
    throw new Error(`Invalid task assignment date "${date}"`);
  }
  const dayTasks = daily[date]?.tasks ?? {};
  const maxOrder = Object.values(dayTasks).reduce((m, t) => Math.max(m, t.order), -1);

  const task: DailyTaskIntent = {
    id: input.id,
    ...(input.sourcePlanRef ? { sourcePlanRef: input.sourcePlanRef } : {}),
    category: input.category,
    title: input.title.trim(),
    estimatedMin: input.estimatedMin,
    targetUnits: Math.max(1, Math.round(input.targetUnits)),
    priority: input.priority,
    locked: Boolean(input.locked),
    isCustom: input.isCustom,
    order: maxOrder + 1,
    allocationOrigin: input.allocationOrigin,
    ...(input.dependsOnRefs?.length ? { dependsOnRefs: input.dependsOnRefs } : {}),
    ...(input.notes ? { notes: input.notes } : {}),
    ...(input.scheduledPeriodLabel ? { scheduledPeriodLabel: input.scheduledPeriodLabel } : {}),
    createdAtMs: nowMs,
    updatedAtMs: nowMs
  };

  const nextDaily: AccountMutableState['daily'] = {
    ...daily,
    [date]: {
      tasks: {
        ...dayTasks,
        [task.id]: task
      }
    }
  };

  return {
    task,
    nextDaily,
    changedPaths: {
      [`daily/${date}/tasks/${task.id}`]: {
        before: dayTasks[task.id] ?? null,
        after: task
      }
    }
  };
}

export function skipDailyTaskIntent(
  daily: AccountMutableState['daily'],
  date: string,
  taskId: string,
  reason: string | undefined,
  nowMs: number
): {
  nextDaily: AccountMutableState['daily'];
  changedPaths: Record<string, { before: unknown; after: unknown }>;
} {
  const dayTasks = daily[date]?.tasks ?? {};
  const existing = dayTasks[taskId];
  if (!existing) throw new Error(`Daily task "${date}/${taskId}" not found`);

  const nextTask: DailyTaskIntent = {
    ...existing,
    skippedAtMs: nowMs,
    ...(reason ? { skipReason: reason } : {}),
    updatedAtMs: nowMs
  };

  return {
    nextDaily: {
      ...daily,
      [date]: {
        tasks: {
          ...dayTasks,
          [taskId]: nextTask
        }
      }
    },
    changedPaths: {
      [`daily/${date}/tasks/${taskId}`]: { before: existing, after: nextTask }
    }
  };
}

export function unskipDailyTaskIntent(
  daily: AccountMutableState['daily'],
  date: string,
  taskId: string,
  nowMs: number
): {
  nextDaily: AccountMutableState['daily'];
  changedPaths: Record<string, { before: unknown; after: unknown }>;
} {
  const dayTasks = daily[date]?.tasks ?? {};
  const existing = dayTasks[taskId];
  if (!existing) throw new Error(`Daily task "${date}/${taskId}" not found`);

  const { skippedAtMs: _s, skipReason: _r, ...rest } = existing;
  const nextTask: DailyTaskIntent = {
    ...rest,
    updatedAtMs: nowMs
  };

  return {
    nextDaily: {
      ...daily,
      [date]: {
        tasks: {
          ...dayTasks,
          [taskId]: nextTask
        }
      }
    },
    changedPaths: {
      [`daily/${date}/tasks/${taskId}`]: { before: existing, after: nextTask }
    }
  };
}

export function updateDsaProblemMetadata(
  dsaProblems: Record<string, DsaProblemMeta>,
  problemId: string,
  patch: {
    notes?: string;
    mistakes?: string;
    personalTag?: DsaPersonalTag;
    nextReviewDate?: string;
  },
  nowMs: number
): {
  nextDsaProblems: Record<string, DsaProblemMeta>;
  changedPaths: Record<string, { before: unknown; after: unknown }>;
} {
  const prev = dsaProblems[problemId] ?? { problemId, updatedAtMs: nowMs };
  const next: DsaProblemMeta = {
    ...prev,
    ...(patch.notes !== undefined ? { notes: patch.notes } : {}),
    ...(patch.mistakes !== undefined ? { mistakes: patch.mistakes } : {}),
    ...(patch.personalTag !== undefined ? { personalTag: patch.personalTag } : {}),
    ...(patch.nextReviewDate !== undefined ? { nextReviewDate: patch.nextReviewDate } : {}),
    updatedAtMs: nowMs
  };

  return {
    nextDsaProblems: {
      ...dsaProblems,
      [problemId]: next
    },
    changedPaths: {
      [`dsaProblems/${problemId}`]: { before: dsaProblems[problemId] ?? null, after: next }
    }
  };
}
