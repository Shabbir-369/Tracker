import { describe, expect, it } from 'vitest';
import {
  addDaysIst,
  classifyRoadmapPhase,
  countConsecutiveMissedDays,
  diffDaysIst,
  getCanonicalWeekForDate,
  getDayCalendarMode,
  getMonthBounds,
  isSundayIst,
  toIstDateString
} from './istDate';
import type { WorkLog } from '../models';

describe('IST Date Engine & College Calendar Boundaries', () => {
  it('handles UTC to Asia/Kolkata midnight boundary accurately (+05:30)', () => {
    // 2027-01-01T18:29:59Z == 2027-01-01 23:59:59 IST
    const justBeforeMidnight = Date.parse('2027-01-01T18:29:59Z');
    // 2027-01-01T18:30:00Z == 2027-01-02 00:00:00 IST
    const exactMidnightIst = Date.parse('2027-01-01T18:30:00Z');

    expect(toIstDateString(justBeforeMidnight)).toBe('2027-01-01');
    expect(toIstDateString(exactMidnightIst)).toBe('2027-01-02');
  });

  it('maps canonical Weeks 1..17 accurately including 10-day Week 1 and post-Wk-17 May+', () => {
    const wk1Start = getCanonicalWeekForDate('2027-01-01');
    const wk1End = getCanonicalWeekForDate('2027-01-10');
    const wk2Start = getCanonicalWeekForDate('2027-01-11');
    const wk17End = getCanonicalWeekForDate('2027-05-02');
    const mayPost = getCanonicalWeekForDate('2027-05-03');

    expect(wk1Start).toEqual({
      weekNumber: 1,
      startDate: '2027-01-01',
      endDate: '2027-01-10',
      isCanonicalWeeklyTablePeriod: true
    });
    expect(wk1End?.weekNumber).toBe(1);
    expect(wk2Start?.weekNumber).toBe(2);
    expect(wk17End).toEqual({
      weekNumber: 17,
      startDate: '2027-04-26',
      endDate: '2027-05-02',
      isCanonicalWeeklyTablePeriod: true
    });
    expect(mayPost?.weekNumber).toBe(18);
    expect(mayPost?.isCanonicalWeeklyTablePeriod).toBe(false);
  });

  it('separates MST-1, MST-2, Moonstone Fest, blocked dates, and configurable May End-sems', () => {
    const overrides = {
      mayEndSemStart: '2027-05-10',
      mayEndSemEnd: '2027-05-24',
      moonstoneCapacityPct: 50,
      sundayMaxCapacityPct: 65,
      mstDailyCapMin: 60,
      restartDay1Pct: 60
    };
    const blocked = { '2027-02-19': { reason: 'Family', blockedAtMs: 1 } };

    expect(getDayCalendarMode('2027-02-04', overrides, blocked)).toBe('moonstone_fest');
    expect(getDayCalendarMode('2027-02-19', overrides, blocked)).toBe('blocked');
    expect(getDayCalendarMode('2027-03-01', overrides, blocked)).toBe('mst1');
    expect(getDayCalendarMode('2027-04-11', overrides, blocked)).toBe('mst2');
    expect(getDayCalendarMode('2027-05-05', overrides, blocked)).toBe('normal');
    expect(getDayCalendarMode('2027-05-15', overrides, blocked)).toBe('may_end_sem');
  });

  it('computes month boundaries, roadmap phases, Sundays, and consecutive missed days', () => {
    expect(getMonthBounds('2027-02')).toEqual({ startDate: '2027-02-01', endDate: '2027-02-28' });
    expect(classifyRoadmapPhase('2026-12-31')).toBe('before_roadmap');
    expect(classifyRoadmapPhase('2027-08-31')).toBe('in_roadmap');
    expect(classifyRoadmapPhase('2027-09-01')).toBe('post_roadmap');
    expect(isSundayIst('2027-01-10')).toBe(true);
    expect(diffDaysIst(addDaysIst('2027-02-28', 1), '2027-02-28')).toBe(1);

    const logs: WorkLog[] = [
      {
        id: 'l1',
        kind: 'dsa_new',
        date: '2027-01-10',
        durationMin: 30,
        units: 1,
        status: 'active',
        clientMutationId: 'm1',
        createdAtMs: 1
      }
    ];
    expect(countConsecutiveMissedDays('2027-01-16', logs)).toBe(5);
  });
});
