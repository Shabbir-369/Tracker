import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { PlanSeed } from '../../types/plan';
import type { UserDatabase } from '../../types/logs';
import { createEmptyDatabase, normalizeUserDatabase } from '../backup';
import { computeStateDigest } from '../commits';
import { applySaveLog } from '../saveLog';
import { buildDaySchedule } from '../../engine/scheduler';
import { computeMilestoneProgress } from '../../engine/analytics';
import { computeWeeklySummary } from '../../engine/weekly';
import { computeProblemStatusOverview } from '../../engine/dsa';

const planSeed = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'plan-seed.json'), 'utf-8')
) as PlanSeed;

function simulateFirebaseRtdbStrip<T>(val: T): T {
  if (val === null || val === undefined) return undefined as T;
  if (Array.isArray(val)) {
    const mapped = val.map((item) => simulateFirebaseRtdbStrip(item)).filter((v) => v !== undefined);
    return (mapped.length === 0 ? undefined : mapped) as T;
  }
  if (typeof val === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      const cleaned = simulateFirebaseRtdbStrip(v);
      if (cleaned !== undefined) out[k] = cleaned;
    }
    return (Object.keys(out).length === 0 ? undefined : out) as T;
  }
  return val;
}

describe('Phase E1: Firebase empty list/object stripping resilience', () => {
  it('computeStateDigest is identical before and after RTDB strips empty objects and empty arrays', () => {
    const db = createEmptyDatabase();
    db.plan.base = planSeed;
    db.daily['2027-01-01'] = {
      date: '2027-01-01',
      tasks: {},
      minutesByArea: {},
      customTodos: [],
      removedTaskIds: [],
      taskOrder: [],
    };
    db.curriculum.t_empty = {
      name: 'Empty Topic',
      order: 1,
      subtopics: {
        s_empty: {
          name: 'Empty Sub',
          order: 1,
          problems: {
            p_1: {
              name: 'Sample',
              difficulty: 'Easy',
              link: '',
              tags: [],
              notes: '',
              order: 1,
              latestStatus: 'Not Touched',
              createdAt: 1000,
              updatedAt: 1000,
            },
          },
        },
      },
      createdAt: 1000,
      updatedAt: 1000,
    };
    db.logs.reviews.rev_1 = {
      id: 'rev_1',
      weekNumber: 1,
      date: '2027-01-03',
      workedWell: 'Ok',
      slowedDown: 'None',
      nextWeekFocus: 'Arrays',
      acceptedSuggestions: [],
      createdAt: 1000,
    };

    const stripped = (simulateFirebaseRtdbStrip(db) || {}) as UserDatabase;
    expect(computeStateDigest(db)).toBe(computeStateDigest(stripped));
  });

  it('normalizeUserDatabase restores missing buckets, subtopics, problems, tasks, settings, and plan arrays', () => {
    const raw = createEmptyDatabase();
    raw.plan.base = {
      ...planSeed,
      calendar: [],
      interviewSkills: [],
      recordingTopics: [],
    };
    raw.curriculum.t1 = {
      name: 'Topic',
      order: 1,
      subtopics: {
        s1: {
          name: 'Sub',
          order: 1,
          problems: {},
        },
      },
      createdAt: 1000,
      updatedAt: 1000,
    };
    raw.daily['2027-01-01'] = {
      date: '2027-01-01',
      tasks: {},
      minutesByArea: {},
      customTodos: [],
    };
    raw.settings.profile = { name: '', passingYear: 2028 };

    const stripped = simulateFirebaseRtdbStrip(raw);
    const normalized = normalizeUserDatabase(stripped);

    expect(normalized.daily['2027-01-01']?.tasks).toEqual({});
    expect(normalized.daily['2027-01-01']?.minutesByArea).toEqual({});
    expect(normalized.curriculum.t1?.subtopics?.s1?.problems).toEqual({});
    expect(normalized.logs.sql).toEqual({});
    expect(normalized.logs.coreCs).toEqual({});
    expect(normalized.logs.aptitude).toEqual({});
    expect(normalized.logs.designs).toEqual({});
    expect(normalized.settings.statuses.length).toBeGreaterThan(0);
    expect(normalized.settings.profile?.passingYear).toBe(2028);
    expect(normalized.plan.base?.calendar).toEqual([]);
    expect(normalized.plan.base?.interviewSkills).toEqual([]);
  });

  it('saveLog succeeds cleanly when logs buckets and curriculum nested maps were stripped', () => {
    const raw = createEmptyDatabase();
    raw.plan.base = planSeed;
    raw.daily['2027-01-01'] = {
      date: '2027-01-01',
      tasks: {},
      minutesByArea: {},
      availableMinutes: 180,
    };
    const stripped = simulateFirebaseRtdbStrip(raw) as UserDatabase;
    // Simulate partial logs object missing sql/coreCs/prs/mocks
    const partial = {
      ...stripped,
      logs: { development: {} } as UserDatabase['logs'],
    };

    const resSql = applySaveLog(partial, {
      kind: 'sql',
      date: '2027-01-01',
      taskId: 'custom_sql',
      problemName: 'Second Highest Salary',
      solvedWithoutHelp: true,
      minutes: 20,
    });
    expect(resSql.nextDb.logs.sql[resSql.undo.logId!]).toBeDefined();
    expect(resSql.nextDb.daily['2027-01-01']?.tasks.custom_sql?.status).toBe('done');

    const resCs = applySaveLog(resSql.nextDb, {
      kind: 'core_cs',
      date: '2027-01-01',
      subject: 'OS',
      topic: 'Virtual Memory',
      answeredAloud: true,
      minutes: 30,
    });
    expect(resCs.nextDb.logs.coreCs[resCs.undo.logId!]).toBeDefined();
  });

  it('engine scheduling and analytics handle stripped-and-normalized plans without crashing', () => {
    const raw = createEmptyDatabase();
    raw.plan.base = {
      ...planSeed,
      calendar: [],
      monthlyTargets: [],
      recordingTopics: [],
    };
    const normalized = normalizeUserDatabase(simulateFirebaseRtdbStrip(raw));
    const sched = buildDaySchedule(
      '2027-01-01',
      normalized.plan.base,
      normalized.sessions,
      normalized.daily,
      normalized.settings.statusSemantics
    );
    expect(sched.tasks.length).toBeGreaterThan(0);

    const mp = computeMilestoneProgress(
      '2027-01-01',
      normalized.plan.base!,
      normalized.plan.base,
      normalized.sessions,
      normalized.settings.statusSemantics,
      220
    );
    expect(mp.statusSentence).toBeTruthy();

    const wk = computeWeeklySummary(
      '2027-01-01',
      normalized.plan.base!,
      normalized.sessions,
      normalized.daily,
      normalized.logs,
      normalized.settings.statusSemantics
    );
    expect(wk).not.toBeNull();

    const ov = computeProblemStatusOverview(
      normalized.curriculum,
      normalized.sessions,
      normalized.settings.statusSemantics,
      normalized.settings.statuses,
      '2027-01-01'
    );
    expect(ov.totalProblems).toBe(0);
  });
});
