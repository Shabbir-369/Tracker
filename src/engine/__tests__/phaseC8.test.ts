import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { PlanSeed } from '../../types/plan';
import type { SessionRecord, StatusSemantic } from '../../types/tracker';
import * as analytics from '../analytics';
import { parseISTDateToUtcMs } from '../dates';

const baseSeed = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'plan-seed.json'), 'utf-8')
) as PlanSeed;

const DEFAULT_SEMANTICS: Record<string, StatusSemantic> = {
  'Not Touched': 'neutral',
  Attempted: 'attempted',
  'Solved with Hint': 'solved_hint',
  Solved: 'solved',
  'Revisit Later': 'revisit',
};

describe('Phase C8: trajectory graphs use real milestone dates and scale axis to data', () => {
  it('computes real calendar milestone end dates including leap-year Feb 29 and year rollovers', () => {
    const customPlan: PlanSeed = {
      ...baseSeed,
      start: '2028-02-01',
      end: '2028-05-31',
      monthlyTargets: [
        { 'End of': 'Feb', DSA: '50', 'SQL 50': '0', 'Aptitude questions': '0', Mocks: '0', Applications: '0', Milestone: 'M1' },
        { 'End of': 'Mar', DSA: '120', 'SQL 50': '0', 'Aptitude questions': '0', Mocks: '0', Applications: '0', Milestone: 'M2' },
        { 'End of': 'Apr', DSA: '300', 'SQL 50': '0', 'Aptitude questions': '0', Mocks: '0', Applications: '0', Milestone: 'M3' },
        { 'End of': 'May', DSA: '600', 'SQL 50': '0', 'Aptitude questions': '0', Mocks: '0', Applications: '0', Milestone: 'M4' },
      ],
    };

    const feb29Ms = parseISTDateToUtcMs('2028-02-29') + 10 * 3600_000;
    const apr15Ms = parseISTDateToUtcMs('2028-04-15') + 10 * 3600_000;
    const sessions: Record<string, SessionRecord> = {
      s1: { type: 'problem', mode: 'manual', problemId: 'p1', topicId: 't', subtopicId: 's', status: 'Solved', startedAt: feb29Ms, durationSeconds: 600 },
      s2: { type: 'problem', mode: 'manual', problemId: 'p2', topicId: 't', subtopicId: 's', status: 'Solved', startedAt: apr15Ms, durationSeconds: 600 },
    };

    const trajFn = (analytics as Record<string, unknown>).buildDsaTrajectoryPoints as (
      eff: PlanSeed,
      base: PlanSeed,
      sess: Record<string, SessionRecord>,
      sem: Record<string, StatusSemantic>,
      upTo: string
    ) => { label: string; milestoneDate: string; base: number; current: number; actual: number }[];
    expect(typeof trajFn).toBe('function');

    const pts = trajFn(customPlan, customPlan, sessions, DEFAULT_SEMANTICS, '2028-05-31');
    expect(pts.map((p) => p.milestoneDate)).toEqual([
      '2028-02-29',
      '2028-03-31',
      '2028-04-30',
      '2028-05-31',
    ]);
    expect(pts[0]!.actual).toBe(1); // p1 solved on 2028-02-29 counted in Feb milestone
    expect(pts[2]!.actual).toBe(2); // p2 counted in Apr milestone
  });

  it('scales Y-axis dynamically to small and large data ranges instead of hardcoding 460', () => {
    const scaleFn = (analytics as Record<string, unknown>).computeNiceAxisMax as (
      values: number[]
    ) => number;
    expect(typeof scaleFn).toBe('function');

    expect(scaleFn([10, 45, 75])).toBeGreaterThanOrEqual(75);
    expect(scaleFn([10, 45, 75])).toBeLessThanOrEqual(90);
    expect(scaleFn([100, 450, 600])).toBeGreaterThanOrEqual(600);
    expect(scaleFn([100, 450, 600]) % 3).toBe(0);
  });
});
