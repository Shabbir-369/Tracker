import type { PlanSeed } from '../types/plan';
import type { DailyLog, LogsCollection } from '../types/logs';
import type { SessionRecord } from '../types/tracker';
import { addDaysIST, daysBetweenIST, toISTDateKey } from './dates';
import { countUniqueNewProblemsSolved, isCountedSolved } from './dsa';
import { buildDaySchedule } from './scheduler';

export interface RunningStatus {
  label: string; // e.g., "On time", "3 problems late", "2 days ahead"
  state: 'on_time' | 'ahead' | 'late';
  deltaProblems: number; // actual - expected
  expectedByToday: number;
  actualSolved: number;
  calculationNote: string;
}

/**
 * Computes expected unique new DSA problems by `dateKey` from the plan.
 */
export function expectedNewProblemsByDate(dateKey: string, plan: PlanSeed): number {
  if (dateKey < (plan.start || '2027-01-01')) return 0;

  let total = 0;
  // Jan & Feb daily
  for (const d of plan.dsaDaily || []) {
    if (d.date <= dateKey) total += d.problems.length;
  }
  // Mar & Apr weekly
  for (const w of plan.dsaWeekly || []) {
    const end = addDaysIST(w.start, 6);
    if (dateKey >= end) {
      total += w.problems.length;
    } else if (dateKey >= w.start) {
      const daysDone = daysBetweenIST(w.start, dateKey) + 1;
      total += Math.floor((daysDone * w.problems.length) / 7);
    }
  }
  // May - Jul monthly
  for (const m of plan.dsaMonthly || []) {
    if (m.resolveOnly) continue;
    const monthStart = `${m.month}-01`;
    const [y, mo] = m.month.split('-').map(Number);
    const dim = new Date(Date.UTC(y!, mo!, 0)).getUTCDate();
    const monthEnd = `${m.month}-${String(dim).padStart(2, '0')}`;
    if (dateKey >= monthEnd) {
      total += m.problems.length;
    } else if (dateKey >= monthStart) {
      const dayNum = Number(dateKey.slice(8, 10));
      total += Math.floor((dayNum * m.problems.length) / dim);
    }
  }

  return total;
}

export function computeRunningStatus(
  dateKey: string,
  plan: PlanSeed,
  sessions: Record<string, SessionRecord>
): RunningStatus {
  const expected = expectedNewProblemsByDate(dateKey, plan);
  const actual = countUniqueNewProblemsSolved(sessions);
  const delta = actual - expected;

  if (dateKey < (plan.start || '2027-01-01')) {
    return {
      label: `${daysBetweenIST(dateKey, plan.start)}d to start`,
      state: 'on_time',
      deltaProblems: actual,
      expectedByToday: 0,
      actualSolved: actual,
      calculationNote: `Plan starts ${plan.start}. ${actual} warm-up problems logged.`,
    };
  }

  if (delta === 0) {
    return {
      label: 'On time',
      state: 'on_time',
      deltaProblems: 0,
      expectedByToday: expected,
      actualSolved: actual,
      calculationNote: `${actual} solved vs ${expected} expected by ${dateKey}.`,
    };
  }

  if (delta > 0) {
    const daysAhead = Math.max(1, Math.round(delta / 2.2));
    return {
      label: `${daysAhead} day${daysAhead === 1 ? '' : 's'} ahead`,
      state: 'ahead',
      deltaProblems: delta,
      expectedByToday: expected,
      actualSolved: actual,
      calculationNote: `${actual} solved vs ${expected} expected (+${delta} problems).`,
    };
  }

  const behind = Math.abs(delta);
  return {
    label: `${behind} problem${behind === 1 ? '' : 's'} late`,
    state: 'late',
    deltaProblems: delta,
    expectedByToday: expected,
    actualSolved: actual,
    calculationNote: `${actual} solved vs ${expected} expected (${behind} behind).`,
  };
}

export interface ForecastResult {
  nextMilestoneLabel: string;
  targetProblems: number;
  pacePerDay: number;
  projectedDate: string | null;
}

/**
 * Forecasts when the user will hit the next monthly DSA milestone
 * based on their last 14 days of unique solves.
 */
export function compute14DayForecast(
  dateKey: string,
  plan: PlanSeed,
  sessions: Record<string, SessionRecord>
): ForecastResult {
  const actual = countUniqueNewProblemsSolved(sessions);
  const windowStart = addDaysIST(dateKey, -13);

  const solvedInWindow = new Set<string>();
  for (const s of Object.values(sessions || {})) {
    if (!s || s.deletedAt || s.type !== 'problem' || !s.problemId) continue;
    if (!isCountedSolved(s.status)) continue;
    const d = toISTDateKey(Number(s.startedAt));
    if (d >= windowStart && d <= dateKey) {
      solvedInWindow.add(s.problemId);
    }
  }

  const pacePerDay = Number((solvedInWindow.size / 14).toFixed(2));

  const nextMonthly = (plan.monthlyTargets || []).find((mt) => {
    const num = parseInt(mt.DSA, 10);
    return Number.isFinite(num) && num > actual;
  });

  if (!nextMonthly) {
    return {
      label: 'All milestones reached',
      nextMilestoneLabel: 'Placement ready (450)',
      targetProblems: 450,
      pacePerDay,
      projectedDate: dateKey,
    } as ForecastResult;
  }

  const targetProblems = parseInt(nextMonthly.DSA, 10);
  const remaining = Math.max(0, targetProblems - actual);
  const projectedDate =
    pacePerDay > 0
      ? addDaysIST(dateKey, Math.ceil(remaining / pacePerDay))
      : null;

  return {
    nextMilestoneLabel: `${nextMonthly['End of']} (${nextMonthly.Milestone})`,
    targetProblems,
    pacePerDay,
    projectedDate,
  };
}

