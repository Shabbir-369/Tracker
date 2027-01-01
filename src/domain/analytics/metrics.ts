import type { CanonicalPlan } from '../../plan/canonicalPlan.types';
import { getEffectiveMonthlyTargets, getEffectiveWeeklyTargets } from '../../plan';
import type { AccountMutableState, ApplicationRecord, WorkCategory, WorkLog } from '../models';
import {
  classifyRoadmapPhase,
  diffDaysIst,
  getCanonicalWeekForDate,
  getMonthBounds,
  getWeekBounds,
  ROADMAP_END
} from '../date/istDate';
import { getAllActiveLogs } from '../logs/workLogEngine';
import { computeDsaSummary, type DsaDomainSummary } from '../dsa/dsaDomain';
import { computePerMetricForecast, type MetricForecastResult } from './forecast';

export type WeeklyMetricKey =
  | 'dsa_new'
  | 'dsa_resolve'
  | 'dev'
  | 'sql'
  | 'aptitude'
  | 'app_activity';

export interface MetricProgressCell {
  metric: WeeklyMetricKey;
  label: string;
  unitLabel: string;
  actual: number;
  target: number;
  remaining: number;
  pct: number | null;
}

export interface WeeklyProgressSummary {
  weekNumber: number;
  startDate: string;
  endDate: string;
  metrics: Record<WeeklyMetricKey, MetricProgressCell>;
}

export interface MonthlyProgressSummary {
  monthIndex: number;
  endOfMonth: string;
  yearMonth: string;
  milestone: string;
  dsaNewTargetCumulative: number | null;
  dsaNewActualCumulative: number;
  dsaNewRemaining: number | null;
  dsaNewPct: number | null;
  sqlTargetCumulative: number;
  sqlActualCumulative: number;
  sqlRemaining: number;
  sqlPct: number | null;
  aptitudeTargetCumulative: number;
  aptitudeActualCumulative: number;
  aptitudeRemaining: number;
  aptitudePct: number | null;
  mocksTargetCumulative: number;
  mocksActualCumulative: number;
  mocksRemaining: number;
  mocksPct: number | null;
}

export interface ApplicationStatsSummary {
  thisWeekCount: number;
  totalCount: number;
  submittedApplications: number;
  repliesCount: number;
  assessmentsCount: number;
  interviewsCount: number;
  offersCount: number;
  replyRatePct: number | null;
  interviewRatePct: number | null;
  offerRatePct: number | null;
}

export interface FlaggedTwoWeekMetric {
  metric: WeeklyMetricKey;
  label: string;
  unitLabel: string;
  weeks: { weekNumber: number; actual: number; target: number; pct: number }[];
  message: string;
}

export interface TwoWeekReviewRecommendation {
  triggered: boolean;
  thresholdPct: number;
  flaggedMetrics: FlaggedTwoWeekMetric[];
  message: string | null;
}

export type JourneyStatus =
  | 'Insufficient activity'
  | 'On track'
  | 'Slightly behind'
  | 'Behind schedule'
  | 'Done for today';

export interface AnalyticsSnapshot {
  todayIst: string;
  roadmapPhase: ReturnType<typeof classifyRoadmapPhase>;
  status: JourneyStatus;
  dsa: DsaDomainSummary;
  categoryTotals: Record<WorkCategory, number>;
  activeStudyDaysTotal: number;
  studyHoursTotal: number;
  activityByDate: Record<string, { minutes: number; units: number }>;
  weeklyProgress: WeeklyProgressSummary[];
  currentWeek: WeeklyProgressSummary | null;
  monthlyProgress: MonthlyProgressSummary[];
  nextMilestone: {
    label: string;
    dsaTarget: number;
    dsaActual: number;
    remaining: number;
    endDate: string;
    dailyCatchUpRequired: number;
  };
  twoWeekReview: TwoWeekReviewRecommendation;
  forecasts: Record<string, MetricForecastResult>;
  applications: ApplicationStatsSummary;
  aptitudeAccuracyAvgPct: number | null;
  recordingFillerAvgWpm: number | null;
  mockScoreAvgOutOf10: number | null;
}

function sumActiveCategory(
  logs: readonly WorkLog[],
  kind: WorkCategory,
  startDate?: string,
  endDate?: string,
  distinctProblem = false
): number {
  const filtered = logs.filter(
    (l) =>
      l.status === 'active' &&
      l.kind === kind &&
      l.units > 0 &&
      (!startDate || l.date >= startDate) &&
      (!endDate || l.date <= endDate)
  );
  if (distinctProblem) {
    return new Set(filtered.map((l) => l.problemId ?? l.id)).size;
  }
  return filtered.reduce((acc, l) => acc + l.units, 0);
}

