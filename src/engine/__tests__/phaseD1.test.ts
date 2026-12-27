import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { PlanSeed } from '../../types/plan';
import type { SessionRecord, StatusSemantic } from '../../types/tracker';
import { computeMilestoneProgress } from '../analytics';
import { parseISTDateToUtcMs } from '../dates';
import { buildDaySchedule } from '../scheduler';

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
  const ts = parseISTDateToUtcMs(dateKey) + 10 * 3600 * 1000;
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

describe('Phase D1: catch-up math, amber threshold, and pre-start setup cleanup', () => {
  it('removes the setup_seed task when plan is already imported', () => {
    const sched = buildDaySchedule('2026-12-27', plan, {}, {}, DEFAULT_SEMANTICS);
    expect(sched.mode).toBe('pre_start');
    expect(sched.tasks.some((t) => t.id === 'setup_seed')).toBe(false);
    expect(sched.tasks.map((t) => t.id)).toEqual([
      'setup_firebase',
      'setup_amazon',
      'setup_recording',
    ]);
  });

  it('formats day-one status sentence and agrees with New problems (0 of 2)', () => {
    const mp = computeMilestoneProgress('2027-01-01', plan, plan, {}, DEFAULT_SEMANTICS, 220);
    expect(mp.severity).toBe('green');
    expect(mp.dailyTaskTarget).toBe(2);
    expect(mp.statusSentence).toBe('On track. 2 problems today.');

    const sched = buildDaySchedule('2027-01-01', plan, {}, {}, DEFAULT_SEMANTICS, {
      dailyNewTarget: mp.dailyTaskTarget,
    });
    const dsa = sched.tasks.find((t) => t.area === 'dsa_new');
    expect(dsa?.targetCount).toBe(2);
    expect(dsa?.title).toBe('New problems (0 of 2)');
  });

  it('formats milestone progress bar line accurately on 20 Jan with 47 solved', () => {
    const sessions = makeSolvedSessions(47, '2027-01-19');
    const mp = computeMilestoneProgress('2027-01-20', plan, plan, sessions, DEFAULT_SEMANTICS, 220);
    expect(mp.summaryLine).toBe('January: 47 of 74, 27 to go, 11 days left.');
    expect(mp.severity).toBe('green');
    expect(mp.dailyTaskTarget).toBe(2);
    expect(mp.statusSentence).toBe('On track. 2 problems today.');
  });

  it('uses amber when behind by less than a week and syncs 4/day across status and task', () => {
    // Expected through 2027-01-19 is 45; 36 solved => 9 behind (< 1 week load) => amber
    // Milestone Jan target = 74, remaining = 38, daysLeft = 11 => ceil(38 / 11) = 4
    const sessions = makeSolvedSessions(36, '2027-01-15');
    const mp = computeMilestoneProgress('2027-01-20', plan, plan, sessions, DEFAULT_SEMANTICS, 220);
    expect(mp.severity).toBe('amber');
    expect(mp.dailyNeed).toBe(4);
    expect(mp.dailyTaskTarget).toBe(4);
    expect(mp.statusSentence).toBe('9 behind. 4 a day reaches the next milestone.');
    expect(mp.isUnrealistic).toBe(false);

    const sched = buildDaySchedule('2027-01-20', plan, sessions, {}, DEFAULT_SEMANTICS, {
      dailyNewTarget: mp.dailyTaskTarget,
    });
    const dsa = sched.tasks.find((t) => t.area === 'dsa_new');
    expect(dsa?.targetCount).toBe(4);
    expect(dsa?.title).toBe('New problems (0 of 4)');
    expect(dsa?.problems?.length).toBe(4);
    // Still never pulls yesterday's missed #2235 onto today
    expect(dsa?.problems?.some((p) => p.number === 2235)).toBe(false);
  });

  it('uses red when behind by >= 1 week, flags unrealistic daily need, and offers new milestone date while keeping original', () => {
    // 24 solved => 21 behind (>= 1 week) => red; remaining = 50, daysLeft = 11 => ceil(50/11) = 5 (> 4 cap at 220m)
    const sessions = makeSolvedSessions(24, '2027-01-10');
    const mp = computeMilestoneProgress('2027-01-20', plan, plan, sessions, DEFAULT_SEMANTICS, 220);
    expect(mp.severity).toBe('red');
    expect(mp.dailyNeed).toBe(5);
    expect(mp.isUnrealistic).toBe(true);
    expect(mp.originalMilestoneDate).toBe('2027-01-31');
    expect(mp.realisticDate).not.toBeNull();
    expect(mp.realisticDate! > '2027-01-31').toBe(true);
  });

  it('keeps Exam DSA at 1 problem during MST-1 and agrees in the status sentence', () => {
    const mp = computeMilestoneProgress('2027-03-03', plan, plan, {}, DEFAULT_SEMANTICS, 220);
    expect(mp.dailyTaskTarget).toBe(1);
    expect(mp.statusSentence).toContain('1');

    const sched = buildDaySchedule('2027-03-03', plan, {}, {}, DEFAULT_SEMANTICS, {
      dailyNewTarget: mp.dailyTaskTarget,
    });
    const dsa = sched.tasks.find((t) => t.area === 'dsa_new');
    expect(dsa?.targetCount).toBe(1);
    expect(dsa?.title).toBe('Exam DSA (0 of 1)');
  });
});
