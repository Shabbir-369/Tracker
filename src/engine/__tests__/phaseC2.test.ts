import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { PlanSeed } from '../../types/plan';
import type { SessionRecord, StatusSemantic } from '../../types/tracker';
import { computeRunningStatus } from '../analytics';
import { parseISTDateToUtcMs } from '../dates';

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

function makeSolvedSessions(count: number, dateKey: string): Record<string, SessionRecord> {
  const ts = parseISTDateToUtcMs(dateKey) + 3600_0000;
  const out: Record<string, SessionRecord> = {};
  for (let i = 1; i <= count; i++) {
    out[`s_${i}`] = {
      type: 'problem',
      mode: 'manual',
      problemId: `p_${i}`,
      topicId: 't',
      subtopicId: 's',
      status: 'Solved',
      startedAt: ts + i * 1000,
      durationSeconds: 600,
    };
  }
  return out;
}

describe('Phase C2: behind/ahead compares against yesterday and always counts in problems', () => {
  it('never marks Day 1 (no history) as behind because today is due today', () => {
    const status = computeRunningStatus('2027-01-01', plan, {}, DEFAULT_SEMANTICS);
    expect(status.state).toBe('on_time');
    expect(status.deltaProblems).toBe(0);
    expect(status.label.toLowerCase()).not.toContain('behind');
  });

  it('compares against end of yesterday and reports ahead/behind in problems, not days', () => {
    // 2027-01-20: expected through 2027-01-19 is 45; through 2027-01-20 is 47 (2 due today)
    const doneThroughYesterday = makeSolvedSessions(45, '2027-01-19');
    const stMid = computeRunningStatus('2027-01-20', plan, doneThroughYesterday, DEFAULT_SEMANTICS);
    expect(stMid.state).toBe('on_time');
    expect(stMid.deltaProblems).toBe(0);
    expect(stMid.label).toContain('2 due today');

    // 14 solved vs 45 expected by end of yesterday => 31 problems behind (today's 2 are due today)
    const behindSessions = makeSolvedSessions(14, '2027-01-10');
    const stBehind = computeRunningStatus('2027-01-20', plan, behindSessions, DEFAULT_SEMANTICS);
    expect(stBehind.state).toBe('late');
    expect(stBehind.deltaProblems).toBe(-31);
    expect(stBehind.label).toBe('31 problems behind');

    // 52 solved vs 47 through today => 5 problems ahead (NOT days!)
    const aheadSessions = makeSolvedSessions(52, '2027-01-19');
    const stAhead = computeRunningStatus('2027-01-20', plan, aheadSessions, DEFAULT_SEMANTICS);
    expect(stAhead.state).toBe('ahead');
    expect(stAhead.deltaProblems).toBe(5);
    expect(stAhead.label).toBe('5 problems ahead');
    expect(stAhead.label.toLowerCase()).not.toContain('day');
  });
});
