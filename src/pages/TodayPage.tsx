import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronLeft,
  ChevronRight,
  Lock,
  Play,
  Plus,
  RotateCcw,
  SkipForward,
  Sparkles,
  Trash2,
  Unlock
} from 'lucide-react';
import { useTracker } from '../data/Repository';
import { CANONICAL_PLAN } from '../plan';
import {
  addDaysIst,
  countConsecutiveMissedDays,
  getDayCalendarMode,
  getYearMonth,
  isSundayIst
} from '../domain/date/istDate';
import { computeTaskCompletion, getAllActiveLogs } from '../domain/logs/workLogEngine';
import { ALL_WORK_CATEGORIES, CATEGORY_META, formatDurationCompact } from '../domain/categoryMeta';
import type { DailyTaskIntent, WorkCategory } from '../domain/models';
import { Badge, BottomSheet, Button, Card, ProgressBar } from '../ui/components/Primitives';
import { SmartAssignModal } from '../ui/components/SmartAssignModal';
import { useToast } from '../ui/components/Toast';

function computeStreakDays(activeLogs: { date: string }[], todayIst: string): number {
  const days = new Set(activeLogs.map((l) => l.date));
  let cursor = days.has(todayIst) ? todayIst : addDaysIst(todayIst, -1);
  let count = 0;
  while (days.has(cursor)) {
    count += 1;
    cursor = addDaysIst(cursor, -1);
  }
  return count;
}

