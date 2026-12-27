import type { PlanChange, PlanSeed } from '../types/plan';
import type { DailyLog, LogsCollection } from '../types/logs';
import type { SessionRecord, StatusSemantic } from '../types/tracker';
import { addDaysIST, daysBetweenIST, daysInMonthIST, isSundayIST } from './dates';
import {
  countSundayResolveAttempts,
  countUniqueNewProblemsSolved,
  summarizeProblemSessions,
} from './dsa';
import { buildDaySchedule, findWeekForDate, isTaskCompleted } from './scheduler';

export interface RunningStatus {
  label: string;
  state: 'on_time' | 'ahead' | 'late';
  deltaProblems: number;
  expectedByToday: number;
  expectedByYesterday: number;
  dueToday: number;
  actualSolved: number;
  calculationNote: string;
}

export function expectedNewProblemsByDate(dateKey: string, plan: PlanSeed): number {
  if (dateKey < (plan.start || '2027-01-01')) return 0;

  let total = 0;
  for (const d of plan.dsaDaily || []) {
    if (d.date <= dateKey) total += d.problems.length;
  }
  for (const w of plan.dsaWeekly || []) {
    const end = addDaysIST(w.start, 6);
    if (dateKey >= end) {
      total += w.problems.length;
    } else if (dateKey >= w.start) {
      const daysDone = daysBetweenIST(w.start, dateKey) + 1;
      total += Math.floor((daysDone * w.problems.length) / 7);
    }
  }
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
  sessions: Record<string, SessionRecord>,
  semantics: Record<string, StatusSemantic>
): RunningStatus {
  const expectedByToday = expectedNewProblemsByDate(dateKey, plan);
  const expectedByYesterday = expectedNewProblemsByDate(addDaysIST(dateKey, -1), plan);
  const dueToday = Math.max(0, expectedByToday - actualOrZero(expectedByYesterday, expectedByToday));
  const actual = countUniqueNewProblemsSolved(sessions, semantics, dateKey);

  if (dateKey < (plan.start || '2027-01-01')) {
    return {
      label: `${daysBetweenIST(dateKey, plan.start)}d to start`,
      state: 'on_time',
      deltaProblems: actual,
      expectedByToday: 0,
      expectedByYesterday: 0,
      dueToday: 0,
      actualSolved: actual,
      calculationNote: `Plan starts ${plan.start}. ${actual} warm-up problems logged.`,
    };
  }

  const remainingToday = Math.max(0, expectedByToday - actual);
  if (actual < expectedByYesterday) {
    const behind = expectedByYesterday - actual;
    return {
      label: `${behind} problem${behind === 1 ? '' : 's'} behind`,
      state: 'late',
      deltaProblems: -behind,
      expectedByToday,
      expectedByYesterday,
      dueToday,
      actualSolved: actual,
      calculationNote: `${actual} solved vs ${expectedByYesterday} due by yesterday (${behind} behind; ${dueToday} due today).`,
    };
  }

  if (actual > expectedByToday) {
    const ahead = actual - expectedByToday;
    return {
      label: `${ahead} problem${ahead === 1 ? '' : 's'} ahead`,
      state: 'ahead',
      deltaProblems: ahead,
      expectedByToday,
      expectedByYesterday,
      dueToday: 0,
      actualSolved: actual,
      calculationNote: `${actual} solved vs ${expectedByToday} due through today (+${ahead} problem${ahead === 1 ? '' : 's'}).`,
    };
  }

  return {
    label: remainingToday > 0 ? `On time · ${remainingToday} due today` : 'On time',
    state: 'on_time',
    deltaProblems: 0,
    expectedByToday,
    expectedByYesterday,
    dueToday: remainingToday,
    actualSolved: actual,
    calculationNote: `${actual} solved (${expectedByYesterday} due by yesterday, ${remainingToday} remaining today).`,
  };
}

function actualOrZero(yest: number, today: number): number {
  return Math.min(yest, today);
}

export interface ForecastResult {
  nextMilestoneLabel: string;
  targetProblems: number;
  pacePerDay: number;
  projectedDate: string | null;
}

