import type { CanonicalPlan } from '../../plan/canonicalPlan.types';
import { getEffectiveWeeklyTargets } from '../../plan';
import type {
  AccountMutableState,
  AllocationOrigin,
  DailyTaskIntent,
  WorkCategory
} from '../models';
import {
  addDaysIst,
  classifyRoadmapPhase,
  countConsecutiveMissedDays,
  getCanonicalWeekForDate,
  getDayCalendarMode,
  getDaysInRangeIst,
  getIstDayOfWeek,
  isSundayIst,
  isWeekendIst,
  ROADMAP_END,
  ROADMAP_START,
  type CalendarDayMode
} from '../date/istDate';
import { computeTaskCompletion, getAllActiveLogs } from '../logs/workLogEngine';
import { evaluateSundayReSolveStatus } from '../dsa/dsaDomain';

export interface SmartAssignInput {
  canonicalPlan: CanonicalPlan;
  state: AccountMutableState;
  todayIst: string;
  weekStartDate?: string;
  acceptTwoDayPauseRecommendation?: boolean;
}

export interface DayCapacityInfo {
  date: string;
  mode: CalendarDayMode;
  baseBudgetMin: number;
  lockedUsedMin: number;
  availableMin: number;
}

export interface ProposedTaskItem extends DailyTaskIntent {
  rationale: string;
}

export interface SmartAssignProposal {
  weekNumber: number | null;
  isCanonicalWeeklyTablePeriod: boolean;
  startDate: string;
  endDate: string;
  isCalmRestart: boolean;
  missedDaysCount: number;
  sundayPauseActive: boolean;
  sundayPauseExplanation: string | null;
  capacityByDate: Record<string, DayCapacityInfo>;
  proposedByDate: Record<string, ProposedTaskItem[]>;
  overloadedDays: string[];
  unplacedRemainder: { category: WorkCategory; title: string; units: number; minutes: number; reason: string }[];
  warnings: string[];
}

interface PoolCandidate {
  sourcePlanRef: string;
  category: WorkCategory;
  title: string;
  estimatedMin: number;
  targetUnits: number;
  priority: 'low' | 'medium' | 'high';
  allocationOrigin: AllocationOrigin;
  preferredDayOfWeek?: number[];
  disallowedDuringExams?: boolean;
  rationaleBase: string;
}

function resolveDayBudgetMinutes(
  dateStr: string,
  state: AccountMutableState,
  isFirstRestartDay: boolean
): { mode: CalendarDayMode; budgetMin: number } {
  const { profile, planOverrides } = state;
  const cal = planOverrides.calendarOverrides;
  const mode = getDayCalendarMode(dateStr, cal, planOverrides.blockedDates);

  if (mode === 'blocked') {
    return { mode, budgetMin: 0 };
  }

  let budgetMin: number;
  if (profile.internshipMode && dateStr >= '2027-06-01') {
    budgetMin = isWeekendIst(dateStr) ? 300 : 60; // [A] 15h/wk: 1h weekday + 5h weekend
  } else {
    budgetMin = isWeekendIst(dateStr) ? profile.weekendMinutes : profile.weekdayMinutes;
  }

  if (mode === 'moonstone_fest') {
    budgetMin = Math.round((budgetMin * cal.moonstoneCapacityPct) / 100);
  } else if (mode === 'mst1' || mode === 'mst2') {
    budgetMin = Math.min(budgetMin, cal.mstDailyCapMin);
  } else if (mode === 'may_end_sem') {
    // [A] May End-sems = 5 DSA/wk, 0 new dev — conservative weekly exam envelope
    budgetMin = Math.min(budgetMin, 90);
  }

  if (isSundayIst(dateStr) && profile.sundayEveningOff) {
    const ceiling = Math.round((profile.weekendMinutes * cal.sundayMaxCapacityPct) / 100);
    budgetMin = Math.min(budgetMin, ceiling);
  }

  if (isFirstRestartDay) {
    budgetMin = Math.round((budgetMin * cal.restartDay1Pct) / 100);
  }

  return { mode, budgetMin: Math.max(0, budgetMin) };
}

