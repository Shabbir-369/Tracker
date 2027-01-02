import { PLAN } from '../plan';
import { buildDayPlan } from '../domain/calculations';
import { createDefaultProfile, type Profile, type ProgressRecord, type TaskRecord, type UserData } from '../domain/types';

export type ScenarioId = 'day-one' | 'on-track' | 'behind' | 'gap' | 'all-done' | 'dsa-demo' | 'apps-demo';

function solvedFirstN(count: number, maxDate: string): Record<string, ProgressRecord> {
  const out: Record<string, ProgressRecord> = {};
  for (let i = 0; i < count; i++) {
    const p = PLAN.dsa.newProblems[i]!;
    const solvedDate = p.isoDate && p.isoDate <= maxDate ? p.isoDate : maxDate;
    out[p.id] = {
      status: 'solved',
      firstSolvedDate: solvedDate,
      lastDate: solvedDate,
      attempts: 1,
      minutes: 28,
      updatedAt: 1700000000000 + i
    };
  }
  return out;
}

function tasksFromEngine(
  date: string,
  profile: Profile,
  progress: Record<string, ProgressRecord>,
  markDone = false
): Record<string, TaskRecord> {
  const plan = buildDayPlan(date, profile, {}, progress, {});
  const out: Record<string, TaskRecord> = {};
  plan.items.forEach((item, idx) => {
    const id = `t-${date}-${idx}`;
    out[id] = {
      id,
      ...(item.sourceId ? { sourceId: item.sourceId } : {}),
      title: item.title,
      area: item.area,
      minutes: item.minutes,
      order: idx,
      state: markDone ? 'done' : 'todo',
      origin: 'auto',
      ...(item.url ? { url: item.url } : {}),
      createdAt: 1700000000000 + idx
    };
  });
  return out;
}

/**
 * Screenshot scenarios built strictly from the real plan engine (buildDayPlan)
 * and seeded logged progress — zero hand-written task titles or recording topics.
 */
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
    // 2027-01-16: exactly 35 problems due by end of Jan 15 => on track, 4 problems planned today.
    const progress = solvedFirstN(35, '2027-01-15');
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
          '2027-01-16': tasksFromEngine('2027-01-16', profile, progress, false)
        }
      }
    };
  }

  if (id === 'behind') {
    // 2027-01-20: 36 solved vs 45 due by end of Jan 19 => 9 behind (4 days behind, amber), 4 a day.
    const progress = solvedFirstN(36, '2027-01-15');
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
          '2027-01-20': tasksFromEngine('2027-01-20', profile, progress, false)
        }
      }
    };
  }

  if (id === 'gap') {
    // 2027-01-18: last active Jan 14 (3 missed days: Jan 15, 16, 17), 30 solved vs 41 due => 11 behind.
    const progress = solvedFirstN(30, '2027-01-14');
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

  if (id === 'dsa-demo') {
    // Pure logged progress from canonical PLAN problems (no hand-written tasks).
    const progress = solvedFirstN(35, '2027-01-15');
    // Seed one canonical attempted failure on 2027-01-15 and one earlier re-solve so Revise + History are realistic
    const pFail = PLAN.dsa.newProblems[35]!; // LC 75: Sort Colors
    progress[pFail.id] = {
      status: 'attempted',
      lastDate: '2027-01-15',
      attempts: 1,
      minutes: 25,
      mistake: 'Pointer increment after swapping with high',
      attemptLog: [
        {
          id: 'att-fail-1',
          date: '2027-01-15',
          status: 'attempted',
          minutes: 25,
          mistake: 'Pointer increment after swapping with high'
        }
      ],
      updatedAt: 1700000005000
    };
    const pResolved = PLAN.dsa.newProblems[0]!; // LC 2235
    progress[pResolved.id] = {
      status: 'solved',
      firstSolvedDate: '2027-01-01',
      lastDate: '2027-01-06',
      reSolveDates: ['2027-01-06'],
      attempts: 2,
      minutes: 24,
      note: 'Direct return',
      attemptLog: [
        { id: 'att-r1', date: '2027-01-01', status: 'solved', minutes: 16, note: 'Direct return' },
        { id: 'att-r2', date: '2027-01-06', status: 'solved', minutes: 8, isResolve: true }
      ],
      updatedAt: 1700000005001
    };
    return {
      userLabel: 'Shabbir',
      today: '2027-01-16',
      data: {
        ...base,
        progress,
        days: {
          '2027-01-14': { minutes: 140, completedCount: 4 },
          '2027-01-15': { minutes: 120, completedCount: 3 }
        }
      }
    };
  }

  if (id === 'apps-demo') {
    return {
      userLabel: 'Shabbir',
      today: '2027-01-16',
      data: {
        ...base,
        progress: solvedFirstN(35, '2027-01-15'),
        applications: {
          'app-1': {
            id: 'app-1',
            company: 'Acme Labs',
            role: 'SDE Intern',
            link: 'https://wellfound.com/',
            source: 'Wellfound',
            stage: 'Applied',
            appliedDate: '2027-01-11',
            followUpDate: '2027-01-16',
            referrals: 'Priya Nair (alumni)',
            referralStatus: 'Message sent',
            checklist: [true, true, true, true, true, true],
            notes: 'Tailored resume to backend project.',
            createdAt: 1700000001000,
            updatedAt: 1700000001000
          },
          'app-2': {
            id: 'app-2',
            company: 'Northstar Systems',
            role: 'Software Engineer Intern',
            source: 'LinkedIn Jobs',
            stage: 'Assessment',
            appliedDate: '2027-01-08',
            followUpDate: '2027-01-13',
            referralStatus: 'Requested',
            checklist: [true, true, true, true, false, true],
            createdAt: 1700000002000,
            updatedAt: 1700000002000
          },
          'app-3': {
            id: 'app-3',
            company: 'Riverfront Tech',
            role: 'Frontend Intern',
            source: 'YC Work at a Startup',
            stage: 'To apply',
            checklist: [true, false, false, false, false, false],
            createdAt: 1700000003000,
            updatedAt: 1700000003000
          }
        }
      }
    };
  }

  // all-done on 2027-01-16: start from the 35 solved through Jan 15, generate today from engine,
  // then log every generated task done (solving today's 4 DSA problems => +4 today, 39 / 74).
  const beforeProgress = solvedFirstN(35, '2027-01-15');
  const todayTasks = tasksFromEngine('2027-01-16', profile, beforeProgress, true);
  const progress: Record<string, ProgressRecord> = { ...beforeProgress };
  let totalMinutes = 0;
  let completedCount = 0;

  for (const t of Object.values(todayTasks)) {
    totalMinutes += t.minutes;
    completedCount += 1;
    if (t.area === 'dsa' && t.sourceId) {
      progress[t.sourceId] = {
        status: 'solved',
        firstSolvedDate: '2027-01-16',
        lastDate: '2027-01-16',
        attempts: 1,
        minutes: t.minutes,
        updatedAt: 1700000001000 + t.order
      };
    }
  }

  return {
    userLabel: 'Shabbir',
    today: '2027-01-16',
    data: {
      ...base,
      progress,
      days: {
        '2027-01-14': { minutes: 140, completedCount: 4 },
        '2027-01-15': { minutes: 130, completedCount: 4 },
        '2027-01-16': { minutes: totalMinutes, completedCount }
      },
      tasks: {
        '2027-01-16': todayTasks
      }
    }
  };
}