export function compute14DayForecast(
  dateKey: string,
  plan: PlanSeed,
  sessions: Record<string, SessionRecord>,
  semantics: Record<string, StatusSemantic>
): ForecastResult {
  const summaries = summarizeProblemSessions(sessions, semantics, dateKey);
  let actual = 0;
  const windowStart = addDaysIST(dateKey, -13);
  let newSolvedInWindow = 0;

  for (const sum of summaries.values()) {
    if (!sum.firstSolvedDate) continue;
    actual++;
    if (sum.firstSolvedDate >= windowStart && sum.firstSolvedDate <= dateKey) {
      newSolvedInWindow++;
    }
  }

  const pacePerDay = Number((newSolvedInWindow / 14).toFixed(2));

  const nextMonthly = (plan.monthlyTargets || []).find((mt) => {
    const num = parseInt(mt.DSA, 10);
    return Number.isFinite(num) && num > actual;
  });

  if (!nextMonthly) {
    return {
      nextMilestoneLabel: 'Placement ready (450)',
      targetProblems: 450,
      pacePerDay,
      projectedDate: dateKey,
    };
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

export type PaceSeverity = 'green' | 'amber' | 'red';

export interface MilestoneProgress {
  milestoneIndex: number;
  monthLabel: string;
  summaryLine: string;
  milestoneTitle: string;
  milestoneDate: string;
  originalMilestoneDate: string;
  targetProblems: number;
  actualSolved: number;
  remainingProblems: number;
  daysLeft: number;
  dailyNeed: number;
  dailyTaskTarget: number;
  statusSentence: string;
  severity: PaceSeverity;
  behindProblems: number;
  sustainableDailyCap: number;
  isUnrealistic: boolean;
  realisticDate: string | null;
}

const FULL_MONTH_LABEL: Record<string, string> = {
  jan: 'January',
  feb: 'February',
  mar: 'March',
  apr: 'April',
  may: 'May',
  jun: 'June',
  jul: 'July',
  aug: 'August',
  sep: 'September',
  oct: 'October',
  nov: 'November',
  dec: 'December',
};

function resolveMonthName(rawLabel: string, isoDate: string): string {
  const abbr = rawLabel.trim().slice(0, 3).toLowerCase();
  if (FULL_MONTH_LABEL[abbr]) return FULL_MONTH_LABEL[abbr]!;
  const monthIdx = Number(isoDate.slice(5, 7)) - 1;
  const names = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ];
  return names[monthIdx] || rawLabel;
}

/**
 * Computes milestone progress, amber/red severity (< 1 week behind = amber),
 * synchronized daily target, and catch-up feasibility for `dateKey`.
 */
export function computeMilestoneProgress(
  dateKey: string,
  effectivePlan: PlanSeed,
  basePlan: PlanSeed | null | undefined,
  sessions: Record<string, SessionRecord>,
  semantics: Record<string, StatusSemantic>,
  availableMinutes: number
): MilestoneProgress {
  const running = computeRunningStatus(dateKey, effectivePlan, sessions, semantics);
  const actualSolved = running.actualSolved;
  const solvedBeforeToday = countUniqueNewProblemsSolved(
    sessions,
    semantics,
    addDaysIST(dateKey, -1)
  );
  const behindProblems = running.state === 'late' ? Math.abs(running.deltaProblems) : 0;

  // Weekly load for amber (< 1 week behind) vs red (>= 1 week behind)
  const curWeek = findWeekForDate(dateKey, effectivePlan.weeks);
  const weekLoad = curWeek
    ? Math.max(
        1,
        expectedNewProblemsByDate(curWeek.end, effectivePlan) -
          expectedNewProblemsByDate(addDaysIST(curWeek.start, -1), effectivePlan)
      )
    : 14;
  const severity: PaceSeverity =
    behindProblems === 0 ? 'green' : behindProblems < weekLoad ? 'amber' : 'red';

  // Active milestone from trajectory points
  const pts = buildDsaTrajectoryPoints(
    effectivePlan,
    basePlan ?? effectivePlan,
    sessions,
    semantics,
    dateKey
  );
  const basePts = buildDsaTrajectoryPoints(
    basePlan ?? effectivePlan,
    basePlan ?? effectivePlan,
    sessions,
    semantics,
    dateKey
  );
  const monthly = effectivePlan.monthlyTargets || [];
  let chosenIdx = pts.findIndex((p, i) => {
    const mt = monthly[i];
    const isAugResolve = Boolean(mt && String(mt.DSA).includes('re-solve') && i === pts.length - 1);
    return !isAugResolve && p.milestoneDate >= dateKey && p.current > actualSolved;
  });
  if (chosenIdx < 0) {
    chosenIdx = pts.findIndex((p, i) => {
      const mt = monthly[i];
      const isAugResolve = Boolean(mt && String(mt.DSA).includes('re-solve') && i === pts.length - 1);
      return !isAugResolve && p.milestoneDate >= dateKey;
    });
  }
  if (chosenIdx < 0) {
    chosenIdx = Math.max(0, pts.length - 1);
  }

  const pt = pts[chosenIdx] || {
    label: 'Jan',
    milestoneDate: '2027-01-31',
    base: 74,
    current: 74,
    actual: actualSolved,
  };
  const origPt = basePts[chosenIdx] || pt;
  const targetProblems = pt.current || 450;
  const milestoneDate = pt.milestoneDate;
  const originalMilestoneDate = origPt.milestoneDate;
  const milestoneTitle = monthly[chosenIdx]?.Milestone || 'Milestone';
  const monthLabel = resolveMonthName(origPt.label || pt.label, milestoneDate);

  const daysLeft = Math.max(1, daysBetweenIST(dateKey, milestoneDate));
  const remainingProblems = Math.max(0, targetProblems - actualSolved);
  const remainingBeforeToday = Math.max(0, targetProblems - solvedBeforeToday);
  const rawDailyNeed = Math.ceil(remainingBeforeToday / daysLeft);

  const baseSched = buildDaySchedule(dateKey, effectivePlan, sessions, {}, semantics, {
    includeBacklog: false,
  });
  const baseDsaTask = baseSched.tasks.find((t) => t.area === 'dsa_new');
  const scheduledBase = baseDsaTask?.targetCount ?? 0;

  let dailyTaskTarget = scheduledBase;
  let dailyNeed = rawDailyNeed;
  let statusSentence = '';

  const [pStart, pEnd] = String(effectivePlan.pauseNewProblemsWindow || '').split('..');
  const paused = Boolean(pStart && pEnd && dateKey >= pStart && dateKey <= pEnd);

  if (baseSched.mode === 'pre_start') {
    dailyTaskTarget = 0;
    dailyNeed = 0;
    statusSentence = `Starts ${effectivePlan.start || '2027-01-01'}. Ready to prepare.`;
  } else if (baseSched.mode === 'august') {
    dailyTaskTarget = 0;
    dailyNeed = 0;
    const leftDsa = Math.max(0, 450 - actualSolved);
    statusSentence =
      leftDsa > 0
        ? `${leftDsa} DSA behind. Re-solve sprint: 2 today.`
        : 'August re-solve sprint. 2 today.';
  } else if (paused) {
    dailyTaskTarget = 0;
    dailyNeed = rawDailyNeed;
    statusSentence = 'New problems paused today. Consolidate re-solves.';
  } else if (baseSched.mode === 'mst' || baseSched.mode === 'fest' || baseSched.mode === 'endsem') {
    dailyTaskTarget = scheduledBase;
    dailyNeed = rawDailyNeed;
    const modePrefix =
      baseSched.mode === 'mst'
        ? 'Exam week'
        : baseSched.mode === 'fest'
          ? 'Fest week'
          : 'End-sem week';
    const probText =
      dailyTaskTarget === 1 ? '1 problem today.' : `${dailyTaskTarget} problems today.`;
    statusSentence =
      behindProblems > 0
        ? `${behindProblems} behind. ${modePrefix}: ${probText}`
        : `${modePrefix}. ${probText}`;
  } else if (running.state === 'late') {
    dailyTaskTarget = Math.max(scheduledBase, rawDailyNeed);
    dailyNeed = dailyTaskTarget;
    statusSentence = `${behindProblems} behind. ${dailyTaskTarget} a day reaches the next milestone.`;
  } else {
    dailyTaskTarget = scheduledBase;
    dailyNeed = Math.max(0, rawDailyNeed);
    const probText =
      dailyTaskTarget === 1 ? '1 problem today.' : `${dailyTaskTarget} problems today.`;
    statusSentence =
      running.state === 'ahead'
        ? `${running.deltaProblems} ahead. ${probText}`
        : `On track. ${probText}`;
  }

  const summaryLine = `${monthLabel}: ${actualSolved} of ${targetProblems}, ${remainingProblems} to go, ${daysLeft} day${daysLeft === 1 ? '' : 's'} left.`;

  const sustainableDailyCap = Math.max(1, Math.floor((availableMinutes * 0.65) / 30));
  const isUnrealistic =
    baseSched.mode === 'normal' &&
    !paused &&
    remainingProblems > 0 &&
    dailyNeed > sustainableDailyCap;
  const realisticDate = isUnrealistic
    ? addDaysIST(dateKey, Math.ceil(remainingProblems / sustainableDailyCap))
    : null;

  return {
    milestoneIndex: chosenIdx,
    monthLabel,
    summaryLine,
    milestoneTitle,
    milestoneDate,
    originalMilestoneDate,
    targetProblems,
    actualSolved,
    remainingProblems,
    daysLeft,
    dailyNeed,
    dailyTaskTarget,
    statusSentence,
    severity,
    behindProblems,
    sustainableDailyCap,
    isUnrealistic,
    realisticDate,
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
  beforeSummary?: string;
  afterSummary?: string;
  proposedChange?: Omit<PlanChange, 'id' | 'createdAt'>;
}

/**
 * Evaluates deterministic plan rules:
 * 1. Under 80% completion for two consecutive weeks -> suggest lowering next week's DSA target by 15%
 * 2. Fewer than 3 of 5 re-solves logged on the latest Sunday -> suggest pausing new problems for 2 days
 * 3. 130+ applications and 0 replies by 15 Mar 2027, OR reply rate < 5% on >= 20 apps -> flag resume
 */
const MONTH_ABBR: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

export interface TrajectoryPoint {
  label: string;
  milestoneDate: string;
  base: number;
  current: number;
  actual: number;
}

export function buildDsaTrajectoryPoints(
  effectivePlan: PlanSeed,
  basePlan: PlanSeed | null | undefined,
  sessions: Record<string, SessionRecord>,
  semantics: Record<string, StatusSemantic>,
  upToDate: string
): TrajectoryPoint[] {
  const summaries = summarizeProblemSessions(sessions, semantics, upToDate);
  const startParts = (effectivePlan.start || '2027-01-01').split('-').map(Number);
  let curYear = Number.isFinite(startParts[0]) ? startParts[0]! : 2027;
  let prevMonth = 0;

  return (effectivePlan.monthlyTargets || []).map((m, i) => {
    const rawLabel = String(m['End of'] || '').trim();
    let milestoneDate: string;

    if (/^\d{4}-\d{2}-\d{2}$/.test(rawLabel)) {
      milestoneDate = rawLabel;
    } else if (/^\d{4}-\d{2}$/.test(rawLabel)) {
      const [y, mo] = rawLabel.split('-').map(Number);
      const dim = daysInMonthIST(y!, mo!);
      milestoneDate = `${rawLabel}-${String(dim).padStart(2, '0')}`;
    } else {
      const monthKey = rawLabel.slice(0, 3).toLowerCase();
      const monthNum = MONTH_ABBR[monthKey] ?? ((prevMonth % 12) + 1);
      if (prevMonth > 0 && monthNum <= prevMonth) {
        curYear++;
      }
      prevMonth = monthNum;
      const dim = daysInMonthIST(curYear, monthNum);
      milestoneDate = `${curYear}-${String(monthNum).padStart(2, '0')}-${String(dim).padStart(2, '0')}`;
    }

    const baseNum = parseInt(basePlan?.monthlyTargets?.[i]?.DSA || '0', 10) || 0;
    const curNum = parseInt(m.DSA, 10) || 0;
    let actual = 0;
    for (const s of summaries.values()) {
      if (s.firstSolvedDate && s.firstSolvedDate <= milestoneDate) actual++;
    }
    return {
      label: rawLabel,
      milestoneDate,
      base: baseNum,
      current: curNum,
      actual,
    };
  });
}

export function computeNiceAxisMax(values: number[]): number {
  const rawMax = Math.max(0, ...values.filter((v) => Number.isFinite(v)));
  if (rawMax <= 0) return 12;
  const step = rawMax <= 30 ? 3 : rawMax <= 150 ? 15 : 30;
  return Math.max(step, Math.ceil(rawMax / step) * step);
}

export function evaluatePlanRules(
  dateKey: string,
  plan: PlanSeed,
  sessions: Record<string, SessionRecord>,
  dailyLogs: Record<string, DailyLog>,
  logs: Partial<LogsCollection>,
  semantics: Record<string, StatusSemantic>
): RuleSuggestion[] {
  const suggestions: RuleSuggestion[] = [];

  // Priority 1: Re-solve trouble (fewer than 3 of 5 re-solves succeeded on the most recent Sunday)
  const planStart = plan.start || '2027-01-01';
  const [curPauseStart, curPauseEnd] = String(plan.pauseNewProblemsWindow || '').split('..');
  const alreadyPaused = Boolean(
    curPauseStart && curPauseEnd && dateKey >= curPauseStart && dateKey <= curPauseEnd
  );
  if (dateKey >= planStart && !alreadyPaused) {
    let checkDate = dateKey;
    for (let i = 0; i < 7; i++) {
      if (checkDate >= planStart && isSundayIST(checkDate)) {
        const { attemptedCount, succeededCount } = countSundayResolveAttempts(
          checkDate,
          sessions,
          semantics
        );
        if (attemptedCount >= 5 && succeededCount < 3) {
          const pauseEnd = addDaysIST(dateKey, 1);
          const nextWindow = `${dateKey}..${pauseEnd}`;
          suggestions.push({
            id: 'rule_sunday_resolves',
            severity: 'warning',
            title: 'Pause new DSA problems for 2 days',
            explanation: `${succeededCount} of ${attemptedCount} Sunday re-solves succeeded on ${checkDate}. Consolidate spaced re-solves before adding new problems.`,
            actionLabel: 'Pause new problems (2 days)',
            beforeSummary: `New problems active on ${dateKey} and ${pauseEnd}`,
            afterSummary: `New problems paused (${dateKey} to ${pauseEnd})`,
            proposedChange: {
              date: dateKey,
              field: 'pauseNewProblemsWindow',
              oldValue: plan.pauseNewProblemsWindow || '',
              newValue: nextWindow,
              reason: `${succeededCount} of ${attemptedCount} Sunday re-solves succeeded on ${checkDate}`,
            },
          });
        }
        break;
      }
      checkDate = addDaysIST(checkDate, -1);
    }
  }

  // Priority 2: Target change (2 consecutive weeks under 80% task completion)
  const completedWeeks = (plan.weeks || []).filter((w) => w.end < dateKey);
  if (completedWeeks.length >= 2) {
    const lastTwo = completedWeeks.slice(-2);
    const rates = lastTwo.map((w) => {
      let total = 0;
      let done = 0;
      let cur = w.start;
      while (cur <= w.end) {
        const sched = buildDaySchedule(cur, plan, sessions, dailyLogs, semantics, {
          includeBacklog: false,
        });
        total += sched.tasks.length;
        const log = dailyLogs[cur];
        for (const t of sched.tasks) {
          if (isTaskCompleted(t, log)) done++;
        }
        cur = addDaysIST(cur, 1);
      }
      return total === 0 ? 100 : (done / total) * 100;
    });
    if ((rates[0] ?? 100) < 80 && (rates[1] ?? 100) < 80) {
      const nextWeek = findWeekForDate(dateKey, plan.weeks);
      const nextIdx = nextWeek
        ? plan.weeks.findIndex((w) => w.week === nextWeek.week)
        : -1;
      const currentTarget = nextWeek?.dsaSolvedTotal ?? 0;
      const prevTotal =
        nextIdx > 0 ? plan.weeks[nextIdx - 1]!.dsaSolvedTotal : 0;
      const currentWeekDelta = Math.max(0, currentTarget - prevTotal);
      const loweredWeekDelta = Math.max(0, Math.round(currentWeekDelta * 0.85));
      const lowered = prevTotal + loweredWeekDelta;

      if (lowered < currentTarget && nextWeek) {
        suggestions.push({
          id: 'rule_adherence_80',
          severity: 'warning',
          title: 'Two weeks under 80% completion',
          explanation: `Last two weeks finished at ${Math.round(rates[0]!)}% and ${Math.round(rates[1]!) }%. Lower Week ${nextWeek.week} new-problem target by 15% (${currentWeekDelta} → ${loweredWeekDelta}).`,
          actionLabel: 'Lower upcoming target',
          beforeSummary: `Week ${nextWeek.week} target: ${currentWeekDelta} new problems (${currentTarget} total)`,
          afterSummary: `Week ${nextWeek.week} target: ${loweredWeekDelta} new problems (${lowered} total)`,
          proposedChange: {
            date: dateKey,
            field: `weeks.${nextIdx}.dsaSolvedTotal`,
            oldValue: currentTarget,
            newValue: lowered,
            reason: 'Auto-suggested: 2 consecutive weeks under 80% completion (-15%)',
          },
        });
      }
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
      explanation: `${replies.length} replies from ${sent.length} sent applications (${replyRate.toFixed(1)}%). Update project bullets and cold email hook.`,
      actionLabel: 'Review resume defence',
    });
  }

  return suggestions;
}
