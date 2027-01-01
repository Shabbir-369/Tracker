import type { CanonicalPlan } from '../../plan/canonicalPlan.types';
import type { DsaProblemMeta, WorkLog } from '../models';
import { addDaysIst, diffDaysIst, getIstDayOfWeek } from '../date/istDate';

export interface HardProblemReviewItem {
  problemId: string;
  leetcodeNumber: number;
  solvedDate: string;
  dueDate: string;
  isDueOrOverdue: boolean;
}

export interface SundayReSolveEvaluation {
  targetSundayDate: string;
  targetCount: 5;
  completedCount: number;
  isCompletedSundayBelowThree: boolean;
  shouldRecommendTwoDayPause: boolean;
  explanation: string;
}

export interface DsaDomainSummary {
  solvedNewCount: number;
  solvedNewIds: string[];
  augReSolvedCount: number;
  augReSolvedIds: string[];
  totalResolveLogs: number;
  totalMinutes: number;
  pendingHardReviews: HardProblemReviewItem[];
  sundayReSolve: SundayReSolveEvaluation | null;
}

export function computeDsaSummary(
  canonicalPlan: CanonicalPlan,
  activeLogs: readonly WorkLog[],
  _dsaMeta: Record<string, DsaProblemMeta>,
  todayIst: string
): DsaDomainSummary {
  const newCatalogIds = new Set(canonicalPlan.dsa.newProblems.map((p) => p.id));
  const augCatalogIds = new Set(canonicalPlan.dsa.augResolves.map((p) => p.id));

  const solvedNewSet = new Set<string>();
  const firstNewSolvedDate = new Map<string, string>();
  const augSolvedSet = new Set<string>();
  const latestResolveDateByProblem = new Map<string, string>();

  let totalResolveLogs = 0;
  let totalMinutes = 0;

  for (const log of activeLogs) {
    if (log.status !== 'active') continue;
    if (log.kind === 'dsa_new' || log.kind === 'dsa_resolve') {
      totalMinutes += log.durationMin;
    }

    if (log.kind === 'dsa_new' && log.units > 0 && log.problemId) {
      if (newCatalogIds.has(log.problemId)) {
        solvedNewSet.add(log.problemId);
        const existingDate = firstNewSolvedDate.get(log.problemId);
        if (!existingDate || log.date < existingDate) {
          firstNewSolvedDate.set(log.problemId, log.date);
        }
      }
    }

    if (log.kind === 'dsa_resolve' && log.units > 0) {
      totalResolveLogs += log.units;
      if (log.problemId) {
        const prev = latestResolveDateByProblem.get(log.problemId);
        if (!prev || log.date > prev) {
          latestResolveDateByProblem.set(log.problemId, log.date);
        }
        if (augCatalogIds.has(log.problemId) && log.date >= '2027-08-01') {
          augSolvedSet.add(log.problemId);
        }
      }
    }
  }

  // Seven-day hard-problem review rule (LC 493, 410, 4)
  const hardProblems = canonicalPlan.dsa.newProblems.filter((p) => p.isHardSevenDayReSolve);
  const pendingHardReviews: HardProblemReviewItem[] = [];
  for (const hp of hardProblems) {
    const solvedDate = firstNewSolvedDate.get(hp.id);
    if (!solvedDate) continue;
    const dueDate = addDaysIst(solvedDate, 7);
    const resolvedAfter = latestResolveDateByProblem.get(hp.id);
    if (!resolvedAfter || resolvedAfter <= solvedDate) {
      pendingHardReviews.push({
        problemId: hp.id,
        leetcodeNumber: hp.leetcodeNumber,
        solvedDate,
        dueDate,
        isDueOrOverdue: todayIst >= dueDate
      });
    }
  }

  const sundayReSolve = evaluateSundayReSolveStatus(todayIst, activeLogs);

  return {
    solvedNewCount: solvedNewSet.size,
    solvedNewIds: Array.from(solvedNewSet),
    augReSolvedCount: augSolvedSet.size,
    augReSolvedIds: Array.from(augSolvedSet),
    totalResolveLogs,
    totalMinutes,
    pendingHardReviews,
    sundayReSolve
  };
}

/**
 * Evaluate the canonical 5 Sunday re-solves vs [B] 3-of-5 pause trigger:
 * - Target is always 5 re-solves scheduled on Sunday.
 * - Fewer than 3 completed on the most recent completed Sunday (when checked Mon/Tue)
 *   triggers the opt-in 2-day pause recommendation for new DSA problems.
 */
export function evaluateSundayReSolveStatus(
  todayIst: string,
  activeLogs: readonly WorkLog[]
): SundayReSolveEvaluation | null {
  if (todayIst < '2027-01-01' || todayIst > '2027-08-31') return null;

  const dow = getIstDayOfWeek(todayIst); // 0 = Sun
  const targetSunday = dow === 0 ? todayIst : addDaysIst(todayIst, -dow);
  if (targetSunday < '2027-01-01') return null;

  const completedCount = activeLogs
    .filter((l) => l.status === 'active' && l.kind === 'dsa_resolve' && l.date === targetSunday)
    .reduce((acc, l) => acc + l.units, 0);

  const isCompletedSunday = dow > 0;
  const daysSinceSunday = diffDaysIst(todayIst, targetSunday);
  const belowThree = completedCount < 3;
  const shouldRecommendTwoDayPause =
    isCompletedSunday && daysSinceSunday <= 2 && belowThree;

  const explanation = shouldRecommendTwoDayPause
    ? `${completedCount} of 5 Sunday re-solves completed on ${targetSunday} (< 3). Recommending a 2-day pause on new DSA problems to review old problems.`
    : dow === 0
      ? `Sunday re-solve target: ${completedCount} of 5 completed today (minimum 3 needed to avoid consolidation pause).`
      : `${completedCount} of 5 Sunday re-solves completed on ${targetSunday}.`;

  return {
    targetSundayDate: targetSunday,
    targetCount: 5,
    completedCount,
    isCompletedSundayBelowThree: isCompletedSunday && belowThree,
    shouldRecommendTwoDayPause,
    explanation
  };
}
