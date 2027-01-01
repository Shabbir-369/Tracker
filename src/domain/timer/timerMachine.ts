import type { AccountMutableState, TimerRecord, WorkCategory, WorkLog } from '../models';
import { createWorkLogMutation, type CreateWorkLogInput } from '../logs/workLogEngine';
import { toIstDateString } from '../date/istDate';

export interface StartTimerInput {
  timerId: string;
  taskId?: string | null;
  problemId?: string | null;
  category: WorkCategory;
  label: string;
  targetMinutes?: number | null;
  ownerDeviceId: string;
  ownerTabId: string;
  isOffline?: boolean;
}

export function computeTimerElapsedMs(timer: TimerRecord, nowMs: number): number {
  if (timer.state === 'idle') return 0;
  if (timer.state === 'stopping') return timer.frozenElapsedMs ?? 0;
  if (timer.state === 'paused') return timer.pausedAccumulatedMs;
  if (timer.state === 'running' && timer.startedAtMs != null) {
    return timer.pausedAccumulatedMs + Math.max(0, nowMs - timer.startedAtMs);
  }
  return timer.pausedAccumulatedMs;
}

export function transitionTimerStart(
  current: TimerRecord,
  input: StartTimerInput,
  nowMs: number
): TimerRecord {
  if (current.state !== 'idle') {
    throw new Error(`Timer lock unavailable (current state="${current.state}", label="${current.label ?? ''}")`);
  }

  return {
    state: 'running',
    revision: current.revision + 1,
    activeTimerId: input.timerId,
    stopRequestId: null,
    lastStopRequestId: current.lastStopRequestId ?? null,
    lastStopLogId: current.lastStopLogId ?? null,
    activeTaskId: input.taskId ?? null,
    activeProblemId: input.problemId ?? null,
    category: input.category,
    label: input.label,
    targetMinutes: input.targetMinutes ?? null,
    startedAtMs: nowMs,
    pausedAccumulatedMs: 0,
    pausedAtMs: null,
    stoppedAtMs: null,
    frozenElapsedMs: null,
    notes: '',
    ownerDeviceId: input.ownerDeviceId,
    ownerTabId: input.ownerTabId,
    syncState: input.isOffline ? 'provisional_offline' : 'confirmed',
    updatedAtMs: nowMs
  };
}

export function transitionTimerPause(
  current: TimerRecord,
  expectedRevision: number,
  expectedTimerId: string,
  nowMs: number
): TimerRecord {
  if (current.state !== 'running') {
    throw new Error(`Cannot pause timer in state "${current.state}"`);
  }
  if (current.revision !== expectedRevision || current.activeTimerId !== expectedTimerId) {
    throw new Error('Stale timer revision on pause');
  }
  const elapsed = computeTimerElapsedMs(current, nowMs);
  return {
    ...current,
    state: 'paused',
    revision: current.revision + 1,
    pausedAccumulatedMs: elapsed,
    pausedAtMs: nowMs,
    startedAtMs: null,
    updatedAtMs: nowMs
  };
}

export function transitionTimerResume(
  current: TimerRecord,
  expectedRevision: number,
  expectedTimerId: string,
  nowMs: number
): TimerRecord {
  if (current.state !== 'paused') {
    throw new Error(`Cannot resume timer in state "${current.state}"`);
  }
  if (current.revision !== expectedRevision || current.activeTimerId !== expectedTimerId) {
    throw new Error('Stale timer revision on resume');
  }
  return {
    ...current,
    state: 'running',
    revision: current.revision + 1,
    startedAtMs: nowMs,
    pausedAtMs: null,
    updatedAtMs: nowMs
  };
}

/**
 * Stage 1 Stop Claim: running | paused -> stopping.
 * Acquires exclusive stopRequestId and freezes elapsed ms.
 */
export function claimTimerStopStage1(
  current: TimerRecord,
  expectedRevision: number,
  expectedTimerId: string,
  stopRequestId: string,
  nowMs: number
): TimerRecord {
  if (current.state !== 'running' && current.state !== 'paused') {
    throw new Error(`Cannot claim Stop from state "${current.state}"`);
  }
  if (current.revision !== expectedRevision || current.activeTimerId !== expectedTimerId) {
    throw new Error('Stale timer revision on Stage 1 stop claim');
  }
  const frozenElapsedMs = computeTimerElapsedMs(current, nowMs);

  return {
    ...current,
    state: 'stopping',
    revision: current.revision + 1,
    stopRequestId,
    stoppedAtMs: nowMs,
    frozenElapsedMs,
    updatedAtMs: nowMs
  };
}

/**
 * Stage 1b Cancel Stop: stopping -> paused cleanly using matching stopRequestId & revision.
 */
export function cancelTimerStopStage1b(
  current: TimerRecord,
  expectedRevision: number,
  stopRequestId: string,
  nowMs: number
): TimerRecord {
  if (current.state !== 'stopping') {
    throw new Error(`Cannot cancel Stop when state="${current.state}"`);
  }
  if (current.revision !== expectedRevision || current.stopRequestId !== stopRequestId) {
    throw new Error('Stale timer revision or stopRequestId on cancel');
  }

  return {
    ...current,
    state: 'paused',
    revision: current.revision + 1,
    stopRequestId: null,
    stoppedAtMs: null,
    pausedAccumulatedMs: current.frozenElapsedMs ?? current.pausedAccumulatedMs,
    frozenElapsedMs: null,
    pausedAtMs: nowMs,
    startedAtMs: null,
    updatedAtMs: nowMs
  };
}

