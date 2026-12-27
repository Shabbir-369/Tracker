import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { PlanSeed } from '../../types/plan';
import type { DailyLog } from '../../types/logs';
import type { SessionRecord, StatusSemantic } from '../../types/tracker';
import { createEmptyDatabase } from '../../data/backup';
import { applySaveLog } from '../../data/saveLog';
import { parseISTDateToUtcMs } from '../dates';
import { buildDaySchedule, isTaskCompleted } from '../scheduler';

const plan = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'plan-seed.json'), 'utf-8')
) as PlanSeed;

const DEFAULT_SEMANTICS: Record<string, StatusSemantic> = {
  'Not Touched': 'neutral',
  Attempted: 'attempted',
  'Solved with Hint': 'solved_hint',
  Solved: 'solved',
  'Revisit Later': 'revisit',
};

describe('Phase B1: custom, split-week, restart-day, and rescheduled DSA tasks complete from logs or Done', () => {
  it('completes custom non-personal and personal DSA todos from Done or from DSA logs', () => {
    const db0 = createEmptyDatabase();
    db0.plan.base = plan;
    const dateKey = '2027-01-20';
    const jan20Ms = parseISTDateToUtcMs(dateKey) + 10 * 3600 * 1000;

    // 1) Personal custom todo with area dsa_new marked Done directly via task_status
    const withTodo = applySaveLog(db0, {
      kind: 'add_todo',
      date: dateKey,
      todo: {
        id: 'custom_dsa_1',
        title: 'Custom DSA practice',
        estimateMinutes: 30,
        area: 'dsa_new',
        isCustom: true,
      },
    }).nextDb;

    const doneByClick = applySaveLog(withTodo, {
      kind: 'task_status',
      date: dateKey,
      taskId: 'custom_dsa_1',
      status: 'done',
      minutes: 30,
    }).nextDb;

    const schedClick = buildDaySchedule(
      dateKey,
      plan,
      doneByClick.sessions,
      doneByClick.daily,
      DEFAULT_SEMANTICS
    );
    const customTaskClick = schedClick.tasks.find((t) => t.id === 'custom_dsa_1')!;
    expect(isTaskCompleted(customTaskClick, doneByClick.daily[dateKey])).toBe(true);

    // 2) Non-personal custom todo completed via + Log (no taskId)
    const withNonPersonal = applySaveLog(db0, {
      kind: 'add_todo',
      date: dateKey,
      todo: {
        id: 'week_dsa_1',
        title: 'Week DSA catchup',
        estimateMinutes: 30,
        area: 'dsa_new',
        isCustom: false,
      },
    }).nextDb;

    const afterGlobalLog = applySaveLog(
      withNonPersonal,
      {
        kind: 'dsa',
        date: dateKey,
        problemName: 'Merge Intervals',
        status: 'Solved',
        durationSeconds: 1200,
        startedAt: jan20Ms,
      },
      jan20Ms
    ).nextDb;

    const schedLog = buildDaySchedule(
      dateKey,
      plan,
      afterGlobalLog.sessions,
      afterGlobalLog.daily,
      DEFAULT_SEMANTICS
    );
    const customTaskLog = schedLog.tasks.find((t) => t.id === 'week_dsa_1')!;
    expect(isTaskCompleted(customTaskLog, afterGlobalLog.daily[dateKey])).toBe(true);
  });

  it('completes split-week DSA todos from Done (taskId) or from session logs', () => {
    const db0 = createEmptyDatabase();
    db0.plan.base = plan;
    const dateKey = '2027-01-20';
    const jan20Ms = parseISTDateToUtcMs(dateKey) + 10 * 3600 * 1000;

    const withSplit = applySaveLog(db0, {
      kind: 'apply_week_split',
      days: [
        {
          date: dateKey,
          busy: false,
          availableMinutes: 180,
          todos: [
            { id: `split_${dateKey}_0`, title: 'DSA new problem 1', estimateMinutes: 35, area: 'dsa_new', isCustom: false },
            { id: `split_${dateKey}_1`, title: 'DSA new problem 2', estimateMinutes: 35, area: 'dsa_new', isCustom: false },
            { id: `split_${dateKey}_2`, title: 'Spaced re-solve', estimateMinutes: 20, area: 'dsa_resolve', isCustom: false },
          ],
        },
      ],
    }).nextDb;

    // Complete split #0 via Done (LogSheet passes taskId)
    const afterDone0 = applySaveLog(
      withSplit,
      {
        kind: 'dsa',
        date: dateKey,
        taskId: `split_${dateKey}_0`,
        problemName: 'Two Sum',
        status: 'Solved',
        durationSeconds: 900,
        startedAt: jan20Ms,
      },
      jan20Ms
    ).nextDb;

    const sched0 = buildDaySchedule(dateKey, plan, afterDone0.sessions, afterDone0.daily, DEFAULT_SEMANTICS);
    expect(isTaskCompleted(sched0.tasks.find((t) => t.id === `split_${dateKey}_0`)!, afterDone0.daily[dateKey])).toBe(true);
    expect(isTaskCompleted(sched0.tasks.find((t) => t.id === `split_${dateKey}_1`)!, afterDone0.daily[dateKey])).toBe(false);

    // Log 2nd new problem without taskId -> split #1 completes from logs
    const afterLog1 = applySaveLog(
      afterDone0,
      {
        kind: 'dsa',
        date: dateKey,
        problemName: 'Best Time to Buy and Sell Stock',
        status: 'Solved with Hint',
        durationSeconds: 900,
        startedAt: jan20Ms + 2000,
      },
      jan20Ms + 2000
    ).nextDb;

    const sched1 = buildDaySchedule(dateKey, plan, afterLog1.sessions, afterLog1.daily, DEFAULT_SEMANTICS);
    expect(isTaskCompleted(sched1.tasks.find((t) => t.id === `split_${dateKey}_1`)!, afterLog1.daily[dateKey])).toBe(true);
    expect(isTaskCompleted(sched1.tasks.find((t) => t.id === `split_${dateKey}_2`)!, afterLog1.daily[dateKey])).toBe(false);
  });

  it('completes restart-day DSA todos from logs or Done', () => {
    const db0 = createEmptyDatabase();
    db0.plan.base = plan;
    const prevMs = parseISTDateToUtcMs('2027-01-10') + 10 * 3600 * 1000;
    const dateKey = '2027-01-20';
    const jan20Ms = parseISTDateToUtcMs(dateKey) + 10 * 3600 * 1000;

    // Seed 1 old solved problem so we can log a valid re-solve on Jan 20
    const dbWithOld = applySaveLog(
      db0,
      { kind: 'dsa', date: '2027-01-10', problemName: 'Old Problem', status: 'Solved', durationSeconds: 600, startedAt: prevMs },
      prevMs
    ).nextDb;

    const withRestart = applySaveLog(dbWithOld, {
      kind: 'apply_restart_day',
      date: dateKey,
      removeTaskIds: [`${dateKey}_dsa_new`, `${dateKey}_resolve`],
      todos: [
        { id: `restart_resolve_${dateKey}`, title: 'Restart: 1 easy re-solve', estimateMinutes: 20, area: 'dsa_resolve', isCustom: false },
        { id: `restart_new_${dateKey}`, title: 'Restart: 1 new problem', estimateMinutes: 30, area: 'dsa_new', isCustom: false },
      ],
    }).nextDb;

    const afterResolve = applySaveLog(
      withRestart,
      { kind: 'dsa', date: dateKey, problemName: 'Old Problem', status: 'Solved', durationSeconds: 600, startedAt: jan20Ms },
      jan20Ms
    ).nextDb;
    const afterNew = applySaveLog(
      afterResolve,
      { kind: 'dsa', date: dateKey, problemName: 'New Restart Problem', status: 'Solved', durationSeconds: 900, startedAt: jan20Ms + 2000 },
      jan20Ms + 2000
    ).nextDb;

    const sched = buildDaySchedule(dateKey, plan, afterNew.sessions, afterNew.daily, DEFAULT_SEMANTICS);
    expect(isTaskCompleted(sched.tasks.find((t) => t.id === `restart_resolve_${dateKey}`)!, afterNew.daily[dateKey])).toBe(true);
    expect(isTaskCompleted(sched.tasks.find((t) => t.id === `restart_new_${dateKey}`)!, afterNew.daily[dateKey])).toBe(true);
  });

  it('completes rescheduled DSA tasks on the target date from logs or Done', () => {
    const jan1 = '2027-01-01';
    const jan2 = '2027-01-02';
    const jan2Ms = parseISTDateToUtcMs(jan2) + 10 * 3600 * 1000;

    const dailyLogs: Record<string, DailyLog> = {
      [jan1]: {
        date: jan1,
        tasks: {
          [`${jan1}_dsa_new`]: {
            taskId: `${jan1}_dsa_new`,
            status: 'rescheduled',
            rescheduledTo: jan2,
          },
        },
        minutesByArea: {},
      },
    };

    // Before solving on Jan 2: rescheduled task has targetCount 2 and is not done
    const schedBefore = buildDaySchedule(jan2, plan, {}, dailyLogs, DEFAULT_SEMANTICS);
    const reschedBefore = schedBefore.tasks.find((t) => t.id === `${jan1}_dsa_new_resched`)!;
    expect(reschedBefore).toBeDefined();
    expect(isTaskCompleted(reschedBefore, dailyLogs[jan2])).toBe(false);

    // Solve 2 new problems on Jan 2 -> rescheduled task completes from logs
    const sessions: Record<string, SessionRecord> = {
      s1: { type: 'problem', mode: 'manual', problemId: 'p1', topicId: 't1', subtopicId: 's1', status: 'Solved', startedAt: jan2Ms, durationSeconds: 600 },
      s2: { type: 'problem', mode: 'manual', problemId: 'p2', topicId: 't1', subtopicId: 's1', status: 'Solved', startedAt: jan2Ms + 1000, durationSeconds: 600 },
    };
    const schedAfter = buildDaySchedule(jan2, plan, sessions, dailyLogs, DEFAULT_SEMANTICS);
    const reschedAfter = schedAfter.tasks.find((t) => t.id === `${jan1}_dsa_new_resched`)!;
    expect(isTaskCompleted(reschedAfter, dailyLogs[jan2])).toBe(true);
  });
});
