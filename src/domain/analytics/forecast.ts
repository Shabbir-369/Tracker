import type { WorkCategory, WorkLog } from '../models';
import { addDaysIst, diffDaysIst, ROADMAP_END } from '../date/istDate';

export interface MetricForecastInput {
  metricId: string;
  label: string;
  kind: WorkCategory;
  phaseStartDate: string;
  targetTotal: number;
  actualTotal: number;
  activeLogs: readonly WorkLog[];
  todayIst: string;
  minElapsedDays: number;
  minActiveDays: number;
  distinctProblemMode?: boolean;
}

export interface MetricForecastResult {
  metricId: string;
  label: string;
  eligible: boolean;
  reasonIfIneligible: string | null;
  observationStartDate: string;
  observationEndDate: string;
  calendarDaysInWindow: number;
  activeStudyDaysInWindow: number;
  unitsInWindow: number;
  calendarVelocityPerDay: number;
  remainingUnits: number;
  projectedCompletionDate: string | null;
  exceedsRoadmapHorizon: boolean;
  requiredDailyToFinishOnTime: number;
}

/**
 * Computes a conservative 21-calendar-day forecast strictly for one specific metric.
 * Never allows activity in another category to satisfy minActiveDays.
 */
export function computePerMetricForecast(input: MetricForecastInput): MetricForecastResult {
  const {
    metricId,
    label,
    kind,
    phaseStartDate,
    targetTotal,
    actualTotal,
    activeLogs,
    todayIst,
    minElapsedDays,
    minActiveDays,
    distinctProblemMode = false
  } = input;

  const remainingUnits = Math.max(0, targetTotal - actualTotal);
  const remainingRoadmapDays = Math.max(1, diffDaysIst(ROADMAP_END, todayIst) + 1);
  const requiredDailyToFinishOnTime =
    todayIst > ROADMAP_END ? remainingUnits : Math.ceil(remainingUnits / remainingRoadmapDays);

  if (todayIst < phaseStartDate) {
    return {
      metricId,
      label,
      eligible: false,
      reasonIfIneligible: `Phase begins on ${phaseStartDate}.`,
      observationStartDate: phaseStartDate,
      observationEndDate: todayIst,
      calendarDaysInWindow: 0,
      activeStudyDaysInWindow: 0,
      unitsInWindow: 0,
      calendarVelocityPerDay: 0,
      remainingUnits,
      projectedCompletionDate: null,
      exceedsRoadmapHorizon: false,
      requiredDailyToFinishOnTime
    };
  }

  const elapsedInPhase = diffDaysIst(todayIst, phaseStartDate) + 1;
  const rawWindowStart = addDaysIst(todayIst, -20); // 21 calendar days inclusive
  const observationStartDate = rawWindowStart > phaseStartDate ? rawWindowStart : phaseStartDate;
  const calendarDaysInWindow = diffDaysIst(todayIst, observationStartDate) + 1;

  const matchingLogs = activeLogs.filter(
    (l) =>
      l.status === 'active' &&
      l.kind === kind &&
      l.units > 0 &&
      l.date >= observationStartDate &&
      l.date <= todayIst
  );

  const activeDaySet = new Set(matchingLogs.map((l) => l.date));
  const unitsInWindow = distinctProblemMode
    ? new Set(matchingLogs.map((l) => l.problemId ?? l.id)).size
    : matchingLogs.reduce((acc, l) => acc + l.units, 0);

  const activeStudyDaysInWindow = activeDaySet.size;

  if (elapsedInPhase < minElapsedDays || activeStudyDaysInWindow < minActiveDays) {
    return {
      metricId,
      label,
      eligible: false,
      reasonIfIneligible: `Insufficient history for ${label} (need >= ${minElapsedDays} days in phase and >= ${minActiveDays} active study days; currently ${elapsedInPhase}d / ${activeStudyDaysInWindow} active).`,
      observationStartDate,
      observationEndDate: todayIst,
      calendarDaysInWindow,
      activeStudyDaysInWindow,
      unitsInWindow,
      calendarVelocityPerDay: 0,
      remainingUnits,
      projectedCompletionDate: null,
      exceedsRoadmapHorizon: false,
      requiredDailyToFinishOnTime
    };
  }

  const calendarVelocityPerDay = unitsInWindow / Math.max(1, calendarDaysInWindow);
  if (remainingUnits === 0) {
    return {
      metricId,
      label,
      eligible: true,
      reasonIfIneligible: null,
      observationStartDate,
      observationEndDate: todayIst,
      calendarDaysInWindow,
      activeStudyDaysInWindow,
      unitsInWindow,
      calendarVelocityPerDay,
      remainingUnits: 0,
      projectedCompletionDate: todayIst,
      exceedsRoadmapHorizon: false,
      requiredDailyToFinishOnTime: 0
    };
  }

  if (calendarVelocityPerDay <= 0) {
    return {
      metricId,
      label,
      eligible: true,
      reasonIfIneligible: null,
      observationStartDate,
      observationEndDate: todayIst,
      calendarDaysInWindow,
      activeStudyDaysInWindow,
      unitsInWindow,
      calendarVelocityPerDay: 0,
      remainingUnits,
      projectedCompletionDate: null,
      exceedsRoadmapHorizon: true,
      requiredDailyToFinishOnTime
    };
  }

  const daysNeeded = Math.ceil(remainingUnits / calendarVelocityPerDay);
  const rawProjected = addDaysIst(todayIst, daysNeeded);
  const exceedsRoadmapHorizon = rawProjected > ROADMAP_END;

  return {
    metricId,
    label,
    eligible: true,
    reasonIfIneligible: null,
    observationStartDate,
    observationEndDate: todayIst,
    calendarDaysInWindow,
    activeStudyDaysInWindow,
    unitsInWindow,
    calendarVelocityPerDay,
    remainingUnits,
    projectedCompletionDate: exceedsRoadmapHorizon ? null : rawProjected,
    exceedsRoadmapHorizon,
    requiredDailyToFinishOnTime
  };
}
