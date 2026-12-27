import type { PlanSeed, WeekTarget } from '../types/plan';
import type { CustomTodoItem, DailyLog, LogsCollection } from '../types/logs';
import type { SessionRecord, StatusSemantic } from '../types/tracker';
import {
  addDaysIST,
  daysBetweenIST,
  isSundayIST,
  isWeekendIST,
} from './dates';
import {
  collectLoggedActivity,
  countDsaActivityOnDate,
  countEligibleResolvesBeforeDate,
} from './dsa';
import { findCalendarEvent, findWeekForDate, getNewProblemsForDate } from './scheduler';

export interface WeeklyAreaProgress {
  key:
    | 'new_problems'
    | 'resolves'
    | 'lectures_dev'
    | 'core_cs'
    | 'sql'
    | 'aptitude'
    | 'recordings'
    | 'applications';
  label: string;
  done: number;
  target: number;
  remaining: number;
  dailyPaceNeeded: number;
  unit: string;
}

export interface WeeklySummary {
  week: WeekTarget;
  daysLeftInWeek: number;
  areas: WeeklyAreaProgress[];
}

function isZeroOrNoneText(val: string | number | null | undefined): boolean {
  if (val === null || val === undefined) return true;
  const s = String(val).trim();
  return !s || /^(none|—|-|0)$/i.test(s);
}

/**
 * Computes "This week": done against plan targets for all 8 areas + daily pace needed.
 * Custom todos never count toward these plan targets, and removing a task never lowers them.
 */
export function computeWeeklySummary(
  dateKey: string,
  plan: PlanSeed | null,
  sessions: Record<string, SessionRecord>,
  dailyLogs: Record<string, DailyLog>,
  logs: Partial<LogsCollection>,
  semantics: Record<string, StatusSemantic>
): WeeklySummary | null {
  if (!plan || !Array.isArray(plan.weeks) || plan.weeks.length === 0) return null;
  const week = findWeekForDate(dateKey, plan.weeks) || plan.weeks[0];
  if (!week) return null;

  const weekIdx = plan.weeks.findIndex((w) => w.week === week.week);
  const prevWeek = weekIdx > 0 ? plan.weeks[weekIdx - 1] : null;

  const clampedToday =
    dateKey < week.start ? week.start : dateKey > week.end ? week.end : dateKey;
  const daysLeftInWeek = Math.max(1, daysBetweenIST(clampedToday, week.end) + 1);

  // Sum new DSA problems & re-solves across week.start..week.end
  let newSolved = 0;
  let resolvesDone = 0;
  let scheduledNewTarget = 0;
  let resolveTarget = 0;
  let recordingsDone = 0;
  let totalDaysInWeek = 0;
  let devEligibleDays = 0;
  let coreEligibleDays = 0;

  let cur = week.start;
  while (cur <= week.end) {
    totalDaysInWeek++;
    const act = countDsaActivityOnDate(cur, sessions, semantics);
    newSolved += act.newSolvedCount;
    resolvesDone += act.resolveCount;

    const ev = findCalendarEvent(cur, plan.calendar);
    const mode = cur.startsWith('2027-08')
      ? 'august'
      : ev?.type === 'fest'
        ? 'fest'
        : ev?.type === 'exam'
          ? 'mst'
          : ev?.type === 'endsem'
            ? 'endsem'
            : 'normal';
    if (mode !== 'endsem' && mode !== 'fest' && mode !== 'mst') {
      devEligibleDays++;
    }
    if (mode !== 'mst' && mode !== 'endsem') {
      coreEligibleDays++;
    }
    scheduledNewTarget += getNewProblemsForDate(cur, plan, mode).problems.length;
    if (mode === 'august') {
      resolveTarget += 2;
    } else {
      const eligibleResolves = countEligibleResolvesBeforeDate(cur, sessions);
      if (eligibleResolves > 0 || act.resolveCount > 0) {
        const desired = isSundayIST(cur) ? 5 : 1;
        resolveTarget += Math.min(desired, Math.max(eligibleResolves, act.resolveCount));
      }
    }

    if (dailyLogs[cur]?.recording?.done) recordingsDone++;
    cur = addDaysIST(cur, 1);
  }

  // Fallback to week.dsaSolvedTotal delta if scheduledNewTarget is 0 (e.g. partial seed)
  const dsaDeltaTarget =
    scheduledNewTarget > 0
      ? scheduledNewTarget
      : Math.max(0, week.dsaSolvedTotal - (prevWeek?.dsaSolvedTotal ?? 0));

  // Development / Lectures target: 0 when week target is "None"/"0" or whole week is exam/endsem
  const devLogsInWeek = Object.values(logs.development || {}).filter(
    (d) => d.date >= week.start && d.date <= week.end
  );
  const devDone = devLogsInWeek.length;
  const devTarget =
    isZeroOrNoneText(week.development) || devEligibleDays === 0 ? 0 : 5;

  // Core CS logs in week: 0 when "None"/"0", "College subjects" exam focus, or no coreCsTopics
  const coreDone = Object.values(logs.coreCs || {}).filter(
    (c) => c.date >= week.start && c.date <= week.end
  ).length;
  const isExamCorePlaceholder =
    week.coreCsTopics == null &&
    /^(college subjects)$/i.test(String(week.coreCs || '').trim());
  const coreTarget =
    isZeroOrNoneText(week.coreCs) || isExamCorePlaceholder || coreEligibleDays === 0
      ? 0
      : 3;

  // SQL delta target
  const sqlDone = Object.values(logs.sql || {}).filter(
    (s) => s.date >= week.start && s.date <= week.end
  ).length;
  const sqlTarget = Math.max(0, week.sqlTotal - (prevWeek?.sqlTotal ?? 0));

  // Aptitude questions
  const aptDone = Object.values(logs.aptitude || {})
    .filter((a) => a.date >= week.start && a.date <= week.end)
    .reduce((sum, a) => sum + (a.attempted || 0), 0);
  const aptTarget = Math.max(0, week.aptitudeQuestions || 0);

  // Applications
  const appsDone = Object.values(logs.applications || {}).filter(
    (a) =>
      a.stage !== 'to_apply' &&
      a.appliedDate &&
      a.appliedDate >= week.start &&
      a.appliedDate <= week.end
  ).length;
  const parsedAppsTarget = isZeroOrNoneText(week.applications)
    ? 0
    : parseInt(String(week.applications || '0'), 10);
  const appsTarget = Number.isFinite(parsedAppsTarget) ? Math.max(0, parsedAppsTarget) : 0;

  const makeArea = (
    key: WeeklyAreaProgress['key'],
    label: string,
    done: number,
    target: number,
    unit: string
  ): WeeklyAreaProgress => {
    const remaining = Math.max(0, target - done);
    const dailyPaceNeeded =
      remaining === 0 ? 0 : Number((remaining / daysLeftInWeek).toFixed(1));
    return { key, label, done, target, remaining, dailyPaceNeeded, unit };
  };

  return {
    week,
    daysLeftInWeek,
    areas: [
      makeArea('new_problems', 'New problems', newSolved, dsaDeltaTarget, 'probs'),
      makeArea('resolves', 'Re-solves', resolvesDone, resolveTarget, 'probs'),
      makeArea('lectures_dev', 'Lectures / Dev', devDone, devTarget, 'sessions'),
      makeArea('core_cs', 'Core CS', coreDone, coreTarget, 'topics'),
      makeArea('sql', 'SQL', sqlDone, sqlTarget, 'probs'),
      makeArea('aptitude', 'Aptitude', aptDone, aptTarget, 'Qs'),
      makeArea('recordings', 'Recordings', recordingsDone, totalDaysInWeek, 'clips'),
      makeArea('applications', 'Applications', appsDone, appsTarget, 'apps'),
    ],
  };
}

