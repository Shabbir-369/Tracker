import type {
  CalendarEvent,
  DsaProblemRef,
  PlanChange,
  PlanSeed,
  WeekTarget,
} from '../types/plan';
import type { DailyLog } from '../types/logs';
import type { SessionRecord } from '../types/tracker';
import {
  addDaysIST,
  dayOfWeekIST,
  daysBetweenIST,
  daysInMonthIST,
  isSundayIST,
  isWeekendIST,
  weekdayKeyIST,
} from './dates';
import { getDueResolves } from './dsa';

export type DayMode = 'pre_start' | 'normal' | 'fest' | 'mst' | 'endsem' | 'august';

export type TaskArea =
  | 'dsa_new'
  | 'dsa_resolve'
  | 'development'
  | 'recording'
  | 'core_cs'
  | 'aptitude'
  | 'applications'
  | 'contest'
  | 'system_design'
  | 'setup';

export interface ScheduledTask {
  id: string;
  area: TaskArea;
  title: string;
  detail?: string;
  estimateMinutes: number;
  problems?: DsaProblemRef[];
  priority: number; // 1 = highest
}

export interface BacklogItem {
  date: string;
  task: ScheduledTask;
}

export interface DaySchedule {
  date: string;
  mode: DayMode;
  activeEvent: CalendarEvent | null;
  week: WeekTarget | null;
  countdownDays: number;
  tasks: ScheduledTask[];
  backlog: BacklogItem[];
  totalMinutes: number;
}

/**
 * Applies append-only `plan/changes` onto `plan/base` without mutating `base`.
 */
export function applyPlanChanges(
  base: PlanSeed,
  changes: Record<string, PlanChange> | undefined
): PlanSeed {
  const clone: PlanSeed = JSON.parse(JSON.stringify(base)) as PlanSeed;
  const list = Object.values(changes || {}).sort(
    (a, b) => Number(a.createdAt) - Number(b.createdAt)
  );

  for (const ch of list) {
    const parts = ch.field.split('.');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let cursor: any = clone;
    for (let i = 0; i < parts.length - 1; i++) {
      const key = parts[i]!;
      if (cursor && typeof cursor === 'object' && key in cursor) {
        cursor = cursor[key];
      } else {
        cursor = null;
        break;
      }
    }
    const last = parts[parts.length - 1];
    if (cursor && last && typeof cursor === 'object') {
      cursor[last] = ch.newValue;
    }
  }
  return clone;
}

export function findCalendarEvent(
  dateKey: string,
  calendar: CalendarEvent[]
): CalendarEvent | null {
  for (const ev of calendar || []) {
    if (dateKey >= ev.start && dateKey <= ev.end) {
      return ev;
    }
  }
  return null;
}

export function findWeekForDate(
  dateKey: string,
  weeks: WeekTarget[]
): WeekTarget | null {
  for (const w of weeks || []) {
    if (dateKey >= w.start && dateKey <= w.end) {
      return w;
    }
  }
  return null;
}

function sliceProblemsForDay(
  problems: DsaProblemRef[],
  dayIndex: number,
  totalDays: number
): DsaProblemRef[] {
  if (problems.length === 0 || totalDays <= 0) return [];
  const start = Math.floor((dayIndex * problems.length) / totalDays);
  const end = Math.floor(((dayIndex + 1) * problems.length) / totalDays);
  return problems.slice(start, end);
}

/**
 * Returns the scheduled new DSA problems for `dateKey`.
 * - Jan & Feb: exact daily list from `dsaDaily`
 * - Mar & Apr: weekly list from `dsaWeekly` spread across the week's days in order
 * - May to Jul: monthly list from `dsaMonthly` spread across days of the month in order
 * - Aug: resolveOnly (returns empty new problems; August uses 2 timed re-solves)
 */
