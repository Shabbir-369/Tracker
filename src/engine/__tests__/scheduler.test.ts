import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { PlanSeed } from '../../types/plan';
import type { SessionRecord, StatusSemantic } from '../../types/tracker';
import { buildCompactDay, buildDaySchedule } from '../scheduler';
import {
  buildMissingPlacementPlanAdditions,
  computeHintFreeShare,
  computeStudyStreak,
  countUniqueNewProblemsSolved,
  getDueResolves,
} from '../dsa';
import { evaluatePlanRules } from '../analytics';
import { parseISTDateToUtcMs, toISTDateKey } from '../dates';

function loadPlanSeed(): PlanSeed {
  const raw = fs.readFileSync(
    path.resolve(process.cwd(), 'plan-seed.json'),
    'utf-8'
  );
  return JSON.parse(raw) as PlanSeed;
}

const DEFAULT_SEMANTICS: Record<string, StatusSemantic> = {
  'Not Touched': 'neutral',
  Attempted: 'attempted',
  'Solved with Hint': 'solved_hint',
  Solved: 'solved',
  'Revisit Later': 'revisit',
};

describe('Placement scheduling & DSA engine', () => {
  const plan = loadPlanSeed();

  it('uses Asia/Kolkata date boundaries accurately', () => {
    const utcMs = Date.UTC(2026, 11, 31, 18, 40, 0);
    expect(toISTDateKey(utcMs)).toBe('2027-01-01');
  });

  it('shows countdown and setup checklist before 1 Jan 2027', () => {
    const sched = buildDaySchedule('2026-12-27', plan, {}, {}, DEFAULT_SEMANTICS);
    expect(sched.mode).toBe('pre_start');
    expect(sched.countdownDays).toBe(5);
    expect(sched.tasks.length).toBeGreaterThanOrEqual(3);
  });

  it('1 Jan 2027 gives LeetCode 2235 and 412 and tracks log completion', () => {
    const sched = buildDaySchedule('2027-01-01', plan, {}, {}, DEFAULT_SEMANTICS);
    expect(sched.mode).toBe('normal');
    const dsaTask = sched.tasks.find((t) => t.area === 'dsa_new');
    expect(dsaTask).toBeDefined();
    expect(dsaTask?.problems?.map((p) => p.number)).toEqual([2235, 412]);
    expect(dsaTask?.derivedDone).toBe(false);

    // Log 1 of 2
    const jan1Ms = parseISTDateToUtcMs('2027-01-01') + 10 * 3600 * 1000;
    const oneLogged: Record<string, SessionRecord> = {
      s1: {
        type: 'problem',
        mode: 'manual',
        problemId: 'p1',
        topicId: 't1',
        subtopicId: 'sub1',
        status: 'Solved',
        startedAt: jan1Ms,
        durationSeconds: 900,
      },
    };
    const schedOne = buildDaySchedule('2027-01-01', plan, oneLogged, {}, DEFAULT_SEMANTICS);
    const dsaOne = schedOne.tasks.find((t) => t.area === 'dsa_new');
    expect(dsaOne?.title).toContain('1 of 2');
    expect(dsaOne?.derivedDone).toBe(false);

    // Log 2 of 2 -> derivedDone becomes true
    const twoLogged: Record<string, SessionRecord> = {
      ...oneLogged,
      s2: {
        type: 'problem',
        mode: 'manual',
        problemId: 'p2',
        topicId: 't1',
        subtopicId: 'sub1',
        status: 'Solved with Hint',
        startedAt: jan1Ms + 1000,
        durationSeconds: 900,
      },
    };
    const schedTwo = buildDaySchedule('2027-01-01', plan, twoLogged, {}, DEFAULT_SEMANTICS);
    const dsaTwo = schedTwo.tasks.find((t) => t.area === 'dsa_new');
    expect(dsaTwo?.title).toContain('2 of 2');
    expect(dsaTwo?.derivedDone).toBe(true);
  });

  it('16 Jan 2027 gives LeetCode 75, 169, 53, 121', () => {
    const sched = buildDaySchedule('2027-01-16', plan, {}, {}, DEFAULT_SEMANTICS);
    const dsaTask = sched.tasks.find((t) => t.area === 'dsa_new');
    expect(dsaTask?.problems?.map((p) => p.number)).toEqual([75, 169, 53, 121]);
  });

  it('4 Feb 2027 is fest mode (Moonstone fest)', () => {
    const sched = buildDaySchedule('2027-02-04', plan, {}, {}, DEFAULT_SEMANTICS);
    expect(sched.mode).toBe('fest');
    expect(sched.activeEvent?.name).toBe('Moonstone fest');
    const dsaTask = sched.tasks.find((t) => t.area === 'dsa_new');
    expect(dsaTask?.problems?.length).toBe(1);
    expect(sched.tasks.some((t) => t.area === 'development')).toBe(false);
  });

  it('1 Mar 2027 is exam mode (MST-1)', () => {
    const sched = buildDaySchedule('2027-03-01', plan, {}, {}, DEFAULT_SEMANTICS);
    expect(sched.mode).toBe('mst');
    expect(sched.activeEvent?.name).toBe('MST-1');
    const dsaTask = sched.tasks.find((t) => t.area === 'dsa_new');
    expect(dsaTask?.problems?.length).toBe(1);
  });

  it('May 2027 is endsem mode with no new development', () => {
    const sched = buildDaySchedule('2027-05-03', plan, {}, {}, DEFAULT_SEMANTICS);
    expect(sched.mode).toBe('endsem');
    expect(sched.tasks.some((t) => t.area === 'development')).toBe(false);
  });

  it('August 2027 schedules 2 timed re-solves in 60 minutes', () => {
    const sched = buildDaySchedule('2027-08-02', plan, {}, {}, DEFAULT_SEMANTICS);
    expect(sched.mode).toBe('august');
    const res = sched.tasks.find((t) => t.area === 'dsa_resolve');
    expect(res?.estimateMinutes).toBe(60);
    expect(res?.problems?.length).toBe(2);
  });

  it('missed work goes to backlog and never moves onto tomorrow by itself', () => {
    const schedDay2 = buildDaySchedule('2027-01-02', plan, {}, {}, DEFAULT_SEMANTICS);
    expect(schedDay2.backlog.length).toBeGreaterThan(0);
    expect(schedDay2.backlog.every((b) => b.date === '2027-01-01')).toBe(true);
    const day2Dsa = schedDay2.tasks.find((t) => t.area === 'dsa_new');
    expect(day2Dsa?.problems?.some((p) => p.number === 2235)).toBe(false);
  });

  it('a re-solve on a later day does not raise the new-problem total', () => {
    const jan1Ms = parseISTDateToUtcMs('2027-01-01') + 10 * 3600 * 1000;
    const jan4Ms = parseISTDateToUtcMs('2027-01-04') + 10 * 3600 * 1000;
    const sessions: Record<string, SessionRecord> = {
      s1: {
        type: 'problem',
        mode: 'manual',
        problemId: 'a2z_001',
        topicId: 'tuf_01',
        subtopicId: 'tuf_01_easy',
        status: 'Solved',
        startedAt: jan1Ms,
        durationSeconds: 900,
      },
      s2: {
        type: 'problem',
        mode: 'manual',
        problemId: 'a2z_001',
        topicId: 'tuf_01',
        subtopicId: 'tuf_01_easy',
        status: 'Solved',
        startedAt: jan4Ms,
        durationSeconds: 600,
      },
    };
    expect(countUniqueNewProblemsSolved(sessions, DEFAULT_SEMANTICS)).toBe(1);
  });

  it('uses statusSemantics rather than hardcoded status names', () => {
    const customSemantics: Record<string, StatusSemantic> = {
      Mastered: 'solved',
      'Guided Pass': 'solved_hint',
      Stuck: 'attempted',
    };
    const jan1Ms = parseISTDateToUtcMs('2027-01-01') + 10 * 3600 * 1000;
    const sessions: Record<string, SessionRecord> = {
      s1: {
        type: 'problem',
        mode: 'manual',
        problemId: 'p1',
        topicId: 't1',
        subtopicId: 'sub1',
        status: 'Mastered',
        startedAt: jan1Ms,
        durationSeconds: 900,
      },
      s2: {
        type: 'problem',
        mode: 'manual',
        problemId: 'p2',
        topicId: 't1',
        subtopicId: 'sub1',
        status: 'Guided Pass',
        startedAt: jan1Ms,
        durationSeconds: 900,
      },
      s3: {
        type: 'problem',
        mode: 'manual',
        problemId: 'p3',
        topicId: 't1',
        subtopicId: 'sub1',
        status: 'Stuck',
        startedAt: jan1Ms,
        durationSeconds: 900,
      },
    };
    expect(countUniqueNewProblemsSolved(sessions, customSemantics)).toBe(2);
    const share = computeHintFreeShare(sessions, customSemantics);
    expect(share.sharePct).toBe(50);
  });

  it('computes spaced re-solves (3/7/21 days + 1 day on failure)', () => {
    const jan1Ms = parseISTDateToUtcMs('2027-01-01') + 10 * 3600 * 1000;
    const jan2Ms = parseISTDateToUtcMs('2027-01-02') + 10 * 3600 * 1000;
    const sessions: Record<string, SessionRecord> = {
      s1: {
        type: 'problem',
        mode: 'manual',
        problemId: 'p1',
        topicId: 't1',
        subtopicId: 'sub1',
        status: 'Solved',
        startedAt: jan1Ms,
        durationSeconds: 900,
      },
      s3: {
        type: 'problem',
        mode: 'manual',
        problemId: 'p3',
        topicId: 't1',
        subtopicId: 'sub1',
        status: 'Attempted',
        startedAt: jan2Ms,
        durationSeconds: 1000,
      },
    };
    const dueJan4 = getDueResolves('2027-01-04', sessions, DEFAULT_SEMANTICS);
    expect(dueJan4.map((d) => d.problemId)).toContain('p1');
    expect(dueJan4.map((d) => d.problemId)).toContain('p3');
  });

  it('fires Sunday 3-of-5 re-solve rule from re-solve logs', () => {
    const jan1Ms = parseISTDateToUtcMs('2027-01-01') + 10 * 3600 * 1000;
    const jan3Ms = parseISTDateToUtcMs('2027-01-03') + 10 * 3600 * 1000; // Sunday
    // 5 attempted on Sunday, 2 solved & 3 failed (< 3) -> rule fires
    const sessionsTwoOfFive: Record<string, SessionRecord> = {
      a1: { type: 'problem', mode: 'manual', problemId: 'p1', topicId: 't', subtopicId: 's', status: 'Solved', startedAt: jan1Ms, durationSeconds: 600 },
      a2: { type: 'problem', mode: 'manual', problemId: 'p2', topicId: 't', subtopicId: 's', status: 'Solved', startedAt: jan1Ms, durationSeconds: 600 },
      a3: { type: 'problem', mode: 'manual', problemId: 'p3', topicId: 't', subtopicId: 's', status: 'Solved', startedAt: jan1Ms, durationSeconds: 600 },
      a4: { type: 'problem', mode: 'manual', problemId: 'p4', topicId: 't', subtopicId: 's', status: 'Solved', startedAt: jan1Ms, durationSeconds: 600 },
      a5: { type: 'problem', mode: 'manual', problemId: 'p5', topicId: 't', subtopicId: 's', status: 'Solved', startedAt: jan1Ms, durationSeconds: 600 },
      r1: { type: 'problem', mode: 'manual', problemId: 'p1', topicId: 't', subtopicId: 's', status: 'Solved', startedAt: jan3Ms, durationSeconds: 600 },
      r2: { type: 'problem', mode: 'manual', problemId: 'p2', topicId: 't', subtopicId: 's', status: 'Solved', startedAt: jan3Ms, durationSeconds: 600 },
      r3: { type: 'problem', mode: 'manual', problemId: 'p3', topicId: 't', subtopicId: 's', status: 'Attempted', startedAt: jan3Ms, durationSeconds: 600 },
      r4: { type: 'problem', mode: 'manual', problemId: 'p4', topicId: 't', subtopicId: 's', status: 'Attempted', startedAt: jan3Ms, durationSeconds: 600 },
      r5: { type: 'problem', mode: 'manual', problemId: 'p5', topicId: 't', subtopicId: 's', status: 'Revisit Later', startedAt: jan3Ms, durationSeconds: 600 },
    };
    const rulesTwo = evaluatePlanRules('2027-01-03', plan, sessionsTwoOfFive, {}, {}, DEFAULT_SEMANTICS);
    expect(rulesTwo.some((r) => r.id === 'rule_sunday_resolves')).toBe(true);

    // 3 of 5 solved on Sunday -> rule does NOT fire
    const sessionsThreeOfFive = {
      ...sessionsTwoOfFive,
      r3: { type: 'problem' as const, mode: 'manual' as const, problemId: 'p3', topicId: 't', subtopicId: 's', status: 'Solved', startedAt: jan3Ms, durationSeconds: 600 },
    };
    const rulesThree = evaluatePlanRules('2027-01-03', plan, sessionsThreeOfFive, {}, {}, DEFAULT_SEMANTICS);
    expect(rulesThree.some((r) => r.id === 'rule_sunday_resolves')).toBe(false);
  });

  it('builds a 45-minute compact day and computes study streaks', () => {
    const sched = buildDaySchedule('2027-01-16', plan, {}, {}, DEFAULT_SEMANTICS);
    const compact = buildCompactDay(sched, 45);
    expect(compact.reduce((s, t) => s + t.estimateMinutes, 0)).toBeLessThanOrEqual(45);

    const streak = computeStudyStreak(
      {
        s1: { type: 'study', mode: 'manual', topicId: 't', subtopicId: 's', startedAt: parseISTDateToUtcMs('2027-01-01') + 36000000, durationSeconds: 600 },
        s2: { type: 'study', mode: 'manual', topicId: 't', subtopicId: 's', startedAt: parseISTDateToUtcMs('2027-01-02') + 36000000, durationSeconds: 600 },
      },
      '2027-01-02'
    );
    expect(streak.current).toBe(2);
    expect(streak.longest).toBe(2);
  });

  it('adds missing plan problems under Placement Plan without duplicating', () => {
    const initialCurr = {
      tuf_01: {
        name: 'Arrays',
        order: 1,
        source: 'tuf-a2z',
        subtopics: {
          tuf_01_easy: {
            name: 'Easy',
            order: 1,
            problems: {
              a2z_001: {
                name: 'Two Sum',
                difficulty: 'Easy',
                link: 'https://leetcode.com/problems/two-sum/',
                order: 1,
              },
            },
          },
        },
      },
    };
    const merged = buildMissingPlacementPlanAdditions(initialCurr, plan);
    expect(merged).not.toBeNull();
    expect(merged?.placement_plan?.name).toBe('Placement Plan');
    expect(buildMissingPlacementPlanAdditions(merged!, plan)).toBeNull();
  });
});
