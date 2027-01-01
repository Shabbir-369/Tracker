import { describe, expect, it } from 'vitest';
import { createDefaultMutableState } from '../../data/bootstrap';
import {
  assignDailyTaskIntent,
  computeTaskCompletion,
  createWorkLogMutation,
  getAllActiveLogs,
  reconcileDsaProjectionsFromLogs,
  revertWorkLogMutation,
  skipDailyTaskIntent
} from './workLogEngine';

describe('WorkLog Engine, Intent Separation & Projection Reconciliation', () => {
  it('supports manual task assignment without any completion log', () => {
    const state = createDefaultMutableState(1798761600000);
    const { task, nextDaily } = assignDailyTaskIntent(
      state.daily,
      '2027-01-15',
      {
        id: 'task-1',
        category: 'dsa_new',
        title: 'Solve 3 Arrays problems',
        estimatedMin: 90,
        targetUnits: 3,
        priority: 'high',
        isCustom: false,
        allocationOrigin: 'manual'
      },
      1798761600000
    );

    expect(nextDaily['2027-01-15']?.tasks['task-1']).toBeDefined();
    expect(Object.keys(state.logsByMonth)).toHaveLength(0);

    const comp = computeTaskCompletion(task, []);
    expect(comp.completedUnits).toBe(0);
    expect(comp.status).toBe('todo');
  });

  it('tracks multi-unit partial completion (1 of 3 -> done at 3 of 3) and multiple logs on one problem', () => {
    let state = createDefaultMutableState(1798761600000);
    const assigned = assignDailyTaskIntent(
      state.daily,
      '2027-01-15',
      {
        id: 'task-multi',
        category: 'dsa_new',
        title: 'Arrays 3 problems',
        estimatedMin: 90,
        targetUnits: 3,
        priority: 'high',
        isCustom: false,
        allocationOrigin: 'canonical_daily'
      },
      100
    );
    state = { ...state, daily: assigned.nextDaily };

    const log1 = createWorkLogMutation(
      state,
      {
        id: 'log-1',
        kind: 'dsa_new',
        date: '2027-01-15',
        durationMin: 25,
        units: 1,
        problemId: 'lc-1',
        taskId: 'task-multi',
        clientMutationId: 'mut-1'
      },
      200
    );
    state = {
      ...state,
      logsByMonth: log1.nextLogsByMonth,
      dsaProblems: log1.nextDsaProblems
    };

    let comp = computeTaskCompletion(assigned.task, getAllActiveLogs(state.logsByMonth));
    expect(comp.completedUnits).toBe(1);
    expect(comp.status).toBe('in_progress');

    // Add 2 more units via separate logs (including a second session on lc-1 as dsa_resolve)
    const log2 = createWorkLogMutation(
      state,
      {
        id: 'log-2',
        kind: 'dsa_new',
        date: '2027-01-15',
        durationMin: 30,
        units: 2,
        problemId: 'lc-560',
        taskId: 'task-multi',
        clientMutationId: 'mut-2'
      },
      300
    );
    state = { ...state, logsByMonth: log2.nextLogsByMonth, dsaProblems: log2.nextDsaProblems };

    const resolveOnSameProblem = createWorkLogMutation(
      state,
      {
        id: 'log-3',
        kind: 'dsa_resolve',
        date: '2027-01-22',
        durationMin: 15,
        units: 1,
        problemId: 'lc-1',
        clientMutationId: 'mut-3'
      },
      400
    );
    state = {
      ...state,
      logsByMonth: resolveOnSameProblem.nextLogsByMonth,
      dsaProblems: resolveOnSameProblem.nextDsaProblems
    };

    comp = computeTaskCompletion(assigned.task, getAllActiveLogs(state.logsByMonth));
    expect(comp.completedUnits).toBe(3);
    expect(comp.status).toBe('done');
    expect(state.dsaProblems['lc-1']?.cachedStatusFromLogs).toBe('solved');
    expect(state.dsaProblems['lc-1']?.cachedResolveCount).toBe(1);
    expect(state.dsaProblems['lc-1']?.cachedTotalMinutes).toBe(40);
  });

  it('never counts skipped tasks as completed work', () => {
    const state = createDefaultMutableState(100);
    const assigned = assignDailyTaskIntent(
      state.daily,
      '2027-01-15',
      {
        id: 'task-skip',
        category: 'dev',
        title: 'Dev Lecture',
        estimatedMin: 60,
        targetUnits: 1,
        priority: 'medium',
        isCustom: false,
        allocationOrigin: 'canonical_weekly'
      },
      100
    );
    const skipped = skipDailyTaskIntent(assigned.nextDaily, '2027-01-15', 'task-skip', 'Busy', 200);
    const comp = computeTaskCompletion(skipped.nextDaily['2027-01-15']!.tasks['task-skip']!, []);
    expect(comp.status).toBe('skipped');
    expect(comp.completedUnits).toBe(0);
  });

  it('supports safe Undo, idempotent second Undo, duplicate mutationId, and strips unlogged metadata on reconcile', () => {
    let state = createDefaultMutableState(100);
    const res1 = createWorkLogMutation(
      state,
      {
        id: 'l1',
        kind: 'dsa_new',
        date: '2027-01-05',
        durationMin: 20,
        units: 1,
        problemId: 'lc-493',
        clientMutationId: 'mut-same'
      },
      200
    );
    state = { ...state, logsByMonth: res1.nextLogsByMonth, dsaProblems: res1.nextDsaProblems };

    // Duplicate mutationId deduplicates cleanly
    const dup = createWorkLogMutation(
      state,
      {
        id: 'l1-other-id',
        kind: 'dsa_new',
        date: '2027-01-05',
        durationMin: 20,
        units: 1,
        problemId: 'lc-493',
        clientMutationId: 'mut-same'
      },
      210
    );
    expect(dup.deduplicated).toBe(true);

    // Undo once
    const rev1 = revertWorkLogMutation(state, '2027-01', 'l1', 'c-000002-undo1234', 300);
    expect(rev1.alreadyReverted).toBe(false);
    expect(rev1.revertedLog.status).toBe('reverted');
    expect(rev1.nextDsaProblems['lc-493']?.cachedStatusFromLogs).toBe('not_touched');

    state = { ...state, logsByMonth: rev1.nextLogsByMonth, dsaProblems: rev1.nextDsaProblems };

    // Undo twice -> idempotent no-op
    const rev2 = revertWorkLogMutation(state, '2027-01', 'l1', 'c-000003-undo5678', 400);
    expect(rev2.alreadyReverted).toBe(true);

    // Inject fake unlogged "solved" projection into metadata -> reconcile restores true 'not_touched'
    const fakeCorruptedMeta = {
      ...state.dsaProblems,
      'lc-999': {
        problemId: 'lc-999',
        notes: 'Keep my notes',
        cachedStatusFromLogs: 'solved' as const,
        updatedAtMs: 500
      }
    };
    const reconciled = reconcileDsaProjectionsFromLogs(
      getAllActiveLogs(state.logsByMonth),
      fakeCorruptedMeta,
      600
    );
    expect(reconciled['lc-999']?.notes).toBe('Keep my notes');
    expect(reconciled['lc-999']?.cachedStatusFromLogs).toBe('not_touched');

    // Invalid WorkLog rejected
    expect(() =>
      createWorkLogMutation(
        state,
        {
          id: 'bad-log',
          kind: 'dsa_new',
          date: 'bad-date',
          durationMin: 10,
          units: 1,
          clientMutationId: 'mut-bad'
        },
        700
      )
    ).toThrow(/Invalid WorkLog date/);
  });
});