export interface RecoveryOption {
  id: string;
  title: string;
  daysToCatchUp: number;
  dailyLoadProblems: number;
  description: string;
}

export function computeRecoveryOptions(behindProblems: number): RecoveryOption[] {
  if (behindProblems <= 0) return [];
  return [
    {
      id: 'steady_7d',
      title: 'Steady 7-day catch-up',
      daysToCatchUp: 7,
      dailyLoadProblems: Math.ceil((behindProblems + 14) / 7),
      description: `Add ${Math.ceil(behindProblems / 7)} extra problem(s)/day for 7 days.`,
    },
    {
      id: 'sprint_3d',
      title: 'Weekend + 3-day sprint',
      daysToCatchUp: 3,
      dailyLoadProblems: Math.ceil((behindProblems + 6) / 3),
      description: `Clear ${behindProblems} problems across 3 focused days.`,
    },
    {
      id: 'rebalance_month',
      title: 'Rebalance target to month end',
      daysToCatchUp: 14,
      dailyLoadProblems: Math.ceil((behindProblems + 28) / 14),
      description: 'Spread the gap over 14 days without dropping re-solves.',
    },
  ];
}

export interface RuleSuggestion {
  id: string;
  severity: 'info' | 'warning';
  title: string;
  explanation: string;
  actionLabel: string;
}

/**
 * Evaluates deterministic plan rules:
 * 1. Under 80% completion for two consecutive weeks -> suggest lower target or ask for blocker
 * 2. Fewer than 3 of 5 Sunday re-solves -> suggest pausing new problems for 2 days
 * 3. 130+ applications and 0 replies by 15 Mar 2027, OR reply rate < 5% on >= 20 apps -> flag resume
 */
export function evaluatePlanRules(
  dateKey: string,
  plan: PlanSeed,
  sessions: Record<string, SessionRecord>,
  dailyLogs: Record<string, DailyLog>,
  logs: Partial<LogsCollection>
): RuleSuggestion[] {
  const suggestions: RuleSuggestion[] = [];

  // Rule 1: 2 consecutive weeks under 80% task completion
  const completedWeeks = (plan.weeks || []).filter((w) => w.end < dateKey);
  if (completedWeeks.length >= 2) {
    const lastTwo = completedWeeks.slice(-2);
    const rates = lastTwo.map((w) => {
      let total = 0;
      let done = 0;
      let cur = w.start;
      while (cur <= w.end) {
        const sched = buildDaySchedule(cur, plan, sessions, dailyLogs, {
          includeBacklog: false,
        });
        total += sched.tasks.length;
        const log = dailyLogs[cur];
        for (const t of sched.tasks) {
          if (log?.tasks?.[t.id]?.status === 'done') done++;
        }
        cur = addDaysIST(cur, 1);
      }
      return total === 0 ? 100 : (done / total) * 100;
    });
    if ((rates[0] ?? 100) < 80 && (rates[1] ?? 100) < 80) {
      suggestions.push({
        id: 'rule_adherence_80',
        severity: 'warning',
        title: 'Two weeks under 80% completion',
        explanation: `Last two weeks finished at ${Math.round(rates[0]!)}% and ${Math.round(rates[1]!)}%. Consider lowering weekly targets or logging the blocker.`,
        actionLabel: 'Adjust weekly target in Plan',
      });
    }
  }

  // Rule 2: Fewer than 3 of 5 Sunday re-solves
  const sundayLogs = Object.values(dailyLogs || {})
    .filter((d) => d.date <= dateKey)
    .sort((a, b) => b.date.localeCompare(a.date));
  const latestSunday = sundayLogs.find((d) => {
    const task = Object.entries(d.tasks || {}).find(([k]) => k.endsWith('_resolve'));
    return task && (d.minutesByArea?.dsa_resolve ?? 0) >= 0;
  });
  if (latestSunday) {
    const resolveEntries = Object.entries(latestSunday.tasks || {}).filter(([k]) =>
      k.includes('resolve')
    );
    const doneResolves = resolveEntries.filter(([, v]) => v.status === 'done').length;
    if (resolveEntries.length >= 5 && doneResolves < 3) {
      suggestions.push({
        id: 'rule_sunday_resolves',
        severity: 'warning',
        title: 'Pause new DSA problems for 2 days',
        explanation: `Only ${doneResolves} of 5 Sunday re-solves were completed on ${latestSunday.date}. Consolidate memory before adding new problems.`,
        actionLabel: 'Switch to 2-day re-solve focus',
      });
    }
  }

  // Rule 3: Applications & reply rate
  const apps = Object.values(logs.applications || {});
  const sent = apps.filter((a) => a.stage !== 'to_apply');
  const replies = sent.filter((a) =>
    ['oa', 'interview', 'offer', 'rejected'].includes(a.stage)
  );
  const replyRate = sent.length > 0 ? (replies.length / sent.length) * 100 : 100;

  if (
    (dateKey >= '2027-03-15' && sent.length >= 130 && replies.length === 0) ||
    (sent.length >= 20 && replyRate < 5)
  ) {
    suggestions.push({
      id: 'rule_flag_resume',
      severity: 'warning',
      title: 'Flag resume & outreach copy',
      explanation: `${replies.length} replies from ${sent.length} sent applications (${replyRate.toFixed(1)}%). Review project bullets and cold email hook.`,
      actionLabel: 'Open Interview bank',
    });
  }

  return suggestions;
}
