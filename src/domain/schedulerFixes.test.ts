import { describe, expect, it } from 'vitest';
import { PLAN } from '../plan';
import { createDefaultProfile, type ProgressRecord } from './types';
import {
  buildDayPlan,
  computeWeekSummary,
  getDayOfWeek,
  listDatesInRange
} from './calculations';

const PROFILE = createDefaultProfile('Shabbir');

function solvedFirstN(count: number, maxDate: string): Record<string, ProgressRecord> {
  const out: Record<string, ProgressRecord> = {};
  for (let i = 0; i < count; i++) {
    const p = PLAN.dsa.newProblems[i]!;
    out[p.id] = {
      status: 'solved',
      firstSolvedDate: p.isoDate && p.isoDate <= maxDate ? p.isoDate : maxDate,
      lastDate: maxDate,
      attempts: 1,
      minutes: 28,
      updatedAt: 100 + i
    };
  }
  return out;
}

describe('Scheduler & weekly routine fixes (failing tests first)', () => {
  it('1. always schedules the first unfinished development video (earlier weeks first) and DSA problem, never skipping by date', () => {
    const progress = solvedFirstN(35, '2027-01-15');
    // Mark all Week 1 videos (0..8) and Week 2 dev-lec-9 done; 10 is the first unfinished!
    const withEarlierDone: Record<string, ProgressRecord> = { ...progress };
    for (let i = 0; i <= 9; i++) {
      withEarlierDone[`dev-lec-${i}`] = { status: 'done', lastDate: '2027-01-12', attempts: 1, minutes: 20, updatedAt: i + 1 };
    }
    const plan = buildDayPlan('2027-01-16', PROFILE, {}, withEarlierDone, {});
    const devIds = plan.items.filter((i) => i.area === 'development').map((i) => i.sourceId);
    expect(devIds[0]).toBe('dev-lec-10');

    // On 2027-01-20 with 36 solved (0..35), first unfinished DSA problem is index 36 (lc-169), not lc-54
    const p36 = solvedFirstN(36, '2027-01-15');
    const jan20 = buildDayPlan('2027-01-20', PROFILE, {}, p36, {});
    const dsaIds = jan20.items.filter((i) => i.area === 'dsa').map((i) => i.sourceId);
    expect(dsaIds[0]).toBe('lc-169');
  });

  it('2. prioritizes overdue videos from earlier weeks first, capped to routine dev time (6 on weekend), and reports remaining behind', () => {
    const progress = solvedFirstN(35, '2027-01-15');
    const plan = buildDayPlan('2027-01-16', PROFILE, {}, progress, {});
    const devIds = plan.items.filter((i) => i.area === 'development').map((i) => i.sourceId);
    expect(devIds).toEqual(['dev-lec-0', 'dev-lec-1', 'dev-lec-2', 'dev-lec-3', 'dev-lec-4', 'dev-lec-5']);
    expect(plan.devBehind?.overdueFromEarlierWeeks).toBe(9);
    expect(plan.devBehind?.stillBehindAfterToday).toBe(11);
  });

  it('3. sets weekly re-solve target = daily re-solves + Sunday 5 (11 in week 2) and schedules none when nothing is solved yet', () => {
    const wk2 = computeWeekSummary('2027-01-16', PROFILE, {}, {}, {});
    expect(wk2.areas.find((a) => a.area === 'resolve')?.target).toBe(11);

    // Day 1 with empty progress: NO re-solve scheduled!
    const day1 = buildDayPlan('2027-01-01', PROFILE, {}, {}, {});
    expect(day1.items.some((i) => i.area === 'resolve')).toBe(false);
    expect(day1.overflow.some((i) => i.area === 'resolve')).toBe(false);
  });

  it('4. marks Development as Today on 1 Jan and matches weekly routine for every area on all 243 dates', () => {
    const wk1Jan1 = computeWeekSummary('2027-01-01', PROFILE, {}, {}, {});
    expect(wk1Jan1.areas.find((a) => a.area === 'development')?.isTodayArea).toBe(true);

    for (const d of listDatesInRange('2027-01-01', '2027-08-31')) {
      const dow = getDayOfWeek(d);
      const wk = computeWeekSummary(d, PROFILE, {}, {}, {});
      const byArea = new Map(wk.areas.map((a) => [a.area, a]));
      const isMay = d >= '2027-05-01' && d <= '2027-05-31';
      const isMst = (d >= '2027-03-01' && d <= '2027-03-07') || (d >= '2027-04-11' && d <= '2027-04-18');
      const isAug = d >= '2027-08-01';

      if (byArea.has('development')) {
        expect(byArea.get('development')!.isTodayArea, `${d} dev`).toBe(!isMay && !isMst && !isAug);
      }
      if (byArea.has('coreCs')) {
        expect(byArea.get('coreCs')!.isTodayArea, `${d} coreCs`).toBe(dow === 1 || dow === 3 || dow === 0 || dow === 6);
      }
      if (byArea.has('aptitude')) {
        expect(byArea.get('aptitude')!.isTodayArea, `${d} aptitude`).toBe(dow === 2 || dow === 4 || dow === 0 || dow === 6);
      }
      if (byArea.has('applications')) {
        expect(byArea.get('applications')!.isTodayArea, `${d} apps`).toBe(dow === 5 || dow === 0 || dow === 6);
      }
      if (byArea.has('dsa')) {
        expect(byArea.get('dsa')!.isTodayArea, `${d} dsa`).toBe(!isAug);
      }
      if (byArea.has('recording')) {
        expect(byArea.get('recording')!.isTodayArea, `${d} rec`).toBe(d <= '2027-05-02');
      }
    }
  });
});