function parseWeeklyDevLectureCount(devText: string): number {
  const m = /(\d+)\s*[–-]\s*(\d+)/.exec(devText);
  if (!m) return 0;
  return Number(m[2]) - Number(m[1]) + 1;
}

function makeMetricCell(
  metric: WeeklyMetricKey,
  label: string,
  unitLabel: string,
  actual: number,
  target: number
): MetricProgressCell {
  const pct = target > 0 ? Math.round((actual / target) * 100) : null;
  return {
    metric,
    label,
    unitLabel,
    actual,
    target,
    remaining: Math.max(0, target - actual),
    pct
  };
}

export function computeApplicationStats(
  applications: Record<string, ApplicationRecord>,
  weekStart?: string,
  weekEnd?: string
): ApplicationStatsSummary {
  const list = Object.values(applications);
  const preAppliedStages = new Set(['To research', 'Interested', 'Preparing']);

  let submittedApplications = 0;
  let repliesCount = 0;
  let assessmentsCount = 0;
  let interviewsCount = 0;
  let offersCount = 0;
  let thisWeekCount = 0;

  for (const app of list) {
    const isSubmitted = Boolean(app.appliedAtDate) || !preAppliedStages.has(app.stage);
    if (isSubmitted) {
      submittedApplications += 1;
      if (
        weekStart &&
        weekEnd &&
        app.appliedAtDate &&
        app.appliedAtDate >= weekStart &&
        app.appliedAtDate <= weekEnd
      ) {
        thisWeekCount += 1;
      }
    }
    if (app.replyReceived || app.assessmentAt || app.interviewAt || app.offerAt) {
      repliesCount += 1;
    }
    if (app.assessmentAt) assessmentsCount += 1;
    if (app.interviewAt) interviewsCount += 1;
    if (app.offerAt) offersCount += 1;
  }

  return {
    thisWeekCount,
    totalCount: list.length,
    submittedApplications,
    repliesCount,
    assessmentsCount,
    interviewsCount,
    offersCount,
    replyRatePct:
      submittedApplications > 0 ? Math.round((repliesCount / submittedApplications) * 1000) / 10 : null,
    interviewRatePct:
      submittedApplications > 0
        ? Math.round((interviewsCount / submittedApplications) * 1000) / 10
        : null,
    offerRatePct:
      submittedApplications > 0 ? Math.round((offersCount / submittedApplications) * 1000) / 10 : null
  };
}

/**
 * Single source of truth analytics engine.
 * Keeps every metric independent (no blended multi-unit score or adherence denominator).
 */
