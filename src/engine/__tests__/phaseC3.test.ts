import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { PlanSeed } from '../../types/plan';
import type { SessionRecord, StatusSemantic } from '../../types/tracker';
import { compute14DayForecast } from '../analytics';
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

describe('Phase C3: 14-day pace and forecast count new problems only, never re-solves', () => {
  it('excludes re-solves of earlier-solved problems from 14d new-problem pace and projected date', () => {
    const jan1Ms = parseISTDateToUtcMs('2027-01-01') + 3600_0000;
    const jan20Ms = parseISTDateToUtcMs('2027-01-20') + 3600_0000;

    // 7 problems originally solved on 2027-01-01 (outside [Jan 7..Jan 20] 14-day window)
    const sessions: Record<string, SessionRecord> = {};
    for (let i = 1; i <= 7; i++) {
      sessions[`orig_${i}`] = {
        type: 'problem',
        mode: 'manual',
        problemId: `p_${i}`,
        topicId: 't',
        subtopicId: 's',
        status: 'Solved',
        startedAt: jan1Ms + i * 1000,
        durationSeconds: 600,
      };
      // Re-solved on 2027-01-20 (inside the 14-day window!)
      sessions[`res_${i}`] = {
        type: 'problem',
        mode: 'manual',
        problemId: `p_${i}`,
        topicId: 't',
        subtopicId: 's',
        status: 'Solved',
        startedAt: jan20Ms + i * 1000,
        durationSeconds: 500,
      };
    }

    // 0 NEW problems in [Jan 7..Jan 20] => pacePerDay must be 0 and projectedDate null!
    const forecast = compute14DayForecast('2027-01-20', plan, sessions, DEFAULT_SEMANTICS);
    expect(forecast.pacePerDay).toBe(0);
    expect(forecast.projectedDate).toBeNull();

    // Add 7 brand new problems on 2027-01-20 => pacePerDay must be 7/14 = 0.5 (not 1.0!)
    for (let i = 1; i <= 7; i++) {
      sessions[`new_${i}`] = {
        type: 'problem',
        mode: 'manual',
        problemId: `new_p_${i}`,
        topicId: 't',
        subtopicId: 's',
        status: 'Solved',
        startedAt: jan20Ms + 20_000 + i * 1000,
        durationSeconds: 600,
      };
    }
    const forecastWithNew = compute14DayForecast('2027-01-20', plan, sessions, DEFAULT_SEMANTICS);
    expect(forecastWithNew.pacePerDay).toBe(0.5);
  });
});