export interface SplitDayProposal {
  date: string;
  modeLabel: string;
  isBusy: boolean;
  availableMinutes: number;
  assignedMinutes: number;
  todos: CustomTodoItem[];
}

/**
 * Pure "Split my week" planner: spreads remaining weekly work across remaining days
 * (`startDate..week.end`), respecting fest/exam modes, user-marked busy days, and available hours.
 * Never mutates state — returns a preview for user approval.
 */
export function buildWeekSplitProposal(params: {
  startDate: string;
  summary: WeeklySummary;
  plan: PlanSeed;
  busyDates: Set<string>;
  hoursByDate: Record<string, number>;
}): SplitDayProposal[] {
  const { startDate, summary, plan, busyDates, hoursByDate } = params;
  const { week } = summary;
  const start = startDate < week.start ? week.start : startDate;

  const days: {
    date: string;
    isBusy: boolean;
    availableMinutes: number;
    modeLabel: string;
    weight: number;
    todos: CustomTodoItem[];
    assignedMinutes: number;
  }[] = [];

  let cur = start;
  while (cur <= week.end) {
    const ev = findCalendarEvent(cur, plan.calendar);
    const isBusy = busyDates.has(cur);
    const weekend = isWeekendIST(cur);
    const defaultMins = weekend ? 360 : 220;
    const availableMinutes =
      hoursByDate[cur] !== undefined
        ? Math.max(0, Math.round(hoursByDate[cur]! * 60))
        : isBusy
          ? 0
          : ev?.type === 'fest' || ev?.type === 'exam'
            ? 90
            : defaultMins;

    const modeLabel = isBusy
      ? 'Busy'
      : ev
        ? ev.name
        : weekend
          ? 'Weekend'
          : 'Weekday';

    const weight = isBusy || availableMinutes === 0 ? 0 : availableMinutes;
    days.push({
      date: cur,
      isBusy,
      availableMinutes,
      modeLabel,
      weight,
      todos: [],
      assignedMinutes: 0,
    });
    cur = addDaysIST(cur, 1);
  }

  const activeDays = days.filter((d) => d.weight > 0);
  if (activeDays.length === 0) {
    return days.map(({ weight: _w, ...rest }) => rest);
  }

  // Build discrete remaining work chunks from weekly areas
  const chunks: { title: string; area: string; minutes: number }[] = [];
  for (const area of summary.areas) {
    if (area.remaining <= 0) continue;
    if (area.key === 'aptitude') {
      const sets = Math.min(activeDays.length, Math.max(1, Math.ceil(area.remaining / 20)));
      const perSet = Math.ceil(area.remaining / sets);
      for (let i = 0; i < sets; i++) {
        chunks.push({
          title: `Aptitude: ${perSet} Qs (${week.aptitudeTopic})`,
          area: 'aptitude',
          minutes: 30,
        });
      }
    } else if (area.key === 'new_problems') {
      const count = area.remaining;
      for (let i = 0; i < count; i++) {
        chunks.push({
          title: `DSA new problem (${week.dsaTopic})`,
          area: 'dsa_new',
          minutes: 35,
        });
      }
    } else if (area.key === 'resolves') {
      for (let i = 0; i < area.remaining; i++) {
        chunks.push({
          title: 'Spaced re-solve',
          area: 'dsa_resolve',
          minutes: 20,
        });
      }
    } else if (area.key === 'lectures_dev') {
      for (let i = 0; i < area.remaining; i++) {
        chunks.push({
          title: `Dev / Lecture: ${week.development}`,
          area: 'development',
          minutes: 60,
        });
      }
    } else if (area.key === 'core_cs') {
      for (let i = 0; i < area.remaining; i++) {
        chunks.push({
          title: `Core CS: ${week.coreCs}`,
          area: 'core_cs',
          minutes: 30,
        });
      }
    } else if (area.key === 'sql') {
      for (let i = 0; i < area.remaining; i++) {
        chunks.push({
          title: 'SQL 50 problem',
          area: 'sql',
          minutes: 20,
        });
      }
    } else if (area.key === 'recordings') {
      for (let i = 0; i < area.remaining; i++) {
        chunks.push({
          title: '10-min speaking recording',
          area: 'recording',
          minutes: 10,
        });
      }
    } else if (area.key === 'applications') {
      const batches = Math.min(activeDays.length, Math.max(1, Math.ceil(area.remaining / 3)));
      const perBatch = Math.ceil(area.remaining / batches);
      for (let i = 0; i < batches; i++) {
        chunks.push({
          title: `Send ${perBatch} application(s)`,
          area: 'applications',
          minutes: 30,
        });
      }
    }
  }

  // Distribute chunks to the active day with the most remaining capacity ratio
  for (let idx = 0; idx < chunks.length; idx++) {
    const ch = chunks[idx]!;
    activeDays.sort((a, b) => {
      const aRatio = a.assignedMinutes / Math.max(1, a.availableMinutes);
      const bRatio = b.assignedMinutes / Math.max(1, b.availableMinutes);
      return aRatio - bRatio;
    });
    const targetDay = activeDays[0]!;
    targetDay.todos.push({
      id: `split_${targetDay.date}_${idx}`,
      title: ch.title,
      estimateMinutes: ch.minutes,
      area: ch.area,
      isCustom: false, // split from plan week
    });
    targetDay.assignedMinutes += ch.minutes;
  }

  return days.map(({ weight: _w, ...rest }) => rest);
}

/**
 * Detects if the user is returning after a gap of `gapDays` (default 3+) days without logs,
 * so the UI can quietly suggest a small restart day.
 */
export function detectGapDays(
  dateKey: string,
  sessions: Record<string, SessionRecord>,
  dailyLogs: Record<string, DailyLog>,
  logs?: Partial<LogsCollection>
): number {
  let latestDate: string | null = null;
  const activity = collectLoggedActivity(sessions, logs, dailyLogs);
  for (const d of activity.activeDates) {
    if (d < dateKey && (!latestDate || d > latestDate)) {
      latestDate = d;
    }
  }
  for (const [d, log] of Object.entries(dailyLogs || {})) {
    if (d >= dateKey) continue;
    const hadDone = Object.values(log.tasks || {}).some((t) => t.status === 'done');
    if (hadDone && (!latestDate || d > latestDate)) {
      latestDate = d;
    }
  }
  if (!latestDate) return 0;
  return daysBetweenIST(latestDate, dateKey);
}
