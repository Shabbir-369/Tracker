import type { CanonicalPlan } from '../../plan/canonicalPlan.types';
import { getEffectiveMonthlyTargets, getEffectiveWeeklyTargets } from '../../plan';
import type {
  AccountMutableState,
  AllocationOrigin,
  DailyTaskIntent,
  WorkCategory,
  WorkLog
} from '../models';
import {
  addDaysIst,
  classifyRoadmapPhase,
  countConsecutiveMissedDays,
  getCanonicalWeekForDate,
  getDayCalendarMode,
  getDaysInRangeIst,
  getIstDayOfWeek,
  getMonthBounds,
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
  extraCandidates?: PoolCandidateInput[];
}

export interface PoolCandidateInput {
  sourcePlanRef: string;
  category: WorkCategory;
  title: string;
  estimatedMin: number;
  targetUnits: number;
  priority: 'low' | 'medium' | 'high';
  allocationOrigin?: AllocationOrigin;
  preferredDayOfWeek?: number[];
  disallowedDuringExams?: boolean;
  dependsOnRefs?: string[];
  rationale?: string;
}

export interface DayCapacityInfo {
  date: string;
  mode: CalendarDayMode;
  baseBudgetMin: number;
  lockedUsedMin: number;
  retainedUnlockedMin: number;
  proposedMin: number;
  availableMin: number;
}

export interface ExistingUnlockedAction {
  taskId: string;
  originalDate: string;
  title: string;
  action: 'retained' | 'moved' | 'skipped_by_user' | 'already_done';
  targetDate?: string;
  reason: string;
}

export interface ProposedTaskItem extends DailyTaskIntent {
  rationale: string;
  existingMovedTaskId?: string;
  originalDate?: string;
}

export interface SmartAssignProposal {
  weekNumber: number | null;
  isCanonicalWeeklyTablePeriod: boolean;
  periodStartDate: string;
  startDate: string;
  endDate: string;
  isCalmRestart: boolean;
  missedDaysCount: number;
  sundayPauseActive: boolean;
  sundayPauseExplanation: string | null;
  capacityByDate: Record<string, DayCapacityInfo>;
  proposedByDate: Record<string, ProposedTaskItem[]>;
  existingUnlockedActions: ExistingUnlockedAction[];
  overloadedDays: string[];
  unplacedRemainder: {
    sourcePlanRef: string;
    category: WorkCategory;
    title: string;
    units: number;
    minutes: number;
    reason: string;
  }[];
  warnings: string[];
}

interface InternalCandidate {
  sourcePlanRef: string;
  category: WorkCategory;
  title: string;
  estimatedMin: number;
  targetUnits: number;
  priority: 'low' | 'medium' | 'high';
  allocationOrigin: AllocationOrigin;
  preferredDayOfWeek?: number[];
  disallowedDuringExams?: boolean;
  dependsOnRefs: string[];
  rationaleBase: string;
  existingMovedTaskId?: string;
  originalDate?: string;
  aliasRefs?: string[];
}

const PRIORITY_RANK: Record<'high' | 'medium' | 'low', number> = {
  high: 0,
  medium: 1,
  low: 2
};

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
    // [A] May End-sems = 5 DSA/wk, 0 new dev — conservative weekly exam envelope (never MST 1/day)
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

