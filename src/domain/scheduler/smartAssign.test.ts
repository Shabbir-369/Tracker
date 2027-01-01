import { describe, expect, it } from 'vitest';
import { CANONICAL_PLAN } from '../../plan';
import { createDefaultMutableState } from '../../data/bootstrap';
import { assignDailyTaskIntent, createWorkLogMutation } from '../logs/workLogEngine';
import { proposeSmartAssign } from './smartAssign';

describe('Deterministic Smart Assign Scheduler', () => {
  it('produces identical deterministic proposals given identical inputs and never mutates saved state', () => {
    const state = createDefaultMutableState(100);
    const snapshotBefore = JSON.stringify(state);

    const p1 = proposeSmartAssign({
      canonicalPlan: CANONICAL_PLAN,
      state,
      todayIst: '2027-01-11', // Week 2 Monday
      weekStartDate: '2027-01-11'
    });
    const p2 = proposeSmartAssign({
      canonicalPlan: CANONICAL_PLAN,
      state,
      todayIst: '2027-01-11',
      weekStartDate: '2027-01-11'
    });

    expect(p1).toEqual(p2);
    expect(JSON.stringify(state)).toBe(snapshotBefore);
    expect(p1.weekNumber).toBe(2);
    expect(p1.isCanonicalWeeklyTablePeriod).toBe(true);
    // Sunday capacity respects 65% evening-off ceiling: floor/round(495 * 0.65) = 322 min
    expect(p1.capacityByDate['2027-01-17']?.baseBudgetMin).toBe(322);
  });

  it('distinguishes MST-1 (1 DSA/day, 0 new Dev) from May End-sems (5 DSA/week, 0 new Dev)', () => {
    const state = createDefaultMutableState(100);

    const mst1 = proposeSmartAssign({
      canonicalPlan: CANONICAL_PLAN,
      state,
      todayIst: '2027-03-01',
      weekStartDate: '2027-03-01'
    });
    const mstTasks = Object.values(mst1.proposedByDate).flat();
    expect(mstTasks.some((t) => t.category === 'dev')).toBe(false);
    expect(mstTasks.filter((t) => t.title.includes('MST1 Daily DSA'))).toHaveLength(5);

    const mayEndSem = proposeSmartAssign({
      canonicalPlan: CANONICAL_PLAN,
      state,
      todayIst: '2027-05-10',
      weekStartDate: '2027-05-10'
    });
    const mayTasks = Object.values(mayEndSem.proposedByDate).flat();
    expect(mayEndSem.isCanonicalWeeklyTablePeriod).toBe(false);
    expect(mayTasks.some((t) => t.category === 'dev')).toBe(false);
    const mayDsa = mayTasks.find((t) => t.category === 'dsa_new');
    expect(mayDsa?.targetUnits).toBe(5);
    expect(mayDsa?.allocationOrigin).toBe('generated_from_monthly');
    expect(mayDsa?.scheduledPeriodLabel).toBe('Generated Weekly Allocation (from Monthly Target)');
  });

  it('preserves locked manual tasks, honors Calm Restart after missed days, and reports overload/unplaced remainder', () => {
    let state = createDefaultMutableState(100);
    // Log activity on Jan 10, then miss Jan 11..15 (5 missed days before Jan 16)
    const l1 = createWorkLogMutation(
      state,
      {
        id: 'log-jan10',
        kind: 'dsa_new',
        date: '2027-01-10',
        durationMin: 25,
        units: 1,
        problemId: 'lc-1',
        clientMutationId: 'm-1'
      },
      100
    );
    state = { ...state, logsByMonth: l1.nextLogsByMonth };

    // Lock an existing manual 400-minute task on Saturday Jan 16
    const locked = assignDailyTaskIntent(
      state.daily,
      '2027-01-16',
      {
        id: 'locked-manual-1',
        category: 'custom',
        title: 'Hackathon crunch',
        estimatedMin: 400,
        targetUnits: 1,
        priority: 'high',
        locked: true,
        isCustom: true,
        allocationOrigin: 'manual'
      },
      200
    );
    state = { ...state, daily: locked.nextDaily };

    const restartProposal = proposeSmartAssign({
      canonicalPlan: CANONICAL_PLAN,
      state,
      todayIst: '2027-01-16',
      weekStartDate: '2027-01-11'
    });

    expect(restartProposal.isCalmRestart).toBe(true);
    expect(restartProposal.missedDaysCount).toBe(5);
    // Sat budget scaled to 60% of 495 = 297m; locked 400m -> 0 available on Sat
    expect(restartProposal.capacityByDate['2027-01-16']?.availableMin).toBe(0);
    expect(restartProposal.unplacedRemainder.length).toBeGreaterThan(0);
  });
});
