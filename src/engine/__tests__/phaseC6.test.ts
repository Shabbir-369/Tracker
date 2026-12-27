import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { PlanChange, PlanSeed } from '../../types/plan';
import type { SessionRecord, StatusSemantic } from '../../types/tracker';
import { evaluatePlanRules } from '../analytics';
import { addDaysIST, parseISTDateToUtcMs } from '../dates';
import { applyPlanChanges, buildDaySchedule } from '../scheduler';
import { computeWeeklySummary } from '../weekly';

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

describe('Phase C6: plan rules actually change schedules, show before/after, and support undo', () => {
  it('Pause new problems stops dsa_new tasks for 2 days and exposes before/after + undo', () => {
    const jan1Ms = parseISTDateToUtcMs('2027-01-01') + 10 * 3600 * 1000;
    const jan3Ms = parseISTDateToUtcMs('2027-01-03') + 10 * 3600 * 1000; // Sunday
    const sessions: Record<string, SessionRecord> = {};
    for (let i = 1; i <= 5; i++) {
      sessions[`init_${i}`] = {
        type: 'problem',
        mode: 'manual',
        problemId: `p_${i}`,
        topicId: 't',
        subtopicId: 's',
        status: 'Solved',
        startedAt: jan1Ms + i * 1000,
        durationSeconds: 600,
      };
      sessions[`r_${i}`] = {
        type: 'problem',
        mode: 'manual',
        problemId: `p_${i}`,
        topicId: 't',
        subtopicId: 's',
        status: i <= 2 ? 'Solved' : 'Attempted',
        startedAt: jan3Ms + i * 1000,
        durationSeconds: 600,
      };
    }

    const rules = evaluatePlanRules('2027-01-04', plan, sessions, {}, {}, DEFAULT_SEMANTICS);
    const pauseRule = rules.find((r) => r.id === 'rule_sunday_resolves')!;
    expect(pauseRule).toBeDefined();
    expect(pauseRule.proposedChange).toBeDefined();
    expect((pauseRule as { beforeSummary?: string }).beforeSummary).toBeTruthy();
    expect((pauseRule as { afterSummary?: string }).afterSummary).toBeTruthy();

    // Apply Pause rule change -> Jan 4 & Jan 5 must have NO dsa_new task; Jan 6 resumes
    const ch: PlanChange = { ...pauseRule.proposedChange!, id: 'chg_1', createdAt: 1000 };
    const pausedPlan = applyPlanChanges(plan, { chg_1: ch });

    expect(
      buildDaySchedule('2027-01-04', pausedPlan, sessions, {}, DEFAULT_SEMANTICS).tasks.some(
        (t) => t.area === 'dsa_new'
      )
    ).toBe(false);
    expect(
      buildDaySchedule('2027-01-05', pausedPlan, sessions, {}, DEFAULT_SEMANTICS).tasks.some(
        (t) => t.area === 'dsa_new'
      )
    ).toBe(false);
    expect(
      buildDaySchedule('2027-01-06', pausedPlan, sessions, {}, DEFAULT_SEMANTICS).tasks.some(
        (t) => t.area === 'dsa_new'
      )
    ).toBe(true);

    // Undo via reverting change -> Jan 4 & Jan 5 resume immediately
    const undoCh: PlanChange = {
      id: 'chg_undo',
      date: '2027-01-04',
      field: ch.field,
      oldValue: ch.newValue,
      newValue: ch.oldValue,
      reason: 'Undo',
      createdAt: 2000,
    };
    const restoredPlan = applyPlanChanges(plan, { chg_1: ch, chg_undo: undoCh });
    expect(
      buildDaySchedule('2027-01-04', restoredPlan, sessions, {}, DEFAULT_SEMANTICS).tasks.some(
        (t) => t.area === 'dsa_new'
      )
    ).toBe(true);
  });

  it('Lower upcoming target changes coming days tasks and This week target', () => {
    // View Week 3 (2027-01-18..2027-01-24) after Weeks 1 & 2 finished under 80% adherence
    const rules = evaluatePlanRules('2027-01-18', plan, {}, {}, {}, DEFAULT_SEMANTICS);
    const lowerRule = rules.find((r) => r.id === 'rule_adherence_80')!;
    expect(lowerRule).toBeDefined();
    expect(lowerRule.proposedChange).toBeDefined();

    const ch: PlanChange = { ...lowerRule.proposedChange!, id: 'chg_low', createdAt: 1000 };
    const loweredPlan = applyPlanChanges(plan, { chg_low: ch });

    const beforeWeekly = computeWeeklySummary('2027-01-18', plan, {}, {}, {}, DEFAULT_SEMANTICS)!;
    const afterWeekly = computeWeeklySummary(
      '2027-01-18',
      loweredPlan,
      {},
      {},
      {},
      DEFAULT_SEMANTICS
    )!;
    const beforeNew = beforeWeekly.areas.find((a) => a.key === 'new_problems')!.target;
    const afterNew = afterWeekly.areas.find((a) => a.key === 'new_problems')!.target;
    expect(afterNew).toBeLessThan(beforeNew);

    // Sum of daily scheduled new problems across Week 3 days must equal lowered week target
    let dailySum = 0;
    let cur = afterWeekly.week.start;
    while (cur <= afterWeekly.week.end) {
      const s = buildDaySchedule(cur, loweredPlan, {}, {}, DEFAULT_SEMANTICS);
      const t = s.tasks.find((x) => x.area === 'dsa_new');
      dailySum += t?.problems?.length ?? 0;
      cur = addDaysIST(cur, 1);
    }
    expect(dailySum).toBe(afterNew);
  });
});