export function getNewProblemsForDate(
  dateKey: string,
  plan: PlanSeed,
  mode: DayMode
): { topic: string; problems: DsaProblemRef[] } {
  if (mode === 'pre_start' || mode === 'august') {
    return { topic: '', problems: [] };
  }

  // Jan & Feb exact daily lists
  const daily = (plan.dsaDaily || []).find((d) => d.date === dateKey);
  if (daily) {
    if (mode === 'fest' || mode === 'mst') {
      return { topic: daily.topic, problems: daily.problems.slice(0, 1) };
    }
    return { topic: daily.topic, problems: daily.problems };
  }

  // Mar & Apr weekly lists
  const weekly = (plan.dsaWeekly || []).find((w) => {
    const end = addDaysIST(w.start, 6);
    return dateKey >= w.start && dateKey <= end;
  });
  if (weekly) {
    if (mode === 'mst' || mode === 'fest') {
      const idx = daysBetweenIST(weekly.start, dateKey);
      const p = weekly.problems[idx % Math.max(1, weekly.problems.length)];
      return { topic: weekly.topic, problems: p ? [p] : [] };
    }
    const dayIndex = daysBetweenIST(weekly.start, dateKey);
    return {
      topic: weekly.topic,
      problems: sliceProblemsForDay(weekly.problems, dayIndex, 7),
    };
  }

  // May - Jul monthly lists
  const monthKey = dateKey.slice(0, 7);
  const monthly = (plan.dsaMonthly || []).find(
    (m) => m.month === monthKey && !m.resolveOnly
  );
  if (monthly) {
    const [yStr, mStr] = monthKey.split('-');
    const year = Number(yStr);
    const monthNum = Number(mStr);
    const totalDays = daysInMonthIST(year, monthNum);
    const dayNum = Number(dateKey.slice(8, 10)) - 1; // 0-based

    if (mode === 'endsem') {
      // End-sem mode: 5 problems a week (Mon, Tue, Thu, Fri, Sat -> 1 problem each)
      const dow = dayOfWeekIST(dateKey);
      const activeDows = [1, 2, 4, 5, 6];
      if (!activeDows.includes(dow)) {
        return { topic: monthly.plan, problems: [] };
      }
      const p = monthly.problems[dayNum % Math.max(1, monthly.problems.length)];
      return { topic: monthly.plan, problems: p ? [p] : [] };
    }

    return {
      topic: monthly.plan,
      problems: sliceProblemsForDay(monthly.problems, dayNum, totalDays),
    };
  }

  return { topic: '', problems: [] };
}

