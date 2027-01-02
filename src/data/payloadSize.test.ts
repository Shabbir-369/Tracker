import { describe, expect, it } from 'vitest';
import { PLAN } from '../plan';
import { createDefaultProfile } from '../domain/types';
import { getWeekInfo, listDatesInRange } from '../domain/calculations';
import { measureOpenPayloadBytes, normalizeUserData } from './store';

describe('Section 4 — Storage Efficiency, Missing Fields & No-Snapshot Design', () => {
  it('safely normalizes null/empty Firebase responses (missing lists/objects)', () => {
    const empty = normalizeUserData(null, 'Shabbir');
    expect(empty.profile.name).toBe('Shabbir');
    expect(empty.profile.passingYear).toBe(2028);
    expect(empty.edits).toEqual({});
    expect(empty.custom).toEqual({});
    expect(empty.tasks).toEqual({});
    expect(empty.progress).toEqual({});
    expect(empty.days).toEqual({});
    expect(empty.applications).toEqual({});
    expect(empty.timer).toBeNull();
  });

  it('keeps initial open download well under 200 KB with 8 months of data', () => {
    const data = normalizeUserData(null, 'Shabbir');
    data.profile = createDefaultProfile('Shabbir');

    // Simulate 8 months (243 days) of daily summaries, 450 solved progress records, and 243*6 tasks
    for (const d of listDatesInRange('2027-01-01', '2027-08-31')) {
      data.days[d] = { minutes: 210, completedCount: 5 };
      data.tasks[d] = {};
      for (let i = 0; i < 6; i++) {
        const id = `t-${d}-${i}`;
        data.tasks[d]![id] = {
          id,
          sourceId: `src-${i}`,
          title: 'Daily item',
          area: i < 2 ? 'dsa' : 'development',
          minutes: 30,
          order: i,
          state: 'done',
          origin: 'auto',
          createdAt: 1700000000000
        };
      }
    }
    for (const p of PLAN.dsa.newProblems) {
      data.progress[p.id] = {
        status: 'solved',
        firstSolvedDate: p.isoDate ?? '2027-04-15',
        lastDate: p.isoDate ?? '2027-04-15',
        attempts: 2,
        minutes: 32,
        note: 'Two pointers + hash map',
        mistake: 'Edge case empty input',
        reSolveDates: ['2027-08-05'],
        attemptLog: [
          { id: 'a1', date: p.isoDate ?? '2027-04-15', status: 'solved', minutes: 32 }
        ],
        updatedAt: 1700000000000
      };
    }

    const week = getWeekInfo('2027-08-15');
    const bytes = measureOpenPayloadBytes(data, listDatesInRange(week.start, week.end));
    expect(bytes).toBeLessThan(200 * 1024);
    console.log(`8-month initial open payload size: ${(bytes / 1024).toFixed(1)} KB (< 200 KB)`);
  });
});
