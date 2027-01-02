import { describe, expect, it } from 'vitest';
import { PLAN } from '../plan';
import { createDefaultProfile, type DaySummary, type ProgressRecord } from './types';
import { computeMilestoneState, ROADMAP_END } from './calculations';
import { buildDsaChartSeries, buildProgressReport, buildSundayReview, computeForecast } from './progress';

function solveFirst(n: number, endDate: string): Record<string, ProgressRecord> {
  const out: Record<string, ProgressRecord> = {};
  for (let i = 0; i < n; i++) {
    const p = PLAN.dsa.newProblems[i]!;
    const d = p.isoDate && p.isoDate <= endDate ? p.isoDate : endDate;
    out[p.id] = {
      status: 'solved',
      firstSolvedDate: d,
      lastDate: d,
      attempts: 1,
      minutes: 25,
      updatedAt: i + 1
    };
  }
  return out;
}

describe('Step 7 — Progress calculations (single source of truth with Today)', () => {
  it('matches Today milestone dueByYesterday, solved, and gap exactly', () => {
    const profile = createDefaultProfile('Shabbir');
    const progress = solveFirst(36, '2027-01-15');
    const today = '2027-01-20';
    const ms = computeMilestoneState(today, progress, profile, {});
    const report = buildProgressReport(today, profile, {}, progress, {}, {}, {});

    const dsaRow = report.areaGaps.find((r) => r.area === 'dsa')!;
    expect(dsaRow.targetByToday).toBe(ms.dueByYesterday);
    expect(dsaRow.done).toBe(ms.solvedTotal);
    expect(dsaRow.gap).toBe(ms.solvedTotal - ms.dueByYesterday);
    expect(report.statusSentence).toContain(`${ms.behind}`);
    expect(report.statusSentence).toContain(`${ms.dailyNumber} a day`);
  });

  it('refuses to show a forecast before 7 days of logged data', () => {
    const days: Record<string, DaySummary> = {};
    for (let i = 1; i <= 6; i++) {
      days[`2027-01-0${i}`] = { minutes: 90, completedCount: 3 };
    }
    const f = computeForecast('2027-01-06', days, solveFirst(15, '2027-01-06'), {});
    expect(f.available).toBe(false);
    expect(f.projectedDate).toBeNull();
  });

  it('never shows a forecast date outside the plan (past 2027-08-31)', () => {
    const days: Record<string, DaySummary> = {};
    for (let i = 1; i <= 10; i++) {
      days[`2027-01-${String(i).padStart(2, '0')}`] = { minutes: 30, completedCount: 1 };
    }
    // Only 2 problems solved in 10 days => 0.2/day => > 2000 days needed => outside plan!
    const f = computeForecast('2027-01-10', days, solveFirst(2, '2027-01-10'), {});
    expect(f.available).toBe(true);
    expect(f.withinPlan).toBe(false);
    expect(f.projectedDate).toBeNull();
  });

  it('shows a valid in-plan forecast date after 7+ active days when pace finishes by 31 Aug', () => {
    const days: Record<string, DaySummary> = {};
    for (let i = 1; i <= 14; i++) {
      days[`2027-01-${String(i).padStart(2, '0')}`] = { minutes: 140, completedCount: 4 };
    }
    // 42 problems in 14 days = 3/day => 408 left => 136 days => ~2027-05-30 (inside plan!)
    const f = computeForecast('2027-01-14', days, solveFirst(42, '2027-01-14'), {});
    expect(f.available).toBe(true);
    expect(f.withinPlan).toBe(true);
    expect(f.projectedDate).not.toBeNull();
    expect(f.projectedDate! <= ROADMAP_END).toBe(true);
  });

  it('tracks original target, edited target, and actual separately in DSA chart series', () => {
    const profile = createDefaultProfile('Shabbir');
    const edits = { 'month-01': { target: 80, updatedAt: 1 } };
    const progress = solveFirst(35, '2027-01-15');
    const series = buildDsaChartSeries('2027-01-16', profile, edits, progress);

    const janEnd = series.find((p) => p.date === '2027-01-31')!;
    expect(janEnd.originalTarget).toBe(74);
    expect(janEnd.editedTarget).toBe(80);
    expect(janEnd.actual).toBeNull(); // future date after today

    const jan16 = series.find((p) => p.date === '2027-01-16')!;
    expect(jan16.actual).toBe(35);
    expect(series.some((p) => p.date === '2027-08-31' && p.originalTarget === 450)).toBe(true);
  });

  it('builds Sunday review using real week summary and preserves review key', () => {
    const profile = createDefaultProfile('Shabbir');
    const progress = solveFirst(35, '2027-01-15');
    const days: Record<string, DaySummary> = {
      '2027-01-11': { minutes: 120, completedCount: 4 },
      '2027-01-12': { minutes: 100, completedCount: 3 }
    };
    const review = buildSundayReview('2027-01-16', profile, {}, progress, {}, days);
    expect(review.weekNumber).toBe(2);
    expect(review.reviewKey).toBe('review-week-02');
    expect(review.minutesThisWeek).toBe(220);
    expect(review.activeDaysThisWeek).toBe(2);
    expect(review.areas.some((a) => a.area === 'dsa')).toBe(true);
  });

  it('extracts aptitude accuracy, mock scores, and filler words honestly from day summaries', () => {
    const profile = createDefaultProfile('Shabbir');
    const days: Record<string, DaySummary> = {
      '2027-01-12': { minutes: 90, completedCount: 2, aptitudeAccuracy: 78 },
      '2027-01-14': { minutes: 120, completedCount: 3, mockScore: 7, fillerWpm: 4.5 }
    };
    const report = buildProgressReport('2027-01-16', profile, {}, {}, {}, days, {});
    expect(report.aptitudeAccuracy).toEqual([{ date: '2027-01-12', value: 78 }]);
    expect(report.mockScores).toEqual([{ date: '2027-01-14', value: 7 }]);
    expect(report.fillerWords).toEqual([{ date: '2027-01-14', value: 4.5 }]);
  });
});