export const TodayPage: React.FC = () => {
  const {
    account,
    loading,
    displayName,
    todayIst,
    analytics,
    twoDayPauseAcceptedUntil,
    setTwoDayPauseAcceptedUntil,
    openQuickLog,
    assignDailyTask,
    updateDailyTask,
    reorderDailyTasks,
    removeDailyTask,
    skipDailyTask,
    unskipDailyTask,
    undoWorkLog,
    startTimer
  } = useTracker();
  const { showToast } = useToast();

  const [selectedDate, setSelectedDate] = useState(todayIst);
  const [smartAssignOpen, setSmartAssignOpen] = useState(false);
  const [addSheetOpen, setAddSheetOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<DailyTaskIntent | null>(null);
  const [dismissedTwoWeek, setDismissedTwoWeek] = useState(false);
  const [dismissedSunday, setDismissedSunday] = useState(false);

  // Add/Edit task form state
  const [taskTitle, setTaskTitle] = useState('');
  const [taskCategory, setTaskCategory] = useState<WorkCategory>('custom');
  const [taskMin, setTaskMin] = useState('30');
  const [taskUnits, setTaskUnits] = useState('1');
  const [taskPriority, setTaskPriority] = useState<'low' | 'medium' | 'high'>('medium');
  const [taskIsCustom, setTaskIsCustom] = useState(true);
  const [taskSourceRef, setTaskSourceRef] = useState<string | undefined>(undefined);

  const activeLogs = useMemo(
    () => (account ? getAllActiveLogs(account.logsByMonth) : []),
    [account?.logsByMonth]
  );

  const dayTasks = useMemo(() => {
    if (!account) return [];
    return Object.values(account.daily[selectedDate]?.tasks ?? {}).sort(
      (a, b) => a.order - b.order || a.id.localeCompare(b.id)
    );
  }, [account, selectedDate]);

  if (loading || !account || !analytics) {
    return (
      <Card>
        <p className="muted-text" style={{ margin: 0 }}>
          Loading daily workspace...
        </p>
      </Card>
    );
  }

  const dayMode = getDayCalendarMode(
    selectedDate,
    account.planOverrides.calendarOverrides,
    account.planOverrides.blockedDates
  );
  const baseBudgetMin = (() => {
    if (dayMode === 'blocked') return 0;
    const isWknd = [0, 6].includes(new Date(`${selectedDate}T12:00:00Z`).getUTCDay());
    const base = account.profile.internshipMode
      ? isWknd
        ? 300
        : 60
      : isWknd
        ? account.profile.weekendMinutes
        : account.profile.weekdayMinutes;
    if (dayMode === 'moonstone_fest') {
      return Math.round((base * account.planOverrides.calendarOverrides.moonstoneCapacityPct) / 100);
    }
    if (dayMode === 'mst1' || dayMode === 'mst2') {
      return account.planOverrides.calendarOverrides.mstDailyCapMin;
    }
    if (isSundayIst(selectedDate) && account.profile.sundayEveningOff) {
      return Math.round((base * account.planOverrides.calendarOverrides.sundayMaxCapacityPct) / 100);
    }
    return base;
  })();

  const remainingPlannedMin = dayTasks.reduce((acc, t) => {
    const comp = computeTaskCompletion(t, activeLogs);
    if (comp.status === 'done' || comp.status === 'skipped') return acc;
    const remUnits = Math.max(0, t.targetUnits - comp.completedUnits);
    return acc + Math.round((t.estimatedMin * remUnits) / Math.max(1, t.targetUnits));
  }, 0);

  const isOverloaded = dayMode !== 'blocked' && remainingPlannedMin > baseBudgetMin;
  const missedDays = countConsecutiveMissedDays(selectedDate, activeLogs);
  const streakDays = computeStreakDays(activeLogs, selectedDate);

  const todayLoggedLogs = activeLogs.filter((l) => l.date === selectedDate);
  const todayLoggedMin = todayLoggedLogs.reduce((acc, l) => acc + l.durationMin, 0);
  const todayLoggedUnits = todayLoggedLogs.reduce((acc, l) => acc + l.units, 0);

  const statusTone =
    analytics.status === 'On track' || analytics.status === 'Done for today'
      ? 'positive'
      : analytics.status === 'Slightly behind'
        ? 'warning'
        : analytics.status === 'Behind schedule'
          ? 'danger'
          : 'neutral';

  const sundayEval = analytics.dsa.sundayReSolve;
  const weekNum = analytics.currentWeek?.weekNumber ?? 1;
  const currentWeekTarget = CANONICAL_PLAN.weeklyTargets[Math.min(16, Math.max(0, weekNum - 1))];

  const openAddTask = () => {
    setEditingTask(null);
    setTaskTitle('');
    setTaskCategory('custom');
    setTaskMin('30');
    setTaskUnits('1');
    setTaskPriority('medium');
    setTaskIsCustom(true);
    setTaskSourceRef(undefined);
    setAddSheetOpen(true);
  };

  const openEditTask = (t: DailyTaskIntent) => {
    setEditingTask(t);
    setTaskTitle(t.title);
    setTaskCategory(t.category);
    setTaskMin(String(t.estimatedMin));
    setTaskUnits(String(t.targetUnits));
    setTaskPriority(t.priority);
    setTaskIsCustom(t.isCustom);
    setTaskSourceRef(t.sourcePlanRef);
    setAddSheetOpen(true);
  };

  const handleSaveTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    const minVal = Math.max(0, Math.min(1440, Number(taskMin) || 0));
    const unitVal = Math.max(1, Math.min(100, Math.round(Number(taskUnits) || 1)));

    if (editingTask) {
      await updateDailyTask(selectedDate, editingTask.id, {
        title: taskTitle.trim(),
        category: taskCategory,
        estimatedMin: minVal,
        targetUnits: unitVal,
        priority: taskPriority,
        isCustom: taskIsCustom
      });
      showToast({ message: 'Task updated', tone: 'positive' });
    } else {
      await assignDailyTask(selectedDate, {
        title: taskTitle.trim(),
        category: taskCategory,
        estimatedMin: minVal,
        targetUnits: unitVal,
        priority: taskPriority,
        isCustom: taskIsCustom,
        sourcePlanRef: taskSourceRef,
        allocationOrigin: taskIsCustom ? 'manual' : 'canonical_weekly'
      });
      showToast({ message: 'Added to checklist', tone: 'positive' });
    }
    setAddSheetOpen(false);
  };

  const moveTask = async (idx: number, delta: number) => {
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= dayTasks.length) return;
    const ids = dayTasks.map((t) => t.id);
    const [moved] = ids.splice(idx, 1);
    ids.splice(nextIdx, 0, moved!);
    await reorderDailyTasks(selectedDate, ids);
  };

  const handleTaskDone = (task: DailyTaskIntent) => {
    const comp = computeTaskCompletion(task, activeLogs);
    const remUnits = Math.max(1, task.targetUnits - comp.completedUnits);
    const defaultMin = Math.max(1, Math.round(task.estimatedMin / Math.max(1, task.targetUnits)));
    openQuickLog({
      kind: task.category,
      date: selectedDate,
      durationMin: defaultMin,
      units: task.targetUnits > 1 ? 1 : remUnits,
      taskId: task.id,
      notes: task.notes,
      label: task.title
    });
  };

  const handleUndoTask = async (task: DailyTaskIntent) => {
    const comp = computeTaskCompletion(task, activeLogs);
    const latestLog = comp.linkedLogs.slice().sort((a, b) => b.createdAtMs - a.createdAtMs)[0];
    if (!latestLog) return;
    await undoWorkLog(getYearMonth(latestLog.date), latestLog.id, `Undo: ${task.title}`);
    showToast({ message: `Undid 1 log for "${task.title}"`, tone: 'neutral' });
  };

  return (
    <>
      {/* A. Greeting, Date Switcher & Single Honest Status */}
      <div className="page-header" style={{ alignItems: 'center' }}>
        <div>
          <h1 className="page-title">Hello, {displayName}</h1>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
            <Button
              variant="ghost"
              iconOnly
              style={{ minHeight: 28, minWidth: 28 }}
              aria-label="Previous day"
              onClick={() => setSelectedDate(addDaysIst(selectedDate, -1))}
            >
              <ChevronLeft size={15} />
            </Button>
            <input
              type="date"
              className="input tabular"
              aria-label="Selected date"
              style={{ width: 'auto', minHeight: 30, fontSize: 13, padding: '2px 8px' }}
              value={selectedDate}
              onChange={(e) => {
                if (e.target.value) setSelectedDate(e.target.value);
              }}
            />
            <Button
              variant="ghost"
              iconOnly
              style={{ minHeight: 28, minWidth: 28 }}
              aria-label="Next day"
              onClick={() => setSelectedDate(addDaysIst(selectedDate, 1))}
            >
              <ChevronRight size={15} />
            </Button>
            {selectedDate !== todayIst && (
              <Button
                variant="ghost"
                style={{ minHeight: 28, fontSize: 12, padding: '0 8px' }}
                onClick={() => setSelectedDate(todayIst)}
              >
                Today
              </Button>
            )}
            <Badge tone={dayMode === 'normal' ? 'neutral' : 'accent'}>
              {dayMode.replace(/_/g, ' ')}
            </Badge>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
          <Badge tone={statusTone}>{analytics.status}</Badge>
          {streakDays > 0 && <Badge tone="neutral">{streakDays}d streak</Badge>}
        </div>
      </div>

      {/* B. Above-the-Fold Next Milestone + Synchronized Daily Pace */}
      <Card>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 8,
            marginBottom: 8
          }}
        >
          <div>
            <div className="muted-text" style={{ fontSize: 12 }}>
              Next milestone · due {analytics.nextMilestone.endDate}
            </div>
            <div style={{ fontWeight: 600, fontSize: 16 }}>
              {analytics.nextMilestone.label}
            </div>
          </div>
          <div style={{ flexShrink: 0 }}>
            <div className="tabular" style={{ fontWeight: 700, fontSize: 16 }}>
              {analytics.nextMilestone.dsaActual} / {analytics.nextMilestone.dsaTarget} DSA
            </div>
            <div className="muted-text tabular" style={{ fontSize: 12 }}>
              {analytics.nextMilestone.remaining} left ·{' '}
              {analytics.nextMilestone.dailyCatchUpRequired}/day needed
            </div>
          </div>
        </div>
        <ProgressBar
          value={analytics.nextMilestone.dsaActual}
          max={analytics.nextMilestone.dsaTarget}
          label="Next milestone DSA progress"
        />
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
          <Button variant="primary" onClick={openAddTask}>
            <Plus size={15} />
            <span>Add Task</span>
          </Button>
          <Button variant="secondary" onClick={() => setSmartAssignOpen(true)}>
            <Sparkles size={15} />
            <span>Smart Assign</span>
          </Button>
          <Button
            variant="secondary"
            onClick={() => openQuickLog({ date: selectedDate, kind: 'dsa_new' })}
          >
            Quick Log (Ctrl+K)
          </Button>
        </div>
      </Card>

      {/* Actionable Banners (non-mutating, opt-in) */}
      {isOverloaded && (
        <div className="banner-box" data-tone="warning" role="alert">
          <strong>Day overloaded:</strong> {formatDurationCompact(remainingPlannedMin)} remaining
          tasks exceed today&apos;s {formatDurationCompact(baseBudgetMin)} budget. Adjust tasks or
          preview Smart Assign.
        </div>
      )}

      {missedDays >= 3 && activeLogs.length > 0 && (
        <div className="banner-box" data-tone="accent">
          <strong>Calm Restart after {missedDays} missed days:</strong> Start small today at{' '}
          {account.planOverrides.calendarOverrides.restartDay1Pct}% capacity. No backlog guilt — pick
          one achievable win or click Smart Assign to spread this week realistically.
        </div>
      )}

      {sundayEval?.shouldRecommendTwoDayPause && !dismissedSunday && (
        <div className="banner-box" data-tone="warning">
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
            <div>
              <strong>Sunday 3-of-5 pause rule:</strong> {sundayEval.explanation}
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              {twoDayPauseAcceptedUntil ? (
                <Button
                  variant="secondary"
                  style={{ minHeight: 30, fontSize: 12 }}
                  onClick={() => setTwoDayPauseAcceptedUntil(null)}
                >
                  Undo Pause
                </Button>
              ) : (
                <Button
                  variant="primary"
                  style={{ minHeight: 30, fontSize: 12 }}
                  onClick={() => {
                    const until = addDaysIst(selectedDate, 2);
                    setTwoDayPauseAcceptedUntil(until);
                    showToast({ message: `2-day pause accepted through ${until}`, tone: 'neutral' });
                  }}
                >
                  Accept 2-day pause
                </Button>
              )}
              <Button
                variant="ghost"
                style={{ minHeight: 30, fontSize: 12 }}
                onClick={() => setDismissedSunday(true)}
              >
                Dismiss
              </Button>
            </div>
          </div>
        </div>
      )}

      {analytics.twoWeekReview.triggered && !dismissedTwoWeek && (
        <div className="banner-box" data-tone="warning">
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
            <div>
              <strong>Two-week review suggested:</strong> {analytics.twoWeekReview.message}
              <ul style={{ margin: '4px 0 0', paddingLeft: 18, fontSize: 12 }}>
                {analytics.twoWeekReview.flaggedMetrics.map((f) => (
                  <li key={f.metric}>{f.message}</li>
                ))}
              </ul>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <Link to="/plan" style={{ textDecoration: 'none' }}>
                <Button variant="secondary" style={{ minHeight: 30, fontSize: 12 }}>
                  Review Plan
                </Button>
              </Link>
              <Button
                variant="ghost"
                style={{ minHeight: 30, fontSize: 12 }}
                onClick={() => setDismissedTwoWeek(true)}
              >
                Dismiss
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* C. Today's Actionable Checklist */}
      <Card>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'baseline',
            flexWrap: 'wrap',
            gap: 8,
            marginBottom: 12
          }}
        >
          <h2 className="section-title">
            Tasks for {selectedDate} ({dayTasks.length})
          </h2>
          <span className="muted-text tabular" style={{ fontSize: 12 }}>
            {formatDurationCompact(remainingPlannedMin)} left / {formatDurationCompact(baseBudgetMin)} budget
          </span>
        </div>

        {dayTasks.length === 0 ? (
          <div style={{ padding: '12px 0' }}>
            <p className="muted-text" style={{ margin: '0 0 10px' }}>
              No tasks assigned for {selectedDate} yet. Add your own task, pick from this
              week&apos;s canonical roadmap, or run Smart Assign to preview a balanced plan.
            </p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <Button variant="secondary" onClick={openAddTask}>
                Assign manually
              </Button>
              <Button variant="secondary" onClick={() => setSmartAssignOpen(true)}>
                Preview Smart Assign
              </Button>
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {dayTasks.map((task, idx) => {
              const comp = computeTaskCompletion(task, activeLogs);
              const isDone = comp.status === 'done';
              const isSkipped = comp.status === 'skipped';
              const hasLogs = comp.linkedLogs.length > 0;
              return (
                <div
                  key={task.id}
                  className="task-row"
                  data-done={isDone ? 'true' : 'false'}
                  data-skipped={isSkipped ? 'true' : 'false'}
                >
                  <div style={{ flex: '1 1 240px', minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: 14, textDecoration: isSkipped ? 'line-through' : undefined }}>
                        {task.title}
                      </strong>
                      <Badge tone={task.isCustom ? 'neutral' : 'accent'}>
                        {task.isCustom ? 'Custom' : CATEGORY_META[task.category].shortLabel}
                      </Badge>
                      {task.locked && <Badge tone="warning">Locked</Badge>}
                      {isDone && <Badge tone="positive">Done</Badge>}
                      {isSkipped && <Badge tone="neutral">Skipped</Badge>}
                    </div>
                    <div className="muted-text tabular" style={{ fontSize: 12, marginTop: 3 }}>
                      {comp.completedUnits} of {task.targetUnits} completed ·{' '}
                      {formatDurationCompact(task.estimatedMin)} · {task.priority} priority
                      {task.scheduledPeriodLabel && ` · ${task.scheduledPeriodLabel}`}
                    </div>
                    {task.targetUnits > 1 && (
                      <div style={{ marginTop: 6, maxWidth: 220 }}>
                        <ProgressBar
                          value={comp.completedUnits}
                          max={task.targetUnits}
                          label={`${task.title} progress`}
                        />
                      </div>
                    )}
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center' }}>
                    {!isDone && !isSkipped && (
                      <Button
                        variant="primary"
                        style={{ minHeight: 30, padding: '0 10px', fontSize: 12 }}
                        onClick={() => handleTaskDone(task)}
                      >
                        <Check size={13} />
                        <span>{task.targetUnits > 1 ? 'Log +1' : 'Done'}</span>
                      </Button>
                    )}
                    {!isDone && !isSkipped && (
                      <Button
                        variant="secondary"
                        style={{ minHeight: 30, padding: '0 8px', fontSize: 12 }}
                        aria-label={`Start timer for ${task.title}`}
                        onClick={() =>
                          void startTimer({
                            taskId: task.id,
                            category: task.category,
                            label: task.title,
                            targetMinutes: task.estimatedMin
                          })
                        }
                      >
                        <Play size={12} />
                      </Button>
                    )}
                    {!isDone && !isSkipped && (
                      <Button
                        variant="ghost"
                        style={{ minHeight: 30, padding: '0 8px', fontSize: 12 }}
                        onClick={() => {
                          void skipDailyTask(selectedDate, task.id, 'Skipped by user');
                          showToast({ message: `Skipped "${task.title}" (0 credit)`, tone: 'neutral' });
                        }}
                      >
                        <SkipForward size={13} />
                        <span>Skip</span>
                      </Button>
                    )}
                    {isSkipped && (
                      <Button
                        variant="secondary"
                        style={{ minHeight: 30, padding: '0 8px', fontSize: 12 }}
                        onClick={() => void unskipDailyTask(selectedDate, task.id)}
                      >
                        Restore
                      </Button>
                    )}
                    {hasLogs && (
                      <Button
                        variant="secondary"
                        style={{ minHeight: 30, padding: '0 8px', fontSize: 12 }}
                        onClick={() => void handleUndoTask(task)}
                      >
                        <RotateCcw size={12} />
                        <span>Undo</span>
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      iconOnly
                      style={{ minHeight: 30, minWidth: 30 }}
                      aria-label={task.locked ? 'Unlock task' : 'Lock task'}
                      onClick={() =>
                        void updateDailyTask(selectedDate, task.id, { locked: !task.locked })
                      }
                    >
                      {task.locked ? <Lock size={13} /> : <Unlock size={13} />}
                    </Button>
                    <Button
                      variant="ghost"
                      iconOnly
                      style={{ minHeight: 30, minWidth: 30 }}
                      aria-label="Move up"
                      disabled={idx === 0}
                      onClick={() => void moveTask(idx, -1)}
                    >
                      <ArrowUp size={13} />
                    </Button>
                    <Button
                      variant="ghost"
                      iconOnly
                      style={{ minHeight: 30, minWidth: 30 }}
                      aria-label="Move down"
                      disabled={idx === dayTasks.length - 1}
                      onClick={() => void moveTask(idx, 1)}
                    >
                      <ArrowDown size={13} />
                    </Button>
                    <Button
                      variant="ghost"
                      style={{ minHeight: 30, padding: '0 8px', fontSize: 12 }}
                      onClick={() => openEditTask(task)}
                    >
                      Edit
                    </Button>
                    <Button
                      variant="ghost"
                      iconOnly
                      style={{ minHeight: 30, minWidth: 30 }}
                      aria-label={`Remove ${task.title}`}
                      onClick={() => void removeDailyTask(selectedDate, task.id)}
                    >
                      <Trash2 size={13} />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* D. This Week + End-of-Day Summary */}
      <div className="grid-2">
        <Card>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 10 }}>
            <h2 className="section-title">
              This week {analytics.currentWeek ? `(Week ${analytics.currentWeek.weekNumber})` : ''}
            </h2>
            <Link to="/progress" style={{ fontSize: 12 }}>
              Full Progress →
            </Link>
          </div>
          {analytics.currentWeek ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {Object.values(analytics.currentWeek.metrics).map((m) => (
                <div key={m.metric}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 3 }}>
                    <span>{m.label}</span>
                    <span className="tabular muted-text">
                      {m.actual} / {m.target} {m.unitLabel}
                      {m.remaining > 0 ? ` (${m.remaining} left)` : ''}
                    </span>
                  </div>
                  <ProgressBar value={m.actual} max={Math.max(1, m.target)} label={m.label} />
                </div>
              ))}
            </div>
          ) : (
            <p className="muted-text" style={{ margin: 0 }}>
              Post-Week-17 period — see monthly milestones on Progress.
            </p>
          )}
        </Card>

        <Card>
          <h2 className="section-title" style={{ marginBottom: 8 }}>
            End-of-Day Summary & Routine Order
          </h2>
          <div className="grid-3" style={{ marginBottom: 12 }}>
            <div>
              <div className="muted-text" style={{ fontSize: 11 }}>Logged today</div>
              <div className="tabular" style={{ fontWeight: 700, fontSize: 18 }}>
                {formatDurationCompact(todayLoggedMin)}
              </div>
            </div>
            <div>
              <div className="muted-text" style={{ fontSize: 11 }}>Units logged</div>
              <div className="tabular" style={{ fontWeight: 700, fontSize: 18 }}>
                {todayLoggedUnits}
              </div>
            </div>
            <div>
              <div className="muted-text" style={{ fontSize: 11 }}>Study streak</div>
              <div className="tabular" style={{ fontWeight: 700, fontSize: 18 }}>
                {streakDays}d
              </div>
            </div>
          </div>

          {isSundayIst(selectedDate) && sundayEval && (
            <div className="banner-box" data-tone="accent" style={{ marginBottom: 10 }}>
              <strong>Sunday Recap:</strong> {sundayEval.explanation}
            </div>
          )}

          <ol style={{ margin: 0, paddingLeft: 18, fontSize: 13 }}>
            {CANONICAL_PLAN.interviewPrep.yourDayInOrderSteps.map((step, i) => (
              <li key={i} style={{ marginBottom: 4 }}>
                {step}
              </li>
            ))}
          </ol>
        </Card>
      </div>

      {/* Add / Edit Task Sheet */}
      <BottomSheet
        open={addSheetOpen}
        onClose={() => setAddSheetOpen(false)}
        title={editingTask ? 'Edit Task' : `Add Task for ${selectedDate}`}
      >
        {!editingTask && currentWeekTarget && (
          <div style={{ marginBottom: 8 }}>
            <div className="muted-text" style={{ fontSize: 12, marginBottom: 6 }}>
              Quick pick from Week {currentWeekTarget.weekNumber} canonical roadmap:
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              <Button
                variant="secondary"
                style={{ minHeight: 28, fontSize: 12 }}
                onClick={() => {
                  setTaskTitle(`DSA New (${analytics.nextMilestone.dailyCatchUpRequired}): ${currentWeekTarget.dsaTopic}`);
                  setTaskCategory('dsa_new');
                  setTaskUnits(String(Math.max(1, analytics.nextMilestone.dailyCatchUpRequired)));
                  setTaskMin(String(Math.max(30, analytics.nextMilestone.dailyCatchUpRequired * 30)));
                  setTaskPriority('high');
                  setTaskIsCustom(false);
                  setTaskSourceRef(`wk_${currentWeekTarget.weekNumber}_dsa_manual_${selectedDate}`);
                }}
              >
                DSA New ({analytics.nextMilestone.dailyCatchUpRequired})
              </Button>
              <Button
                variant="secondary"
                style={{ minHeight: 28, fontSize: 12 }}
                onClick={() => {
                  setTaskTitle(`Dev: ${currentWeekTarget.developmentLectures}`);
                  setTaskCategory('dev');
                  setTaskUnits('1');
                  setTaskMin('45');
                  setTaskPriority('medium');
                  setTaskIsCustom(false);
                  setTaskSourceRef(`wk_${currentWeekTarget.weekNumber}_dev_manual_${selectedDate}`);
                }}
              >
                Dev Lecture
              </Button>
              <Button
                variant="secondary"
                style={{ minHeight: 28, fontSize: 12 }}
                onClick={() => {
                  setTaskTitle('Sunday Re-solve (5 old problems)');
                  setTaskCategory('dsa_resolve');
                  setTaskUnits('5');
                  setTaskMin('100');
                  setTaskPriority('high');
                  setTaskIsCustom(false);
                  setTaskSourceRef(`wk_${currentWeekTarget.weekNumber}_resolve_manual_${selectedDate}`);
                }}
              >
                Sunday Re-solves (5)
              </Button>
              <Button
                variant="secondary"
                style={{ minHeight: 28, fontSize: 12 }}
                onClick={() => {
                  setTaskTitle(`Aptitude: ${currentWeekTarget.aptitudeTopic}`);
                  setTaskCategory('aptitude');
                  setTaskUnits('15');
                  setTaskMin('30');
                  setTaskPriority('medium');
                  setTaskIsCustom(false);
                  setTaskSourceRef(`wk_${currentWeekTarget.weekNumber}_apt_manual_${selectedDate}`);
                }}
              >
                Aptitude (15 Qs)
              </Button>
            </div>
          </div>
        )}

        <form onSubmit={(e) => void handleSaveTask(e)} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <label className="field">
            <span className="field-label">Task title</span>
            <input
              required
              className="input"
              value={taskTitle}
              onChange={(e) => setTaskTitle(e.target.value)}
              placeholder="e.g. Solve LC 146 LRU Cache"
            />
          </label>
          <div className="grid-2" style={{ gap: 10 }}>
            <label className="field">
              <span className="field-label">Category</span>
              <select
                className="input"
                value={taskCategory}
                onChange={(e) => {
                  const nextC = e.target.value as WorkCategory;
                  setTaskCategory(nextC);
                  setTaskIsCustom(nextC === 'custom');
                }}
              >
                {ALL_WORK_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {CATEGORY_META[c].label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field-label">Priority</span>
              <select
                className="input"
                value={taskPriority}
                onChange={(e) => setTaskPriority(e.target.value as 'low' | 'medium' | 'high')}
              >
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </label>
          </div>
          <div className="grid-2" style={{ gap: 10 }}>
            <label className="field">
              <span className="field-label">Estimated minutes</span>
              <input
                className="input tabular"
                type="number"
                min={0}
                max={1440}
                value={taskMin}
                onChange={(e) => setTaskMin(e.target.value)}
              />
            </label>
            <label className="field">
              <span className="field-label">Target units</span>
              <input
                className="input tabular"
                type="number"
                min={1}
                max={100}
                value={taskUnits}
                onChange={(e) => setTaskUnits(e.target.value)}
              />
            </label>
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13 }}>
            <input
              type="checkbox"
              checked={taskIsCustom}
              onChange={(e) => setTaskIsCustom(e.target.checked)}
            />
            <span>Personal custom todo (does not affect canonical roadmap targets)</span>
          </label>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <Button type="button" variant="secondary" onClick={() => setAddSheetOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              {editingTask ? 'Save changes' : 'Add to day'}
            </Button>
          </div>
        </form>
      </BottomSheet>

      <SmartAssignModal
        open={smartAssignOpen}
        onClose={() => setSmartAssignOpen(false)}
        selectedDate={selectedDate}
      />
    </>
  );
};