export function computeAnalyticsSnapshot(
  canonicalPlan: CanonicalPlan,
  state: AccountMutableState,
  todayIst: string
): AnalyticsSnapshot {
  const activeLogs = getAllActiveLogs(state.logsByMonth);
  const dsaSummary = computeDsaSummary(canonicalPlan, activeLogs, state.dsaProblems, todayIst);

  const categoryTotals: Record<WorkCategory, number> = {
    dsa_new: dsaSummary.solvedNewCount,
    dsa_resolve: dsaSummary.totalResolveLogs,
    dev: sumActiveCategory(activeLogs, 'dev'),
    core_cs: sumActiveCategory(activeLogs, 'core_cs'),
    sql: sumActiveCategory(activeLogs, 'sql'),
    aptitude: sumActiveCategory(activeLogs, 'aptitude'),
    sys_design: sumActiveCategory(activeLogs, 'sys_design'),
    recording: sumActiveCategory(activeLogs, 'recording'),
    mock: sumActiveCategory(activeLogs, 'mock'),
    app_activity: sumActiveCategory(activeLogs, 'app_activity'),
    interview_skill: sumActiveCategory(activeLogs, 'interview_skill'),
    custom: sumActiveCategory(activeLogs, 'custom')
  };

  const activityByDate: Record<string, { minutes: number; units: number }> = {};
  let totalMinutesAll = 0;
  for (const l of activeLogs) {
    totalMinutesAll += l.durationMin;
    const cur = activityByDate[l.date] ?? { minutes: 0, units: 0 };
    activityByDate[l.date] = {
      minutes: cur.minutes + l.durationMin,
      units: cur.units + l.units
    };
  }
  const activeStudyDaysTotal = Object.keys(activityByDate).length;

  // Weekly progress across canonical Weeks 1–17, strictly per-metric (zero blended denominator)
  const effectiveWeeks = getEffectiveWeeklyTargets(state.planOverrides);
  const weeklyProgress: WeeklyProgressSummary[] = effectiveWeeks.map((wk, idx) => {
    const prev = idx > 0 ? effectiveWeeks[idx - 1]! : null;
    const bounds = getWeekBounds(wk.weekNumber);

    const dsaNewTarget = wk.dsaRunningTotal - (prev?.dsaRunningTotal ?? 0);
    const sqlTarget = wk.sqlRunningTotal - (prev?.sqlRunningTotal ?? 0);
    const devTarget = parseWeeklyDevLectureCount(wk.developmentLectures);
    const aptitudeTarget = wk.aptitudeQuestions;
    const applicationsTarget = /^\d+$/.test(wk.applyTarget) ? Number(wk.applyTarget) : 0;
    const sundayResolveTarget = 5;

    const dsaNewActual = sumActiveCategory(activeLogs, 'dsa_new', bounds.startDate, bounds.endDate, true);
    const sundayResolveActual = sumActiveCategory(activeLogs, 'dsa_resolve', bounds.startDate, bounds.endDate);
    const devActual = sumActiveCategory(activeLogs, 'dev', bounds.startDate, bounds.endDate);
    const sqlActual = sumActiveCategory(activeLogs, 'sql', bounds.startDate, bounds.endDate);
    const aptitudeActual = sumActiveCategory(activeLogs, 'aptitude', bounds.startDate, bounds.endDate);
    const applicationsActual = sumActiveCategory(activeLogs, 'app_activity', bounds.startDate, bounds.endDate);

    return {
      weekNumber: wk.weekNumber,
      startDate: bounds.startDate,
      endDate: bounds.endDate,
      metrics: {
        dsa_new: makeMetricCell('dsa_new', 'DSA New Problems', 'problems', dsaNewActual, dsaNewTarget),
        dsa_resolve: makeMetricCell(
          'dsa_resolve',
          'Sunday Re-solves',
          're-solves',
          sundayResolveActual,
          sundayResolveTarget
        ),
        dev: makeMetricCell('dev', 'Development Lectures', 'lectures', devActual, devTarget),
        sql: makeMetricCell('sql', 'LeetCode SQL 50', 'problems', sqlActual, sqlTarget),
        aptitude: makeMetricCell(
          'aptitude',
          'Aptitude Questions',
          'questions',
          aptitudeActual,
          aptitudeTarget
        ),
        app_activity: makeMetricCell(
          'app_activity',
          'Applications',
          'applications',
          applicationsActual,
          applicationsTarget
        )
      }
    };
  });

  const activeWeekWin = getCanonicalWeekForDate(todayIst);
  const currentWeek =
    activeWeekWin && activeWeekWin.weekNumber <= 17
      ? weeklyProgress[activeWeekWin.weekNumber - 1] ?? null
      : null;

  // Two consecutive completed weeks < 80% per INDIVIDUAL metric ([B], never blended)
  const completedWeeks = weeklyProgress.filter((w) => w.endDate < todayIst);
  const thresholdPct = state.planOverrides.statusThresholds.twoWeekReviewPct;
  const lastTwo = completedWeeks.slice(-2);
  const metricKeys: WeeklyMetricKey[] = [
    'dsa_new',
    'dsa_resolve',
    'dev',
    'sql',
    'aptitude',
    'app_activity'
  ];

  const flaggedMetrics: FlaggedTwoWeekMetric[] = [];
  if (lastTwo.length === 2) {
    const [w1, w2] = lastTwo as [WeeklyProgressSummary, WeeklyProgressSummary];
    for (const key of metricKeys) {
      const m1 = w1.metrics[key];
      const m2 = w2.metrics[key];
      if (
        m1.target > 0 &&
        m2.target > 0 &&
        m1.pct !== null &&
        m2.pct !== null &&
        m1.pct < thresholdPct &&
        m2.pct < thresholdPct
      ) {
        flaggedMetrics.push({
          metric: key,
          label: m1.label,
          unitLabel: m1.unitLabel,
          weeks: [
            { weekNumber: w1.weekNumber, actual: m1.actual, target: m1.target, pct: m1.pct },
            { weekNumber: w2.weekNumber, actual: m2.actual, target: m2.target, pct: m2.pct }
          ],
          message: `${m1.label} was below ${thresholdPct}% for 2 consecutive weeks (Wk ${w1.weekNumber}: ${m1.actual}/${m1.target} = ${m1.pct}%, Wk ${w2.weekNumber}: ${m2.actual}/${m2.target} = ${m2.pct}%).`
        });
      }
    }
  }

  const twoWeekReview: TwoWeekReviewRecommendation = {
    triggered: flaggedMetrics.length > 0,
    thresholdPct,
    flaggedMetrics,
    message:
      flaggedMetrics.length > 0
        ? `Target review suggested: ${flaggedMetrics.map((f) => f.label).join(', ')} stayed below ${thresholdPct}% across two consecutive completed weeks. Identify blocking factors before adjusting targets.`
        : null
  };

  // Monthly progress across Jan–Aug (independent of weekly table)
  const effectiveMonths = getEffectiveMonthlyTargets(state.planOverrides);
  const monthlyProgress: MonthlyProgressSummary[] = effectiveMonths.map((m) => {
    const ym = `2027-${String(m.monthIndex).padStart(2, '0')}`;
    const { endDate } = getMonthBounds(ym);
    const parsedDsa = /^(\d+)$/.test(m.dsaTargetText)
      ? Number(m.dsaTargetText)
      : m.monthIndex === 8
        ? 450
        : null;

    const dsaActual = sumActiveCategory(activeLogs, 'dsa_new', '2027-01-01', endDate, true);
    const sqlActual = sumActiveCategory(activeLogs, 'sql', '2027-01-01', endDate);
    const aptActual = sumActiveCategory(activeLogs, 'aptitude', '2027-01-01', endDate);
    const mockActual = sumActiveCategory(activeLogs, 'mock', '2027-01-01', endDate);

    return {
      monthIndex: m.monthIndex,
      endOfMonth: m.endOfMonth,
      yearMonth: ym,
      milestone: m.milestone,
      dsaNewTargetCumulative: parsedDsa,
      dsaNewActualCumulative: dsaActual,
      dsaNewRemaining: parsedDsa !== null ? Math.max(0, parsedDsa - dsaActual) : null,
      dsaNewPct: parsedDsa && parsedDsa > 0 ? Math.round((dsaActual / parsedDsa) * 100) : null,
      sqlTargetCumulative: m.sqlTotal,
      sqlActualCumulative: sqlActual,
      sqlRemaining: Math.max(0, m.sqlTotal - sqlActual),
      sqlPct: m.sqlTotal > 0 ? Math.round((sqlActual / m.sqlTotal) * 100) : null,
      aptitudeTargetCumulative: m.aptitudeCumulative,
      aptitudeActualCumulative: aptActual,
      aptitudeRemaining: Math.max(0, m.aptitudeCumulative - aptActual),
      aptitudePct:
        m.aptitudeCumulative > 0 ? Math.round((aptActual / m.aptitudeCumulative) * 100) : null,
      mocksTargetCumulative: m.mocksCumulative,
      mocksActualCumulative: mockActual,
      mocksRemaining: Math.max(0, m.mocksCumulative - mockActual),
      mocksPct: m.mocksCumulative > 0 ? Math.round((mockActual / m.mocksCumulative) * 100) : null
    };
  });

  // Synchronized Next Milestone & Integer Catch-Up Pace (used identically by Today, DSA, Progress)
  const activeMonthNum =
    todayIst < '2027-01-01'
      ? 1
      : todayIst > ROADMAP_END
        ? 8
        : Math.min(8, Number(todayIst.slice(5, 7)));
  const currentMonthlyTarget = monthlyProgress[activeMonthNum - 1] ?? monthlyProgress[0]!;
  const milestoneEndDate = getMonthBounds(currentMonthlyTarget.yearMonth).endDate;
  const milestoneDsaTarget = currentMonthlyTarget.dsaNewTargetCumulative ?? 450;
  const milestoneRemaining = Math.max(0, milestoneDsaTarget - dsaSummary.solvedNewCount);
  const remainingDaysInMilestone =
    todayIst > milestoneEndDate ? 1 : Math.max(1, diffDaysIst(milestoneEndDate, todayIst) + 1);
  const dailyCatchUpRequired =
    milestoneRemaining === 0 ? 0 : Math.ceil(milestoneRemaining / remainingDaysInMilestone);

  // Today status badge based directly on canonical DSA milestone pace
  const roadmapPhase = classifyRoadmapPhase(todayIst);
  const todayTasks = Object.values(state.daily[todayIst]?.tasks ?? {});
  const allTodayTasksDone =
    todayTasks.length > 0 &&
    todayTasks.every((t) => {
      if (t.skippedAtMs) return true;
      const doneUnits = activeLogs
        .filter((l) => l.status === 'active' && l.taskId === t.id)
        .reduce((acc, l) => acc + l.units, 0);
      return doneUnits >= t.targetUnits;
    });

  let status: JourneyStatus;
  if (roadmapPhase === 'before_roadmap' || activeStudyDaysTotal < 3) {
    status = 'Insufficient activity';
  } else if (allTodayTasksDone) {
    status = 'Done for today';
  } else {
    const dayIdx = Math.max(1, diffDaysIst(todayIst, '2027-01-01') + 1);
    const totalDaysToMilestone = diffDaysIst(milestoneEndDate, '2027-01-01') + 1;
    const expectedDsa = Math.max(
      1,
      Math.round((milestoneDsaTarget * Math.min(dayIdx, totalDaysToMilestone)) / totalDaysToMilestone)
    );
    const pacePct = (dsaSummary.solvedNewCount / expectedDsa) * 100;
    const { onTrackMinPct, slightlyBehindMinPct } = state.planOverrides.statusThresholds;
    if (pacePct >= onTrackMinPct) status = 'On track';
    else if (pacePct >= slightlyBehindMinPct) status = 'Slightly behind';
    else status = 'Behind schedule';
  }

  // Per-metric 21-day conservative forecasts
  const minElapsed = state.planOverrides.statusThresholds.minForecastElapsedDays;
  const minActive = state.planOverrides.statusThresholds.minForecastActiveDays;

  const forecasts: Record<string, MetricForecastResult> = {
    dsa_new: computePerMetricForecast({
      metricId: 'dsa_new',
      label: 'DSA New Problems',
      kind: 'dsa_new',
      phaseStartDate: '2027-01-01',
      targetTotal: 450,
      actualTotal: categoryTotals.dsa_new,
      activeLogs,
      todayIst,
      minElapsedDays: minElapsed,
      minActiveDays: minActive,
      distinctProblemMode: true
    }),
    sql: computePerMetricForecast({
      metricId: 'sql',
      label: 'LeetCode SQL 50',
      kind: 'sql',
      phaseStartDate: '2027-02-01',
      targetTotal: 50,
      actualTotal: categoryTotals.sql,
      activeLogs,
      todayIst,
      minElapsedDays: minElapsed,
      minActiveDays: minActive
    }),
    aptitude: computePerMetricForecast({
      metricId: 'aptitude',
      label: 'Aptitude Questions',
      kind: 'aptitude',
      phaseStartDate: '2027-01-01',
      targetTotal: 1150,
      actualTotal: categoryTotals.aptitude,
      activeLogs,
      todayIst,
      minElapsedDays: minElapsed,
      minActiveDays: minActive
    }),
    dev: computePerMetricForecast({
      metricId: 'dev',
      label: 'Development Lectures',
      kind: 'dev',
      phaseStartDate: '2027-01-01',
      targetTotal: 110,
      actualTotal: categoryTotals.dev,
      activeLogs,
      todayIst,
      minElapsedDays: minElapsed,
      minActiveDays: minActive
    })
  };

  // Averages for Accuracy %, Filler WPM, Mock Score
  const aptAccLogs = activeLogs.filter((l) => l.kind === 'aptitude' && typeof l.accuracyPct === 'number');
  const wpmLogs = activeLogs.filter((l) => l.kind === 'recording' && typeof l.fillerWpm === 'number');
  const mockScoreLogs = activeLogs.filter((l) => l.kind === 'mock' && typeof l.scoreOutOf10 === 'number');

  const avg = (arr: number[]) =>
    arr.length > 0 ? Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 10) / 10 : null;

  return {
    todayIst,
    roadmapPhase,
    status,
    dsa: dsaSummary,
    categoryTotals,
    activeStudyDaysTotal,
    studyHoursTotal: Math.round((totalMinutesAll / 60) * 10) / 10,
    activityByDate,
    weeklyProgress,
    currentWeek,
    monthlyProgress,
    nextMilestone: {
      label: currentMonthlyTarget.milestone,
      dsaTarget: milestoneDsaTarget,
      dsaActual: dsaSummary.solvedNewCount,
      remaining: milestoneRemaining,
      endDate: milestoneEndDate,
      dailyCatchUpRequired
    },
    twoWeekReview,
    forecasts,
    applications: computeApplicationStats(
      state.applications,
      currentWeek?.startDate,
      currentWeek?.endDate
    ),
    aptitudeAccuracyAvgPct: avg(aptAccLogs.map((l) => l.accuracyPct!)),
    recordingFillerAvgWpm: avg(wpmLogs.map((l) => l.fillerWpm!)),
    mockScoreAvgOutOf10: avg(mockScoreLogs.map((l) => l.scoreOutOf10!))
  };
}
