import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { PlanSeed } from '../../types/plan';
import type { SessionRecord, StatusSemantic } from '../../types/tracker';
import { evaluatePlanRules } from '../analytics';
import { parseISTDateToUtcMs } from '../dates';
import { buildDaySchedule } from '../scheduler';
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

describe('Phase C5: re-solves eligibility and strict 3-of-5 rule', () => {
  it('schedules no re-solves on Today or This week when nothing is eligible', () => {
    const sched = buildDaySchedule('2027-01-01', plan, {}, {}, DEFAULT_SEMANTICS);
    expect(sched.tasks.some((t) => t.area === 'dsa_resolve')).toBe(false);

    const summary = computeWeeklySummary('2027-01-01', plan, {}, {}, {}, DEFAULT_SEMANTICS)!;
    expect(summary.areas.find((a) => a.key === 'resolves')!.target).toBe(0);
  });

  it('fires 3-of-5 rule ONLY when 5 re-solves were attempted and fewer than 3 succeeded', () => {
    const jan1Ms = parseISTDateToUtcMs('2027-01-01') + 10 * 3600 * 1000;
    const jan3Ms = parseISTDateToUtcMs('2027-01-03') + 10 * 3600 * 1000; // Sunday

    // Seed 5 prior solved problems from Jan 1
    const baseSessions: Record<string, SessionRecord> = {};
    for (let i = 1; i <= 5; i++) {
      baseSessions[`init_${i}`] = {
        type: 'problem',
        mode: 'manual',
        problemId: `p_${i}`,
        topicId: 't',
        subtopicId: 's',
        status: 'Solved',
        startedAt: jan1Ms + i * 1000,
        durationSeconds: 600,
      };
    }

    // 1. Only 2 attempted on Sunday (both succeeded) -> must NOT fire
    const twoAttempted: Record<string, SessionRecord> = {
      ...baseSessions,
      r1: { type: 'problem', mode: 'manual', problemId: 'p_1', topicId: 't', subtopicId: 's', status: 'Solved', startedAt: jan3Ms, durationSeconds: 600 },
      r2: { type: 'problem', mode: 'manual', problemId: 'p_2', topicId: 't', subtopicId: 's', status: 'Solved', startedAt: jan3Ms + 1000, durationSeconds: 600 },
    };
    expect(
      evaluatePlanRules('2027-01-03', plan, twoAttempted, {}, {}, DEFAULT_SEMANTICS).some(
        (r) => r.id === 'rule_sunday_resolves'
      )
    ).toBe(false);

    // 2. 5 attempted on Sunday, only 2 succeeded (3 failed) -> MUST fire
    const fiveAttemptedTwoOk: Record<string, SessionRecord> = {
      ...twoAttempted,
      r3: { type: 'problem', mode: 'manual', problemId: 'p_3', topicId: 't', subtopicId: 's', status: 'Attempted', startedAt: jan3Ms + 2000, durationSeconds: 600 },
      r4: { type: 'problem', mode: 'manual', problemId: 'p_4', topicId: 't', subtopicId: 's', status: 'Revisit Later', startedAt: jan3Ms + 3000, durationSeconds: 600 },
      r5: { type: 'problem', mode: 'manual', problemId: 'p_5', topicId: 't', subtopicId: 's', status: 'Attempted', startedAt: jan3Ms + 4000, durationSeconds: 600 },
    };
    expect(
      evaluatePlanRules('2027-01-03', plan, fiveAttemptedTwoOk, {}, {}, DEFAULT_SEMANTICS).some(
        (r) => r.id === 'rule_sunday_resolves'
      )
    ).toBe(true);

    // 3. 5 attempted on Sunday, 3 succeeded (2 failed) -> must NOT fire
    const fiveAttemptedThreeOk: Record<string, SessionRecord> = {
      ...fiveAttemptedTwoOk,
      r3: { type: 'problem', mode: 'manual', problemId: 'p_3', topicId: 't', subtopicId: 's', status: 'Solved with Hint', startedAt: jan3Ms + 2000, durationSeconds: 600 },
    };
    expect(
      evaluatePlanRules('2027-01-03', plan, fiveAttemptedThreeOk, {}, {}, DEFAULT_SEMANTICS).some(
        (r) => r.id === 'rule_sunday_resolves'
      )
    ).toBe(false);
  });
});