export interface FinalizeStopParams {
  stopRequestId: string;
  overrideDurationMin?: number;
  confirmLongSession?: boolean;
  units?: number;
  notes?: string;
}

/**
 * Stage 2 Atomic Stop Finalisation:
 * - Requires timer in 'stopping' with matching stopRequestId.
 * - Enforces [B] Long Timer Session Safety Guard (> 180 minutes / > 3 hours default).
 * - Creates deterministic WorkLog ("timer-" + activeTimerId) and resets timer to idle.
 */
export function finalizeTimerStopStage2(
  state: AccountMutableState,
  params: FinalizeStopParams,
  nowMs: number
): {
  nextTimer: TimerRecord;
  workLogResult: ReturnType<typeof createWorkLogMutation>;
  changedPaths: Record<string, { before: unknown; after: unknown }>;
} {
  const timer = state.timer;

  if (timer.state !== 'stopping' || !timer.activeTimerId) {
    throw new Error(`Timer is not in stopping state (state="${timer.state}")`);
  }
  if (timer.stopRequestId !== params.stopRequestId) {
    throw new Error(
      `Mismatched stopRequestId: expected "${timer.stopRequestId ?? ''}", got "${params.stopRequestId}"`
    );
  }

  const derivedMin = Math.max(1, Math.round((timer.frozenElapsedMs ?? 0) / 60_000));
  const durationMin = params.overrideDurationMin ?? derivedMin;
  const guardLimitMin = state.planOverrides.statusThresholds.longTimerGuardMin; // default 180 (>3h)

  if (durationMin > guardLimitMin && !params.confirmLongSession) {
    throw new Error(
      `LONG_SESSION_CONFIRMATION_REQUIRED: Elapsed session (${durationMin} min) exceeds ${guardLimitMin} minutes (> 3 hours). Confirm or trim duration before saving.`
    );
  }

  const deterministicLogId = `timer-${timer.activeTimerId}`;
  const deterministicMutationId = `mut-stop-${params.stopRequestId}`;

  const logInput: CreateWorkLogInput = {
    id: deterministicLogId,
    kind: timer.category ?? 'dsa_new',
    date: toIstDateString(timer.stoppedAtMs ?? nowMs),
    durationMin,
    units: params.units ?? 1,
    ...(timer.activeProblemId ? { problemId: timer.activeProblemId } : {}),
    ...(timer.activeTaskId ? { taskId: timer.activeTaskId } : {}),
    ...(params.notes || timer.notes ? { notes: params.notes ?? timer.notes } : {}),
    timerStopRequestId: params.stopRequestId,
    clientMutationId: deterministicMutationId
  };

  const workLogResult = createWorkLogMutation(state, logInput, nowMs);

  const nextTimer: TimerRecord = {
    state: 'idle',
    revision: timer.revision + 1,
    activeTimerId: null,
    stopRequestId: null,
    lastStopRequestId: params.stopRequestId,
    lastStopLogId: deterministicLogId,
    activeTaskId: null,
    activeProblemId: null,
    category: null,
    label: '',
    targetMinutes: null,
    startedAtMs: null,
    pausedAccumulatedMs: 0,
    pausedAtMs: null,
    stoppedAtMs: null,
    frozenElapsedMs: null,
    notes: '',
    syncState: timer.syncState ?? 'confirmed',
    updatedAtMs: nowMs
  };

  return {
    nextTimer,
    workLogResult,
    changedPaths: {
      ...workLogResult.changedPaths,
      timer: { before: timer, after: nextTimer }
    }
  };
}

export type OfflineReconcileDecision =
  | {
      status: 'no_conflict_ready_to_sync';
      provisionalTimer: TimerRecord;
    }
  | {
      status: 'conflict_detected';
      reason: string;
      serverTimer: TimerRecord;
      provisionalTimer: TimerRecord;
      overlappingLogs: WorkLog[];
    };

/**
 * Reconcile a provisional offline timer session against current server timer state & logs.
 * Never merges overlapping or divergent device sessions silently.
 */
export function evaluateOfflineTimerReconcile(params: {
  serverTimer: TimerRecord;
  provisionalTimer: TimerRecord;
  activeLogs: readonly WorkLog[];
}): OfflineReconcileDecision {
  const { serverTimer, provisionalTimer, activeLogs } = params;

  const provisionalStartMs = provisionalTimer.startedAtMs ?? provisionalTimer.updatedAtMs;
  const overlappingLogs = activeLogs.filter(
    (l) => l.status === 'active' && l.createdAtMs >= provisionalStartMs && l.id !== `timer-${provisionalTimer.activeTimerId}`
  );

  if (serverTimer.state !== 'idle') {
    return {
      status: 'conflict_detected',
      reason: `Server already has an active (${serverTimer.state}) session "${serverTimer.label ?? ''}" on device ${serverTimer.ownerDeviceId ?? 'another device'}.`,
      serverTimer,
      provisionalTimer,
      overlappingLogs
    };
  }

  if (serverTimer.revision > provisionalTimer.revision - 1 || overlappingLogs.length > 0) {
    return {
      status: 'conflict_detected',
      reason: 'Another device modified or completed work while this device was offline.',
      serverTimer,
      provisionalTimer,
      overlappingLogs
    };
  }

  return {
    status: 'no_conflict_ready_to_sync',
    provisionalTimer
  };
}
