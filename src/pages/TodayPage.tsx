import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  ExternalLink,
  Play,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useTracker } from '../data/repository';
import {
  addDaysIST,
  formatISTDisplay,
  isSundayIST,
  isWeekendIST,
  todayIST,
} from '../engine/dates';
import {
  buildCompactDay,
  buildDaySchedule,
  findWeekForDate,
  isTaskCompleted,
  type ScheduledTask,
} from '../engine/scheduler';
import {
  collectLoggedActivity,
  computeProblemStatusOverview,
  computeStudyStreak,
  extractSlug,
  indexCurriculumBySlug,
  summarizeProblemSessions,
} from '../engine/dsa';
import {
  compute14DayForecast,
  computeMilestoneProgress,
  computeRunningStatus,
  evaluatePlanRules,
} from '../engine/analytics';
import { computeWeeklySummary, detectGapDays } from '../engine/weekly';
import { lastBackupDaysAgo, shouldShowSundayBackupReminder } from '../data/backup';
import type { LogSheetKind, LogSheetPrefill } from '../components/LogSheet';
import { SplitWeekSheet } from '../components/SplitWeekSheet';
import { Button } from '../ui/Button';
import { Input, Select, Textarea } from '../ui/Input';
import { EmptyState } from '../ui/EmptyState';
import { useToast } from '../ui/Toast';

interface TodayPageProps {
  onOpenLogSheet: (prefill?: LogSheetPrefill) => void;
}

const AREA_TO_LOG_KIND: Record<ScheduledTask['area'], LogSheetKind> = {
  dsa_new: 'dsa',
  dsa_resolve: 'dsa',
  development: 'development',
  recording: 'recording',
  core_cs: 'core_cs',
  aptitude: 'aptitude',
  sql: 'sql',
  applications: 'study',
  contest: 'mock',
  system_design: 'study',
  setup: 'study',
};