function buildPostWeek17MonthlyCandidates(
  periodStartDate: string,
  state: AccountMutableState,
  canonicalPlan: CanonicalPlan,
  activeLogs: readonly WorkLog[],
  mayModeActive: boolean,
  alreadyCoveredUnitsFn: (kind: WorkCategory) => number
): InternalCandidate[] {
  const monthIdx = Math.min(8, Math.max(5, Number(periodStartDate.slice(5, 7))));
  const ym = `2027-${String(monthIdx).padStart(2, '0')}`;
  const { startDate: monthStart, endDate: monthEnd } = getMonthBounds(ym);

  const effectiveMonths = getEffectiveMonthlyTargets(state.planOverrides);
  const monthTarget = effectiveMonths[monthIdx - 1];
  const prevMonth = monthIdx > 1 ? effectiveMonths[monthIdx - 2] : null;
  const origin: AllocationOrigin = 'generated_from_monthly';
  const prefix = 'Generated Weekly Allocation (from Monthly Target)';

  // Remaining weeks in this month including current week (min 1)
  const remainingMonthDays = Math.max(1, getDaysInRangeIst(periodStartDate, monthEnd).length);
  const remainingWeeksInMonth = Math.max(1, Math.ceil(remainingMonthDays / 7));

  const loggedInMonth = (kind: WorkCategory, distinctProblem = false): number => {
    const filtered = activeLogs.filter(
      (l) => l.status === 'active' && l.kind === kind && l.date >= monthStart && l.date <= monthEnd && l.units > 0
    );
    if (distinctProblem) return new Set(filtered.map((l) => l.problemId ?? l.id)).size;
    return filtered.reduce((acc, l) => acc + l.units, 0);
  };

  const candidates: InternalCandidate[] = [];

  // 1. DSA New (May–Jul) OR Aug 50 Timed Re-solves
  if (monthIdx === 5 || mayModeActive) {
    // [A] May End-sems strictly 5 DSA/week, zero new Development
    const dsaNeed = Math.max(0, 5 - alreadyCoveredUnitsFn('dsa_new'));
    if (dsaNeed > 0) {
      candidates.push({
        sourcePlanRef: `month-5-may-dsa`,
        category: 'dsa_new',
        title: `${prefix}: May End-sems DSA (${dsaNeed} problems)`,
        estimatedMin: dsaNeed * 30,
        targetUnits: dsaNeed,
        priority: 'high',
        allocationOrigin: origin,
        dependsOnRefs: [],
        rationaleBase: 'Preserves May End-sems rule: 5 DSA problems/week total, zero new development'
      });
    }
  } else if (monthIdx === 8) {
    // August: 50 timed re-solves (distinct from 450 unique new problems)
    const augDone = loggedInMonth('dsa_resolve');
    const augRemaining = Math.max(0, 50 - augDone);
    const weeklySlice = Math.min(augRemaining, Math.ceil(augRemaining / remainingWeeksInMonth));
    const need = Math.max(0, weeklySlice - alreadyCoveredUnitsFn('dsa_resolve'));
    if (need > 0) {
      candidates.push({
        sourcePlanRef: `month-8-aug-resolves`,
        category: 'dsa_resolve',
        title: `${prefix}: August timed re-solves (${need})`,
        estimatedMin: need * 25,
        targetUnits: need,
        priority: 'high',
        allocationOrigin: origin,
        dependsOnRefs: [],
        rationaleBase: 'Derived weekly slice from August 50 timed re-solves remaining work'
      });
    }
  } else {
    // Jun (month 6, target 400) or Jul (month 7, target 450)
    const parsedTotal = monthTarget && /^\d+$/.test(monthTarget.dsaTargetText)
      ? Number(monthTarget.dsaTargetText)
      : monthIdx === 6
        ? 400
        : 450;
    const doneCumulative = activeLogs.filter(
      (l) => l.status === 'active' && l.kind === 'dsa_new' && l.date <= monthEnd && l.units > 0
    );
    const solvedDistinct = new Set(doneCumulative.map((l) => l.problemId ?? l.id)).size;
    const remainingForMonth = Math.max(0, parsedTotal - solvedDistinct);
    const weeklySlice =
      remainingForMonth === 0
        ? 0
        : Math.max(
            state.profile.internshipMode ? Math.min(remainingForMonth, 12) : 1,
            Math.ceil(remainingForMonth / remainingWeeksInMonth)
          );
    const need = Math.max(0, weeklySlice - alreadyCoveredUnitsFn('dsa_new'));
    if (need > 0) {
      candidates.push({
        sourcePlanRef: `month-${monthIdx}-dsa`,
        category: 'dsa_new',
        title: `${prefix}: ${monthTarget?.endOfMonth ?? 'Monthly'} DSA (${need} problems)`,
        estimatedMin: need * 25,
        targetUnits: need,
        priority: 'high',
        allocationOrigin: origin,
        dependsOnRefs: [],
        rationaleBase: `Derived from remaining ${remainingForMonth} problems to ${monthTarget?.endOfMonth} target`
      });
    }
  }

  // 2. Aptitude monthly delta
  if (monthTarget && prevMonth && !mayModeActive) {
    const cumDoneApt = activeLogs
      .filter((l) => l.status === 'active' && l.kind === 'aptitude' && l.date <= monthEnd)
      .reduce((acc, l) => acc + l.units, 0);
    const aptRemaining = Math.max(0, monthTarget.aptitudeCumulative - cumDoneApt);
    const aptWeeklySlice = Math.min(aptRemaining, Math.ceil(aptRemaining / remainingWeeksInMonth));
    const need = Math.max(0, aptWeeklySlice - alreadyCoveredUnitsFn('aptitude'));
    if (need > 0) {
      candidates.push({
        sourcePlanRef: `month-${monthIdx}-aptitude`,
        category: 'aptitude',
        title: `${prefix}: Aptitude (${need} Qs)`,
        estimatedMin: Math.min(180, Math.max(30, need * 2)),
        targetUnits: need,
        priority: 'medium',
        allocationOrigin: origin,
        preferredDayOfWeek: [2, 4, 6],
        disallowedDuringExams: true,
        dependsOnRefs: [],
        rationaleBase: 'Derived weekly aptitude slice toward monthly running total'
      });
    }
  }

  // 3. Mocks (weekly from June onward per B037 & monthly targets)
  if (monthIdx >= 6 && monthTarget) {
    const cumMocks = activeLogs
      .filter((l) => l.status === 'active' && l.kind === 'mock' && l.date <= monthEnd)
      .reduce((acc, l) => acc + l.units, 0);
    const mocksRemaining = Math.max(0, monthTarget.mocksCumulative - cumMocks);
    const mockSlice = Math.min(1, mocksRemaining);
    const need = Math.max(0, mockSlice - alreadyCoveredUnitsFn('mock'));
    if (need > 0) {
      candidates.push({
        sourcePlanRef: `month-${monthIdx}-mock`,
        category: 'mock',
        title: `${prefix}: Weekly Mock Interview`,
        estimatedMin: 60,
        targetUnits: need,
        priority: 'medium',
        allocationOrigin: origin,
        preferredDayOfWeek: [6, 0],
        disallowedDuringExams: true,
        dependsOnRefs: [],
        rationaleBase: 'Source B037 rule: Weekly mock interview from June'
      });
    }
  }

  // 4. Applications weekly cadence during Jun–Aug (non-May end-sems)
  if (monthIdx >= 6 && alreadyCoveredUnitsFn('app_activity') === 0) {
    candidates.push({
      sourcePlanRef: `month-${monthIdx}-apps`,
      category: 'app_activity',
      title: `${prefix}: Applications & Outreach sprint`,
      estimatedMin: 45,
      targetUnits: 1,
      priority: 'low',
      allocationOrigin: origin,
      preferredDayOfWeek: [5, 6, 0],
      disallowedDuringExams: false,
      dependsOnRefs: [],
      rationaleBase: 'Ongoing off-campus / referral weekly slot'
    });
  }

  // 5. System Design (LLD/HLD in Jun–Aug per B033)
  if (monthIdx >= 6 && alreadyCoveredUnitsFn('sys_design') === 0 && canonicalPlan.systemDesign.length > 0) {
    candidates.push({
      sourcePlanRef: `month-${monthIdx}-sysdesign`,
      category: 'sys_design',
      title: `${prefix}: System Design (LLD / HLD) session`,
      estimatedMin: 75,
      targetUnits: 1,
      priority: 'medium',
      allocationOrigin: origin,
      preferredDayOfWeek: [6, 0, 1, 3],
      disallowedDuringExams: true,
      dependsOnRefs: [],
      rationaleBase: 'Scheduled Jun–Aug LLD/HLD design target'
    });
  }

  return candidates;
}