function getMonthlyBaselinePoolForPostWeek17(
  dateStr: string,
  state: AccountMutableState,
  canonicalPlan: CanonicalPlan,
  mayModeActive: boolean
): PoolCandidate[] {
  const monthIdx = Math.min(8, Math.max(5, Number(dateStr.slice(5, 7))));
  const monthTarget = canonicalPlan.monthlyTargets[monthIdx - 1];
  const prevMonthTarget = monthIdx > 1 ? canonicalPlan.monthlyTargets[monthIdx - 2] : null;
  const origin: AllocationOrigin = 'generated_from_monthly';
  const labelPrefix = 'Generated Weekly Allocation (from Monthly Target)';

  const items: PoolCandidate[] = [];

  if (monthIdx === 5 || mayModeActive) {
    // [A] May End-sems explicitly preserves 5 DSA problems/week and 0 new Development!
    items.push({
      sourcePlanRef: `month-5-may-dsa`,
      category: 'dsa_new',
      title: `${labelPrefix}: May End-sems 5 DSA problems (week total)`,
      estimatedMin: 150,
      targetUnits: 5,
      priority: 'high',
      allocationOrigin: origin,
      rationaleBase: 'Preserves May End-sems rule: 5 DSA problems per week, zero new development'
    });
  } else if (monthIdx === 8) {
    items.push({
      sourcePlanRef: `month-8-aug-resolves`,
      category: 'dsa_resolve',
      title: `${labelPrefix}: August timed re-solves (weekly slice)`,
      estimatedMin: 240,
      targetUnits: 12,
      priority: 'high',
      allocationOrigin: origin,
      rationaleBase: 'Derived weekly slice from August 50 timed re-solves target'
    });
  } else {
    const weeklyDsa = state.profile.internshipMode ? 12 : 12;
    items.push({
      sourcePlanRef: `month-${monthIdx}-dsa`,
      category: 'dsa_new',
      title: `${labelPrefix}: ${monthTarget?.endOfMonth ?? 'Summer'} DSA practice (${weeklyDsa} problems)`,
      estimatedMin: weeklyDsa * 25,
      targetUnits: weeklyDsa,
      priority: 'high',
      allocationOrigin: origin,
      rationaleBase: 'Derived weekly slice from monthly DSA target with internship floor'
    });
  }

  const aptDelta =
    monthTarget && prevMonthTarget
      ? Math.max(0, Math.round((monthTarget.aptitudeCumulative - prevMonthTarget.aptitudeCumulative) / 4))
      : 40;
  if (aptDelta > 0 && !mayModeActive) {
    items.push({
      sourcePlanRef: `month-${monthIdx}-aptitude`,
      category: 'aptitude',
      title: `${labelPrefix}: Aptitude set (${aptDelta} Qs)`,
      estimatedMin: 90,
      targetUnits: aptDelta,
      priority: 'medium',
      allocationOrigin: origin,
      preferredDayOfWeek: [2, 4, 6],
      disallowedDuringExams: true,
      rationaleBase: 'Derived weekly aptitude slice placed on Tue/Thu/Sat'
    });
  }

  return items;
}

/**
 * Pure deterministic Smart Assign scheduler.
 * Never writes directly to account state; returns a full editable preview with diagnostics.
 */
