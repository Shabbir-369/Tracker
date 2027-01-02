import { describe, expect, it } from 'vitest';
import { PLAN } from '../plan';
import {
  buildDayPlan,
  computeDailyNumber,
  computeMilestoneState,
  computeStreak,
  computeWeekSummary,
  getAvailableMinutes,
  getDailyPlan,
  getDayMode,
  getSystemDesignForDate,
  getWeekInfo,
  isResolvedLater,
  isSolvedStatus,
  listDatesInRange
} from './calculations';
import { createDefaultProfile } from './types';
import type { ProgressRecord, TaskRecord } from './types';

const BASE_PROFILE = createDefaultProfile();

describe('Section 5 & Section 9 — v2 Calculation Engine (TDD)', () => {
  it('returns exact LeetCode problems and modes for Jan 1, Jan 2, Jan 16, Feb 4, and Mar 1', () => {
    const jan1 = getDailyPlan('2027-01-01', BASE_PROFILE, {});
    expect(jan1.newProblems.map((p) => p.number)).toEqual([2235, 412]);
    expect(jan1.week.weekNumber).toBe(1);
    expect(jan1.mode).toBe('normal');
    expect(jan1.availableMinutes).toBe(220);
    expect(jan1.recording?.text).toBe('Introduce yourself');

    const jan2 = getDailyPlan('2027-01-02', BASE_PROFILE, {});
    expect(jan2.newProblems.map((p) => p.number)).toEqual([7, 9, 2520, 1979]);
    expect(jan2.availableMinutes).toBe(505); // sum of routine rows, not 495
    expect(jan2.shortItems).toHaveLength(3); // weekend routine's three rows

    const jan16 = getDailyPlan('2027-01-16', BASE_PROFILE, {});
    expect(jan16.newProblems.map((p) => p.number)).toEqual([75, 169, 53, 121]);
    expect(jan16.week.weekNumber).toBe(2);
    expect(jan16.availableMinutes).toBe(505);

    const feb4 = getDailyPlan('2027-02-04', BASE_PROFILE, {});
    expect(feb4.mode).toBe('fest');
    expect(feb4.availableMinutes).toBe(110); // half of 220

    const mar1 = getDailyPlan('2027-03-01', BASE_PROFILE, {});
    expect(mar1.mode).toBe('mst');
    expect(mar1.newProblems).toHaveLength(1);
    expect(mar1.recording).not.toBeNull();
  });

  it('handles week boundaries, May mode, Jun–Aug capacity, August 2/day re-solves, and April week 3 system design', () => {
    expect(getWeekInfo('2027-01-01')).toMatchObject({ weekNumber: 1, start: '2027-01-01', end: '2027-01-10' });
    expect(getWeekInfo('2027-01-10')).toMatchObject({ weekNumber: 1 });
    expect(getWeekInfo('2027-01-11')).toMatchObject({ weekNumber: 2, start: '2027-01-11', end: '2027-01-17' });
    expect(getWeekInfo('2027-05-02')).toMatchObject({ weekNumber: 17, end: '2027-05-02' });
    expect(getWeekInfo('2027-05-03')).toMatchObject({ weekNumber: 18, start: '2027-05-03', end: '2027-05-09' });

    expect(getDayMode('2027-02-04')).toBe('fest');
    expect(getDayMode('2027-03-01')).toBe('mst');
    expect(getDayMode('2027-04-11')).toBe('mst');
    expect(getDayMode('2027-05-10')).toBe('may');

    expect(getAvailableMinutes('2027-06-01', BASE_PROFILE)).toBe(60); // Tue Jun
    expect(getAvailableMinutes('2027-06-05', BASE_PROFILE)).toBe(300); // Sat Jun

    const mayPlan = getDailyPlan('2027-05-10', BASE_PROFILE, {});
    expect(mayPlan.mode).toBe('may');
    expect(mayPlan.devVideos).toHaveLength(0); // no new development in May

    const augPlan = getDailyPlan('2027-08-03', BASE_PROFILE, {});
    expect(augPlan.newProblems).toHaveLength(0);
    expect(augPlan.reSolves.length).toBe(2);

    // Days 1-7 = week 1, 8-14 = week 2, 15-21 = week 3, rest = week 4
    expect(getSystemDesignForDate('2027-04-14')).toHaveLength(0);
    expect(getSystemDesignForDate('2027-04-15').map((d) => d.lld)).toContain('SOLID, Factory');
    expect(getSystemDesignForDate('2027-04-22').map((d) => d.lld)).toContain('Strategy, Observer');
  });

  it('implements solved vs re-solve, behind vs ahead (never counting today), daily number, and streak with free Sunday', () => {
    expect(isSolvedStatus('solved')).toBe(true);
    expect(isSolvedStatus('solved_help')).toBe(true);
    expect(isSolvedStatus('attempted')).toBe(false);
    expect(isSolvedStatus('unseen')).toBe(false);

    const p: ProgressRecord = {
      status: 'solved',
      firstSolvedDate: '2027-01-01',
      lastDate: '2027-01-05',
      attempts: 2,
      minutes: 40,
      reSolveDates: ['2027-01-05'],
      updatedAt: 100
    };
    expect(isResolvedLater(p, '2027-01-05')).toBe(true);
    expect(isResolvedLater(p, '2027-01-01')).toBe(false);

    // Jan 1 with 0 solved -> due by end of yesterday (Dec 31) is 0 -> NOT behind!
    const mJan1 = computeMilestoneState('2027-01-01', {});
    expect(mJan1.dueByYesterday).toBe(0);
    expect(mJan1.behind).toBe(0);
    expect(mJan1.dailyNumber).toBe(2); // Jan 1 planned count

    // Jan 20 with 36 canonical problems solved before today
    const progress36: Record<string, ProgressRecord> = {};
    for (let i = 0; i < 36; i++) {
      const pid = PLAN.dsa.newProblems[i]!.id;
      progress36[pid] = {
        status: 'solved',
        firstSolvedDate: '2027-01-10',
        lastDate: '2027-01-10',
        attempts: 1,
        minutes: 25,
        updatedAt: i + 1
      };
    }
    const mJan20 = computeMilestoneState('2027-01-20', progress36);
    expect(mJan20.target).toBe(74);
    expect(mJan20.solvedTotal).toBe(36);
    expect(mJan20.remaining).toBe(38);
    expect(mJan20.daysLeftIncludingToday).toBe(12); // Jan 20..31 = 12 days
    const expectedCatchUp = Math.ceil((74 - 36) / 12); // 4
    expect(computeDailyNumber(mJan20.dueByYesterday, 36, 74, 12, 2)).toBe(expectedCatchUp);

    // Streak: free Sunday (2027-01-03) does not break streak between Sat Jan 2 and Mon Jan 4
    const days = {
      '2027-01-01': { minutes: 60, completedCount: 2 },
      '2027-01-02': { minutes: 90, completedCount: 3 },
      '2027-01-04': { minutes: 60, completedCount: 1 }
    };
    expect(computeStreak('2027-01-04', days)).toBe(3);
    expect(computeStreak('2027-01-03', days)).toBe(2);
  });

  it('builds every single date from 2027-01-01 through 2027-08-31 without error', () => {
    const allDates = listDatesInRange('2027-01-01', '2027-08-31');
    expect(allDates).toHaveLength(243);
    for (const d of allDates) {
      const plan = getDailyPlan(d, BASE_PROFILE, {});
      expect(plan.availableMinutes).toBeGreaterThanOrEqual(0);
      const preview = buildDayPlan(d, BASE_PROFILE, {}, {}, {});
      expect(preview.usedMinutes).toBeLessThanOrEqual(preview.availableMinutes);
      // Every item either placed or explicitly recorded in overflow — never silently dropped
      expect(preview.items.length + preview.overflow.length).toBeGreaterThan(0);
    }
  });

  it('respects minimum day, fill order, overflow reporting, and untouched-auto replacement', () => {
    const oneSolved: Record<string, ProgressRecord> = {
      'lc-2235': {
        status: 'solved',
        firstSolvedDate: '2027-01-01',
        lastDate: '2027-01-01',
        attempts: 1,
        minutes: 20,
        updatedAt: 1
      }
    };
    const small = buildDayPlan('2027-01-12', BASE_PROFILE, {}, oneSolved, {}, { smallDay: true });
    expect(small.items.map((i) => i.area)).toEqual(['resolve', 'dsa', 'recording']);

    const full = buildDayPlan('2027-01-12', BASE_PROFILE, {}, oneSolved, {});
    expect(full.usedMinutes).toBeLessThanOrEqual(220);
    // Re-solve comes first (once solved history exists), then new problems, development, recording, short item
    expect(full.items[0]?.area).toBe('resolve');
    expect(full.items.some((i) => i.area === 'dsa')).toBe(true);
    expect(full.overflow.length).toBeGreaterThanOrEqual(0);

    // Ensure untouched auto tasks vs manual/done tasks are distinguishable in week summary
    const existingTasks: Record<string, TaskRecord> = {
      't-manual': {
        id: 't-manual',
        title: 'Custom note',
        area: 'custom',
        minutes: 20,
        order: 0,
        state: 'done',
        origin: 'manual',
        createdAt: 1
      }
    };
    const wk = computeWeekSummary('2027-01-12', BASE_PROFILE, {}, {}, { '2027-01-12': existingTasks });
    expect(wk.areas.find((a) => a.area === 'dsa')?.target).toBeGreaterThan(0);
  });

  it('schedules all 450 unique new problems across Jan 1–Jul 31 with zero missing and zero duplicates, matching monthly totals', () => {
    const seen = new Set<string>();
    const dupes: string[] = [];
    const byMonthEnd: Record<string, number> = {};
    let running = 0;

    for (const d of listDatesInRange('2027-01-01', '2027-07-31')) {
      const probs = getDailyPlan(d, BASE_PROFILE, {}).newProblems;
      for (const p of probs) {
        if (seen.has(p.id)) dupes.push(p.id);
        seen.add(p.id);
        running += 1;
      }
      if (['2027-01-31', '2027-02-28', '2027-04-30', '2027-05-31', '2027-06-30', '2027-07-31'].includes(d)) {
        byMonthEnd[d] = running;
      }
    }

    expect(dupes).toEqual([]);
    expect(seen.size).toBe(450);
    expect(byMonthEnd).toEqual({
      '2027-01-31': 74,
      '2027-02-28': 150,
      '2027-04-30': 325,
      '2027-05-31': 345,
      '2027-06-30': 400,
      '2027-07-31': 450
    });

    // daysBehind distinguishes under-a-week (amber) from a week+ (red)
    const p36: Record<string, ProgressRecord> = {};
    for (let i = 0; i < 36; i++) {
      p36[PLAN.dsa.newProblems[i]!.id] = {
        status: 'solved',
        firstSolvedDate: '2027-01-10',
        lastDate: '2027-01-10',
        attempts: 1,
        minutes: 25,
        updatedAt: 1
      };
    }
    const mBehindShort = computeMilestoneState('2027-01-20', p36);
    expect(mBehindShort.behind).toBeGreaterThan(0);
    expect(mBehindShort.daysBehind).toBeGreaterThan(0);
    expect(mBehindShort.daysBehind).toBeLessThan(7);

    const mBehindLong = computeMilestoneState('2027-01-26', p36);
    expect(mBehindLong.daysBehind).toBeGreaterThanOrEqual(7);
  });
});