export function TodayPage({ onOpenLogSheet }: TodayPageProps) {
  const {
    db,
    effectivePlan,
    saveLog,
    exportFullBackupJson,
    startTimer,
    addPlanChange,
    upsertLog,
  } = useTracker();
  const { showToast } = useToast();

  const [selectedDate, setSelectedDate] = useState<string>(() => todayIST());
  const [compactMode, setCompactMode] = useState(false);
  const [editListMode, setEditListMode] = useState(false);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [showAllWeeklyAreas, setShowAllWeeklyAreas] = useState(false);
  const [splitOpen, setSplitOpen] = useState(false);
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);
  const [skipTaskId, setSkipTaskId] = useState<string | null>(null);
  const [skipReason, setSkipReason] = useState('');
  const [showBacklog, setShowBacklog] = useState(false);
  const [revealedMistakes, setRevealedMistakes] = useState<Record<string, boolean>>({});

  // Custom todo & weekly pick state
  const [newTodoTitle, setNewTodoTitle] = useState('');
  const [newTodoMins, setNewTodoMins] = useState('30');
  const [newTodoIsPersonal, setNewTodoIsPersonal] = useState(true);
  const [weekPickKey, setWeekPickKey] = useState('');

  // Sunday review state
  const [workedWell, setWorkedWell] = useState('');

  // Available minutes draft (commits on blur/Enter, not per keystroke)
  const dayBudgetFromDb =
    db.daily[selectedDate]?.availableMinutes ??
    (isWeekendIST(selectedDate) ? 360 : 220);
  const [budgetText, setBudgetText] = useState(() => String(dayBudgetFromDb));
  useEffect(() => {
    setBudgetText(String(dayBudgetFromDb));
  }, [dayBudgetFromDb, selectedDate]);
  const [slowedDown, setSlowedDown] = useState('');
  const [nextFocus, setNextFocus] = useState('');

  const savedSundayReview = useMemo(() => {
    const reviews = Object.values(db.logs.reviews || {});
    return reviews.find((r) => r.date === selectedDate) || null;
  }, [db.logs.reviews, selectedDate]);

  useEffect(() => {
    setWorkedWell(savedSundayReview?.workedWell || '');
    setSlowedDown(savedSundayReview?.slowedDown || '');
    setNextFocus(savedSundayReview?.nextWeekFocus || '');
  }, [savedSundayReview, selectedDate]);

  const semantics = db.settings.statusSemantics;
  const curriculumBySlug = useMemo(
    () => indexCurriculumBySlug(db.curriculum),
    [db.curriculum]
  );
  const statusOverview = useMemo(
    () =>
      computeProblemStatusOverview(
        db.curriculum,
        db.sessions,
        semantics,
        db.settings.statuses,
        selectedDate
      ),
    [db.curriculum, db.sessions, semantics, db.settings.statuses, selectedDate]
  );

  const milestone = useMemo(() => {
    if (!effectivePlan) return null;
    return computeMilestoneProgress(
      selectedDate,
      effectivePlan,
      db.plan.base,
      db.sessions,
      semantics,
      dayBudgetFromDb
    );
  }, [selectedDate, effectivePlan, db.plan.base, db.sessions, semantics, dayBudgetFromDb]);

  const schedule = useMemo(() => {
    if (!effectivePlan) return null;
    return buildDaySchedule(selectedDate, effectivePlan, db.sessions, db.daily, semantics, {
      dailyNewTarget: milestone?.dailyTaskTarget,
    });
  }, [selectedDate, effectivePlan, db.sessions, db.daily, semantics, milestone?.dailyTaskTarget]);

  const running = useMemo(() => {
    if (!effectivePlan) return null;
    return computeRunningStatus(selectedDate, effectivePlan, db.sessions, semantics);
  }, [selectedDate, effectivePlan, db.sessions, semantics]);

  const weeklySummary = useMemo(() => {
    if (!effectivePlan) return null;
    return computeWeeklySummary(
      selectedDate,
      effectivePlan,
      db.sessions,
      db.daily,
      db.logs,
      semantics
    );
  }, [selectedDate, effectivePlan, db.sessions, db.daily, db.logs, semantics]);

  const rules = useMemo(() => {
    if (!effectivePlan) return [];
    return evaluatePlanRules(
      selectedDate,
      effectivePlan,
      db.sessions,
      db.daily,
      db.logs,
      semantics
    );
  }, [selectedDate, effectivePlan, db.sessions, db.daily, db.logs, semantics]);

  const streak = useMemo(
    () => computeStudyStreak(db.sessions, selectedDate, db.logs, db.daily),
    [db.sessions, selectedDate, db.logs, db.daily]
  );

  const forecast = useMemo(
    () =>
      effectivePlan
        ? compute14DayForecast(selectedDate, effectivePlan, db.sessions, semantics)
        : null,
    [selectedDate, effectivePlan, db.sessions, semantics]
  );

  const gapDays = useMemo(
    () => detectGapDays(selectedDate, db.sessions, db.daily, db.logs),
    [selectedDate, db.sessions, db.daily, db.logs]
  );

  const loggedMinutesToday = useMemo(
    () =>
      collectLoggedActivity(db.sessions, db.logs, db.daily, selectedDate)
        .minutesByDate[selectedDate] || 0,
    [db.sessions, db.logs, db.daily, selectedDate]
  );

  const weeklyAreasDisplayed = useMemo(() => {
    if (!weeklySummary) return [];
    if (showAllWeeklyAreas) return weeklySummary.areas;
    return [...weeklySummary.areas]
      .sort((a, b) => {
        const ra = a.target <= 0 ? -1 : a.remaining <= 0 ? 0 : a.remaining / a.target;
        const rb = b.target <= 0 ? -1 : b.remaining <= 0 ? 0 : b.remaining / b.target;
        return rb - ra || b.remaining - a.remaining || b.target - a.target;
      })
      .slice(0, 3);
  }, [weeklySummary, showAllWeeklyAreas]);

  if (!effectivePlan || !schedule || !running || !milestone) {
    return (
      <div className="max-w-[760px] mx-auto space-y-6">
        <header className="flex items-center justify-between">
          <h1 className="text-[24px] font-semibold tracking-tight">Today</h1>
        </header>
        <EmptyState
          title="Import your plan to begin"
          description="Open Settings (profile icon) and upload plan-seed.json."
          action={
            <Link to="/settings">
              <Button variant="primary">Open Settings</Button>
            </Link>
          }
        />
      </div>
    );
  }

  const dayLog = db.daily[selectedDate];
  const visibleTasks = compactMode ? buildCompactDay(schedule, 45) : schedule.tasks;
  const doneCount = visibleTasks.filter((t) => isTaskCompleted(t, dayLog)).length;
  const progressPct =
    visibleTasks.length === 0 ? 0 : Math.round((doneCount / visibleTasks.length) * 100);

  const defaultAvailMins = isWeekendIST(selectedDate) ? 360 : 220;
  const availableMinutes = dayLog?.availableMinutes ?? defaultAvailMins;
  const plannedMinutes = visibleTasks
    .filter((t) => !isTaskCompleted(t, dayLog) && dayLog?.tasks?.[t.id]?.status !== 'skipped')
    .reduce((sum, t) => sum + t.estimateMinutes, 0);
  const isOverbooked = plannedMinutes > availableMinutes;

  const handleStartTaskTimer = async (task: ScheduledTask) => {
    try {
      const firstProb = task.problems?.[0];
      const slug = firstProb ? extractSlug(firstProb.slug || firstProb.url) : undefined;
      const matched = slug ? curriculumBySlug.get(slug) : undefined;
      await startTimer({
        type: task.area === 'dsa_new' || task.area === 'dsa_resolve' ? 'problem' : 'study',
        topicId: matched?.topicId || 'general',
        subtopicId: matched?.subtopicId || 'general',
        problemId: matched?.problemId || null,
        topicName: matched?.topicName || task.area,
        subtopicName: matched?.subtopicName || '',
        problemName: matched?.problem.name || firstProb?.slug || null,
        label: task.title,
        link: matched?.problem.link || firstProb?.url,
        taskId: task.id,
        date: selectedDate,
        estimateMinutes: task.estimateMinutes,
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'A timer is already running', {
        tone: 'error',
      });
    }
  };

  const handleDoneClick = async (task: ScheduledTask) => {
    if (task.area === 'setup' || task.isCustom) {
      try {
        const undo = await saveLog({
          kind: 'task_status',
          date: selectedDate,
          taskId: task.id,
          status: 'done',
          minutes: task.estimateMinutes,
        });
        showToast('Completed', { tone: 'success', undo });
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to save', {
          tone: 'error',
        });
      }
      return;
    }

    const firstProb = task.problems?.[0];
    const slug = firstProb ? extractSlug(firstProb.slug || firstProb.url) : undefined;
    const matched = slug ? curriculumBySlug.get(slug) : undefined;

    onOpenLogSheet({
      kind: AREA_TO_LOG_KIND[task.area],
      date: selectedDate,
      taskId: task.id,
      problemId: matched?.problemId || null,
      slug,
      problemName: matched?.problem.name || firstProb?.slug,
      url: matched?.problem.link || firstProb?.url,
      title:
        task.area === 'dsa_new' || task.area === 'dsa_resolve'
          ? undefined
          : task.detail || task.title,
      durationMinutes: task.estimateMinutes,
    });
  };

  const handleSkipSubmit = async (task: ScheduledTask) => {
    try {
      const undo = await saveLog({
        kind: 'task_status',
        date: selectedDate,
        taskId: task.id,
        status: 'skipped',
        reason: skipReason.trim() || 'Skipped',
      });
      setSkipTaskId(null);
      setSkipReason('');
      showToast('Task skipped', { undo });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to skip', {
        tone: 'error',
      });
    }
  };

  const handleUndoTask = async (task: ScheduledTask) => {
    try {
      await saveLog({
        kind: 'task_status',
        date: selectedDate,
        taskId: task.id,
        status: 'pending',
      });
      showToast('Restored to pending');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to undo', {
        tone: 'error',
      });
    }
  };

  const handleMoveTask = async (idx: number, dir: -1 | 1) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= visibleTasks.length) return;
    const order = visibleTasks.map((t) => t.id);
    const [moved] = order.splice(idx, 1);
    order.splice(nextIdx, 0, moved!);
    try {
      await saveLog({
        kind: 'reorder_tasks',
        date: selectedDate,
        taskOrder: order,
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to reorder', {
        tone: 'error',
      });
    }
  };

  const handleRemoveTask = async (taskId: string) => {
    try {
      await saveLog({
        kind: 'remove_task',
        date: selectedDate,
        taskId,
      });
      showToast('Removed from today (plan target unchanged)');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to remove', {
        tone: 'error',
      });
    }
  };

  const handleAddTodo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTodoTitle.trim()) return;
    try {
      await saveLog({
        kind: 'add_todo',
        date: selectedDate,
        todo: {
          id: `todo_${Date.now().toString(36)}`,
          title: newTodoTitle.trim(),
          estimateMinutes: Math.max(5, Number(newTodoMins) || 30),
          area: newTodoIsPersonal ? 'setup' : 'dsa_new',
          isCustom: newTodoIsPersonal,
        },
      });
      setNewTodoTitle('');
      showToast('Added to today', { tone: 'success' });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to add todo', {
        tone: 'error',
      });
    }
  };

  const handlePickFromWeek = async (areaKey: string) => {
    const area = weeklySummary?.areas.find((a) => a.key === areaKey);
    if (!area) return;
    const areaMap: Record<string, { area: ScheduledTask['area']; mins: number }> = {
      new_problems: { area: 'dsa_new', mins: 40 },
      resolves: { area: 'dsa_resolve', mins: 20 },
      lectures_dev: { area: 'development', mins: 60 },
      core_cs: { area: 'core_cs', mins: 30 },
      sql: { area: 'sql', mins: 20 },
      aptitude: { area: 'aptitude', mins: 30 },
      recordings: { area: 'recording', mins: 10 },
      applications: { area: 'applications', mins: 30 },
    };
    const cfg = areaMap[areaKey] || { area: 'setup', mins: 30 };
    try {
      await saveLog({
        kind: 'add_todo',
        date: selectedDate,
        todo: {
          id: `pick_${areaKey}_${Date.now().toString(36)}`,
          title: `${area.label} (from Week ${weeklySummary?.week.week})`,
          estimateMinutes: cfg.mins,
          area: cfg.area,
          isCustom: false,
        },
      });
      setWeekPickKey('');
      showToast(`Added ${area.label} to today`, { tone: 'success' });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to add', {
        tone: 'error',
      });
    }
  };

  const handleApplyRestartDay = async () => {
    const removeIds = visibleTasks.map((t) => t.id);
    try {
      await saveLog({
        kind: 'apply_restart_day',
        date: selectedDate,
        removeTaskIds: removeIds,
        todos: [
          {
            id: `restart_resolve_${selectedDate}`,
            title: 'Restart: 1 easy re-solve',
            estimateMinutes: 20,
            area: 'dsa_resolve',
            isCustom: false,
          },
          {
            id: `restart_new_${selectedDate}`,
            title: 'Restart: 1 new problem',
            estimateMinutes: 30,
            area: 'dsa_new',
            isCustom: false,
          },
        ],
      });
      showToast('Light restart list ready', { tone: 'success' });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to apply restart', {
        tone: 'error',
      });
    }
  };

  const handleApproveRule = async () => {
    const rule = rules[0];
    if (!rule?.proposedChange) return;
    const ch = rule.proposedChange;
    try {
      await addPlanChange(ch);
      showToast('Plan updated from suggestion', {
        tone: 'success',
        onUndo: () =>
          addPlanChange({
            date: selectedDate,
            field: ch.field,
            oldValue: ch.newValue,
            newValue: ch.oldValue,
            reason: `Undo: ${ch.reason}`,
          }),
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update plan', {
        tone: 'error',
      });
    }
  };

  const handleShiftMilestoneDate = async () => {
    if (!milestone.realisticDate || milestone.realisticDate === milestone.milestoneDate) return;
    const field = `monthlyTargets.${milestone.milestoneIndex}.End of`;
    const prevVal = effectivePlan.monthlyTargets?.[milestone.milestoneIndex]?.['End of'] || '';
    const nextVal = milestone.realisticDate;
    try {
      await addPlanChange({
        date: selectedDate,
        field,
        oldValue: prevVal,
        newValue: nextVal,
        reason: `Adjusted target date for ${availableMinutes}m/day capacity (original: ${milestone.originalMilestoneDate})`,
      });
      showToast('Milestone target date updated', {
        tone: 'success',
        onUndo: () =>
          addPlanChange({
            date: selectedDate,
            field,
            oldValue: nextVal,
            newValue: prevVal,
            reason: 'Undo milestone target date adjustment',
          }),
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update milestone date', {
        tone: 'error',
      });
    }
  };

  const isSunday = isSundayIST(selectedDate);
  const currentWeek = findWeekForDate(selectedDate, effectivePlan.weeks);
  const weekStats = (() => {
    if (!isSunday || !currentWeek) return null;
    let planned = 0;
    let done = 0;
    let cur = currentWeek.start;
    while (cur <= currentWeek.end) {
      const s = buildDaySchedule(cur, effectivePlan, db.sessions, db.daily, semantics, {
        includeBacklog: false,
      });
      planned += s.tasks.length;
      for (const t of s.tasks) {
        if (isTaskCompleted(t, db.daily[cur])) done++;
      }
      cur = addDaysIST(cur, 1);
    }
    const sums = summarizeProblemSessions(db.sessions, semantics);
    let solvedInWeek = 0;
    for (const s of sums.values()) {
      if (
        s.firstSolvedDate &&
        s.firstSolvedDate >= currentWeek.start &&
        s.firstSolvedDate <= currentWeek.end
      ) {
        solvedInWeek++;
      }
    }
    return { planned, done, solvedInWeek };
  })();

  const handleSaveSundayReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentWeek) return;
    try {
      const id = `rev_${currentWeek.week}_${selectedDate}`;
      await upsertLog('reviews', id, {
        id,
        weekNumber: currentWeek.week,
        date: selectedDate,
        workedWell: workedWell.trim(),
        slowedDown: slowedDown.trim(),
        nextWeekFocus: nextFocus.trim(),
        acceptedSuggestions: savedSundayReview?.acceptedSuggestions || [],
        createdAt: savedSundayReview?.createdAt || Date.now(),
      });
      showToast('Sunday review saved', { tone: 'success' });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save review', {
        tone: 'error',
      });
    }
  };

  const hasAppliedRestart = Boolean(
    dayLog?.customTodos?.some((t) => t.id.startsWith('restart_'))
  );
  const showGapSuggestion = gapDays >= 3 && doneCount === 0 && !hasAppliedRestart;
  const topRule = showGapSuggestion ? null : (rules[0] ?? null);
  const allDoneToday = visibleTasks.length > 0 && doneCount === visibleTasks.length;
  const milestonePct = Math.min(
    100,
    Math.round((milestone.actualSolved / Math.max(1, milestone.targetProblems)) * 100)
  );
  const severityBadgeClass =
    milestone.severity === 'red'
      ? 'text-[var(--status-red)] bg-[var(--status-red-bg)]'
      : milestone.severity === 'amber'
        ? 'text-[var(--status-amber)] bg-[var(--status-amber-bg)]'
        : 'text-[var(--status-green)] bg-[var(--status-green-bg)]';
  const severityBarClass =
    milestone.severity === 'red'
      ? 'bg-[var(--status-red)]'
      : milestone.severity === 'amber'
        ? 'bg-[var(--status-amber)]'
        : 'bg-[var(--status-green)]';

  return (
    <div className="max-w-[760px] mx-auto space-y-4">
      {/* 1. Date and one status sentence + Adjust today menu + Log */}
      <header className="space-y-1.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-[20px] sm:text-[24px] font-semibold tracking-tight leading-tight">
                {schedule.mode === 'pre_start'
                  ? `${schedule.countdownDays} days to start`
                  : formatISTDisplay(selectedDate)}
              </h1>
              <span
                data-testid="pace-badge"
                data-severity={milestone.severity}
                className={`text-[12px] font-medium px-2 py-0.5 rounded-[var(--radius)] tabular ${severityBadgeClass}`}
              >
                {running.label}
              </span>
            </div>
            <p className="text-[14px] font-medium text-[var(--text)] mt-0.5">
              {milestone.statusSentence}
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <Button
              size="sm"
              onClick={() => setAdjustOpen((v) => !v)}
              aria-expanded={adjustOpen}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Adjust today</span>
            </Button>
            <Button variant="primary" size="sm" onClick={() => onOpenLogSheet({ date: selectedDate })}>
              <Plus className="w-3.5 h-3.5" /> Log
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-[12px] text-[var(--text-muted)]">
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            aria-label="Select date"
            className="bg-transparent border-b border-[var(--border)] text-[12px] tabular focus:outline-none focus:border-[var(--accent)]"
          />
          {schedule.activeEvent && <span>· {schedule.activeEvent.name}</span>}
          {schedule.week && <span>· Week {schedule.week.week}</span>}
          {compactMode && <span className="text-[var(--accent)] font-medium">· 45m focus</span>}
          {editListMode && <span className="text-[var(--accent)] font-medium">· Editing list</span>}
        </div>

        {adjustOpen && (
          <div className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius)] p-3 flex flex-wrap items-center gap-3 text-[13px]">
            <button
              type="button"
              onClick={() => setCompactMode((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[var(--radius)] border border-[var(--border)] hover:bg-[var(--surface-subtle)] ${
                compactMode ? 'text-[var(--accent)] border-[var(--accent)] font-medium' : ''
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>{compactMode ? '45m mode' : '45m'}</span>
            </button>

            <label className="inline-flex items-center gap-1.5 text-[var(--text-muted)]">
              <span>Available</span>
              <input
                type="number"
                min={0}
                max={960}
                step={15}
                aria-label="Available minutes today"
                value={budgetText}
                onChange={(e) => setBudgetText(e.target.value)}
                onBlur={() => {
                  const parsed =
                    budgetText.trim() === '' ? availableMinutes : Number(budgetText);
                  const nextVal = Number.isFinite(parsed)
                    ? Math.max(0, Math.min(960, Math.round(parsed)))
                    : availableMinutes;
                  setBudgetText(String(nextVal));
                  if (nextVal !== availableMinutes) {
                    void saveLog({
                      kind: 'set_day_budget',
                      date: selectedDate,
                      availableMinutes: nextVal,
                    });
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.currentTarget.blur();
                  }
                }}
                className="w-14 bg-transparent border-b border-[var(--border)] text-right text-[var(--text)] tabular focus:outline-none focus:border-[var(--accent)]"
              />
              <span>m</span>
            </label>

            <button
              type="button"
              onClick={() => setEditListMode((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[var(--radius)] border border-[var(--border)] hover:bg-[var(--surface-subtle)] ${
                editListMode ? 'text-[var(--accent)] border-[var(--accent)] font-medium' : ''
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>{editListMode ? 'Done editing' : 'Edit list'}</span>
            </button>
          </div>
        )}
      </header>

      {/* 2. Milestone Bar */}
      <section
        aria-label="Milestone progress"
        className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius)] px-3.5 py-2.5 space-y-1.5"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2 text-[13px] tabular">
          <span className="font-medium text-[var(--text)]">{milestone.summaryLine}</span>
          <span className="text-[var(--text-muted)]">{milestonePct}%</span>
        </div>
        <div className="h-1.5 w-full bg-[var(--surface-subtle)] rounded-full overflow-hidden">
          <div
            className={`h-full transition-all duration-200 ${severityBarClass}`}
            style={{ width: `${milestonePct}%` }}
          />
        </div>
        {milestone.isUnrealistic && milestone.realisticDate && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[var(--text-muted)] pt-0.5">
            <span>
              Original target: <strong className="text-[var(--text)]">{formatISTDisplay(milestone.originalMilestoneDate)}</strong>. Need{' '}
              {milestone.dailyNeed}/day (~{milestone.dailyNeed * 30}m) vs {availableMinutes}m available. At{' '}
              {milestone.sustainableDailyCap}/day, realistic date:{' '}
              <strong className="text-[var(--text)]">{formatISTDisplay(milestone.realisticDate)}</strong>.
            </span>
            {milestone.realisticDate !== milestone.milestoneDate && (
              <Button size="sm" onClick={() => void handleShiftMilestoneDate()}>
                Use {formatISTDisplay(milestone.realisticDate)}
              </Button>
            )}
          </div>
        )}
      </section>

      {/* 3. Today's Tasks with Day Progress */}
      <section aria-label="Today's tasks section" className="space-y-2">
        <div className="flex items-center justify-between gap-2 text-[12px] text-[var(--text-muted)] tabular">
          <span>
            {doneCount} of {visibleTasks.length} completed · {plannedMinutes}m left
          </span>
          <span>{progressPct}%</span>
        </div>
        <div className="h-1 w-full bg-[var(--surface-subtle)] rounded-full overflow-hidden">
          <div
            className="h-full bg-[var(--accent)] transition-all duration-200"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {allDoneToday && (
          <div
            data-testid="all-done-card"
            className="border border-[var(--status-green)] bg-[var(--status-green-bg)] rounded-[var(--radius)] px-4 py-3 space-y-1"
          >
            <div className="text-[14px] font-semibold text-[var(--status-green)]">
              All done for today
            </div>
            <div className="text-[13px] text-[var(--text)]">
              Finished {visibleTasks.map((t) => t.title.replace(/\s*\(\d+\s+of\s+\d+\)$/, '')).join(', ')}
              {loggedMinutesToday > 0 ? ` · ${loggedMinutesToday}m logged` : ''}.
            </div>
            <div className="text-[12px] text-[var(--text-muted)] tabular">
              {milestone.summaryLine} ({milestonePct}% of {milestone.monthLabel} goal)
            </div>
          </div>
        )}

        <div
          aria-label="Daily tasks"
          className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius)] divide-y divide-[var(--border)]"
        >
        {visibleTasks.length === 0 ? (
          <div className="p-6 text-center text-[13px] text-[var(--text-muted)]">
            No tasks on today&apos;s list. Add one below or pick from this week.
          </div>
        ) : (
          visibleTasks.map((task, idx) => {
            const entry = dayLog?.tasks?.[task.id];
            const isDone = isTaskCompleted(task, dayLog);
            const isSkipped = entry?.status === 'skipped';
            const isExpanded = expandedTaskId === task.id;
            const isDsaTask = task.area === 'dsa_new' || task.area === 'dsa_resolve';

            return (
              <div key={task.id} className="px-4 py-3 space-y-2">
                <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 sm:gap-3">
                  <button
                    type="button"
                    onClick={() => setExpandedTaskId(isExpanded ? null : task.id)}
                    className="flex items-center gap-2.5 text-left min-w-0 flex-1"
                  >
                    {isExpanded ? (
                      <ChevronDown className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                    ) : (
                      <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                    )}
                    <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 min-w-0">
                      <span
                        className={`text-[15px] font-medium leading-snug ${
                          isDone || isSkipped ? 'line-through text-[var(--text-muted)]' : ''
                        }`}
                      >
                        {task.title}
                      </span>
                      <span className="text-[13px] text-[var(--text-muted)] tabular shrink-0">
                        {task.estimateMinutes}m
                      </span>
                      {task.isCustom && (
                        <span className="text-[13px] text-[var(--text-muted)] shrink-0">
                          · Personal
                        </span>
                      )}
                      {isSkipped && (
                        <span className="text-[13px] text-[var(--text-muted)] truncate">
                          ({entry?.reason})
                        </span>
                      )}
                    </span>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {editListMode ? (
                      <>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={idx === 0}
                          onClick={() => void handleMoveTask(idx, -1)}
                          aria-label={`Move ${task.title} up`}
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={idx === visibleTasks.length - 1}
                          onClick={() => void handleMoveTask(idx, 1)}
                          aria-label={`Move ${task.title} down`}
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => void handleRemoveTask(task.id)}
                          aria-label={`Remove ${task.title}`}
                        >
                          <X className="w-3.5 h-3.5" />
                        </Button>
                      </>
                    ) : isSkipped || ((!isDsaTask || (!task.derivedDone && entry?.status === 'done')) && isDone) ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => void handleUndoTask(task)}
                      >
                        <RotateCcw className="w-3.5 h-3.5" /> Undo
                      </Button>
                    ) : isDsaTask && isDone ? (
                      <span className="text-[13px] font-medium text-[var(--status-green)] inline-flex items-center gap-1 px-2">
                        <Check className="w-3.5 h-3.5" /> Done
                      </span>
                    ) : (
                      <>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => void handleStartTaskTimer(task)}
                          title="Start timer"
                          aria-label={`Start timer for ${task.title}`}
                        >
                          <Play className="w-3.5 h-3.5" />
                        </Button>
                        <Button size="sm" onClick={() => void handleDoneClick(task)}>
                          Done
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            setSkipTaskId(skipTaskId === task.id ? null : task.id)
                          }
                        >
                          Skip
                        </Button>
                      </>
                    )}
                  </div>
                </div>

                {skipTaskId === task.id && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleSkipSubmit(task);
                    }}
                    className="pl-6 flex flex-wrap items-center gap-2"
                  >
                    <div className="flex-1 min-w-[200px]">
                      <Input
                        autoFocus
                        placeholder="Reason for skipping..."
                        value={skipReason}
                        onChange={(e) => setSkipReason(e.target.value)}
                      />
                    </div>
                    <Button type="submit" size="sm" variant="primary">
                      Confirm
                    </Button>
                  </form>
                )}

                {isExpanded && (
                  <div className="pl-6 pt-1 space-y-2 text-[13px] text-[var(--text-muted)]">
                    {task.detail && <p>{task.detail}</p>}
                    {task.problems && task.problems.length > 0 && (
                      <div className="border border-[var(--border)] rounded-[var(--radius)] divide-y divide-[var(--border)] bg-[var(--bg)]">
                        {task.problems.map((prob) => {
                          const slug = extractSlug(prob.slug || prob.url);
                          const indexed = curriculumBySlug.get(slug);
                          const unified = indexed
                            ? statusOverview.byProblemId.get(indexed.problemId)
                            : undefined;
                          const status =
                            unified?.effectiveStatus ||
                            indexed?.problem.latestStatus ||
                            db.settings.statuses[0] ||
                            'Not Touched';
                          const mistakeSession = indexed
                            ? Object.values(db.sessions).find(
                                (s) =>
                                  !s.deletedAt &&
                                  s.problemId === indexed.problemId &&
                                  s.mistakeNote
                              )
                            : undefined;

                          return (
                            <div
                              key={slug}
                              className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[var(--text)]"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <a
                                  href={prob.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="font-medium text-[var(--accent)] hover:underline inline-flex items-center gap-1 truncate"
                                >
                                  <span>{indexed?.problem.name || prob.slug}</span>
                                  <ExternalLink className="w-3 h-3 shrink-0" />
                                </a>
                                <span className="text-[13px] text-[var(--text-muted)]">
                                  {status}
                                </span>
                              </div>

                              <div className="flex items-center gap-1.5">
                                {mistakeSession?.mistakeNote && (
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={() =>
                                      setRevealedMistakes((prev) => ({
                                        ...prev,
                                        [slug]: !prev[slug],
                                      }))
                                    }
                                  >
                                    {revealedMistakes[slug]
                                      ? mistakeSession.mistakeNote
                                      : 'Mistake note'}
                                  </Button>
                                )}
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() =>
                                    void startTimer({
                                      type: 'problem',
                                      topicId: indexed?.topicId || 'placement_plan',
                                      subtopicId:
                                        indexed?.subtopicId || 'placement_plan_extra',
                                      problemId: indexed?.problemId || null,
                                      topicName: indexed?.topicName || 'Placement Plan',
                                      subtopicName:
                                        indexed?.subtopicName || 'Plan Additions',
                                      problemName: indexed?.problem.name || prob.slug,
                                      link: prob.url,
                                      taskId: task.id,
                                      date: selectedDate,
                                      estimateMinutes: 25,
                                    }).catch((err) =>
                                      showToast(
                                        err instanceof Error
                                          ? err.message
                                          : 'Timer already running',
                                        { tone: 'error' }
                                      )
                                    )
                                  }
                                  title="Start timer"
                                >
                                  <Play className="w-3.5 h-3.5" />
                                </Button>
                                <Button
                                  size="sm"
                                  onClick={() =>
                                    onOpenLogSheet({
                                      kind: 'dsa',
                                      date: selectedDate,
                                      taskId: task.id,
                                      problemId: indexed?.problemId || null,
                                      slug,
                                      problemName: indexed?.problem.name || prob.slug,
                                      url: prob.url,
                                    })
                                  }
                                >
                                  Log
                                </Button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
        </div>

        {isOverbooked && (
          <div className="text-[12px] text-[var(--status-amber)] flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>
              Today has <strong>{plannedMinutes}m</strong> left, which exceeds your{' '}
              <strong>{availableMinutes}m</strong> available. Open Adjust today for 45m mode.
            </span>
          </div>
        )}
      </section>

      {/* 4. At most ONE Suggestion (Gap -> Re-solve trouble -> Target change) */}
      {showGapSuggestion ? (
        <div
          data-testid="today-suggestion"
          className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius)] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-[13px]"
        >
          <div className="min-w-0 flex-1">
            <span className="font-medium">Welcome back. Start with these two.</span>{' '}
            <span className="text-[var(--text-muted)]">
              After {gapDays} days off, begin with 1 easy re-solve and 1 new problem.
            </span>
          </div>
          <Button size="sm" onClick={() => void handleApplyRestartDay()}>
            Use light restart
          </Button>
        </div>
      ) : (
        topRule && (
          <div
            data-testid="today-suggestion"
            className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius)] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-[13px]"
          >
            <div className="min-w-0 flex-1 space-y-0.5">
              <div>
                <span className="font-medium">{topRule.title}:</span>{' '}
                <span className="text-[var(--text-muted)]">{topRule.explanation}</span>
              </div>
              {topRule.beforeSummary && topRule.afterSummary && (
                <div className="text-[12px] text-[var(--text-muted)] tabular">
                  Before: {topRule.beforeSummary} → After: {topRule.afterSummary}
                </div>
              )}
            </div>
            {topRule.proposedChange && (
              <Button size="sm" onClick={() => void handleApproveRule()}>
                {topRule.actionLabel}
              </Button>
            )}
          </div>
        )
      )}

      {/* Hand-build Today Controls (shown when Edit list is active via Adjust today) */}
      {editListMode && (
        <section className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius)] p-4 space-y-3">
          <div className="text-[13px] font-medium">Build today&apos;s list</div>
          <form onSubmit={(e) => void handleAddTodo(e)} className="flex flex-wrap gap-2">
            <div className="flex-1 min-w-[180px]">
              <Input
                placeholder="Add your own todo..."
                value={newTodoTitle}
                onChange={(e) => setNewTodoTitle(e.target.value)}
              />
            </div>
            <div className="w-20">
              <Input
                type="number"
                min={5}
                value={newTodoMins}
                onChange={(e) => setNewTodoMins(e.target.value)}
                aria-label="Todo minutes"
              />
            </div>
            <label className="inline-flex items-center gap-1.5 text-[13px] px-2">
              <input
                type="checkbox"
                checked={newTodoIsPersonal}
                onChange={(e) => setNewTodoIsPersonal(e.target.checked)}
              />
              <span>Personal (outside plan)</span>
            </label>
            <Button type="submit" size="sm" variant="primary">
              Add todo
            </Button>
          </form>

          {weeklySummary && (
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border)]">
              <div className="flex-1 min-w-[180px]">
                <Select
                  value={weekPickKey}
                  onChange={(e) => setWeekPickKey(e.target.value)}
                >
                  <option value="">Pick an item from Week {weeklySummary.week.week}…</option>
                  {weeklySummary.areas.map((a) => (
                    <option key={a.key} value={a.key}>
                      {a.label} ({a.remaining} remaining)
                    </option>
                  ))}
                </Select>
              </div>
              <Button
                size="sm"
                disabled={!weekPickKey}
                onClick={() => void handlePickFromWeek(weekPickKey)}
              >
                Add to today
              </Button>
            </div>
          )}
        </section>
      )}

      {/* 5. "This week" Dashboard (top 3 areas behind + Show all toggle) */}
      {weeklySummary && (
        <section
          aria-label="This week"
          className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius)] p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[18px] font-semibold">
                This week (Week {weeklySummary.week.week})
              </h2>
              <p className="text-[13px] text-[var(--text-muted)] tabular">
                {weeklySummary.week.start} – {weeklySummary.week.end} ·{' '}
                {weeklySummary.daysLeftInWeek} day(s) left
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setShowAllWeeklyAreas((v) => !v)}
              >
                {showAllWeeklyAreas ? 'Show top 3' : 'Show all'}
              </Button>
              <Button size="sm" onClick={() => setSplitOpen(true)}>
                Split my week
              </Button>
            </div>
          </div>

          <div className="divide-y divide-[var(--border)] text-[13px]">
            {weeklyAreasDisplayed.map((area) => {
              const pct =
                area.target === 0
                  ? 100
                  : Math.min(100, Math.round((area.done / area.target) * 100));
              return (
                <div
                  key={area.key}
                  data-testid="weekly-area-row"
                  className="py-2 grid grid-cols-[120px_1fr_auto] items-center gap-3"
                >
                  <span className="font-medium truncate">{area.label}</span>
                  <div className="h-1.5 bg-[var(--surface-subtle)] rounded-full overflow-hidden">
                    <div
                      className={`h-full ${
                        area.done >= area.target
                          ? 'bg-[var(--status-green)]'
                          : 'bg-[var(--accent)]'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="text-[var(--text-muted)] tabular text-right whitespace-nowrap">
                    <strong className="text-[var(--text)]">{area.done}</strong> / {area.target}{' '}
                    {area.unit}
                    {area.remaining > 0 && ` · ${area.dailyPaceNeeded}/day`}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 6. One line: streak and backlog count (+ Next milestone) */}
      <footer className="border-t border-[var(--border)] pt-3 space-y-2 text-[13px] text-[var(--text-muted)] tabular">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-3">
            <span>
              Streak: <strong className="text-[var(--text)]">{streak.current}d</strong> (longest{' '}
              {streak.longest}d)
            </span>
            <span>·</span>
            {schedule.backlog.length > 0 ? (
              <button
                type="button"
                onClick={() => setShowBacklog((v) => !v)}
                className="hover:text-[var(--text)] inline-flex items-center gap-1"
              >
                {showBacklog ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5" />
                )}
                <span>Backlog: {schedule.backlog.length}</span>
              </button>
            ) : (
              <span>Backlog: 0</span>
            )}
          </div>
          {forecast && (
            <span>
              Next milestone:{' '}
              <strong className="text-[var(--text)]">{forecast.nextMilestoneLabel}</strong>
              {forecast.projectedDate ? ` (${forecast.projectedDate})` : ''}
            </span>
          )}
        </div>

        {showBacklog && schedule.backlog.length > 0 && (
          <div className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius)] divide-y divide-[var(--border)] text-[13px]">
            {schedule.backlog.slice(0, 8).map((b) => (
              <div
                key={`${b.date}_${b.task.id}`}
                className="px-4 py-2 flex items-center justify-between gap-2"
              >
                <span>
                  <span className="text-[var(--text-muted)] tabular mr-2">{b.date}</span>
                  <span className="font-medium text-[var(--text)]">{b.task.title}</span>
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      void saveLog({
                        kind: 'task_status',
                        date: b.date,
                        taskId: b.task.id,
                        status: 'rescheduled',
                        rescheduledTo: selectedDate,
                      })
                    }
                  >
                    Move to today
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      void saveLog({
                        kind: 'task_status',
                        date: b.date,
                        taskId: b.task.id,
                        status: 'dropped',
                        reason: 'Dropped',
                      })
                    }
                  >
                    Drop
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </footer>

      {/* Sunday Weekly Review + quiet backup reminder */}
      {isSunday && currentWeek && weekStats && (
        <section className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius)] p-5 space-y-4">
          <div className="flex items-baseline justify-between">
            <h2 className="text-[18px] font-semibold">
              Sunday review · Week {currentWeek.week}
            </h2>
            <span className="text-[13px] text-[var(--text-muted)] tabular">
              {weekStats.done}/{weekStats.planned} tasks · {weekStats.solvedInWeek} new DSA
            </span>
          </div>
          <form onSubmit={(e) => void handleSaveSundayReview(e)} className="space-y-3">
            <Textarea
              rows={2}
              required
              placeholder="1. What worked well this week?"
              value={workedWell}
              onChange={(e) => setWorkedWell(e.target.value)}
            />
            <Textarea
              rows={2}
              required
              placeholder="2. What slowed you down?"
              value={slowedDown}
              onChange={(e) => setSlowedDown(e.target.value)}
            />
            <Textarea
              rows={2}
              required
              placeholder="3. #1 focus for next week"
              value={nextFocus}
              onChange={(e) => setNextFocus(e.target.value)}
            />
            <Button type="submit" variant="primary" size="sm">
              Save weekly review
            </Button>
          </form>

          {shouldShowSundayBackupReminder(selectedDate, db.meta?.lastBackupAt) && (
            <div className="pt-3 border-t border-[var(--border)] flex flex-wrap items-center justify-between gap-3 text-[13px]">
              <span className="text-[var(--text-muted)]">
                {(() => {
                  const daysAgo = lastBackupDaysAgo(selectedDate, db.meta?.lastBackupAt);
                  return daysAgo === null
                    ? 'Weekly backup reminder: You have not downloaded a JSON backup yet.'
                    : `Weekly backup reminder: Last backup was ${daysAgo} days ago.`;
                })()}
              </span>
              <Button
                size="sm"
                onClick={() => {
                  void exportFullBackupJson().then((json) => {
                    const blob = new Blob([json], { type: 'application/json' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `placement-backup-${selectedDate}.json`;
                    a.click();
                    URL.revokeObjectURL(url);
                    showToast('Full JSON backup downloaded', { tone: 'success' });
                  });
                }}
              >
                Export JSON backup
              </Button>
            </div>
          )}
        </section>
      )}

      {splitOpen && weeklySummary && (
        <SplitWeekSheet
          open={splitOpen}
          onClose={() => setSplitOpen(false)}
          startDate={selectedDate}
          summary={weeklySummary}
          plan={effectivePlan}
        />
      )}
    </div>
  );
}
