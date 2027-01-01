import { describe, expect, it } from 'vitest';
import { createDefaultMutableState, createInitialAccountState, formatCommitId } from '../../data/bootstrap';
import { validateBackupJson } from '../validation/schemas';
import {
  assignDailyTaskIntent,
  computeTaskCompletion,
  createWorkLogMutation,
  getAllActiveLogs,
  reconcileDsaProjectionsFromLogs,
  revertWorkLogMutation,
  skipDailyTaskIntent
} from './workLogEngine';

describe('WorkLog Engine, Cross-Record Validation & Projection Reconciliation', () => {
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

  it('tracks multiple logs linked to one task & multiple logs on one DSA problem', () => {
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

  it('rejects real invalid calendar dates, orphaned taskId, mismatched task/category, and conflicting duplicate mutationIds', () => {
    let state = createDefaultMutableState(100);
    const assigned = assignDailyTaskIntent(
      state.daily,
      '2027-01-15',
      {
        id: 'dev-task-1',
        category: 'dev',
        title: 'Build Auth UI',
        estimatedMin: 60,
        targetUnits: 1,
        priority: 'medium',
        isCustom: false,
        allocationOrigin: 'canonical_weekly'
      },
      100
    );
    state = { ...state, daily: assigned.nextDaily };

    // Real invalid Gregorian dates (2027 is NOT a leap year; Apr has 30 days; month 13 invalid)
    for (const badDate of ['2027-02-29', '2027-04-31', '2027-13-01']) {
      expect(() =>
        createWorkLogMutation(
          state,
          {
            id: `bad-${badDate}`,
            kind: 'dsa_new',
            date: badDate,
            durationMin: 10,
            units: 1,
            clientMutationId: `mut-${badDate}`
          },
          200
        )
      ).toThrow(/Invalid WorkLog calendar date/);
    }

    // Orphaned taskId rejected
    expect(() =>
      createWorkLogMutation(
        state,
        {
          id: 'orphan-1',
          kind: 'dsa_new',
          date: '2027-01-15',
          durationMin: 20,
          units: 1,
          taskId: 'nonexistent-task-id',
          clientMutationId: 'mut-orphan'
        },
        300
      )
    ).toThrow(/Orphaned WorkLog task reference/);

    // Task category mismatch (task is 'dev', log claims 'dsa_new') rejected
    expect(() =>
      createWorkLogMutation(
        state,
        {
          id: 'mismatch-1',
          kind: 'dsa_new',
          date: '2027-01-15',
          durationMin: 20,
          units: 1,
          taskId: 'dev-task-1',
          clientMutationId: 'mut-mismatch'
        },
        350
      )
    ).toThrow(/Inconsistent WorkLog category/);

    // Valid log with optional fields + conflicting duplicate mutationId check across full payload
    const valid = createWorkLogMutation(
      state,
      {
        id: 'dev-log-1',
        kind: 'dev',
        date: '2027-01-15',
        durationMin: 45,
        units: 1,
        taskId: 'dev-task-1',
        topicId: 'react-hooks',
        notes: 'Built custom form',
        accuracyPct: 85,
        timerStopRequestId: 'stop-req-1',
        clientMutationId: 'mut-dev-same'
      },
      400
    );
    state = { ...state, logsByMonth: valid.nextLogsByMonth };

    // Exact same retry -> deduplicated
    expect(
      createWorkLogMutation(
        state,
        {
          id: 'dev-log-ignored',
          kind: 'dev',
          date: '2027-01-15',
          durationMin: 45,
          units: 1,
          taskId: 'dev-task-1',
          topicId: 'react-hooks',
          notes: 'Built custom form',
          accuracyPct: 85,
          timerStopRequestId: 'stop-req-1',
          clientMutationId: 'mut-dev-same'
        },
        410
      ).deduplicated
    ).toBe(true);

    // Same clientMutationId with different units/duration -> Conflicting error!
    expect(() =>
      createWorkLogMutation(
        state,
        {
          id: 'dev-log-conflict',
          kind: 'dev',
          date: '2027-01-15',
          durationMin: 90,
          units: 2,
          taskId: 'dev-task-1',
          topicId: 'react-hooks',
          notes: 'Built custom form',
          accuracyPct: 85,
          timerStopRequestId: 'stop-req-1',
          clientMutationId: 'mut-dev-same'
        },
        420
      )
    ).toThrow(/Conflicting duplicate clientMutationId/);

    // Differing notes, accuracyPct, topicId, or timerStopRequestId must each reject as conflicts
    for (const override of [
      { notes: 'Edited notes silently' },
      { accuracyPct: 92 },
      { topicId: 'node-express' },
      { timerStopRequestId: 'stop-req-different' }
    ]) {
      expect(() =>
        createWorkLogMutation(
          state,
          {
            id: 'dev-log-field-conflict',
            kind: 'dev',
            date: '2027-01-15',
            durationMin: 45,
            units: 1,
            taskId: 'dev-task-1',
            topicId: 'react-hooks',
            notes: 'Built custom form',
            accuracyPct: 85,
            timerStopRequestId: 'stop-req-1',
            ...override,
            clientMutationId: 'mut-dev-same'
          },
          430
        )
      ).toThrow(/Conflicting duplicate clientMutationId/);
    }
  });

  it('reconciles projections accurately after several undos and rejects invalid cross-references in backups', () => {
    let state = createDefaultMutableState(100);
    const l1 = createWorkLogMutation(
      state,
      {
        id: 'l1',
        kind: 'dsa_new',
        date: '2027-01-05',
        durationMin: 20,
        units: 1,
        problemId: 'lc-493',
        clientMutationId: 'm1'
      },
      200
    );
    state = { ...state, logsByMonth: l1.nextLogsByMonth, dsaProblems: l1.nextDsaProblems };

    const l2 = createWorkLogMutation(
      state,
      {
        id: 'l2',
        kind: 'dsa_new',
        date: '2027-01-06',
        durationMin: 30,
        units: 1,
        problemId: 'lc-410',
        clientMutationId: 'm2'
      },
      250
    );
    state = { ...state, logsByMonth: l2.nextLogsByMonth, dsaProblems: l2.nextDsaProblems };

    const l3 = createWorkLogMutation(
      state,
      {
        id: 'l3',
        kind: 'dsa_resolve',
        date: '2027-01-12',
        durationMin: 15,
        units: 1,
        problemId: 'lc-493',
        clientMutationId: 'm3'
      },
      300
    );
    state = { ...state, logsByMonth: l3.nextLogsByMonth, dsaProblems: l3.nextDsaProblems };

    // Revert l1 and l3, leaving ONLY l2 active
    const r1 = revertWorkLogMutation(state, '2027-01', 'l1', formatCommitId(2, 'u100'), 400);
    state = { ...state, logsByMonth: r1.nextLogsByMonth, dsaProblems: r1.nextDsaProblems };
    const r3 = revertWorkLogMutation(state, '2027-01', 'l3', formatCommitId(3, 'u200'), 500);
    state = { ...state, logsByMonth: r3.nextLogsByMonth, dsaProblems: r3.nextDsaProblems };

    // Idempotent double undo on l1
    expect(revertWorkLogMutation(state, '2027-01', 'l1', formatCommitId(4, 'u300'), 510).alreadyReverted).toBe(true);

    const reconciled = reconcileDsaProjectionsFromLogs(getAllActiveLogs(state.logsByMonth), state.dsaProblems, 600);
    expect(reconciled['lc-493']?.cachedStatusFromLogs).toBe('not_touched');
    expect(reconciled['lc-493']?.cachedResolveCount).toBe(0);
    expect(reconciled['lc-493']?.cachedTotalMinutes).toBe(0);
    expect(reconciled['lc-410']?.cachedStatusFromLogs).toBe('solved');

    // Invalid backup cross-reference (WorkLog referencing missing taskId & skipped task check)
    const badBackup = createInitialAccountState(1000);
    badBackup.logsByMonth['2027-01'] = {
      orphanLog: {
        id: 'orphanLog',
        kind: 'dsa_new',
        date: '2027-01-10',
        durationMin: 20,
        units: 1,
        status: 'active',
        taskId: 'missing-task-in-daily',
        clientMutationId: 'm-orphan',
        createdAtMs: 1000
      }
    };
    const res = validateBackupJson(JSON.stringify(badBackup));
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error).toMatch(/Orphaned WorkLog/);
    }

    // Skipped task yields 0 completed units
    const skState = createDefaultMutableState(100);
    const asgn = assignDailyTaskIntent(
      skState.daily,
      '2027-01-15',
      {
        id: 'ts',
        category: 'dev',
        title: 'Skip',
        estimatedMin: 30,
        targetUnits: 1,
        priority: 'low',
        isCustom: false,
        allocationOrigin: 'manual'
      },
      100
    );
    const skipped = skipDailyTaskIntent(asgn.nextDaily, '2027-01-15', 'ts', 'Busy', 200);
    expect(computeTaskCompletion(skipped.nextDaily['2027-01-15']!.tasks['ts']!, []).completedUnits).toBe(0);
  });
});
