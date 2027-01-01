import { describe, expect, it } from 'vitest';
import { CANONICAL_PLAN } from '../../plan';
import { createDefaultMutableState } from '../../data/bootstrap';
import { createWorkLogMutation } from '../logs/workLogEngine';
import { computeAnalyticsSnapshot } from './metrics';
import { computePerMetricForecast } from './forecast';

describe('Unified Per-Metric Analytics, Forecasts & Application Stats', () => {
  it('computes independent weekly/monthly metrics, synchronized catch-up pace, and excludes unlogged tags & custom todos', () => {
    let state = createDefaultMutableState(100);
    // Inject fake unlogged solved problem -> must count as 0!
    state.dsaProblems['lc-1'] = {
      problemId: 'lc-1',
      cachedStatusFromLogs: 'solved',
      updatedAtMs: 100
    };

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
    expect(snap.dsa.solvedNewCount).toBe(10);
    expect(snap.nextMilestone.dsaTarget).toBe(74);
    expect(snap.nextMilestone.remaining).toBe(64);
    expect(snap.nextMilestone.dailyCatchUpRequired).toBe(4);
    expect(snap.weeklyProgress[0]?.metrics.dsa_new.target).toBe(23);
    expect(snap.weeklyProgress[0]?.metrics.dsa_new.actual).toBe(10);
    expect(snap.weeklyProgress[0]?.metrics.dsa_new.pct).toBe(43);
    // Notice SQL target in Week 1 is 0 -> pct is null (never mixed or inflated)
    expect(snap.weeklyProgress[0]?.metrics.sql.target).toBe(0);
    expect(snap.weeklyProgress[0]?.metrics.sql.pct).toBeNull();
  });

  it('prevents 100% Aptitude or Dev progress from concealing < 80% DSA progress across two consecutive weeks', () => {
    let state = createDefaultMutableState(100);

    // Complete 100% of Dev & Aptitude in Wk 1 (Jan 1-10) and Wk 2 (Jan 11-17),
    // but only 5/23 DSA in Wk 1 (22%) and 4/18 DSA in Wk 2 (22%), and 0/5 Re-solves in both!
    const dev1 = createWorkLogMutation(
      state,
      { id: 'd1', kind: 'dev', date: '2027-01-05', durationMin: 120, units: 9, clientMutationId: 'md1' },
      10
    );
    state = { ...state, logsByMonth: dev1.nextLogsByMonth };
    const dev2 = createWorkLogMutation(
      state,
      { id: 'd2', kind: 'dev', date: '2027-01-14', durationMin: 120, units: 8, clientMutationId: 'md2' },
      20
    );
    state = { ...state, logsByMonth: dev2.nextLogsByMonth };
    const apt1 = createWorkLogMutation(
      state,
      { id: 'a1', kind: 'aptitude', date: '2027-01-06', durationMin: 90, units: 40, clientMutationId: 'ma1' },
      30
    );
    state = { ...state, logsByMonth: apt1.nextLogsByMonth };
    const apt2 = createWorkLogMutation(
      state,
      { id: 'a2', kind: 'aptitude', date: '2027-01-15', durationMin: 90, units: 40, clientMutationId: 'ma2' },
      40
    );
    state = { ...state, logsByMonth: apt2.nextLogsByMonth };

    for (let i = 0; i < 5; i++) {
      const r = createWorkLogMutation(
        state,
        {
          id: `dsa-w1-${i}`,
          kind: 'dsa_new',
          date: '2027-01-07',
          durationMin: 20,
          units: 1,
          problemId: CANONICAL_PLAN.dsa.newProblems[i]!.id,
          clientMutationId: `mw1-${i}`
        },
        50 + i
      );
      state = { ...state, logsByMonth: r.nextLogsByMonth };
    }
    for (let i = 5; i < 9; i++) {
      const r = createWorkLogMutation(
        state,
        {
          id: `dsa-w2-${i}`,
          kind: 'dsa_new',
          date: '2027-01-14',
          durationMin: 20,
          units: 1,
          problemId: CANONICAL_PLAN.dsa.newProblems[i]!.id,
          clientMutationId: `mw2-${i}`
        },
        70 + i
      );
      state = { ...state, logsByMonth: r.nextLogsByMonth };
    }

    const snap = computeAnalyticsSnapshot(CANONICAL_PLAN, state, '2027-01-19');
    expect(snap.twoWeekReview.triggered).toBe(true);

    const flaggedKeys = snap.twoWeekReview.flaggedMetrics.map((m) => m.metric);
    expect(flaggedKeys).toContain('dsa_new');
    expect(flaggedKeys).toContain('dsa_resolve');
    expect(flaggedKeys).not.toContain('dev');
    expect(flaggedKeys).not.toContain('aptitude');

    const dsaFlag = snap.twoWeekReview.flaggedMetrics.find((m) => m.metric === 'dsa_new')!;
    expect(dsaFlag.weeks).toEqual([
      { weekNumber: 1, actual: 5, target: 23, pct: 22 },
      { weekNumber: 2, actual: 4, target: 18, pct: 22 }
    ]);
    expect(dsaFlag.message).toContain('5/23');
    expect(dsaFlag.message).toContain('4/18');
  });

  it('computes per-metric 21-day forecasts independently and caps past Aug 31', () => {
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
    expect(snap.applications.submittedApplications).toBe(2);
    expect(snap.applications.repliesCount).toBe(1);
    expect(snap.applications.interviewsCount).toBe(1);
    expect(snap.applications.replyRatePct).toBe(50);
    expect(snap.applications.interviewRatePct).toBe(50);
  });
});
