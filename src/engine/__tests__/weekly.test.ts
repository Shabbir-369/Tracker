import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { PlanSeed } from '../../types/plan';
import { createEmptyDatabase } from '../../data/backup';
import { applySaveLog } from '../../data/saveLog';
import {
  buildWeekSplitProposal,
  computeWeeklySummary,
  detectGapDays,
} from '../weekly';
import { buildDaySchedule } from '../scheduler';
import { parseISTDateToUtcMs } from '../dates';

function loadPlanSeed(): PlanSeed {
  return JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), 'plan-seed.json'), 'utf-8')
  ) as PlanSeed;
}

describe('Week-first dashboard & Split my week', () => {
  const plan = loadPlanSeed();

  it('computes all 8 weekly areas and ensures removing tasks or adding personal todos never changes plan targets', () => {
    let db = createEmptyDatabase();
    db.plan.base = plan;

    const baseSummary = computeWeeklySummary(
      '2027-01-01',
      plan,
      db.sessions,
      db.daily,
      db.logs,
      db.settings.statusSemantics
    )!;
    expect(baseSummary.week.week).toBe(1);
    expect(baseSummary.areas.length).toBe(8);
    const dsaTarget = baseSummary.areas.find((a) => a.key === 'new_problems')!.target;
    expect(dsaTarget).toBeGreaterThan(0);

    // Add a personal todo and remove a scheduled task
    db = applySaveLog(db, {
      kind: 'add_todo',
      date: '2027-01-01',
      todo: {
        id: 'custom_1',
        title: 'Clean desk',
        estimateMinutes: 20,
        isCustom: true,
      },
    }).nextDb;
    db = applySaveLog(db, {
      kind: 'task_status',
      date: '2027-01-01',
      taskId: 'custom_1',
      status: 'done',
    }).nextDb;
    db = applySaveLog(db, {
      kind: 'remove_task',
      date: '2027-01-01',
      taskId: '2027-01-01_dev',
    }).nextDb;

    const afterSummary = computeWeeklySummary(
      '2027-01-01',
      plan,
      db.sessions,
      db.daily,
      db.logs,
      db.settings.statusSemantics
    )!;
    // Plan targets & done counts are unchanged by personal todos or task removal
    expect(afterSummary.areas.find((a) => a.key === 'new_problems')!.target).toBe(dsaTarget);
    expect(afterSummary.areas.find((a) => a.key === 'lectures_dev')!.done).toBe(0);

    // Schedule reflects removed task and added custom todo
    const sched = buildDaySchedule(
      '2027-01-01',
      plan,
      db.sessions,
      db.daily,
      db.settings.statusSemantics
    );
    expect(sched.tasks.some((t) => t.id === '2027-01-01_dev')).toBe(false);
    expect(sched.tasks.some((t) => t.id === 'custom_1' && t.isCustom)).toBe(true);
  });

  it('splits remaining weekly work across non-busy days and respects exam/fest modes', () => {
    const db = createEmptyDatabase();
    const summary = computeWeeklySummary(
      '2027-02-01',
      plan,
      db.sessions,
      db.daily,
      db.logs,
      db.settings.statusSemantics
    )!;

    const busy = new Set(['2027-02-02']);
    const proposal = buildWeekSplitProposal({
      startDate: '2027-02-01',
      summary,
      plan,
      busyDates: busy,
      hoursByDate: {},
    });

    const busyDay = proposal.find((d) => d.date === '2027-02-02')!;
    expect(busyDay.isBusy).toBe(true);
    expect(busyDay.todos.length).toBe(0);

    const festDay = proposal.find((d) => d.date === '2027-02-04')!;
    expect(festDay.modeLabel).toBe('Moonstone fest');
    expect(festDay.availableMinutes).toBe(90);
  });

  it('detects a gap of 3+ days for quiet restart', () => {
    const jan1 = parseISTDateToUtcMs('2027-01-01') + 36000000;
    const gap = detectGapDays(
      '2027-01-05',
      {
        s1: {
          type: 'study',
          mode: 'manual',
          topicId: 't',
          subtopicId: 's',
          startedAt: jan1,
          durationSeconds: 600,
        },
      },
      {}
    );
    expect(gap).toBe(4);
  });
});
