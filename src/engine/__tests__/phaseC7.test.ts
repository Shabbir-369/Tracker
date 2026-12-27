import { describe, expect, it } from 'vitest';
import { createEmptyDatabase } from '../../data/backup';
import { applySaveLog } from '../../data/saveLog';
import { parseISTDateToUtcMs } from '../dates';
import * as dsaEngine from '../dsa';

describe('Phase C7: hours & streak include every log kind and Sunday off never breaks streak', () => {
  it('sums logged minutes/hours across sessions, development, aptitude, coreCs, sql, prs, mocks, and recording', () => {
    let db = createEmptyDatabase();
    const jan5 = '2027-01-05';
    const jan5Ms = parseISTDateToUtcMs(jan5) + 10 * 3600_000;

    db = applySaveLog(db, { kind: 'dsa', date: jan5, problemName: 'Two Sum', status: 'Solved', durationSeconds: 1200, startedAt: jan5Ms }, jan5Ms).nextDb;
    db = applySaveLog(db, { kind: 'development', date: jan5, module: 'Auth', minutes: 60 }, jan5Ms).nextDb;
    db = applySaveLog(db, { kind: 'aptitude', date: jan5, topic: 'Percentages', attempted: 20, correct: 18, minutes: 30 }, jan5Ms).nextDb;
    db = applySaveLog(db, { kind: 'sql', date: jan5, problemName: 'Nth Salary', solvedWithoutHelp: true, minutes: 25 }, jan5Ms).nextDb;
    db = applySaveLog(db, { kind: 'core_cs', date: jan5, subject: 'OS', topic: 'Deadlocks', answeredAloud: true, minutes: 30 }, jan5Ms).nextDb;
    db = applySaveLog(db, { kind: 'pr', date: jan5, repo: 'app', title: 'Fix bug', status: 'merged', minutes: 45 }, jan5Ms).nextDb;
    db = applySaveLog(db, { kind: 'mock', date: jan5, mockKind: 'oa_mock', scorePct: 80, minutes: 60 }, jan5Ms).nextDb;
    db = applySaveLog(db, { kind: 'recording', date: jan5, fillerWpm: 3, minutes: 10 }, jan5Ms).nextDb;

    const collectFn = (dsaEngine as Record<string, unknown>).collectLoggedActivity as (
      sessions: typeof db.sessions,
      logs: typeof db.logs,
      daily: typeof db.daily,
      upTo?: string
    ) => { totalSeconds: number; minutesByDate: Record<string, number>; activeDates: string[] };
    expect(typeof collectFn).toBe('function');

    const activity = collectFn(db.sessions, db.logs, db.daily, jan5);
    expect(activity.minutesByDate[jan5]).toBe(280); // 20+60+30+25+30+45+60+10
    expect(activity.totalSeconds).toBe(280 * 60);
  });

  it('counts every log kind toward streak and never breaks streak on Sunday off', () => {
    let db = createEmptyDatabase();
    const fri = '2027-01-01';
    const sat = '2027-01-02';
    // Sunday 2027-01-03 is completely OFF
    const mon = '2027-01-04';

    db = applySaveLog(db, { kind: 'development', date: fri, module: 'HTML', minutes: 45 }).nextDb;
    db = applySaveLog(db, { kind: 'sql', date: sat, problemName: 'Joins', solvedWithoutHelp: true, minutes: 20 }).nextDb;

    const streakFn = dsaEngine.computeStudyStreak as (
      s: typeof db.sessions,
      todayKey: string,
      logs?: typeof db.logs,
      daily?: typeof db.daily
    ) => { current: number; longest: number };

    // On Sunday evening with Sunday off -> streak stays 2
    expect(streakFn(db.sessions, '2027-01-03', db.logs, db.daily)).toEqual({
      current: 2,
      longest: 2,
    });

    // On Monday before logging -> Sunday off STILL did not break Friday-Saturday streak!
    expect(streakFn(db.sessions, mon, db.logs, db.daily)).toEqual({
      current: 2,
      longest: 2,
    });

    // Log aptitude on Monday -> streak continues to 3
    db = applySaveLog(db, { kind: 'aptitude', date: mon, topic: 'Ratio', attempted: 10, correct: 9, minutes: 25 }).nextDb;
    expect(streakFn(db.sessions, mon, db.logs, db.daily)).toEqual({
      current: 3,
      longest: 3,
    });
  });
});