export function buildDaySchedule(
  dateKey: string,
  plan: PlanSeed,
  sessions: Record<string, SessionRecord>,
  dailyLogs: Record<string, DailyLog>,
  options: { includeBacklog?: boolean } = {}
): DaySchedule {
  const planStart = plan.start || '2027-01-01';
  const planEnd = plan.end || '2027-08-31';

  // Before 1 Jan 2027 -> countdown and setup checklist
  if (dateKey < planStart) {
    const countdownDays = daysBetweenIST(dateKey, planStart);
    const setupTasks: ScheduledTask[] = [
      {
        id: 'setup_firebase',
        area: 'setup',
        title: 'Verify Google sign-in and database sync',
        detail: 'Confirm both / and /dsa/ connect to your Firebase account.',
        estimateMinutes: 5,
        priority: 1,
      },
      {
        id: 'setup_seed',
        area: 'setup',
        title: 'Import plan-seed.json in Settings',
        detail: 'Loads the 450 DSA problems, weekly targets, and calendar events.',
        estimateMinutes: 2,
        priority: 2,
      },
      {
        id: 'setup_amazon',
        area: 'applications',
        title: 'Check Amazon SDE intern listing & placement office policy',
        detail: 'Verify Semester 7 6-month internship eligibility.',
        estimateMinutes: 15,
        priority: 3,
      },
      {
        id: 'setup_recording',
        area: 'recording',
        title: 'Record baseline 1-minute speaking clip',
        detail: 'Save a baseline to compare against 1 Jan and later months.',
        estimateMinutes: 5,
        priority: 4,
      },
    ];
    return {
      date: dateKey,
      mode: 'pre_start',
      activeEvent: null,
      week: null,
      countdownDays,
      tasks: setupTasks,
      backlog: [],
      totalMinutes: setupTasks.reduce((s, t) => s + t.estimateMinutes, 0),
    };
  }

  const activeEvent = findCalendarEvent(dateKey, plan.calendar);
  const week = findWeekForDate(dateKey, plan.weeks);
  const isAug = dateKey.startsWith('2027-08');

  let mode: DayMode = 'normal';
  if (isAug) {
    mode = 'august';
  } else if (activeEvent?.type === 'fest') {
    mode = 'fest';
  } else if (activeEvent?.type === 'exam') {
    mode = 'mst';
  } else if (activeEvent?.type === 'endsem') {
    mode = 'endsem';
  }

  const tasks: ScheduledTask[] = [];
  const weekend = isWeekendIST(dateKey);
  const sunday = isSundayIST(dateKey);
  const routine = weekend ? plan.routineMinutes.weekend : plan.routineMinutes.weekday;

  // 1. Re-solves
  if (mode === 'august') {
    const augEntry = (plan.dsaMonthly || []).find((m) => m.resolveOnly);
    const due = getDueResolves(dateKey, sessions);
    const augDayIdx = Math.max(0, Number(dateKey.slice(8, 10)) - 1);
    const fallbackPool = augEntry?.problems || [];
    const pick =
      fallbackPool.length >= 2
        ? [
            fallbackPool[(augDayIdx * 2) % fallbackPool.length]!,
            fallbackPool[(augDayIdx * 2 + 1) % fallbackPool.length]!,
          ]
        : [];

    tasks.push({
      id: `${dateKey}_aug_resolve`,
      area: 'dsa_resolve',
      title: '2 timed re-solves (60 min)',
      detail:
        due.length > 0
          ? `${due.length} spaced re-solve(s) due; complete 2 under interview timer.`
          : 'Pick 2 problems from the August 50 list and solve in 60 minutes.',
      estimateMinutes: 60,
      problems: pick,
      priority: 1,
    });
  } else {
    const resolveTargetCount = sunday ? 5 : 1;
    const due = getDueResolves(dateKey, sessions);
    tasks.push({
      id: `${dateKey}_resolve`,
      area: 'dsa_resolve',
      title:
        sunday
          ? '5 spaced re-solves (Sunday review set)'
          : '1 spaced re-solve',
      detail:
        due.length > 0
          ? `${Math.min(due.length, resolveTargetCount)} due today (${due[0]!.reason})`
          : 'Re-solve a previously solved problem from memory.',
      estimateMinutes: sunday ? 75 : 25,
      priority: 1,
    });
  }

  // 2. New DSA problems
  if (mode !== 'august') {
    const { topic, problems } = getNewProblemsForDate(dateKey, plan, mode);
    if (problems.length > 0) {
      const label =
        mode === 'mst'
          ? `Exam mode: ${problems.length} DSA problem`
          : mode === 'fest'
            ? `Fest light load: ${problems.length} DSA problem`
            : `${problems.length} new DSA problem${problems.length > 1 ? 's' : ''}`;
      tasks.push({
        id: `${dateKey}_dsa_new`,
        area: 'dsa_new',
        title: label,
        detail: topic || week?.dsaTopic || 'Scheduled DSA set',
        estimateMinutes:
          mode === 'mst' || mode === 'fest' ? 45 : Math.max(45, routine.dsa - 25),
        problems,
        priority: 2,
      });
    }
  }

  // 3. Development (skip new development during End-sems and Fest)
  if (mode !== 'endsem' && mode !== 'fest' && mode !== 'mst') {
    tasks.push({
      id: `${dateKey}_dev`,
      area: 'development',
      title: 'Development',
      detail: week?.development || 'Build & commit feature',
      estimateMinutes: routine.development,
      priority: 3,
    });
  }

  // 4. Recording (10m)
  const recTopic = (plan.recordingTopics || []).find((r) => r.date === dateKey);
  tasks.push({
    id: `${dateKey}_recording`,
    area: 'recording',
    title: '10-min speaking recording',
    detail: recTopic ? recTopic.topic : 'Explain a concept or project aloud; log WPM + 1 fix.',
    estimateMinutes: routine.recording,
    priority: 4,
  });

  // 5. Short item (weekdays) or Weekend blocks
  if (!weekend && mode !== 'mst' && mode !== 'endsem') {
    const wKey = weekdayKeyIST(dateKey);
    const shortArea =
      wKey !== 'sat' && wKey !== 'sun' ? plan.weekdayShortItem[wKey] : 'coreCs';
    const areaMap: Record<
      'coreCs' | 'aptitude' | 'applications',
      { area: TaskArea; title: string; detail: string }
    > = {
      coreCs: {
        area: 'core_cs',
        title: 'Core CS (30 min)',
        detail: week?.coreCsTopics || week?.coreCs || 'Core CS topic review',
      },
      aptitude: {
        area: 'aptitude',
        title: 'Aptitude practice (30 min)',
        detail: week?.aptitudeTopic
          ? `${week.aptitudeTopic} (${week.aptitudeQuestions} Qs/week)`
          : 'Timed aptitude set',
      },
      applications: {
        area: 'applications',
        title: 'Applications & referrals (30 min)',
        detail: week?.applications
          ? `Weekly target: ${week.applications}`
          : 'Apply, ask referrals, or send follow-ups',
      },
    };
    const chosen = areaMap[shortArea];
    tasks.push({
      id: `${dateKey}_short`,
      area: chosen.area,
      title: chosen.title,
      detail: chosen.detail,
      estimateMinutes: plan.routineMinutes.weekday.shortItem,
      priority: 5,
    });
  } else if (weekend && mode !== 'mst' && mode !== 'endsem') {
    const wknd = plan.routineMinutes.weekend;
    tasks.push(
      {
        id: `${dateKey}_wknd_core`,
        area: 'core_cs',
        title: 'Core CS / System design',
        detail: week?.coreCsTopics || week?.coreCs || 'Core CS & design practice',
        estimateMinutes: wknd.coreCsOrDesign,
        priority: 5,
      },
      {
        id: `${dateKey}_wknd_apt`,
        area: 'aptitude',
        title: 'Aptitude set',
        detail: week?.aptitudeTopic || 'Aptitude timed drills',
        estimateMinutes: wknd.aptitude,
        priority: 6,
      },
      {
        id: `${dateKey}_wknd_apps`,
        area: 'applications',
        title: 'Applications, mocks & review',
        detail: week?.applications
          ? `Weekly target: ${week.applications}`
          : 'Pipeline follow-ups & mock review',
        estimateMinutes: wknd.applicationsMocksTracker,
        priority: 7,
      }
    );
  }

  // 6. Contest from Week 5 onwards on Sundays
  if (sunday && week && week.week >= 5 && mode !== 'endsem') {
    tasks.push({
      id: `${dateKey}_contest`,
      area: 'contest',
      title: 'Weekly contest (LeetCode / CodeChef)',
      detail: 'Simulate timed OA pressure and upsolve 1 missed problem.',
      estimateMinutes: 90,
      priority: 6,
    });
  }

  // Backlog: missed tasks from earlier days (since planStart, up to yesterday)
  // Never piles onto tomorrow automatically — stays in backlog until rescheduled or dropped.
  const backlog: BacklogItem[] = [];
  if (options.includeBacklog !== false && dateKey > planStart && dateKey <= planEnd) {
    const lookbackStart =
      daysBetweenIST(planStart, dateKey) > 14 ? addDaysIST(dateKey, -14) : planStart;
    let cursor = lookbackStart;
    while (cursor < dateKey) {
      const prevSchedule = buildDaySchedule(cursor, plan, sessions, dailyLogs, {
        includeBacklog: false,
      });
      const log = dailyLogs[cursor];
      for (const t of prevSchedule.tasks) {
        const entry = log?.tasks?.[t.id];
        if (!entry || entry.status === 'pending') {
          backlog.push({ date: cursor, task: t });
        } else if (entry.status === 'rescheduled' && entry.rescheduledTo === dateKey) {
          // Explicitly rescheduled to today by the user
          tasks.push({ ...t, id: `${t.id}_resched`, priority: 2 });
        }
      }
      cursor = addDaysIST(cursor, 1);
    }
  }

  tasks.sort((a, b) => a.priority - b.priority);
  const totalMinutes = tasks.reduce((s, t) => s + t.estimateMinutes, 0);

  return {
    date: dateKey,
    mode,
    activeEvent,
    week,
    countdownDays: 0,
    tasks,
    backlog,
    totalMinutes,
  };
}

/**
 * "I only have 45 minutes": picks the highest-value tasks that fit within `budgetMinutes` (default 45).
 */
export function buildCompactDay(
  schedule: DaySchedule,
  budgetMinutes: number = 45
): ScheduledTask[] {
  const sorted = [...schedule.tasks].sort((a, b) => a.priority - b.priority);
  const picked: ScheduledTask[] = [];
  let remaining = budgetMinutes;

  for (const t of sorted) {
    if (remaining <= 0) break;
    if (t.estimateMinutes <= remaining) {
      picked.push(t);
      remaining -= t.estimateMinutes;
    } else if (t.area === 'dsa_new' && t.problems && t.problems.length > 1 && remaining >= 20) {
      // Trim to 1 problem to fit the 45-min window
      picked.push({
        ...t,
        title: `${t.title} (1 problem focus)`,
        problems: t.problems.slice(0, 1),
        estimateMinutes: remaining,
      });
      remaining = 0;
    } else if (t.area === 'dsa_resolve' && remaining >= 20) {
      picked.push({
        ...t,
        title: '1 quick re-solve',
        estimateMinutes: Math.min(25, remaining),
      });
      remaining -= Math.min(25, remaining);
    }
  }

  return picked;
}
