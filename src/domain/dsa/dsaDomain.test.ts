import { describe, expect, it } from 'vitest';
import { CANONICAL_PLAN } from '../../plan';
import { computeDsaSummary, evaluateSundayReSolveStatus } from './dsaDomain';
import type { WorkLog } from '../models';

function makeLog(overrides: Partial<WorkLog> & { id: string; kind: WorkLog['kind']; date: string }): WorkLog {
  return {
    durationMin: 25,
    units: 1,
    status: 'active',
    clientMutationId: `mut-${overrides.id}`,
    createdAtMs: 1000,
    ...overrides
  };
}

describe('DSA Domain: 450 vs 50 Aug, Hard 7-Day Rule & Sunday 3-of-5 Pause', () => {
  it('separates 450 new problems from Sunday re-solves and August timed re-solves', () => {
    const logs: WorkLog[] = [
      makeLog({ id: 'n1', kind: 'dsa_new', date: '2027-01-10', problemId: 'lc-1' }),
      makeLog({ id: 'r1', kind: 'dsa_resolve', date: '2027-01-17', problemId: 'lc-1' }), // must NOT inflate solvedNewCount
      makeLog({ id: 'a1', kind: 'dsa_resolve', date: '2027-08-05', problemId: CANONICAL_PLAN.dsa.augResolves[0]!.id })
    ];

    const summary = computeDsaSummary(CANONICAL_PLAN, logs, {}, '2027-08-10');
    expect(summary.solvedNewCount).toBe(1);
    expect(summary.augReSolvedCount).toBe(1);
    expect(summary.totalResolveLogs).toBe(2);
  });

  it('tracks 7-day re-solve reminder for hard problems LC 493, 410, and 4 until resolved after solve date', () => {
    const logs: WorkLog[] = [
      makeLog({ id: 'h1', kind: 'dsa_new', date: '2027-01-20', problemId: 'lc-493' }),
      makeLog({ id: 'h2', kind: 'dsa_new', date: '2027-01-25', problemId: 'lc-410' }),
      makeLog({ id: 'hr', kind: 'dsa_resolve', date: '2027-01-27', problemId: 'lc-493' })
    ];

    const summary = computeDsaSummary(CANONICAL_PLAN, logs, {}, '2027-02-02');
    // 493 is resolved on Jan 27, only 410 remains pending & due Feb 1 <= Feb 2
    expect(summary.pendingHardReviews).toHaveLength(1);
    expect(summary.pendingHardReviews[0]).toEqual({
      problemId: 'lc-410',
      leetcodeNumber: 410,
      solvedDate: '2027-01-25',
      dueDate: '2027-02-01',
      isDueOrOverdue: true
    });
  });

  it('evaluates Sunday 5-problem target and triggers 2-day pause recommendation strictly when < 3 completed', () => {
    // 2027-01-10 is Sunday; 2027-01-11 is Monday
    const twoCompletedLogs: WorkLog[] = [
      makeLog({ id: 's1', kind: 'dsa_resolve', date: '2027-01-10', units: 2 })
    ];
    const monCheck = evaluateSundayReSolveStatus('2027-01-11', twoCompletedLogs);
    expect(monCheck?.targetCount).toBe(5);
    expect(monCheck?.completedCount).toBe(2);
    expect(monCheck?.shouldRecommendTwoDayPause).toBe(true);
    expect(monCheck?.explanation).toContain('2 of 5');

    const threeCompletedLogs: WorkLog[] = [
      makeLog({ id: 's2', kind: 'dsa_resolve', date: '2027-01-10', units: 3 })
    ];
    const passCheck = evaluateSundayReSolveStatus('2027-01-11', threeCompletedLogs);
    expect(passCheck?.completedCount).toBe(3);
    expect(passCheck?.shouldRecommendTwoDayPause).toBe(false);
  });
});
