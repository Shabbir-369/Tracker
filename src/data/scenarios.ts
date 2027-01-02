import { PLAN } from '../plan';
import { createDefaultProfile, type ProgressRecord, type TaskRecord, type UserData } from '../domain/types';

export type ScenarioId = 'day-one' | 'on-track' | 'behind' | 'gap' | 'all-done';

function solvedSet(count: number, defaultDate: string): Record<string, ProgressRecord> {
  const out: Record<string, ProgressRecord> = {};
  for (let i = 0; i < count; i++) {
    const p = PLAN.dsa.newProblems[i]!;
    out[p.id] = {
      status: 'solved',
      firstSolvedDate: p.isoDate && p.isoDate <= defaultDate ? p.isoDate : defaultDate,
      lastDate: p.isoDate && p.isoDate <= defaultDate ? p.isoDate : defaultDate,
      attempts: 1,
      minutes: 28,
      updatedAt: 1700000000000 + i
    };
  }
  return out;
}

function makeTask(
  id: string,
  title: string,
  area: TaskRecord['area'],
  minutes: number,
  order: number,
  state: TaskRecord['state'] = 'todo',
  sourceId?: string
): TaskRecord {
  return { id, ...(sourceId ? { sourceId } : {}), title, area, minutes, order, state, origin: 'auto', createdAt: 1700000000000 + order };
}

export function buildScenarioPreview(id: ScenarioId): { userLabel: string; data: UserData; today: string } {
  const profile = createDefaultProfile('Shabbir');
  const base: UserData = {
    profile,
    edits: {},
    custom: {},
    tasks: {},
    progress: {},
    days: {},
    applications: {},
    timer: null,
    meta: {}
  };

  if (id === 'day-one') {
    return { userLabel: 'Shabbir', today: '2027-01-01', data: base };
  }

  if (id === 'on-track') {
    // Jan 16: due by end of Jan 15 is ~37 -> 38 solved = on track!
    const progress = solvedSet(38, '2027-01-15');
    return {
      userLabel: 'Shabbir',
      today: '2027-01-16',
      data: {
        ...base,
        progress,
        days: {
          '2027-01-13': { minutes: 140, completedCount: 4 },
          '2027-01-14': { minutes: 160, completedCount: 4 },
          '2027-01-15': { minutes: 120, completedCount: 3 }
        },
        tasks: {
          '2027-01-16': {
            t1: makeTask('t1', 'Re-solve 1 old problem', 'resolve', 12, 0, 'done'),
            t2: makeTask('t2', 'LC 75: Sort Colors', 'dsa', 30, 1, 'todo', 'lc-75'),
            t3: makeTask('t3', 'LC 169: Majority Element', 'dsa', 30, 2, 'todo', 'lc-169'),
            t4: makeTask('t4', 'Dev video 15: CSS', 'development', 20, 3, 'todo'),
            t5: makeTask('t5', 'Recording: Explain CSS Grid vs Flexbox', 'recording', 10, 4, 'todo')
          }
        }
      }
    };
  }

  if (id === 'behind') {
    // Jan 20 with 36 solved -> behind by 4+ days (amber!) with catch-up daily number
    const progress = solvedSet(36, '2027-01-15');
    return {
      userLabel: 'Shabbir',
      today: '2027-01-20',
      data: {
        ...base,
        progress,
        days: {
          '2027-01-18': { minutes: 60, completedCount: 2 },
          '2027-01-19': { minutes: 45, completedCount: 1 }
        },
        tasks: {
          '2027-01-20': {
            t1: makeTask('t1', 'Re-solve 1 old problem', 'resolve', 12, 0, 'todo'),
            t2: makeTask('t2', 'LC 54: Spiral Matrix', 'dsa', 30, 1, 'todo', 'lc-54'),
            t3: makeTask('t3', 'LC 118: Pascals Triangle', 'dsa', 30, 2, 'todo', 'lc-118'),
            t4: makeTask('t4', 'LC 53: Maximum Subarray', 'dsa', 30, 3, 'todo', 'lc-53'),
            t5: makeTask('t5', 'LC 121: Best Time To Buy And Sell Stock', 'dsa', 30, 4, 'todo', 'lc-121'),
            t6: makeTask('t6', 'Recording: Explain Kadane algorithm', 'recording', 10, 5, 'todo')
          }
        }
      }
    };
  }

  if (id === 'gap') {
    // Jan 18, last active Jan 14 -> 3 missed days (Jan 15, 16, 17)
    const progress = solvedSet(30, '2027-01-14');
    return {
      userLabel: 'Shabbir',
      today: '2027-01-18',
      data: {
        ...base,
        progress,
        days: {
          '2027-01-13': { minutes: 120, completedCount: 3 },
          '2027-01-14': { minutes: 90, completedCount: 2 }
        },
        tasks: {}
      }
    };
  }

  // all-done
  const progress = solvedSet(42, '2027-01-16');
  return {
    userLabel: 'Shabbir',
    today: '2027-01-16',
    data: {
      ...base,
      progress,
      days: {
        '2027-01-14': { minutes: 140, completedCount: 4 },
        '2027-01-15': { minutes: 130, completedCount: 4 },
        '2027-01-16': { minutes: 132, completedCount: 5 }
      },
      tasks: {
        '2027-01-16': {
          t1: makeTask('t1', 'Re-solve 1 old problem', 'resolve', 12, 0, 'done'),
          t2: makeTask('t2', 'LC 75: Sort Colors', 'dsa', 30, 1, 'done'),
          t3: makeTask('t3', 'LC 169: Majority Element', 'dsa', 30, 2, 'done'),
          t4: makeTask('t4', 'LC 53: Maximum Subarray', 'dsa', 30, 3, 'done'),
          t5: makeTask('t5', 'LC 121: Best Time to Buy and Sell Stock', 'dsa', 30, 4, 'done')
        }
      }
    }
  };
}
