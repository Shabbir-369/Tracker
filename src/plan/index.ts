import { CANONICAL_PLAN } from './canonicalPlan';
import type { CanonicalMonthlyTarget, CanonicalWeeklyTarget } from './canonicalPlan.types';
import type { PlanOverrides } from '../domain/models';

export { CANONICAL_PLAN };
export type * from './canonicalPlan.types';

export interface EffectiveWeeklyTarget extends CanonicalWeeklyTarget {
  isOverridden: boolean;
}

export interface EffectiveMonthlyTarget extends CanonicalMonthlyTarget {
  isOverridden: boolean;
}

/**
 * Combines immutable canonical weekly targets with sparse per-user overrides
 * without mutating the bundled canonical roadmap.
 */
export function getEffectiveWeeklyTargets(
  overrides: PlanOverrides
): EffectiveWeeklyTarget[] {
  return CANONICAL_PLAN.weeklyTargets.map((week) => {
    const key = `wk_${week.weekNumber}`;
    const patch = overrides.weeklyOverrides[key];
    if (!patch || Object.keys(patch).length === 0) {
      return { ...week, isOverridden: false };
    }
    return {
      ...week,
      dsaRunningTotal:
        typeof patch.dsaTarget === 'number' ? patch.dsaTarget : week.dsaRunningTotal,
      sqlRunningTotal:
        typeof patch.sqlTarget === 'number' ? patch.sqlTarget : week.sqlRunningTotal,
      aptitudeQuestions:
        typeof patch.aptTarget === 'number' ? patch.aptTarget : week.aptitudeQuestions,
      applyTarget:
        typeof patch.appTarget === 'number' ? String(patch.appTarget) : week.applyTarget,
      isOverridden: true
    };
  });
}

/**
 * Combines immutable canonical monthly targets with sparse user overrides
 * while keeping Monthly and Weekly tables independent.
 */
export function getEffectiveMonthlyTargets(
  overrides: PlanOverrides
): EffectiveMonthlyTarget[] {
  return CANONICAL_PLAN.monthlyTargets.map((month) => {
    const key = `2027-${String(month.monthIndex).padStart(2, '0')}`;
    const patch = overrides.monthlyOverrides[key];
    if (!patch || Object.keys(patch).length === 0) {
      return { ...month, isOverridden: false };
    }
    return {
      ...month,
      dsaTargetText:
        typeof patch.dsaTarget === 'number' ? String(patch.dsaTarget) : month.dsaTargetText,
      sqlTotal: typeof patch.sqlTarget === 'number' ? patch.sqlTarget : month.sqlTotal,
      aptitudeCumulative:
        typeof patch.aptTarget === 'number' ? patch.aptTarget : month.aptitudeCumulative,
      mocksCumulative:
        typeof patch.mockTarget === 'number' ? patch.mockTarget : month.mocksCumulative,
      applicationsTargetText:
        typeof patch.appTarget === 'number'
          ? String(patch.appTarget)
          : month.applicationsTargetText,
      milestone:
        typeof patch.milestoneNote === 'string' ? patch.milestoneNote : month.milestone,
      isOverridden: true
    };
  });
}
