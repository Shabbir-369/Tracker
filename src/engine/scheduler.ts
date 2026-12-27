import type {
  CalendarEvent,
  DsaProblemRef,
  PlanChange,
  PlanSeed,
  WeekTarget,
} from '../types/plan';
import type { CustomTodoItem, DailyLog } from '../types/logs';
import type { SessionRecord, StatusSemantic } from '../types/tracker';
import {
  addDaysIST,
  dayOfWeekIST,
  daysBetweenIST,
  daysInMonthIST,
  isSundayIST,
  isWeekendIST,
  weekdayKeyIST,
} from './dates';
import {
  collectPlanProblems,
  countDsaActivityOnDate,
  countEligibleResolvesBeforeDate,
  getDueResolves,
  summarizeProblemSessions,
} from './dsa';

export type DayMode = 'pre_start' | 'normal' | 'fest' | 'mst' | 'endsem' | 'august';

export type TaskArea =
  | 'dsa_new'
  | 'dsa_resolve'
  | 'development'
  | 'recording'
  | 'core_cs'
  | 'aptitude'
  | 'sql'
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
  targetCount?: number;
  completedCount?: number;
  derivedDone?: boolean;
  isCustom?: boolean;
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

function isDatePausedForNewProblems(dateKey: string, plan: PlanSeed): boolean {
  if (!plan.pauseNewProblemsWindow) return false;
  const [pStart, pEnd] = String(plan.pauseNewProblemsWindow).split('..');
  return Boolean(pStart && pEnd && dateKey >= pStart && dateKey <= pEnd);
}

