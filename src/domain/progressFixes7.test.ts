import { describe, expect, it } from 'vitest';
import { PLAN } from '../plan';
import {
  computeMilestoneState,
  computeWeekSummary,
  getTargetCurve
} from './calculations';
import { buildDsaChartSeries, buildProgressReport } from './progress';
import { formatEventSummary, formatRestoreDescription } from './history';
import { createDefaultProfile, type EventRecord, type ProgressRecord } from './types';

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

describe('7 review fixes — unit tests (failing first)', () => {
  it('1. Progress headline covers all areas (e.g. "DSA on track. Re-solves furthest behind.")', () => {
    const profile = createDefaultProfile('Shabbir');
    const progress = solveFirst(35, '2027-01-15');
    const report = buildProgressReport('2027-01-16', profile, {}, progress, {}, {}, {});
    expect(report.statusSentence).toBe('DSA on track. Re-solves furthest behind.');
  });

  it('2. Target by today uses the same units and totals as This week (Core CS items, aptitude questions) on 16 Jan', () => {
    const profile = createDefaultProfile('Shabbir');
    const wk2 = computeWeekSummary('2027-01-16', profile, {}, {}, {});
    const coreWk = wk2.areas.find((a) => a.area === 'coreCs')!;
    const aptWk = wk2.areas.find((a) => a.area === 'aptitude')!;
    expect(coreWk.target).toBe(1);
    expect(aptWk.target).toBe(40);

    const report = buildProgressReport('2027-01-16', profile, {}, {}, {}, {}, {});
    const byArea = Object.fromEntries(report.areaGaps.map((r) => [r.area, r.targetByToday]));
    expect(byArea).toEqual({
      dsa: 35,
      resolve: 23,
      development: 14,
      recording: 15,
      coreCs: 1,
      aptitude: 68,
      sql: 0,
      applications: 3
    });
  });

  it('3. One function (getTargetCurve) drives edited targets across Today, By area, chart, and headline', () => {
    const profile = createDefaultProfile('Shabbir');
    const edits = { 'month-01': { target: 80, updatedAt: 1 } };
    const progress = solveFirst(36, '2027-01-16');

    const curve = getTargetCurve(profile, edits);
    const jan15 = curve.byDate.get('2027-01-15')!;
    expect(jan15.originalCumulative).toBe(35);
    expect(jan15.editedCumulative).toBe(38); // round(80 * 35 / 74)

    const ms = computeMilestoneState('2027-01-16', progress, profile, edits);
    expect(ms.dueByYesterday).toBe(38);
    expect(ms.behind).toBe(3); // 38 due vs 35 solved before today

    const report = buildProgressReport('2027-01-16', profile, edits, progress, {}, {}, {});
    const dsaRow = report.areaGaps.find((r) => r.area === 'dsa')!;
    expect(dsaRow.targetByToday).toBe(38);

    const series = buildDsaChartSeries('2027-01-16', profile, edits, progress);
    expect(series.find((p) => p.date === '2027-01-15')!.editedTarget).toBe(38);
    expect(series.find((p) => p.date === '2027-01-31')!.editedTarget).toBe(80);
    expect(report.statusSentence).toContain('DSA 3 behind');
  });

  it('5. formats History events and Restore confirmation in plain words', () => {
    const ev1: EventRecord = {
      id: 'e1',
      time: 1799990400000,
      path: 'progress/lc-75',
      source: 'log',
      oldValue: { status: 'attempted', minutes: 20 },
      newValue: { status: 'solved', minutes: 45 }
    };
    expect(formatEventSummary(ev1)).toBe('Sort Colors: Attempted to Solved');
    expect(formatRestoreDescription(ev1)).toContain('Sort Colors');
    expect(formatRestoreDescription(ev1)).toContain('Solved');
    expect(formatRestoreDescription(ev1)).toContain('Attempted');

    const ev2: EventRecord = {
      id: 'e2',
      time: 1799904000000,
      path: 'edits/month-01',
      source: 'plan.edit',
      oldValue: null,
      newValue: { target: 80 }
    };
    expect(formatEventSummary(ev2)).toBe('January target: 74 to 80');

    const ev3: EventRecord = {
      id: 'e3',
      time: 1799817600000,
      path: 'days/2027-01-14',
      source: 'progress.metrics',
      oldValue: { minutes: 165, completedCount: 4 },
      newValue: { minutes: 165, completedCount: 4, mockScore: 6.5 }
    };
    expect(formatEventSummary(ev3)).toBe('14 Jan scores: Mock score 6.5/10');

    const ev4: EventRecord = {
      id: 'e4',
      time: 1799731200000,
      path: 'profile',
      source: 'profile',
      oldValue: { passingYear: 2027 },
      newValue: { passingYear: 2028 }
    };
    expect(formatEventSummary(ev4)).toBe('Passing year: 2027 to 2028');
  });
});