export function proposeSmartAssign(input: SmartAssignInput): SmartAssignProposal {
  const { canonicalPlan, state, todayIst } = input;
  const activeLogs = getAllActiveLogs(state.logsByMonth);
  const startDate = input.weekStartDate ?? (todayIst < ROADMAP_START ? ROADMAP_START : todayIst);

  const weekWin = getCanonicalWeekForDate(startDate);
  const rawEndDate = weekWin?.endDate ?? addDaysIst(startDate, 6);
  const endDate = rawEndDate > ROADMAP_END ? ROADMAP_END : rawEndDate;

  const activeStartFloor = todayIst > startDate ? todayIst : startDate;
  const scheduleDays =
    classifyRoadmapPhase(startDate) === 'post_roadmap'
      ? []
      : getDaysInRangeIst(startDate, endDate).filter((d) => d >= activeStartFloor);

  const missedDaysCount = countConsecutiveMissedDays(todayIst, activeLogs);
  const isCalmRestart = missedDaysCount >= 3;

  const sundayEval = evaluateSundayReSolveStatus(todayIst, activeLogs);
  const sundayPauseActive = Boolean(
    input.acceptTwoDayPauseRecommendation && sundayEval?.shouldRecommendTwoDayPause
  );

  const capacityByDate: Record<string, DayCapacityInfo> = {};
  const proposedByDate: Record<string, ProposedTaskItem[]> = {};
  const warnings: string[] = [];

  if (isCalmRestart) {
    warnings.push(
      `Detected ${missedDaysCount} missed days before ${todayIst}. Calm Restart scaled Day 1 capacity to ${state.planOverrides.calendarOverrides.restartDay1Pct}%.`
    );
  }
  if (sundayPauseActive && sundayEval) {
    warnings.push(
      `Two-day new-DSA pause active (${sundayEval.completedCount}/5 Sunday re-solves completed): postponing new DSA problems until consolidation completes.`
    );
  }

  for (let i = 0; i < scheduleDays.length; i++) {
    const d = scheduleDays[i]!;
    const existingTasks = Object.values(state.daily[d]?.tasks ?? {});
    const lockedUsedMin = existingTasks
      .filter((t) => {
        if (!t.locked || t.skippedAtMs) return false;
        const comp = computeTaskCompletion(t, activeLogs);
        return comp.status !== 'done' && comp.status !== 'skipped';
      })
      .reduce((acc, t) => acc + t.estimatedMin, 0);

    const { mode, budgetMin } = resolveDayBudgetMinutes(d, state, isCalmRestart && d === todayIst);
    capacityByDate[d] = {
      date: d,
      mode,
      baseBudgetMin: budgetMin,
      lockedUsedMin,
      availableMin: Math.max(0, budgetMin - lockedUsedMin)
    };
    proposedByDate[d] = [];
  }

  const effectiveWeeks = getEffectiveWeeklyTargets(state.planOverrides);
  const weekNum = weekWin?.weekNumber ?? null;
  const isCanonicalWeeklyTablePeriod = Boolean(weekWin?.isCanonicalWeeklyTablePeriod);
  const canonicalWeekTarget =
    weekNum && weekNum <= 17 ? effectiveWeeks[weekNum - 1] ?? null : null;
  const prevWeekTarget =
    weekNum && weekNum >= 2 && weekNum <= 17 ? effectiveWeeks[weekNum - 2] ?? null : null;

  const hasMayModeDay = scheduleDays.some(
    (d) => capacityByDate[d]?.mode === 'may_end_sem'
  );
  const isMstWeek = scheduleDays.some(
    (d) => capacityByDate[d]?.mode === 'mst1' || capacityByDate[d]?.mode === 'mst2'
  );

  // Build deterministic pool of work items respecting already completed logs & locked remaining tasks
  const alreadyDoneInWeek = (kind: WorkCategory): number => {
    const logged = activeLogs
      .filter((l) => l.status === 'active' && l.kind === kind && l.date >= startDate && l.date <= endDate)
      .reduce((acc, l) => acc + l.units, 0);
    const lockedRemaining = scheduleDays.reduce((acc, d) => {
      const tasks = Object.values(state.daily[d]?.tasks ?? {});
      for (const t of tasks) {
        if (!t.locked || t.category !== kind || t.isCustom) continue;
        const comp = computeTaskCompletion(t, activeLogs);
        if (comp.status !== 'done' && comp.status !== 'skipped') {
          acc += Math.max(0, t.targetUnits - comp.completedUnits);
        }
      }
      return acc;
    }, 0);
    return logged + lockedRemaining;
  };

  const candidates: PoolCandidate[] = [];

  if (canonicalWeekTarget) {
    const dsaWeeklyNeed = Math.max(
      0,
      canonicalWeekTarget.dsaRunningTotal - (prevWeekTarget?.dsaRunningTotal ?? 0) - alreadyDoneInWeek('dsa_new')
    );

    if (dsaWeeklyNeed > 0 && !sundayPauseActive) {
      if (isMstWeek) {
        // [A] MST-1 / MST-2 = max 1 DSA problem per MST day, capped at weekly DSA target
        const mstDays = scheduleDays.filter(
          (d) => capacityByDate[d]?.mode === 'mst1' || capacityByDate[d]?.mode === 'mst2'
        );
        const targetCount = Math.min(dsaWeeklyNeed, mstDays.length);
        for (let mIdx = 0; mIdx < targetCount; mIdx++) {
          const d = mstDays[mIdx]!;
          const m = capacityByDate[d]!.mode;
          candidates.push({
            sourcePlanRef: `wk_${canonicalWeekTarget.weekNumber}_dsa_mst_${d}`,
            category: 'dsa_new',
            title: `${m.toUpperCase()} Daily DSA (1 problem): ${canonicalWeekTarget.dsaTopic}`,
            estimatedMin: 45,
            targetUnits: 1,
            priority: 'high',
            allocationOrigin: 'canonical_daily',
            preferredDayOfWeek: [getIstDayOfWeek(d)],
            rationaleBase: `College calendar ${m.toUpperCase()} rule: 1 DSA problem/day`
          });
        }
      } else {
        const chunkCount = Math.max(1, scheduleDays.length);
        const perChunk = Math.max(1, Math.ceil(dsaWeeklyNeed / chunkCount));
        let left = dsaWeeklyNeed;
        let idx = 0;
        while (left > 0 && idx < scheduleDays.length) {
          const chunk = Math.min(left, perChunk);
          candidates.push({
            sourcePlanRef: `wk_${canonicalWeekTarget.weekNumber}_dsa_${idx + 1}`,
            category: 'dsa_new',
            title: `DSA New (${chunk}): ${canonicalWeekTarget.dsaTopic}`,
            estimatedMin: chunk * 30,
            targetUnits: chunk,
            priority: 'high',
            allocationOrigin: 'canonical_weekly',
            rationaleBase: `Scheduled from Week ${canonicalWeekTarget.weekNumber} canonical DSA target`
          });
          left -= chunk;
          idx += 1;
        }
      }
    }

    // Sunday 5 old re-solves
    const resolveNeed = Math.max(0, 5 - alreadyDoneInWeek('dsa_resolve'));
    if (resolveNeed > 0 && scheduleDays.some((d) => isSundayIst(d))) {
      candidates.push({
        sourcePlanRef: `wk_${canonicalWeekTarget.weekNumber}_sunday_resolves`,
        category: 'dsa_resolve',
        title: `Sunday Re-solves (${resolveNeed} old problems)`,
        estimatedMin: resolveNeed * 20,
        targetUnits: resolveNeed,
        priority: 'high',
        allocationOrigin: 'canonical_weekly',
        preferredDayOfWeek: [0],
        rationaleBase: 'Source rule: Re-solve 5 old problems every Sunday'
      });
    }

    // Development lectures (disallowed during MST-1 / MST-2 / May End-sems)
    const devMatch = /(\d+)\s*[–-]\s*(\d+)/.exec(canonicalWeekTarget.developmentLectures);
    const devTotal = devMatch ? Number(devMatch[2]) - Number(devMatch[1]) + 1 : 0;
    const devNeed = Math.max(0, devTotal - alreadyDoneInWeek('dev'));
    if (devNeed > 0 && !isMstWeek && !hasMayModeDay) {
      candidates.push({
        sourcePlanRef: `wk_${canonicalWeekTarget.weekNumber}_dev`,
        category: 'dev',
        title: `Dev: ${canonicalWeekTarget.developmentLectures} (${devNeed} lectures left)`,
        estimatedMin: Math.min(240, devNeed * 45),
        targetUnits: devNeed,
        priority: 'medium',
        allocationOrigin: 'canonical_weekly',
        disallowedDuringExams: true,
        rationaleBase: `Scheduled from Week ${canonicalWeekTarget.weekNumber} Development track`
      });
    }

    // Core CS (Mon/Wed affinity)
    if (canonicalWeekTarget.coreCs !== 'College subjects' && alreadyDoneInWeek('core_cs') === 0) {
      candidates.push({
        sourcePlanRef: `wk_${canonicalWeekTarget.weekNumber}_core_cs`,
        category: 'core_cs',
        title: `Core CS: ${canonicalWeekTarget.coreCs}`,
        estimatedMin: 60,
        targetUnits: 1,
        priority: 'medium',
        allocationOrigin: 'canonical_weekly',
        preferredDayOfWeek: [1, 3, 6],
        disallowedDuringExams: true,
        rationaleBase: 'Mon/Wed Core CS routine slot'
      });
    }

    // Aptitude (Tue/Thu/Sat affinity)
    const aptNeed = Math.max(0, canonicalWeekTarget.aptitudeQuestions - alreadyDoneInWeek('aptitude'));
    if (aptNeed > 0) {
      candidates.push({
        sourcePlanRef: `wk_${canonicalWeekTarget.weekNumber}_aptitude`,
        category: 'aptitude',
        title: `Aptitude (${aptNeed} Qs): ${canonicalWeekTarget.aptitudeTopic}`,
        estimatedMin: 90,
        targetUnits: aptNeed,
        priority: 'medium',
        allocationOrigin: 'canonical_weekly',
        preferredDayOfWeek: [2, 4, 6],
        disallowedDuringExams: true,
        rationaleBase: 'Tue/Thu/Sat Aptitude routine slot'
      });
    }

    // Applications (Fri affinity)
    const appTargetNum = /^\d+$/.test(canonicalWeekTarget.applyTarget)
      ? Number(canonicalWeekTarget.applyTarget)
      : 0;
    const appNeed = Math.max(0, appTargetNum - alreadyDoneInWeek('app_activity'));
    if (appNeed > 0) {
      candidates.push({
        sourcePlanRef: `wk_${canonicalWeekTarget.weekNumber}_apps`,
        category: 'app_activity',
        title: `Applications Sprint (${appNeed} roles)`,
        estimatedMin: 45,
        targetUnits: appNeed,
        priority: 'medium',
        allocationOrigin: 'canonical_weekly',
        preferredDayOfWeek: [5, 6, 0],
        rationaleBase: 'Friday/Weekend Applications & outreach routine slot'
      });
    }
  } else if (scheduleDays.length > 0) {
    // Post-Week-17 (May–Aug): generate labeled weekly breakdown strictly from monthly targets
    const monthlyPool = getMonthlyBaselinePoolForPostWeek17(
      scheduleDays[0]!,
      state,
      canonicalPlan,
      hasMayModeDay
    );
    for (const item of monthlyPool) {
      if (item.category === 'dsa_new' && sundayPauseActive) continue;
      const done = alreadyDoneInWeek(item.category);
      if (done < item.targetUnits) {
        candidates.push({
          ...item,
          targetUnits: item.targetUnits - done
        });
      }
    }
  }

  // Deterministic assignment against available budgets
  const unplacedRemainder: SmartAssignProposal['unplacedRemainder'] = [];
  const explanations: string[] = [];

  for (let cIdx = 0; cIdx < candidates.length; cIdx++) {
    const c = candidates[cIdx]!;
    const eligibleDays = scheduleDays.filter((d) => {
      const info = capacityByDate[d]!;
      if (info.availableMin <= 0) return false;
      if (c.disallowedDuringExams && (info.mode === 'mst1' || info.mode === 'mst2' || info.mode === 'may_end_sem')) {
        return false;
      }
      if (c.category === 'dsa_resolve' && info.mode === 'may_end_sem') return true;
      return true;
    });

    // Sort by preferred day-of-week first, then largest remaining capacity, then chronological date
    eligibleDays.sort((a, b) => {
      const aPref = c.preferredDayOfWeek?.includes(getIstDayOfWeek(a)) ? 0 : 1;
      const bPref = c.preferredDayOfWeek?.includes(getIstDayOfWeek(b)) ? 0 : 1;
      if (aPref !== bPref) return aPref - bPref;
      const diffCap = capacityByDate[b]!.availableMin - capacityByDate[a]!.availableMin;
      if (diffCap !== 0) return diffCap;
      return a < b ? -1 : 1;
    });

    const chosenDay = eligibleDays.find((d) => capacityByDate[d]!.availableMin >= Math.min(c.estimatedMin, 20));
    if (!chosenDay) {
      unplacedRemainder.push({
        category: c.category,
        title: c.title,
        units: c.targetUnits,
        minutes: c.estimatedMin,
        reason: 'Insufficient remaining capacity this week under calendar & Sunday rest limits'
      });
      continue;
    }

    const cap = capacityByDate[chosenDay]!;
    cap.availableMin -= c.estimatedMin;
    if (cap.availableMin < 0) {
      warnings.push(
        `Day ${chosenDay} overloaded by ${Math.abs(cap.availableMin)} min to fit "${c.title}".`
      );
    }

    const task: ProposedTaskItem = {
      id: `smart-${chosenDay}-${c.sourcePlanRef}`,
      sourcePlanRef: c.sourcePlanRef,
      category: c.category,
      title: c.title,
      estimatedMin: c.estimatedMin,
      targetUnits: c.targetUnits,
      priority: c.priority,
      locked: false,
      isCustom: false,
      order: proposedByDate[chosenDay]!.length,
      allocationOrigin: c.allocationOrigin,
      scheduledPeriodLabel:
        c.allocationOrigin === 'generated_from_monthly'
          ? 'Generated Weekly Allocation (from Monthly Target)'
          : `Week ${weekNum ?? ''}`.trim(),
      rationale: `${c.rationaleBase} on ${chosenDay} (${cap.mode} mode)`,
      createdAtMs: 0,
      updatedAtMs: 0
    };

    proposedByDate[chosenDay]!.push(task);
    explanations.push(`${chosenDay}: ${task.title} — ${task.rationale}`);
  }

  const overloadedDays = Object.values(capacityByDate)
    .filter((d) => d.availableMin < 0)
    .map((d) => d.date);

  return {
    weekNumber: weekNum,
    isCanonicalWeeklyTablePeriod,
    startDate,
    endDate,
    isCalmRestart,
    missedDaysCount,
    sundayPauseActive,
    sundayPauseExplanation: sundayEval?.explanation ?? null,
    capacityByDate,
    proposedByDate,
    overloadedDays,
    unplacedRemainder,
    warnings
  };
}
