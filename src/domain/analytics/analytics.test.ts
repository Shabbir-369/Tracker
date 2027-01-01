import { describe, expect, it } from 'vitest';
import { CANONICAL_PLAN } from '../../plan';
import { createDefaultMutableState } from '../../data/bootstrap';
import { createWorkLogMutation } from '../logs/workLogEngine';
import { computeAnalyticsSnapshot } from './metrics';
import { computePerMetricForecast } from './forecast';

describe('Unified Analytics, Per-Metric Forecasts & Application Stats', () => {
  it('computes weekly/monthly progress, synchronized catch-up pace, and ignores unlogged Solved tags & custom todos', () => {
    let state = createDefaultMutableState(100);
    // Inject fake unlogged solved problem -> must count as 0!
    state.dsaProblems['lc-1'] = {
      problemId: 'lc-1',
      cachedStatusFromLogs: 'solved',
      updatedAtMs: 100
    };

    // Log 10 distinct new DSA problems + 2 custom todos in Jan 1..15
    for (let i = 0; i < 10; i++) {
      const p = CANONICAL_PLAN.dsa.newProblems[i]!;
      const res = createWorkLogMutation(
        state,
        {
          id: `dsa-${i}`,
          kind: 'dsa_new',
          date: `2027-01-${String(i + 1).padStart(2, '0')}`,
          durationMin: 25,
          units: 1,
          problemId: p.id,
          clientMutationId: `mut-d-${i}`
        },
        1000 + i
      );
      state = { ...state, logsByMonth: res.nextLogsByMonth, dsaProblems: res.nextDsaProblems };
    }

    const customRes = createWorkLogMutation(
      state,
      {
        id: 'cust-1',
        kind: 'custom',
        date: '2027-01-12',
        durationMin: 30,
        units: 5,
        clientMutationId: 'mut-c-1'
      },
      2000
    );
    state = { ...state, logsByMonth: customRes.nextLogsByMonth };

    const snap = computeAnalyticsSnapshot(CANONICAL_PLAN, state, '2027-01-15');
    expect(snap.dsa.solvedNewCount).toBe(10); // Fake lc-1 not counted; custom 5 not counted
    expect(snap.nextMilestone.dsaTarget).toBe(74);
    expect(snap.nextMilestone.remaining).toBe(64);
    // Jan 15..31 = 17 days inclusive; ceil(64 / 17) = 4
    expect(snap.nextMilestone.dailyCatchUpRequired).toBe(4);
    expect(snap.weeklyProgress[0]?.dsaNewTarget).toBe(23);
    expect(snap.weeklyProgress[0]?.dsaNewActual).toBe(10);
  });

  it('triggers two-week < 80% target review suggestion [B] without modifying saved plan', () => {
    const state = createDefaultMutableState(100); // 0 logs in Wk 1 and Wk 2
    const snap = computeAnalyticsSnapshot(CANONICAL_PLAN, state, '2027-01-20');
    expect(snap.twoWeekReview.triggered).toBe(true);
    expect(snap.twoWeekReview.evaluatedWeeks).toEqual([
      { weekNumber: 1, adherencePct: 0 },
      { weekNumber: 2, adherencePct: 0 }
    ]);
  });

  it('computes per-metric 21-day forecasts independently (DSA activity never unlocks SQL forecast) and caps past Aug 31', () => {
    const dsaLogs = Array.from({ length: 10 }, (_, i) => ({
      id: `l-${i}`,
      kind: 'dsa_new' as const,
      date: `2027-02-${String(i + 1).padStart(2, '0')}`,
      durationMin: 30,
      units: 1,
      problemId: CANONICAL_PLAN.dsa.newProblems[i]!.id,
      status: 'active' as const,
      clientMutationId: `m-${i}`,
      createdAtMs: 100 + i
    }));

    // On Feb 14: 14 days elapsed in SQL phase (started Feb 1), 10 DSA study days, 0 SQL study days
    const sqlForecast = computePerMetricForecast({
      metricId: 'sql',
      label: 'LeetCode SQL 50',
      kind: 'sql',
      phaseStartDate: '2027-02-01',
      targetTotal: 50,
      actualTotal: 0,
      activeLogs: dsaLogs,
      todayIst: '2027-02-14',
      minElapsedDays: 14,
      minActiveDays: 7
    });
    expect(sqlForecast.eligible).toBe(false);
    expect(sqlForecast.activeStudyDaysInWindow).toBe(0);

    // DSA slow pace: 10 problems over 21 days from 2027-01-25..2027-02-14 -> 440 left at 0.476/day -> way past Aug 31
    const dsaSlow = computePerMetricForecast({
      metricId: 'dsa_new',
      label: 'DSA',
      kind: 'dsa_new',
      phaseStartDate: '2027-01-01',
      targetTotal: 450,
      actualTotal: 10,
      activeLogs: dsaLogs,
      todayIst: '2027-02-14',
      minElapsedDays: 14,
      minActiveDays: 7,
      distinctProblemMode: true
    });
    expect(dsaSlow.eligible).toBe(true);
    expect(dsaSlow.exceedsRoadmapHorizon).toBe(true);
    expect(dsaSlow.projectedCompletionDate).toBeNull();
  });

  it('computes application replies from explicit flags/timestamps and uses submittedApplications denominator', () => {
    const state = createDefaultMutableState(100);
    state.applications = {
      a1: {
        id: 'a1',
        company: 'Acme',
        role: 'SDE Intern',
        stage: 'To research',
        replyReceived: false,
        createdAtMs: 1,
        updatedAtMs: 1
      },
      a2: {
        id: 'a2',
        company: 'Beta',
        role: 'Backend Intern',
        stage: 'Applied',
        replyReceived: false,
        appliedAtDate: '2027-01-12',
        createdAtMs: 2,
        updatedAtMs: 2
      },
      a3: {
        id: 'a3',
        company: 'Gamma',
        role: 'Fullstack Intern',
        stage: 'Interview',
        replyReceived: true,
        appliedAtDate: '2027-01-14',
        replyReceivedAt: '2027-01-16',
        interviewAt: '2027-01-18',
        createdAtMs: 3,
        updatedAtMs: 3
      }
    };

    const snap = computeAnalyticsSnapshot(CANONICAL_PLAN, state, '2027-01-15');
    expect(snap.applications.totalCount).toBe(3);
    expect(snap.applications.submittedApplications).toBe(2); // To research excluded
    expect(snap.applications.repliesCount).toBe(1);
    expect(snap.applications.interviewsCount).toBe(1);
    expect(snap.applications.replyRatePct).toBe(50);
    expect(snap.applications.interviewRatePct).toBe(50);
  });
});