function getRawNewProblemsForDate(
  dateKey: string,
  plan: PlanSeed,
  mode: DayMode
): { topic: string; problems: DsaProblemRef[] } {
  if (mode === 'pre_start' || mode === 'august') {
    return { topic: '', problems: [] };
  }
  if (isDatePausedForNewProblems(dateKey, plan)) {
    return { topic: 'Paused for consolidation (2-day re-solve pause)', problems: [] };
  }

  const daily = (plan.dsaDaily || []).find((d) => d.date === dateKey);
  if (daily) {
    if (mode === 'fest' || mode === 'mst') {
      return { topic: daily.topic, problems: daily.problems.slice(0, 1) };
    }
    return { topic: daily.topic, problems: daily.problems };
  }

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

  const monthKey = dateKey.slice(0, 7);
  const monthly = (plan.dsaMonthly || []).find(
    (m) => m.month === monthKey && !m.resolveOnly
  );
  if (monthly) {
    const [yStr, mStr] = monthKey.split('-');
    const year = Number(yStr);
    const monthNum = Number(mStr);
    const totalDays = daysInMonthIST(year, monthNum);
    const dayNum = Number(dateKey.slice(8, 10)) - 1;

    if (mode === 'endsem') {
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

/**
 * Returns the scheduled new DSA problems for `dateKey`, honoring 2-day pauses
 * and any lowered `weeks[i].dsaSolvedTotal` target.
 */
export function getNewProblemsForDate(
  dateKey: string,
  plan: PlanSeed,
  mode: DayMode
): { topic: string; problems: DsaProblemRef[] } {
  const raw = getRawNewProblemsForDate(dateKey, plan, mode);
  if (raw.problems.length === 0) return raw;

  const weeks = plan.weeks || [];
  const weekIdx = weeks.findIndex((w) => dateKey >= w.start && dateKey <= w.end);
  if (weekIdx < 0) return raw;

  const week = weeks[weekIdx]!;
  const prevWeek = weekIdx > 0 ? weeks[weekIdx - 1]! : null;
  const weekDelta = Math.max(0, week.dsaSolvedTotal - (prevWeek?.dsaSolvedTotal ?? 0));

  const dayList: { date: string; count: number }[] = [];
  let cur = week.start;
  let rawSum = 0;
  while (cur <= week.end) {
    const ev = findCalendarEvent(cur, plan.calendar);
    const m: DayMode = cur.startsWith('2027-08')
      ? 'august'
      : ev?.type === 'fest'
        ? 'fest'
        : ev?.type === 'exam'
          ? 'mst'
          : ev?.type === 'endsem'
            ? 'endsem'
            : 'normal';
    const c = getRawNewProblemsForDate(cur, plan, m).problems.length;
    dayList.push({ date: cur, count: c });
    rawSum += c;
    cur = addDaysIST(cur, 1);
  }

  if (weekDelta >= rawSum) return raw;

  let toTrim = rawSum - weekDelta;
  while (toTrim > 0) {
    let bestIdx = -1;
    let bestCount = 0;
    for (let i = dayList.length - 1; i >= 0; i--) {
      if (dayList[i]!.count > bestCount) {
        bestCount = dayList[i]!.count;
        bestIdx = i;
      }
    }
    if (bestIdx < 0 || bestCount === 0) break;
    dayList[bestIdx]!.count--;
    toTrim--;
  }

  const allowedForDate =
    dayList.find((d) => d.date === dateKey)?.count ?? raw.problems.length;
  return {
    topic: raw.topic,
    problems: raw.problems.slice(0, allowedForDate),
  };
}

export function isTaskCompleted(
  task: ScheduledTask,
  dayLog: DailyLog | undefined
): boolean {
  const entry = dayLog?.tasks?.[task.id];
  if (entry?.status === 'skipped' || entry?.status === 'dropped') return false;
  if (task.area === 'dsa_new' || task.area === 'dsa_resolve') {
    if (task.derivedDone) return true;
    // Multi-problem plan tasks must reach targetCount before marking done;
    // single-target / custom / split-week / restart tasks can also complete via entry.status === 'done'.
    if ((task.targetCount ?? 1) > 1 && !task.isCustom) {
      return false;
    }
    return entry?.status === 'done';
  }
  return entry?.status === 'done';
}

function buildCustomTodosForDay(
  customTodos: CustomTodoItem[] | undefined,
  dayLog: DailyLog | undefined,
  activity: { newSolvedCount: number; resolveCount: number }
): ScheduledTask[] {
  const items = customTodos || [];
  let explicitNewDone = 0;
  let explicitResolveDone = 0;
  for (const ct of items) {
    const status = dayLog?.tasks?.[ct.id]?.status;
    if (status === 'done') {
      if (ct.area === 'dsa_new') explicitNewDone++;
      if (ct.area === 'dsa_resolve') explicitResolveDone++;
    }
  }
  let remainingNewPool = Math.max(0, activity.newSolvedCount - explicitNewDone);
  let remainingResolvePool = Math.max(0, activity.resolveCount - explicitResolveDone);

  return items.map((ct) => {
    const area = (ct.area as TaskArea) || 'setup';
    const entry = dayLog?.tasks?.[ct.id];
    const isDsa = area === 'dsa_new' || area === 'dsa_resolve';
    const skipped = entry?.status === 'skipped' || entry?.status === 'dropped';
    let derivedDone: boolean | undefined;
    let completedCount: number | undefined;

    if (isDsa) {
      if (entry?.status === 'done') {
        derivedDone = true;
        completedCount = 1;
      } else if (!skipped) {
        if (area === 'dsa_new' && remainingNewPool > 0) {
          remainingNewPool--;
          derivedDone = true;
          completedCount = 1;
        } else if (area === 'dsa_resolve' && remainingResolvePool > 0) {
          remainingResolvePool--;
          derivedDone = true;
          completedCount = 1;
        } else {
          derivedDone = false;
          completedCount = 0;
        }
      } else {
        derivedDone = false;
        completedCount = 0;
      }
    }

    return {
      id: ct.id,
      area,
      title: ct.title,
      detail: ct.isCustom ? 'Personal todo' : 'Added from week',
      estimateMinutes: ct.estimateMinutes,
      priority: 10,
      isCustom: ct.isCustom,
      ...(isDsa ? { targetCount: 1, completedCount, derivedDone } : {}),
    };
  });
}

export function buildDaySchedule(
  dateKey: string,
  plan: PlanSeed | null,
  sessions: Record<string, SessionRecord>,
  dailyLogs: Record<string, DailyLog>,
  semantics: Record<string, StatusSemantic>,
  options: { includeBacklog?: boolean; dailyNewTarget?: number } = {}
): DaySchedule {
  if (!plan) {
    const preActivity = countDsaActivityOnDate(dateKey, sessions, semantics);
    const customTodos = buildCustomTodosForDay(
      dailyLogs[dateKey]?.customTodos,
      dailyLogs[dateKey],
      preActivity
    );
    return {
      date: dateKey,
      mode: 'pre_start',
      activeEvent: null,
      week: null,
      countdownDays: 0,
      tasks: customTodos,
      backlog: [],
      totalMinutes: customTodos.reduce((s, t) => s + t.estimateMinutes, 0),
    };
  }
  const planStart = plan.start || '2027-01-01';
  const planEnd = plan.end || '2027-08-31';

  if (dateKey < planStart) {
    const countdownDays = daysBetweenIST(dateKey, planStart);
    const setupTasks: ScheduledTask[] = [
      {
        id: 'setup_firebase',
        area: 'setup',
        title: 'Verify Google sign-in and database sync',
        detail: 'Confirm your account connects cleanly to Firebase.',
        estimateMinutes: 5,
        priority: 1,
      },
      {
        id: 'setup_amazon',
        area: 'applications',
        title: 'Check Amazon SDE intern listing & placement office policy',
        detail: 'Verify Semester 7 6-month internship eligibility.',
        estimateMinutes: 15,
        priority: 2,
      },
      {
        id: 'setup_recording',
        area: 'recording',
        title: 'Record baseline 1-minute speaking clip',
        detail: 'Save a baseline to compare against 1 Jan and later months.',
        estimateMinutes: 5,
        priority: 3,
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
  const activity = countDsaActivityOnDate(dateKey, sessions, semantics);

  // 1. Re-solves (completion derived from re-solve logs on dateKey)
  if (mode === 'august') {
    const augEntry = (plan.dsaMonthly || []).find((m) => m.resolveOnly);
    const due = getDueResolves(dateKey, sessions, semantics);
    const augDayIdx = Math.max(0, Number(dateKey.slice(8, 10)) - 1);
    const fallbackPool = augEntry?.problems || [];
    const pick =
      fallbackPool.length >= 2
        ? [
            fallbackPool[(augDayIdx * 2) % fallbackPool.length]!,
            fallbackPool[(augDayIdx * 2 + 1) % fallbackPool.length]!,
          ]
        : [];
    const targetCount = 2;
    const completedCount = activity.resolveCount;

    tasks.push({
      id: `${dateKey}_aug_resolve`,
      area: 'dsa_resolve',
      title: `2 timed re-solves (${Math.min(completedCount, targetCount)} of ${targetCount})`,
      detail:
        due.length > 0
          ? `${due.length} spaced re-solve(s) due; complete 2 under interview timer.`
          : 'Pick 2 problems from the August 50 list and solve in 60 minutes.',
      estimateMinutes: 60,
      problems: pick,
      priority: 1,
      targetCount,
      completedCount,
      derivedDone: completedCount >= targetCount,
    });
  } else {
    const eligibleCount = countEligibleResolvesBeforeDate(dateKey, sessions);
    const completedCount = activity.resolveCount;
    if (eligibleCount > 0 || completedCount > 0) {
      const desired = sunday ? 5 : 1;
      const targetCount = Math.min(desired, Math.max(eligibleCount, completedCount));
      const due = getDueResolves(dateKey, sessions, semantics);

      tasks.push({
        id: `${dateKey}_resolve`,
        area: 'dsa_resolve',
        title: sunday
          ? `Re-solves (${Math.min(completedCount, targetCount)} of ${targetCount})`
          : `Re-solve (${Math.min(completedCount, targetCount)} of ${targetCount})`,
        detail:
          due.length > 0
            ? `${Math.min(due.length, targetCount)} due today (${due[0]!.reason})`
            : 'Re-solve a previously solved problem from memory.',
        estimateMinutes: sunday ? 75 : 25,
        priority: 1,
        targetCount,
        completedCount,
        derivedDone: completedCount >= targetCount,
      });
    }
  }

  // 2. New DSA problems (completion derived from new problem logs on dateKey)
  if (mode !== 'august') {
    const { topic, problems: rawProblems } = getNewProblemsForDate(dateKey, plan, mode);
    const paused = isDatePausedForNewProblems(dateKey, plan);
    const desiredCount =
      paused || mode === 'mst' || mode === 'fest' || mode === 'endsem'
        ? rawProblems.length
        : Math.max(rawProblems.length, options.dailyNewTarget ?? rawProblems.length);

    let problems = rawProblems;
    if (desiredCount > problems.length && !paused) {
      const earlierDailyIds = new Set<number>();
      for (const d of plan.dsaDaily || []) {
        if (d.date < dateKey) {
          for (const p of d.problems) earlierDailyIds.add(p.number);
        }
      }
      const summaries = summarizeProblemSessions(sessions, semantics, dateKey);
      const solvedSlugs = new Set<string>();
      for (const [key, sum] of summaries.entries()) {
        if (sum.firstSolvedDate) solvedSlugs.add(key);
      }
      const existingNums = new Set(problems.map((p) => p.number));
      const pool = collectPlanProblems(plan).filter(
        (p) =>
          !existingNums.has(p.number) &&
          !earlierDailyIds.has(p.number) &&
          !solvedSlugs.has(p.slug) &&
          !solvedSlugs.has(`lc_${p.number}`)
      );
      problems = [...problems, ...pool.slice(0, desiredCount - problems.length)];
    }

    if (desiredCount > 0) {
      const targetCount = desiredCount;
      const completedCount = activity.newSolvedCount;
      const prefix =
        mode === 'mst'
          ? 'Exam DSA'
          : mode === 'fest'
            ? 'Fest DSA'
            : 'New problems';
      const baseEst =
        mode === 'mst' || mode === 'fest' ? 45 : Math.max(45, routine.dsa - 25);
      const scaledEst =
        targetCount > rawProblems.length
          ? Math.max(baseEst, targetCount * 25)
          : baseEst;
      tasks.push({
        id: `${dateKey}_dsa_new`,
        area: 'dsa_new',
        title: `${prefix} (${Math.min(completedCount, targetCount)} of ${targetCount})`,
        detail: topic || week?.dsaTopic || 'Scheduled DSA set',
        estimateMinutes: scaledEst,
        problems,
        priority: 2,
        targetCount,
        completedCount,
        derivedDone: completedCount >= targetCount,
      });
    }
  }

  // 3. Development (skip new development during End-sems, Fest, and MST)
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
    title: 'Speaking recording',
    detail: recTopic ? recTopic.topic : 'Explain a concept or project aloud; log filler WPM.',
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
        title: 'Core CS',
        detail: week?.coreCsTopics || week?.coreCs || 'Core CS topic review',
      },
      aptitude: {
        area: 'aptitude',
        title: 'Aptitude practice',
        detail: week?.aptitudeTopic
          ? `${week.aptitudeTopic} (${week.aptitudeQuestions} Qs/week)`
          : 'Timed aptitude set',
      },
      applications: {
        area: 'applications',
        title: 'Applications & referrals',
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
      title: 'Weekly contest',
      detail: 'Simulate timed OA pressure and upsolve 1 missed problem.',
      estimateMinutes: 90,
      priority: 6,
    });
  }

  // Backlog: missed tasks from earlier days (never moves automatically)
  const backlog: BacklogItem[] = [];
  if (options.includeBacklog !== false && dateKey > planStart && dateKey <= planEnd) {
    const lookbackStart =
      daysBetweenIST(planStart, dateKey) > 14 ? addDaysIST(dateKey, -14) : planStart;
    let cursor = lookbackStart;
    while (cursor < dateKey) {
      const prevSchedule = buildDaySchedule(cursor, plan, sessions, dailyLogs, semantics, {
        includeBacklog: false,
      });
      const log = dailyLogs[cursor];
      for (const t of prevSchedule.tasks) {
        const entry = log?.tasks?.[t.id];
        if (entry?.status === 'skipped' || entry?.status === 'dropped') continue;
        if (entry?.status === 'rescheduled') {
          if (entry.rescheduledTo === dateKey) {
            if (t.area === 'dsa_new' || t.area === 'dsa_resolve') {
              const targetCount = t.targetCount ?? Math.max(1, t.problems?.length || 1);
              const completedCount =
                t.area === 'dsa_new' ? activity.newSolvedCount : activity.resolveCount;
              const derivedDone = completedCount >= targetCount;
              const updatedTitle = t.title.replace(
                /\(\d+\s+of\s+\d+\)/,
                `(${Math.min(completedCount, targetCount)} of ${targetCount})`
              );
              tasks.push({
                ...t,
                id: `${t.id}_resched`,
                title: updatedTitle,
                priority: 2,
                targetCount,
                completedCount,
                derivedDone,
              });
            } else {
              tasks.push({ ...t, id: `${t.id}_resched`, priority: 2 });
            }
          }
          continue;
        }
        if (!isTaskCompleted(t, log)) {
          backlog.push({ date: cursor, task: t });
        }
      }
      cursor = addDaysIST(cursor, 1);
    }
  }

  tasks.sort((a, b) => a.priority - b.priority);

  // Merge user-built todos & custom order / removals for dateKey (never lowers plan targets)
  const dayOverride = dailyLogs[dateKey];
  const removedSet = new Set(dayOverride?.removedTaskIds || []);
  let finalTasks: ScheduledTask[] = tasks.filter((t) => !removedSet.has(t.id));

  const customItems = buildCustomTodosForDay(
    (dayOverride?.customTodos || []).filter((ct) => !removedSet.has(ct.id)),
    dayOverride,
    activity
  );
  finalTasks.push(...customItems);

  if (dayOverride?.taskOrder && dayOverride.taskOrder.length > 0) {
    const orderIdx = new Map(dayOverride.taskOrder.map((id, i) => [id, i]));
    finalTasks = [...finalTasks].sort((a, b) => {
      const ia = orderIdx.get(a.id) ?? 9999;
      const ib = orderIdx.get(b.id) ?? 9999;
      return ia - ib || a.priority - b.priority;
    });
  }

  const totalMinutes = finalTasks.reduce((s, t) => s + t.estimateMinutes, 0);

  return {
    date: dateKey,
    mode,
    activeEvent,
    week,
    countdownDays: 0,
    tasks: finalTasks,
    backlog,
    totalMinutes,
  };
}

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
        title: 'Re-solve (1 focus)',
        estimateMinutes: Math.min(25, remaining),
      });
      remaining -= Math.min(25, remaining);
    }
  }

  return picked;
}
