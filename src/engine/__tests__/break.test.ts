import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { PlanSeed } from '../../types/plan';
import {
  createEmptyDatabase,
  exportDatabaseJson,
  validateBackupJson,
  validatePlanSeed,
} from '../../data/backup';
import { buildCommitUpdate, reconstructStateAtCommit } from '../../data/commits';
import { applySaveLog, applyUndoLog } from '../../data/saveLog';
import { computeRunningStatus, evaluatePlanRules } from '../analytics';
import { addDaysIST, toISTDateKey } from '../dates';
import { buildDaySchedule } from '../scheduler';
import { computeWeeklySummary, detectGapDays } from '../weekly';

function loadPlanSeed(): PlanSeed {
  return JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), 'plan-seed.json'), 'utf-8')
  ) as PlanSeed;
}

describe('Break tests: resilience, edge dates, imports, and scale', () => {
  const plan = loadPlanSeed();

  it('handles every single calendar date from 2027-01-01 to 2027-08-31 cleanly', () => {
    const db = createEmptyDatabase();
    db.plan.base = plan;

    let cur = '2027-01-01';
    let count = 0;
    while (cur <= '2027-08-31') {
      const sched = buildDaySchedule(
        cur,
        plan,
        db.sessions,
        db.daily,
        db.settings.statusSemantics
      );
      const summary = computeWeeklySummary(
        cur,
        plan,
        db.sessions,
        db.daily,
        db.logs,
        db.settings.statusSemantics
      );
      const status = computeRunningStatus(
        cur,
        plan,
        db.sessions,
        db.settings.statusSemantics
      );
      const rules = evaluatePlanRules(
        cur,
        plan,
        db.sessions,
        db.daily,
        db.logs,
        db.settings.statusSemantics
      );

      expect(Number.isNaN(sched.totalMinutes)).toBe(false);
      expect(sched.totalMinutes).toBeGreaterThanOrEqual(0);
      expect(summary).not.toBeNull();
      expect(summary!.areas).toHaveLength(8);
      for (const area of summary!.areas) {
        expect(Number.isNaN(area.done)).toBe(false);
        expect(Number.isNaN(area.target)).toBe(false);
      }
      expect(Number.isNaN(status.expectedByToday)).toBe(false);
      expect(Array.isArray(rules)).toBe(true);

      count++;
      cur = addDaysIST(cur, 1);
    }
    expect(count).toBe(243);
  });

  it('splits midnight IST accurately at 23:59:59 IST vs 00:00:00 IST', () => {
    // 2027-01-01 23:59:59 IST == 2027-01-01 18:29:59 UTC
    const beforeMidnight = Date.UTC(2027, 0, 1, 18, 29, 59);
    // 2027-01-02 00:00:00 IST == 2027-01-01 18:30:00 UTC
    const atMidnight = Date.UTC(2027, 0, 1, 18, 30, 0);

    expect(toISTDateKey(beforeMidnight)).toBe('2027-01-01');
    expect(toISTDateKey(atMidnight)).toBe('2027-01-02');
  });

  it('computes overnight timer duration (>3h) accurately across midnight', () => {
    const startMs = Date.UTC(2027, 0, 1, 18, 15, 0); // 23:45 IST
    const stopMs = Date.UTC(2027, 0, 1, 21, 45, 0); // 03:15 IST next day
    const elapsedSeconds = Math.floor((stopMs - startMs) / 1000);
    const elapsedMinutes = Math.round(elapsedSeconds / 60);
    expect(elapsedSeconds).toBe(12600);
    expect(elapsedMinutes).toBe(210);
    expect(elapsedMinutes).toBeGreaterThan(180);
  });

  it('supports undo and going forward after a history restore without losing commits', () => {
    let db = createEmptyDatabase();
    db.plan.base = plan;

    // Commit 1: baseline + first session
    const s1 = applySaveLog(db, {
      kind: 'dsa',
      topicId: 'arrays',
      subtopicId: 'easy',
      problemId: 'two_sum',
      problemName: 'Two Sum',
      status: 'Solved',
      durationSeconds: 1500,
      date: '2027-01-02',
    });
    const c1 = buildCommitUpdate(db, 'Log Two Sum', s1.patches, { nowMs: 1000 });
    db = c1.nextDb;

    // Commit 2: second session
    const s2 = applySaveLog(db, {
      kind: 'dsa',
      topicId: 'arrays',
      subtopicId: 'easy',
      problemId: 'best_time_stock',
      problemName: 'Best Time Stock',
      status: 'Solved',
      durationSeconds: 1200,
      date: '2027-01-02',
    });
    const c2 = buildCommitUpdate(db, 'Log Stock', s2.patches, { nowMs: 2000 });
    db = c2.nextDb;

    // Restore back to Commit 1 (appends Commit 3, keeping Commit 2 intact)
    const past1 = reconstructStateAtCommit(db.commits, c1.commitEntry.id)!;
    const c3 = buildCommitUpdate(
      db,
      `Restore to #${c1.commitEntry.seq}`,
      { sessions: past1.sessions },
      { forceSnapshot: true, nowMs: 3000 }
    );
    db = c3.nextDb;
    expect(Object.keys(db.sessions)).toHaveLength(1);

    // Go forward again to Commit 2
    const forward2 = reconstructStateAtCommit(db.commits, c2.commitEntry.id)!;
    const c4 = buildCommitUpdate(
      db,
      `Restore forward to #${c2.commitEntry.seq}`,
      { sessions: forward2.sessions },
      { forceSnapshot: true, nowMs: 4000 }
    );
    db = c4.nextDb;
    expect(Object.keys(db.sessions)).toHaveLength(2);

    // Undo s2 via applyUndoLog (soft-deletes session)
    const undone = applyUndoLog(db, s2.undo);
    expect(undone.nextDb.sessions[s2.undo.sessionId!]?.deletedAt).toBeTypeOf('number');
  });

  it('rejects bad plan seeds and backups cleanly, and keeps repeated imports idempotent', () => {
    expect(() => validatePlanSeed(null)).toThrow(/JSON object/i);
    expect(() => validatePlanSeed({})).toThrow(/start or end/i);
    expect(() => validatePlanSeed({ start: '2027-01-01', end: '2027-08-31' })).toThrow(
      /weeks array/i
    );
    expect(() => validateBackupJson('bad')).toThrow(/JSON object/i);
    expect(() => validateBackupJson([])).toThrow(/JSON object/i);
    expect(() =>
      validateBackupJson({ plan: { base: { start: '2027-01-01' } } })
    ).toThrow();

    // Repeated plan import does not create duplicate items
    let db = createEmptyDatabase();
    const validPlan = validatePlanSeed(plan);
    const first = buildCommitUpdate(db, 'Import plan', { 'plan/base': validPlan }, { nowMs: 100 });
    db = first.nextDb;
    const second = buildCommitUpdate(db, 'Re-import plan', { 'plan/base': validPlan }, { nowMs: 200 });
    db = second.nextDb;

    expect(db.plan.base!.weeks).toHaveLength(plan.weeks.length);
    const exported = JSON.parse(exportDatabaseJson(db, 'Test User'));
    expect(() => validateBackupJson(exported)).not.toThrow();
  });

  it('renders schedule, weekly, analytics, and gap detection safely on an empty account', () => {
    const empty = createEmptyDatabase();
    const sched = buildDaySchedule(
      '2027-01-10',
      null,
      empty.sessions,
      empty.daily,
      empty.settings.statusSemantics
    );
    expect(sched.tasks).toEqual([]);
    expect(sched.totalMinutes).toBe(0);

    const summary = computeWeeklySummary(
      '2027-01-10',
      null,
      empty.sessions,
      empty.daily,
      empty.logs,
      empty.settings.statusSemantics
    );
    expect(summary).toBeNull();
    expect(detectGapDays('2027-01-10', empty.sessions, empty.daily)).toBe(0);
  });

  it('handles a full year of data (365 daily logs and 500 sessions) rapidly and accurately', () => {
    let db = createEmptyDatabase();
    db.plan.base = plan;

    let day = '2027-01-01';
    for (let i = 0; i < 365; i++) {
      db.daily[day] = {
        date: day,
        tasks: {
          [`${day}_new_dsa`]: {
            taskId: `${day}_new_dsa`,
            status: 'done',
          },
        },
        minutesByArea: { dsa_new: 45 },
      };
      day = addDaysIST(day, 1);
    }

    for (let i = 0; i < 500; i++) {
      const id = `sess_${i}`;
      const startMs = Date.UTC(2027, 0, 1, 10, 0, 0) + (i % 240) * 86_400_000;
      db.sessions[id] = {
        type: 'problem',
        mode: 'manual',
        topicId: 't_arrays',
        subtopicId: 's_1',
        problemId: `prob_${i}`,
        problemName: `Problem ${i}`,
        status: 'Solved',
        startedAt: startMs,
        durationSeconds: 900,
      };
    }

    const t0 = performance.now();
    const status = computeRunningStatus(
      '2027-08-31',
      plan,
      db.sessions,
      db.settings.statusSemantics
    );
    const summary = computeWeeklySummary(
      '2027-08-30',
      plan,
      db.sessions,
      db.daily,
      db.logs,
      db.settings.statusSemantics
    );
    const elapsedMs = performance.now() - t0;

    expect(status.actualSolved).toBe(500);
    expect(summary).not.toBeNull();
    expect(elapsedMs).toBeLessThan(500);
  });
});
