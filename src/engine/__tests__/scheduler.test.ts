import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { PlanSeed } from '../../types/plan';
import type { SessionRecord } from '../../types/tracker';
import { buildCompactDay, buildDaySchedule } from '../scheduler';
import {
  buildMissingPlacementPlanAdditions,
  computeHintFreeShare,
  countUniqueNewProblemsSolved,
  getDueResolves,
} from '../dsa';
import { parseISTDateToUtcMs, toISTDateKey } from '../dates';

function loadPlanSeed(): PlanSeed {
  const raw = fs.readFileSync(
    path.resolve(process.cwd(), 'plan-seed.json'),
    'utf-8'
  );
  return JSON.parse(raw) as PlanSeed;
}

describe('Placement scheduling & DSA engine', () => {
  const plan = loadPlanSeed();

  it('uses Asia/Kolkata date boundaries accurately', () => {
    // 2027-01-01 00:10 IST is 2026-12-31 18:40 UTC
    const utcMs = Date.UTC(2026, 11, 31, 18, 40, 0);
    expect(toISTDateKey(utcMs)).toBe('2027-01-01');
  });

  it('shows countdown and setup checklist before 1 Jan 2027', () => {
    const sched = buildDaySchedule('2026-12-27', plan, {}, {});
    expect(sched.mode).toBe('pre_start');
    expect(sched.countdownDays).toBe(5);
    expect(sched.tasks.length).toBeGreaterThanOrEqual(3);
  });

  it('1 Jan 2027 gives LeetCode 2235 and 412', () => {
    const sched = buildDaySchedule('2027-01-01', plan, {}, {});
    expect(sched.mode).toBe('normal');
    const dsaTask = sched.tasks.find((t) => t.area === 'dsa_new');
    expect(dsaTask).toBeDefined();
    expect(dsaTask?.problems?.map((p) => p.number)).toEqual([2235, 412]);
  });

  it('16 Jan 2027 gives LeetCode 75, 169, 53, 121', () => {
    const sched = buildDaySchedule('2027-01-16', plan, {}, {});
    const dsaTask = sched.tasks.find((t) => t.area === 'dsa_new');
    expect(dsaTask).toBeDefined();
    expect(dsaTask?.problems?.map((p) => p.number)).toEqual([75, 169, 53, 121]);
  });

  it('4 Feb 2027 is fest mode (Moonstone fest)', () => {
    const sched = buildDaySchedule('2027-02-04', plan, {}, {});
    expect(sched.mode).toBe('fest');
    expect(sched.activeEvent?.name).toBe('Moonstone fest');
    const dsaTask = sched.tasks.find((t) => t.area === 'dsa_new');
    expect(dsaTask?.problems?.length).toBe(1);
    expect(sched.tasks.some((t) => t.area === 'development')).toBe(false);
  });

  it('1 Mar 2027 is exam mode (MST-1)', () => {
    const sched = buildDaySchedule('2027-03-01', plan, {}, {});
    expect(sched.mode).toBe('mst');
    expect(sched.activeEvent?.name).toBe('MST-1');
    const dsaTask = sched.tasks.find((t) => t.area === 'dsa_new');
    expect(dsaTask?.problems?.length).toBe(1);
  });

  it('May 2027 is endsem mode with no new development', () => {
    const sched = buildDaySchedule('2027-05-03', plan, {}, {});
    expect(sched.mode).toBe('endsem');
    expect(sched.tasks.some((t) => t.area === 'development')).toBe(false);
  });

  it('August 2027 schedules 2 timed re-solves in 60 minutes', () => {
    const sched = buildDaySchedule('2027-08-02', plan, {}, {});
    expect(sched.mode).toBe('august');
    const res = sched.tasks.find((t) => t.area === 'dsa_resolve');
    expect(res?.estimateMinutes).toBe(60);
    expect(res?.problems?.length).toBe(2);
  });

  it('missed work goes to backlog and never moves onto tomorrow by itself', () => {
    const schedDay2 = buildDaySchedule('2027-01-02', plan, {}, {});
    // Day 1 had missed tasks, so backlog contains Day 1 items
    expect(schedDay2.backlog.length).toBeGreaterThan(0);
    expect(schedDay2.backlog.every((b) => b.date === '2027-01-01')).toBe(true);
    // Day 2's own scheduled tasks only have Day 2's problems, not Day 1's 2235/412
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
    expect(countUniqueNewProblemsSolved(sessions)).toBe(1);
  });

  it('computes hint-free share and spaced re-solves (3/7/21 days + 1 day on failure)', () => {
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
      s2: {
        type: 'problem',
        mode: 'manual',
        problemId: 'p2',
        topicId: 't1',
        subtopicId: 'sub1',
        status: 'Solved with Hint',
        startedAt: jan1Ms,
        durationSeconds: 1200,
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

    const share = computeHintFreeShare(sessions);
    expect(share.solvedTotal).toBe(2);
    expect(share.solvedWithoutHint).toBe(1);
    expect(share.sharePct).toBe(50);

    // On Jan 4: p1 (+3d) and p3 (failed Jan 2 -> +1d) are both due
    const dueJan4 = getDueResolves('2027-01-04', sessions);
    expect(dueJan4.map((d) => d.problemId)).toContain('p1');
    expect(dueJan4.map((d) => d.problemId)).toContain('p3');
  });

  it('builds a 45-minute compact day without exceeding budget', () => {
    const sched = buildDaySchedule('2027-01-16', plan, {}, {});
    const compact = buildCompactDay(sched, 45);
    const total = compact.reduce((s, t) => s + t.estimateMinutes, 0);
    expect(total).toBeLessThanOrEqual(45);
    expect(compact.length).toBeGreaterThan(0);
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
    // Calling a second time returns null (no duplicates)
    const secondPass = buildMissingPlacementPlanAdditions(merged!, plan);
    expect(secondPass).toBeNull();
  });
});