/**
 * Pure deterministic Smart Assign scheduler.
 * - Counts completed WorkLogs across the entire canonical week/period (including prior days midweek)
 * - Accounts cleanly for locked AND existing unlocked assignments without duplicating or mutating DB
 * - Never fits a task onto a day whose available budget is smaller than task.estimatedMin; splits valid multi-unit slices or reports unplacedRemainder
 * - Respects task dependencies (dependsOnRefs), priorities, calendar rules (MST daily vs May weekly 5 DSA/0 Dev), Sunday ceiling, Internship 15h/wk, Calm Restart
 */
export function proposeSmartAssign(input: SmartAssignInput): SmartAssignProposal {
  const { canonicalPlan, state, todayIst } = input;
  const activeLogs = getAllActiveLogs(state.logsByMonth);
  const anchorDate = input.weekStartDate ?? (todayIst < ROADMAP_START ? ROADMAP_START : todayIst);

  const weekWin = getCanonicalWeekForDate(anchorDate);
  const periodStartDate = weekWin?.startDate ?? anchorDate;
  const rawEndDate = weekWin?.endDate ?? addDaysIst(anchorDate, 6);
  const endDate = rawEndDate > ROADMAP_END ? ROADMAP_END : rawEndDate;

  const activeStartFloor = todayIst > periodStartDate ? todayIst : periodStartDate;
  const scheduleDays =
    classifyRoadmapPhase(anchorDate) === 'post_roadmap' || activeStartFloor > endDate
      ? []
      : getDaysInRangeIst(periodStartDate, endDate).filter((d) => d >= activeStartFloor);

  const allPeriodDays =
    classifyRoadmapPhase(anchorDate) === 'post_roadmap'
      ? []
      : getDaysInRangeIst(periodStartDate, endDate);

  const missedDaysCount = countConsecutiveMissedDays(todayIst, activeLogs);
  const isCalmRestart = missedDaysCount >= 3;

  const sundayEval = evaluateSundayReSolveStatus(todayIst, activeLogs);
  const sundayPauseActive = Boolean(
    input.acceptTwoDayPauseRecommendation && sundayEval?.shouldRecommendTwoDayPause
  );

  const capacityByDate: Record<string, DayCapacityInfo> = {};
  const proposedByDate: Record<string, ProposedTaskItem[]> = {};
  const warnings: string[] = [];
  const existingUnlockedActions: ExistingUnlockedAction[] = [];

  if (isCalmRestart) {
    warnings.push(
      `Detected ${missedDaysCount} missed days before ${todayIst}. Calm Restart scaled ${todayIst} capacity to ${state.planOverrides.calendarOverrides.restartDay1Pct}%.`
    );
  }
  if (sundayPauseActive && sundayEval) {
    warnings.push(
      `Two-day new-DSA pause active (${sundayEval.completedCount}/5 Sunday re-solves completed): postponing new DSA problems until consolidation completes.`
    );
  }

  for (const d of scheduleDays) {
    const { mode, budgetMin } = resolveDayBudgetMinutes(d, state, isCalmRestart && d === todayIst);
    capacityByDate[d] = {
      date: d,
      mode,
      baseBudgetMin: budgetMin,
      lockedUsedMin: 0,
      retainedUnlockedMin: 0,
      proposedMin: 0,
      availableMin: budgetMin
    };
    proposedByDate[d] = [];
  }

  // Track separate authority layers:
  // - activeLoggedTaskIds: any task with >= 1 active WorkLog unit (NEVER proof of full completion)
  // - completedPrereqDates: refs proven 'done' via authoritative computeTaskCompletion(task, activeLogs)
  // - scheduledPrereqDates: refs whose remaining units are locked/retained in place on d >= activeStartFloor
  // - blockedPrereqRefs: skipped or unresolvable locked past-day prerequisites
  const coveredRefs = new Set<string>();
  const activeLoggedTaskIds = new Set<string>();
  const completedPrereqDates = new Map<string, string>();
  const scheduledPrereqDates = new Map<string, string>();
  const blockedPrereqRefs = new Set<string>();
  const retainedUnitsByCategory = new Map<WorkCategory, number>();
  const unlockedTasksToReschedule: { task: DailyTaskIntent; originalDate: string; remainingUnits: number; remainingMin: number }[] = [];
  const unplacedRemainder: SmartAssignProposal['unplacedRemainder'] = [];

  for (const l of activeLogs) {
    if (l.taskId && l.units > 0) {
      activeLoggedTaskIds.add(l.taskId);
    }
  }

  // Record authoritatively completed prerequisite tasks from earlier dates (< periodStartDate) without altering this period's quotas
  for (const [d, dayEntry] of Object.entries(state.daily)) {
    if (d >= periodStartDate) continue;
    for (const t of Object.values(dayEntry?.tasks ?? {})) {
      const comp = computeTaskCompletion(t, activeLogs);
      if (comp.status === 'done') {
        const completionDate = activeLogs
          .filter((l) => l.taskId === t.id && l.units > 0)
          .reduce((mx, l) => (l.date > mx ? l.date : mx), d);
        completedPrereqDates.set(t.id, completionDate);
        if (t.sourcePlanRef) {
          completedPrereqDates.set(t.sourcePlanRef, completionDate);
        }
      }
    }
  }

  for (const d of allPeriodDays) {
    const tasks = Object.values(state.daily[d]?.tasks ?? {}).sort(
      (a, b) => a.order - b.order || a.id.localeCompare(b.id)
    );
    const dayInfo = capacityByDate[d];
    const evalRows: {
      task: DailyTaskIntent;
      remainingUnits: number;
      remainingMin: number;
    }[] = [];

    for (const t of tasks) {
      const comp = computeTaskCompletion(t, activeLogs);
      if (comp.status === 'done') {
        const completionDate = activeLogs
          .filter((l) => l.taskId === t.id && l.units > 0)
          .reduce((mx, l) => (l.date > mx ? l.date : mx), d);
        coveredRefs.add(t.id);
        completedPrereqDates.set(t.id, completionDate);
        if (t.sourcePlanRef) {
          coveredRefs.add(t.sourcePlanRef);
          completedPrereqDates.set(t.sourcePlanRef, completionDate);
        }
        if (d >= activeStartFloor && !t.locked) {
          existingUnlockedActions.push({
            taskId: t.id,
            originalDate: d,
            title: t.title,
            action: 'already_done',
            reason: 'Already completed via authoritative WorkLog'
          });
        }
        continue;
      }
      if (t.skippedAtMs || comp.status === 'skipped') {
        blockedPrereqRefs.add(t.id);
        if (t.sourcePlanRef) blockedPrereqRefs.add(t.sourcePlanRef);
        if (d >= activeStartFloor && !t.locked) {
          existingUnlockedActions.push({
            taskId: t.id,
            originalDate: d,
            title: t.title,
            action: 'skipped_by_user',
            reason: 'Skipped by user; excluded from rescheduling'
          });
        }
        continue;
      }

      const remainingUnits = Math.max(0, t.targetUnits - comp.completedUnits);
      const remainingMin = Math.max(
        0,
        Math.round((t.estimatedMin * remainingUnits) / Math.max(1, t.targetUnits))
      );

      if (d < activeStartFloor) {
        if (remainingUnits > 0) {
          if (!t.locked) {
            // Unfinished unlocked task on past day (possibly partially logged): relocate/schedule remaining units cleanly
            unlockedTasksToReschedule.push({ task: t, originalDate: d, remainingUnits, remainingMin });
          } else {
            // Locked onto a past day with unfinished units -> cannot be allocated or treated as complete
            coveredRefs.add(t.id);
            blockedPrereqRefs.add(t.id);
            if (t.sourcePlanRef) {
              coveredRefs.add(t.sourcePlanRef);
              blockedPrereqRefs.add(t.sourcePlanRef);
            }
            if (!t.isCustom) {
              retainedUnitsByCategory.set(
                t.category,
                (retainedUnitsByCategory.get(t.category) ?? 0) + remainingUnits
              );
            }
            unplacedRemainder.push({
              sourcePlanRef: t.sourcePlanRef ?? t.id,
              category: t.category,
              title: t.title,
              units: remainingUnits,
              minutes: remainingMin,
              reason: `Locked on past day ${d} with ${remainingUnits} unfinished unit(s)`
            });
          }
        }
        continue;
      }

      evalRows.push({ task: t, remainingUnits, remainingMin });
    }

    if (d < activeStartFloor || !dayInfo) {
      continue;
    }

    // Pass 1: Account for ALL locked tasks first so remaining capacity is strictly independent of insertion order
    for (const { task: t, remainingUnits, remainingMin } of evalRows) {
      if (!t.locked) continue;
      dayInfo.lockedUsedMin += remainingMin;
      dayInfo.availableMin =
        dayInfo.baseBudgetMin - dayInfo.lockedUsedMin - dayInfo.retainedUnlockedMin - dayInfo.proposedMin;
      if (dayInfo.availableMin < 0) {
        warnings.push(
          `Day ${d} is overloaded by ${Math.abs(dayInfo.availableMin)} min due to locked task "${t.title}".`
        );
      }
      coveredRefs.add(t.id);
      if (t.sourcePlanRef) coveredRefs.add(t.sourcePlanRef);

      const lockedUnavailable =
        dayInfo.mode === 'blocked' ||
        ((dayInfo.mode === 'mst1' || dayInfo.mode === 'mst2' || dayInfo.mode === 'may_end_sem') &&
          t.category === 'dev');
      if (lockedUnavailable) {
        blockedPrereqRefs.add(t.id);
        if (t.sourcePlanRef) blockedPrereqRefs.add(t.sourcePlanRef);
      } else {
        scheduledPrereqDates.set(t.id, d);
        if (t.sourcePlanRef) scheduledPrereqDates.set(t.sourcePlanRef, d);
      }

      if (!t.isCustom) {
        retainedUnitsByCategory.set(
          t.category,
          (retainedUnitsByCategory.get(t.category) ?? 0) + remainingUnits
        );
      }
    }

    // Pass 2: Evaluate ALL unlocked tasks against locked-adjusted remaining capacity
    for (const { task: t, remainingUnits, remainingMin } of evalRows) {
      if (t.locked) continue;
      const dayDisallowedForExam =
        dayInfo.mode === 'blocked' ||
        ((dayInfo.mode === 'mst1' || dayInfo.mode === 'mst2' || dayInfo.mode === 'may_end_sem') &&
          t.category === 'dev');

      if (!dayDisallowedForExam && dayInfo.availableMin >= remainingMin) {
        dayInfo.retainedUnlockedMin += remainingMin;
        dayInfo.availableMin =
          dayInfo.baseBudgetMin - dayInfo.lockedUsedMin - dayInfo.retainedUnlockedMin - dayInfo.proposedMin;
        coveredRefs.add(t.id);
        scheduledPrereqDates.set(t.id, d);
        if (t.sourcePlanRef) {
          coveredRefs.add(t.sourcePlanRef);
          scheduledPrereqDates.set(t.sourcePlanRef, d);
        }
        if (!t.isCustom) {
          retainedUnitsByCategory.set(
            t.category,
            (retainedUnitsByCategory.get(t.category) ?? 0) + remainingUnits
          );
        }
        existingUnlockedActions.push({
          taskId: t.id,
          originalDate: d,
          title: t.title,
          action: 'retained',
          targetDate: d,
          reason: `Fits remaining ${d} capacity (${dayInfo.mode} mode)`
        });
      } else {
        unlockedTasksToReschedule.push({ task: t, originalDate: d, remainingUnits, remainingMin });
      }
    }
  }
  void activeLoggedTaskIds;

  const effectiveWeeks = getEffectiveWeeklyTargets(state.planOverrides);
  const weekNum = weekWin?.weekNumber ?? null;
  const isCanonicalWeeklyTablePeriod = Boolean(weekWin?.isCanonicalWeeklyTablePeriod);
  const canonicalWeekTarget =
    weekNum && weekNum <= 17 ? effectiveWeeks[weekNum - 1] ?? null : null;
  const prevWeekTarget =
    weekNum && weekNum >= 2 && weekNum <= 17 ? effectiveWeeks[weekNum - 2] ?? null : null;

  const isMstWeek = scheduleDays.some(
    (d) => capacityByDate[d]?.mode === 'mst1' || capacityByDate[d]?.mode === 'mst2'
  );
  const hasMayModeDay = scheduleDays.some(
    (d) => capacityByDate[d]?.mode === 'may_end_sem'
  );

  // Full-period completed logs + retained/locked tasks
  const alreadyCoveredInFullWeek = (kind: WorkCategory, distinctProblem = false): number => {
    const filtered = activeLogs.filter(
      (l) => l.status === 'active' && l.kind === kind && l.date >= periodStartDate && l.date <= endDate && l.units > 0
    );
    const loggedUnits = distinctProblem
      ? new Set(filtered.map((l) => l.problemId ?? l.id)).size
      : filtered.reduce((acc, l) => acc + l.units, 0);
    return loggedUnits + (retainedUnitsByCategory.get(kind) ?? 0);
  };

  const candidates: InternalCandidate[] = [];

  // Re-include unlocked tasks needing relocation FIRST (respecting existing work!)
  for (const item of unlockedTasksToReschedule) {
    const ref = item.task.sourcePlanRef ?? item.task.id;
    const aliasRefs = item.task.sourcePlanRef && item.task.sourcePlanRef !== item.task.id ? [item.task.id] : [];
    coveredRefs.add(ref);
    coveredRefs.add(item.task.id);
    if (!item.task.isCustom) {
      retainedUnitsByCategory.set(
        item.task.category,
        (retainedUnitsByCategory.get(item.task.category) ?? 0) + item.remainingUnits
      );
    }
    candidates.push({
      sourcePlanRef: ref,
      category: item.task.category,
      title: item.task.title,
      estimatedMin: item.remainingMin,
      targetUnits: item.remainingUnits,
      priority: item.task.priority,
      allocationOrigin: item.task.allocationOrigin,
      disallowedDuringExams: item.task.category === 'dev',
      dependsOnRefs: item.task.dependsOnRefs ?? [],
      rationaleBase: `Relocated remaining ${item.remainingUnits} unit(s) from ${item.originalDate}`,
      existingMovedTaskId: item.task.id,
      originalDate: item.originalDate,
      aliasRefs
    });
  }

  // Caller-supplied test/manual pool items (e.g. explicit dependent tasks)
  for (const extra of input.extraCandidates ?? []) {
    if (coveredRefs.has(extra.sourcePlanRef)) continue;
    candidates.push({
      sourcePlanRef: extra.sourcePlanRef,
      category: extra.category,
      title: extra.title,
      estimatedMin: extra.estimatedMin,
      targetUnits: extra.targetUnits,
      priority: extra.priority,
      allocationOrigin: extra.allocationOrigin ?? 'manual',
      ...(extra.preferredDayOfWeek ? { preferredDayOfWeek: extra.preferredDayOfWeek } : {}),
      ...(extra.disallowedDuringExams !== undefined
        ? { disallowedDuringExams: extra.disallowedDuringExams }
        : {}),
      dependsOnRefs: extra.dependsOnRefs ?? [],
      rationaleBase: extra.rationale ?? 'Requested candidate task'
    });
  }

  if (canonicalWeekTarget) {
    // 1. Weekly DSA New
    const dsaWeeklyNeed = Math.max(
      0,
      canonicalWeekTarget.dsaRunningTotal -
        (prevWeekTarget?.dsaRunningTotal ?? 0) -
        alreadyCoveredInFullWeek('dsa_new', true)
    );
    if (dsaWeeklyNeed > 0 && !sundayPauseActive) {
      if (isMstWeek) {
        const mstDays = scheduleDays.filter(
          (d) => capacityByDate[d]?.mode === 'mst1' || capacityByDate[d]?.mode === 'mst2'
        );
        const count = Math.min(dsaWeeklyNeed, mstDays.length);
        for (let mIdx = 0; mIdx < count; mIdx++) {
          const d = mstDays[mIdx]!;
          const m = capacityByDate[d]!.mode;
          const ref = `wk_${canonicalWeekTarget.weekNumber}_dsa_mst_${d}`;
          if (!coveredRefs.has(ref)) {
            candidates.push({
              sourcePlanRef: ref,
              category: 'dsa_new',
              title: `${m.toUpperCase()} Daily DSA (1 problem): ${canonicalWeekTarget.dsaTopic}`,
              estimatedMin: 45,
              targetUnits: 1,
              priority: 'high',
              allocationOrigin: 'canonical_daily',
              preferredDayOfWeek: [getIstDayOfWeek(d)],
              dependsOnRefs: [],
              rationaleBase: `College calendar ${m.toUpperCase()} rule: 1 DSA problem/day`
            });
          }
        }
      } else {
        const ref = `wk_${canonicalWeekTarget.weekNumber}_dsa_remaining`;
        if (!coveredRefs.has(ref)) {
          candidates.push({
            sourcePlanRef: ref,
            category: 'dsa_new',
            title: `DSA New (${dsaWeeklyNeed}): ${canonicalWeekTarget.dsaTopic}`,
            estimatedMin: dsaWeeklyNeed * 30,
            targetUnits: dsaWeeklyNeed,
            priority: 'high',
            allocationOrigin: 'canonical_weekly',
            dependsOnRefs: [],
            rationaleBase: `Remaining Week ${canonicalWeekTarget.weekNumber} DSA problems`
          });
        }
      }
    }

    // 2. Sunday 5 re-solves
    const resolveNeed = Math.max(0, 5 - alreadyCoveredInFullWeek('dsa_resolve'));
    if (resolveNeed > 0 && scheduleDays.some((d) => isSundayIst(d))) {
      const ref = `wk_${canonicalWeekTarget.weekNumber}_sunday_resolves`;
      if (!coveredRefs.has(ref)) {
        candidates.push({
          sourcePlanRef: ref,
          category: 'dsa_resolve',
          title: `Sunday Re-solves (${resolveNeed} old problems)`,
          estimatedMin: resolveNeed * 20,
          targetUnits: resolveNeed,
          priority: 'high',
          allocationOrigin: 'canonical_weekly',
          preferredDayOfWeek: [0],
          dependsOnRefs: [],
          rationaleBase: 'Source rule: Re-solve 5 old problems every Sunday'
        });
      }
    }

    // 3. Development lectures (disallowed on mst1/mst2/may_end_sem days; allowed on Apr 26–30 of Week 17 even if May 1–2 is end-sem!)
    const devMatch = /(\d+)\s*[–-]\s*(\d+)/.exec(canonicalWeekTarget.developmentLectures);
    const devTotal = devMatch ? Number(devMatch[2]) - Number(devMatch[1]) + 1 : 0;
    const devNeed = Math.max(0, devTotal - alreadyCoveredInFullWeek('dev'));
    if (devNeed > 0 && !isMstWeek) {
      const ref = `wk_${canonicalWeekTarget.weekNumber}_dev`;
      if (!coveredRefs.has(ref)) {
        candidates.push({
          sourcePlanRef: ref,
          category: 'dev',
          title: `Dev: ${canonicalWeekTarget.developmentLectures} (${devNeed} lectures left)`,
          estimatedMin: devNeed * 45,
          targetUnits: devNeed,
          priority: 'medium',
          allocationOrigin: 'canonical_weekly',
          disallowedDuringExams: true,
          dependsOnRefs: [],
          rationaleBase: `Remaining Week ${canonicalWeekTarget.weekNumber} Development lectures`
        });
      }
    }

    // 4. Weekly SQL (new in Week 5..17!)
    const sqlWeeklyNeed = Math.max(
      0,
      canonicalWeekTarget.sqlRunningTotal -
        (prevWeekTarget?.sqlRunningTotal ?? 0) -
        alreadyCoveredInFullWeek('sql')
    );
    if (sqlWeeklyNeed > 0) {
      const ref = `wk_${canonicalWeekTarget.weekNumber}_sql`;
      if (!coveredRefs.has(ref)) {
        candidates.push({
          sourcePlanRef: ref,
          category: 'sql',
          title: `LeetCode SQL 50 (${sqlWeeklyNeed} problems left)`,
          estimatedMin: sqlWeeklyNeed * 20,
          targetUnits: sqlWeeklyNeed,
          priority: 'medium',
          allocationOrigin: 'canonical_weekly',
          disallowedDuringExams: true,
          dependsOnRefs: [],
          rationaleBase: `Remaining Week ${canonicalWeekTarget.weekNumber} SQL 50 problems`
        });
      }
    }

    // 5. Core CS
    if (canonicalWeekTarget.coreCs !== 'College subjects' && alreadyCoveredInFullWeek('core_cs') === 0) {
      const ref = `wk_${canonicalWeekTarget.weekNumber}_core_cs`;
      if (!coveredRefs.has(ref)) {
        candidates.push({
          sourcePlanRef: ref,
          category: 'core_cs',
          title: `Core CS: ${canonicalWeekTarget.coreCs}`,
          estimatedMin: 60,
          targetUnits: 1,
          priority: 'medium',
          allocationOrigin: 'canonical_weekly',
          preferredDayOfWeek: [1, 3, 6],
          disallowedDuringExams: true,
          dependsOnRefs: [],
          rationaleBase: 'Mon/Wed Core CS routine slot'
        });
      }
    }

    // 6. Aptitude
    const aptNeed = Math.max(0, canonicalWeekTarget.aptitudeQuestions - alreadyCoveredInFullWeek('aptitude'));
    if (aptNeed > 0) {
      const ref = `wk_${canonicalWeekTarget.weekNumber}_aptitude`;
      if (!coveredRefs.has(ref)) {
        candidates.push({
          sourcePlanRef: ref,
          category: 'aptitude',
          title: `Aptitude (${aptNeed} Qs): ${canonicalWeekTarget.aptitudeTopic}`,
          estimatedMin: Math.min(180, Math.max(30, aptNeed * 2)),
          targetUnits: aptNeed,
          priority: 'medium',
          allocationOrigin: 'canonical_weekly',
          preferredDayOfWeek: [2, 4, 6],
          disallowedDuringExams: true,
          dependsOnRefs: [],
          rationaleBase: 'Tue/Thu/Sat Aptitude routine slot'
        });
      }
    }

    // 7. Applications
    const appTargetNum = /^\d+$/.test(canonicalWeekTarget.applyTarget)
      ? Number(canonicalWeekTarget.applyTarget)
      : 0;
    const appNeed = Math.max(0, appTargetNum - alreadyCoveredInFullWeek('app_activity'));
    if (appNeed > 0) {
      const ref = `wk_${canonicalWeekTarget.weekNumber}_apps`;
      if (!coveredRefs.has(ref)) {
        candidates.push({
          sourcePlanRef: ref,
          category: 'app_activity',
          title: `Applications Sprint (${appNeed} roles)`,
          estimatedMin: 45,
          targetUnits: appNeed,
          priority: 'low',
          allocationOrigin: 'canonical_weekly',
          preferredDayOfWeek: [5, 6, 0],
          dependsOnRefs: [],
          rationaleBase: 'Friday/Weekend Applications & outreach routine slot'
        });
      }
    }
  } else if (scheduleDays.length > 0) {
    // Post-Week-17 (May–Aug) generated from monthly targets across all relevant categories
    const monthlyCandidates = buildPostWeek17MonthlyCandidates(
      periodStartDate,
      state,
      canonicalPlan,
      activeLogs,
      hasMayModeDay,
      alreadyCoveredInFullWeek
    );
    for (const mc of monthlyCandidates) {
      if (mc.category === 'dsa_new' && sundayPauseActive) continue;
      if (!coveredRefs.has(mc.sourcePlanRef)) {
        candidates.push(mc);
      }
    }
  }

  // Topological dependency sort + priority ranking (high -> medium -> low)
  const remaining = candidates.slice().sort(
    (a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]
  );
  const refScheduledDate = new Map<string, string>();
  for (const [ref, dt] of completedPrereqDates.entries()) {
    refScheduledDate.set(ref, dt);
  }
  for (const [ref, dt] of scheduledPrereqDates.entries()) {
    refScheduledDate.set(ref, dt);
  }
  const completedInRun = new Set<string>(refScheduledDate.keys());
  const failedRefs = new Set<string>(blockedPrereqRefs);

  const scheduleSingleSlice = (
    c: InternalCandidate,
    units: number,
    minutes: number,
    sliceSuffix: string,
    minDate: string | null
  ): string | null => {
    const eligible = scheduleDays.filter((d) => {
      const info = capacityByDate[d]!;
      if (info.availableMin < minutes) return false;
      if (minDate && d < minDate) return false;
      if (
        c.disallowedDuringExams &&
        (info.mode === 'mst1' || info.mode === 'mst2' || info.mode === 'may_end_sem')
      ) {
        return false;
      }
      return true;
    });

    eligible.sort((a, b) => {
      const aPref = c.preferredDayOfWeek?.includes(getIstDayOfWeek(a)) ? 0 : 1;
      const bPref = c.preferredDayOfWeek?.includes(getIstDayOfWeek(b)) ? 0 : 1;
      if (aPref !== bPref) return aPref - bPref;
      const diffCap = capacityByDate[b]!.availableMin - capacityByDate[a]!.availableMin;
      if (diffCap !== 0) return diffCap;
      return a < b ? -1 : 1;
    });

    const chosenDay = eligible[0];
    if (!chosenDay) return null;

    const cap = capacityByDate[chosenDay]!;
    cap.proposedMin += minutes;
    cap.availableMin =
      cap.baseBudgetMin - cap.lockedUsedMin - cap.retainedUnlockedMin - cap.proposedMin;

    const task: ProposedTaskItem = {
      id: `smart-${chosenDay}-${c.sourcePlanRef}${sliceSuffix}`,
      sourcePlanRef: c.sourcePlanRef,
      category: c.category,
      title: sliceSuffix ? `${c.title} [part: ${units} units]` : c.title,
      estimatedMin: minutes,
      targetUnits: units,
      priority: c.priority,
      locked: false,
      isCustom: false,
      order: proposedByDate[chosenDay]!.length,
      allocationOrigin: c.allocationOrigin,
      ...(c.dependsOnRefs.length ? { dependsOnRefs: c.dependsOnRefs } : {}),
      scheduledPeriodLabel:
        c.allocationOrigin === 'generated_from_monthly'
          ? 'Generated Weekly Allocation (from Monthly Target)'
          : `Week ${weekNum ?? ''}`.trim(),
      rationale: `${c.rationaleBase} on ${chosenDay} (${cap.mode} mode, fits ${minutes}m in open budget)`,
      ...(c.existingMovedTaskId ? { existingMovedTaskId: c.existingMovedTaskId } : {}),
      ...(c.originalDate ? { originalDate: c.originalDate } : {}),
      createdAtMs: 0,
      updatedAtMs: 0
    };

    proposedByDate[chosenDay]!.push(task);
    return chosenDay;
  };

  // Iterative resolution respecting dependencies and priorities
  let progressMade = true;
  const deferred = remaining;

  while (deferred.length > 0 && progressMade) {
    progressMade = false;

    for (let i = 0; i < deferred.length; i++) {
      const c = deferred[i]!;

      // Check failed dependency
      const brokenDep = c.dependsOnRefs.find((dep) => failedRefs.has(dep));
      if (brokenDep) {
        deferred.splice(i, 1);
        failedRefs.add(c.sourcePlanRef);
        for (const alias of c.aliasRefs ?? []) failedRefs.add(alias);
        unplacedRemainder.push({
          sourcePlanRef: c.sourcePlanRef,
          category: c.category,
          title: c.title,
          units: c.targetUnits,
          minutes: c.estimatedMin,
          reason: `Prerequisite "${brokenDep}" could not be scheduled completely`
        });
        progressMade = true;
        break;
      }

      // Check satisfied dependencies
      const allDepsReady = c.dependsOnRefs.every((dep) => completedInRun.has(dep));
      if (!allDepsReady) {
        continue;
      }

      deferred.splice(i, 1);
      progressMade = true;

      let minDate: string | null = null;
      for (const dep of c.dependsOnRefs) {
        const depDate = refScheduledDate.get(dep);
        if (depDate && (!minDate || depDate > minDate)) {
          minDate = depDate;
        }
      }

      // Attempt 1: place complete task inside a single day's available capacity
      const fullDay = scheduleSingleSlice(c, c.targetUnits, c.estimatedMin, '', minDate);
      if (fullDay) {
        completedInRun.add(c.sourcePlanRef);
        refScheduledDate.set(c.sourcePlanRef, fullDay);
        for (const alias of c.aliasRefs ?? []) {
          completedInRun.add(alias);
          refScheduledDate.set(alias, fullDay);
        }
        if (c.existingMovedTaskId) {
          existingUnlockedActions.push({
            taskId: c.existingMovedTaskId,
            originalDate: c.originalDate ?? 'prior-day',
            title: c.title,
            action: 'moved',
            targetDate: fullDay,
            reason: c.rationaleBase
          });
        }
        break;
      }

      // Attempt 2: split multi-unit task strictly into slices that fit day budgets
      if (c.targetUnits > 1 && c.estimatedMin > 0) {
        const minPerUnit = Math.max(1, Math.round(c.estimatedMin / c.targetUnits));
        let unitsLeft = c.targetUnits;
        let minutesLeft = c.estimatedMin;
        let sliceIdx = 1;
        let latestDay: string | null = minDate;

        while (unitsLeft > 0) {
          const validDays = scheduleDays.filter((d) => {
            const info = capacityByDate[d]!;
            if (info.availableMin < minPerUnit) return false;
            if (minDate && d < minDate) return false;
            if (
              c.disallowedDuringExams &&
              (info.mode === 'mst1' || info.mode === 'mst2' || info.mode === 'may_end_sem')
            ) {
              return false;
            }
            return true;
          });
          if (validDays.length === 0) break;

          validDays.sort((a, b) => capacityByDate[b]!.availableMin - capacityByDate[a]!.availableMin);
          const bestDay = validDays[0]!;
          const maxUnitsOnDay = Math.min(
            unitsLeft,
            Math.max(1, Math.floor(capacityByDate[bestDay]!.availableMin / minPerUnit))
          );
          const sliceMin =
            maxUnitsOnDay === unitsLeft ? minutesLeft : Math.min(minutesLeft, maxUnitsOnDay * minPerUnit);

          const placed = scheduleSingleSlice(c, maxUnitsOnDay, sliceMin, `-p${sliceIdx}`, minDate);
          if (!placed) break;

          if (!latestDay || placed > latestDay) latestDay = placed;
          unitsLeft -= maxUnitsOnDay;
          minutesLeft -= sliceMin;
          sliceIdx += 1;
        }

        if (unitsLeft === 0) {
          completedInRun.add(c.sourcePlanRef);
          if (latestDay) refScheduledDate.set(c.sourcePlanRef, latestDay);
          for (const alias of c.aliasRefs ?? []) {
            completedInRun.add(alias);
            if (latestDay) refScheduledDate.set(alias, latestDay);
          }
          if (c.existingMovedTaskId && latestDay) {
            existingUnlockedActions.push({
              taskId: c.existingMovedTaskId,
              originalDate: c.originalDate ?? 'prior-day',
              title: c.title,
              action: 'moved',
              targetDate: latestDay,
              reason: c.rationaleBase
            });
          }
        } else {
          failedRefs.add(c.sourcePlanRef);
          for (const alias of c.aliasRefs ?? []) failedRefs.add(alias);
          unplacedRemainder.push({
            sourcePlanRef: c.sourcePlanRef,
            category: c.category,
            title: c.title,
            units: unitsLeft,
            minutes: minutesLeft,
            reason:
              unitsLeft === c.targetUnits
                ? `Only partial capacity available; ${unitsLeft} units (${minutesLeft}m) exceed remaining week budget`
                : `Partially scheduled (${c.targetUnits - unitsLeft}/${c.targetUnits} units); remaining ${unitsLeft} units (${minutesLeft}m) exceed remaining week budget`
          });
        }
        break;
      }

      // Could not place indivisible task within any day's available capacity
      const maxOpenMin = scheduleDays.reduce(
        (mx, d) => Math.max(mx, capacityByDate[d]?.availableMin ?? 0),
        0
      );
      failedRefs.add(c.sourcePlanRef);
      for (const alias of c.aliasRefs ?? []) failedRefs.add(alias);
      unplacedRemainder.push({
        sourcePlanRef: c.sourcePlanRef,
        category: c.category,
        title: c.title,
        units: c.targetUnits,
        minutes: c.estimatedMin,
        reason: `Requires ${c.estimatedMin}m; max open day capacity is ${maxOpenMin}m`
      });
      break;
    }
  }

  // Remaining items with circular/unsatisfied dependencies (outside candidate set)
  for (const c of deferred) {
    unplacedRemainder.push({
      sourcePlanRef: c.sourcePlanRef,
      category: c.category,
      title: c.title,
      units: c.targetUnits,
      minutes: c.estimatedMin,
      reason: `Unresolved dependency: ${c.dependsOnRefs.join(', ')}`
    });
  }

  const overloadedDays = Object.values(capacityByDate)
    .filter((d) => d.availableMin < 0)
    .map((d) => d.date);

  return {
    weekNumber: weekNum,
    isCanonicalWeeklyTablePeriod,
    periodStartDate,
    startDate: scheduleDays[0] ?? activeStartFloor,
    endDate,
    isCalmRestart,
    missedDaysCount,
    sundayPauseActive,
    sundayPauseExplanation: sundayEval?.explanation ?? null,
    capacityByDate,
    proposedByDate,
    existingUnlockedActions,
    overloadedDays,
    unplacedRemainder,
    warnings
  };
}
