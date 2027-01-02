import React, { useMemo, useState } from 'react';
import {
  Check,
  MoreHorizontal,
  Play,
  Plus,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  RotateCcw
} from 'lucide-react';
import { useStore } from '../data/store';
import { PLAN } from '../plan';
import {
  addDays,
  buildDayPlan,
  computeMilestoneState,
  computeStreak,
  computeWeekSummary,
  countMissedDaysBefore,
  formatProblemTitle,
  getDailyPlan,
  isFollowUpDue,
  isSolvedStatus,
  isSunday,
  listDatesInRange
} from '../domain/calculations';
import type { TaskArea, TaskRecord } from '../domain/types';
import { AddTaskModal } from '../components/AddTaskModal';
import { PlanMyDayModal } from '../components/PlanMyDayModal';

function formatReadableDate(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  return new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC'
  }).format(d);
}

function formatShortDate(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC'
  }).format(d);
}

export const TodayPage: React.FC = () => {
  const {
    today,
    data,
    toggleTaskDone,
    skipTask,
    moveTaskToDate,
    editTask,
    removeTask,
    startTimer,
    addTask
  } = useStore();

  const [addOpen, setAddOpen] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);
  const [planSmallDefault, setPlanSmallDefault] = useState(false);
  const [menuTaskId, setMenuTaskId] = useState<string | null>(null);
  const [skippingTask, setSkippingTask] = useState<TaskRecord | null>(null);
  const [skipReason, setSkipReason] = useState('');
  const [editingTask, setEditingTask] = useState<TaskRecord | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editMinutes, setEditMinutes] = useState(30);
  const [expandedArea, setExpandedArea] = useState<TaskArea | null>(null);
  const [showCompleted, setShowCompleted] = useState(false);
  const [devGroupExpanded, setDevGroupExpanded] = useState(false);

  const dailyPlan = useMemo(
    () => getDailyPlan(today, data.profile, data.edits),
    [today, data.profile, data.edits]
  );
  const milestone = useMemo(
    () => computeMilestoneState(today, data.progress, data.profile, data.edits),
    [today, data.progress, data.profile, data.edits]
  );
  const weekSummary = useMemo(
    () => computeWeekSummary(today, data.profile, data.edits, data.progress, data.tasks),
    [today, data.profile, data.edits, data.progress, data.tasks]
  );
  const streak = useMemo(() => computeStreak(today, data.days), [today, data.days]);
  const missedDays = useMemo(() => countMissedDaysBefore(today, data.days), [today, data.days]);

  const tasks = useMemo(() => {
    const raw = Object.values(data.tasks[today] ?? {});
    return raw.sort((a, b) => a.order - b.order);
  }, [data.tasks, today]);

  const todoTasks = tasks.filter((t) => t.state === 'todo');
  const doneTasks = tasks.filter((t) => t.state === 'done');
  const skippedTasks = tasks.filter((t) => t.state === 'skipped');
  const allDone = tasks.length > 0 && todoTasks.length === 0;

  // Unfinished older tasks from earlier dates in the currently loaded week
  const olderTasks = useMemo(() => {
    const out: { date: string; task: TaskRecord }[] = [];
    for (const [d, map] of Object.entries(data.tasks)) {
      if (d >= today) continue;
      for (const t of Object.values(map)) {
        if (t.state === 'todo') out.push({ date: d, task: t });
      }
    }
    return out.sort((a, b) => a.date.localeCompare(b.date)).slice(0, 5);
  }, [data.tasks, today]);

  // Tomorrow preview for the All done summary card (includes Sunday's 5 re-solves!)
  const tomorrowIso = useMemo(() => addDays(today, 1), [today]);
  const tomorrowPlan = useMemo(
    () => getDailyPlan(tomorrowIso, data.profile, data.edits),
    [tomorrowIso, data.profile, data.edits]
  );

  // Engine preview used strictly to surface any overflow items that did not fit today's time limit
  const dayPlanPreview = useMemo(
    () => buildDayPlan(today, data.profile, data.edits, data.progress, data.tasks),
    [today, data.profile, data.edits, data.progress, data.tasks]
  );

  const solvedTodayCount = useMemo(() => {
    let n = 0;
    for (const p of PLAN.dsa.newProblems) {
      const rec = data.progress[p.id];
      if (rec && isSolvedStatus(rec.status) && rec.firstSolvedDate === today) n += 1;
    }
    return n;
  }, [data.progress, today]);

  const tomorrowSummaryText = useMemo(() => {
    const parts: string[] = [];
    const resolveCount =
      tomorrowPlan.reSolves.length > 0 ? tomorrowPlan.reSolves.length : isSunday(tomorrowIso) ? 5 : 1;
    parts.push(`${resolveCount} ${resolveCount === 1 ? 're-solve' : 're-solves'}`);
    if (tomorrowPlan.newProblems.length > 0) {
      parts.push(`${tomorrowPlan.newProblems.length} new DSA ${tomorrowPlan.newProblems.length === 1 ? 'problem' : 'problems'}`);
    }
    if (tomorrowPlan.devVideos.length > 0) {
      parts.push(`${tomorrowPlan.devVideos.length} dev ${tomorrowPlan.devVideos.length === 1 ? 'video' : 'videos'}`);
    }
    return parts.join(', ');
  }, [tomorrowPlan, tomorrowIso]);

  // One honest status line (no contradictions, no guilt wording)
  const statusLine = useMemo(() => {
    if (allDone) {
      return { text: 'Done for today', color: 'var(--ok)', bg: 'var(--ok-soft)' };
    }
    if (missedDays >= 2 && tasks.length === 0) {
      if (milestone.behind > 0) {
        const underWeek = milestone.daysBehind < 7;
        return {
          text: `${milestone.behind} behind. Start small today`,
          color: underWeek ? 'var(--warn)' : 'var(--danger)',
          bg: underWeek ? 'var(--warn-soft)' : 'var(--danger-soft)'
        };
      }
      return { text: 'Start small today', color: 'var(--text)', bg: 'var(--surface-muted)' };
    }
    if (milestone.behind > 0) {
      const underWeek = milestone.daysBehind < 7;
      return {
        text: `${milestone.behind} behind. ${milestone.dailyNumber} a day to catch up`,
        color: underWeek ? 'var(--warn)' : 'var(--danger)',
        bg: underWeek ? 'var(--warn-soft)' : 'var(--danger-soft)'
      };
    }
    if (milestone.dailyNumber === 0 && dailyPlan.reSolves.length > 0) {
      return {
        text: `${dailyPlan.reSolves.length} re-solves today`,
        color: 'var(--text)',
        bg: 'var(--surface-muted)'
      };
    }
    return {
      text: `${milestone.dailyNumber} ${milestone.dailyNumber === 1 ? 'problem' : 'problems'} today`,
      color: 'var(--text)',
      bg: 'var(--surface-muted)'
    };
  }, [allDone, missedDays, tasks.length, milestone, dailyPlan.reSolves.length]);

  const progressPct =
    milestone.target > 0 ? Math.min(100, Math.round((milestone.solvedTotal / milestone.target) * 100)) : 0;

  const modeNotice = useMemo(() => {
    if (dailyPlan.mode === 'fest') return 'Moonstone fest — half time today.';
    if (dailyPlan.mode === 'mst') return 'MST exam day — 1 DSA problem and the recording.';
    if (dailyPlan.mode === 'may') return 'May end-sems — 5 new problems a week, no new development.';
    const tomorrow = getDailyPlan(addDays(today, 1), data.profile, data.edits);
    if (tomorrow.mode === 'fest') return 'Tomorrow starts Moonstone fest (half time).';
    if (tomorrow.mode === 'mst') return 'Tomorrow starts MST exam mode.';
    return null;
  }, [dailyPlan.mode, today, data.profile, data.edits]);

  // Expandable items for a tapped weekly area
  const weekAreaItems = useMemo(() => {
    if (!expandedArea) return [];
    const wkDates = listDatesInRange(weekSummary.week.start, weekSummary.week.end);
    const items: { sourceId?: string; title: string; minutes: number; url?: string }[] = [];
    const seen = new Set<string>();
    for (const d of wkDates) {
      const dp = getDailyPlan(d, data.profile, data.edits);
      if (expandedArea === 'dsa') {
        for (const p of dp.newProblems) {
          if (seen.has(p.id)) continue;
          seen.add(p.id);
          items.push({ sourceId: p.id, title: formatProblemTitle(p), minutes: data.profile.estimates.newProblem, url: p.url });
        }
      } else if (expandedArea === 'development') {
        for (const v of dp.devVideos) {
          if (seen.has(v.id)) continue;
          seen.add(v.id);
          items.push({ sourceId: v.id, title: v.title, minutes: data.profile.estimates.devVideo });
        }
      } else if (expandedArea === 'recording' && dp.recording && !seen.has(dp.recording.id)) {
        seen.add(dp.recording.id);
        items.push({ sourceId: dp.recording.id, title: dp.recording.text, minutes: data.profile.estimates.recording });
      } else {
        for (const s of dp.shortItems) {
          if (s.area !== expandedArea) continue;
          const key = s.sourceId ?? `${s.area}-${s.title}`;
          if (seen.has(key)) continue;
          seen.add(key);
          items.push({ sourceId: s.sourceId, title: s.title, minutes: s.minutes });
        }
      }
    }
    return items.slice(0, 12);
  }, [expandedArea, weekSummary.week, data.profile, data.edits]);

  const dueFollowUps = useMemo(
    () => Object.values(data.applications).filter((a) => isFollowUpDue(a, today)),
    [data.applications, today]
  );

  const formatDurationShort = (totalMin: number): string => {
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    if (h > 0 && m > 0) return `${h}h ${m}m`;
    if (h > 0) return `${h}h`;
    return `${m}m`;
  };

  const devTasks = tasks.filter((t) => t.area === 'development');
  const shouldGroupDev = devTasks.length >= 2;
  const devGroupLabel = useMemo(() => {
    if (!shouldGroupDev) return '';
    const nums = devTasks
      .map((t) => {
        const m = /^dev-lec-(\d+)$/.exec(t.sourceId ?? '');
        return m ? Number(m[1]) : null;
      })
      .filter((n): n is number => n !== null)
      .sort((a, b) => a - b);
    const totalMin = devTasks.reduce((s, t) => s + t.minutes, 0);
    const dur = formatDurationShort(totalMin);
    if (nums.length === devTasks.length && nums.length >= 2) {
      const contiguous = nums.every((n, i) => i === 0 || n === nums[i - 1]! + 1);
      if (contiguous) {
        return `Dev videos ${nums[0]} to ${nums[nums.length - 1]}, ${dur}`;
      }
      return `Dev videos ${nums.join(', ')}, ${dur}`;
    }
    return `Dev videos (${devTasks.length}), ${dur}`;
  }, [shouldGroupDev, devTasks]);

  const devGroupDoneCount = devTasks.filter((t) => t.state === 'done').length;

  const renderTaskRow = (task: TaskRecord, nested = false) => {
    const isDone = task.state === 'done';
    const isSkipped = task.state === 'skipped';
    const menuOpen = menuTaskId === task.id;
    return (
      <div
        key={task.id}
        className={`${nested ? 'pl-8 pr-2' : 'px-2'} py-1.5 flex items-center gap-1 relative`}
        style={{ borderColor: 'var(--border)', background: nested ? 'var(--bg)' : 'transparent' }}
      >
        <button
          type="button"
          onClick={() => void toggleTaskDone(today, task)}
          aria-label={isDone ? `Undo ${task.title}` : `Mark ${task.title} done`}
          className="tap-target inline-flex items-center justify-center rounded-[10px] shrink-0 cursor-pointer"
          style={{ background: 'transparent', border: 'none' }}
        >
          <span
            className="w-5 h-5 rounded-[6px] flex items-center justify-center border"
            style={{
              background: isDone ? 'var(--ok)' : 'transparent',
              borderColor: isDone ? 'var(--ok)' : 'var(--border)',
              color: '#FFFFFF'
            }}
          >
            {isDone && <Check size={14} />}
          </span>
        </button>

        <div className="min-w-0 flex-1 py-1">
          <p
            className="t-15 leading-snug break-words"
            style={{
              color: isDone || isSkipped ? 'var(--text-secondary)' : 'var(--text)',
              textDecoration: isDone ? 'line-through' : 'none'
            }}
          >
            {task.title}
          </p>
          <p className="t-13" style={{ color: 'var(--text-secondary)' }}>
            {task.minutes}m{isSkipped ? ` · Skipped${task.skipReason ? `: ${task.skipReason}` : ''}` : ''}
          </p>
        </div>

        {!isDone && !isSkipped && (
          <button
            type="button"
            onClick={() =>
              void startTimer({
                sourceId: task.sourceId,
                taskId: task.id,
                date: today,
                title: task.title,
                area: task.area,
                estimateMinutes: task.minutes
              })
            }
            aria-label={`Start timer for ${task.title}`}
            className="tap-target inline-flex items-center justify-center rounded-[10px] shrink-0 cursor-pointer"
            style={{ background: 'transparent', color: 'var(--accent)', border: 'none' }}
          >
            <Play size={16} />
          </button>
        )}

        {isDone && (
          <button
            type="button"
            onClick={() => void toggleTaskDone(today, task)}
            className="tap-target px-2 rounded-[10px] inline-flex items-center gap-1 t-13 shrink-0 cursor-pointer"
            style={{ background: 'transparent', color: 'var(--text-secondary)', border: 'none' }}
          >
            <RotateCcw size={14} /> Undo
          </button>
        )}

        <button
          type="button"
          onClick={() => setMenuTaskId(menuOpen ? null : task.id)}
          aria-label={`More options for ${task.title}`}
          className="tap-target inline-flex items-center justify-center rounded-[10px] shrink-0 cursor-pointer"
          style={{ background: 'transparent', color: 'var(--text-secondary)', border: 'none' }}
        >
          <MoreHorizontal size={18} />
        </button>

        {menuOpen && (
          <div
            className="surface-card absolute right-2 top-12 z-30 w-48 py-1 flex flex-col"
            role="menu"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setEditingTask(task);
                setEditTitle(task.title);
                setEditMinutes(task.minutes);
                setMenuTaskId(null);
              }}
              className="tap-target px-3 text-left t-15 cursor-pointer"
              style={{ background: 'transparent', color: 'var(--text)', border: 'none' }}
            >
              Edit
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                void moveTaskToDate(today, addDays(today, 1), task);
                setMenuTaskId(null);
              }}
              className="tap-target px-3 text-left t-15 cursor-pointer"
              style={{ background: 'transparent', color: 'var(--text)', border: 'none' }}
            >
              Move to tomorrow
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setSkippingTask(task);
                setSkipReason('');
                setMenuTaskId(null);
              }}
              className="tap-target px-3 text-left t-15 cursor-pointer"
              style={{ background: 'transparent', color: 'var(--text)', border: 'none' }}
            >
              Skip with reason
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                void removeTask(today, task.id);
                setMenuTaskId(null);
              }}
              className="tap-target px-3 text-left t-15 cursor-pointer"
              style={{ background: 'transparent', color: 'var(--danger)', border: 'none' }}
            >
              Remove
            </button>
          </div>
        )}
      </div>
    );
  };

  const finishedMinutesToday = doneTasks.reduce((s, t) => s + t.minutes, 0);

  return (
    <div className="flex flex-col gap-4">
      {/* 1. Date & week, Add task, Plan my day */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h1 className="t-24 font-semibold" style={{ color: 'var(--text)' }}>
            {formatReadableDate(today)}
          </h1>
          <p className="t-13" style={{ color: 'var(--text-secondary)' }}>
            Week {dailyPlan.week.weekNumber}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="tap-target px-3 rounded-[10px] inline-flex items-center gap-1 t-13 font-medium cursor-pointer"
            style={{ background: 'var(--surface)', color: 'var(--text)', border: '1px solid var(--border)' }}
          >
            <Plus size={16} /> Add task
          </button>
          {tasks.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setPlanSmallDefault(false);
                setPlanOpen(true);
              }}
              className="tap-target px-3 rounded-[10px] t-13 font-medium cursor-pointer"
              style={{ background: 'var(--accent)', color: 'var(--accent-text)', border: 'none' }}
            >
              Plan my day
            </button>
          )}
        </div>
      </div>

      {/* 2. One status line */}
      <div
        className="px-3 py-2 rounded-[10px] t-15 font-medium"
        style={{ background: statusLine.bg, color: statusLine.color }}
        role="status"
      >
        {statusLine.text}
      </div>

      {modeNotice && (
        <div
          className="px-3 py-2 rounded-[10px] t-13 flex items-center gap-2"
          style={{ background: 'var(--surface-muted)', color: 'var(--text-secondary)' }}
        >
          <CalendarClock size={16} style={{ color: 'var(--accent)', flexShrink: 0 }} />
          <span>{modeNotice}</span>
        </div>
      )}

      {/* Back after 2+ missed days: offer a small day (no guilt) */}
      {missedDays >= 2 && tasks.length === 0 && (
        <div className="surface-card p-4 flex flex-col gap-3">
          <div>
            <p className="t-15 font-semibold" style={{ color: 'var(--text)' }}>
              Welcome back
            </p>
            <p className="t-13" style={{ color: 'var(--text-secondary)' }}>
              Start light today: 1 re-solve, 1 new problem, and the recording.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setPlanSmallDefault(true);
                setPlanOpen(true);
              }}
              className="tap-target px-4 rounded-[10px] t-13 font-medium cursor-pointer"
              style={{ background: 'var(--accent)', color: 'var(--accent-text)', border: 'none' }}
            >
              Plan a small day
            </button>
            <button
              type="button"
              onClick={() => {
                setPlanSmallDefault(false);
                setPlanOpen(true);
              }}
              className="tap-target px-4 rounded-[10px] t-13 font-medium cursor-pointer"
              style={{ background: 'var(--surface-muted)', color: 'var(--text)', border: 'none' }}
            >
              Full day instead
            </button>
          </div>
        </div>
      )}

      {/* 3. Milestone card */}
      <section className="surface-card p-4 flex flex-col gap-2" aria-label="Current milestone">
        <div className="flex items-baseline justify-between gap-2">
          <span className="t-32 font-semibold" style={{ color: 'var(--text)' }}>
            {milestone.solvedTotal} / {milestone.target}
          </span>
          <span className="t-13" style={{ color: 'var(--text-secondary)' }}>
            {milestone.remaining} to go, {milestone.daysLeftIncludingToday} {milestone.daysLeftIncludingToday === 1 ? 'day' : 'days'}
          </span>
        </div>
        <div
          className="relative h-2.5 w-full rounded-full"
          style={{ background: 'var(--surface-muted)' }}
          role="progressbar"
          aria-valuenow={milestone.solvedTotal}
          aria-valuemin={0}
          aria-valuemax={milestone.target}
        >
          <div
            className="h-full rounded-full"
            style={{ width: `${progressPct}%`, background: 'var(--accent)' }}
          />
          {milestone.expectedPctByToday > 0 && (
            <div
              className="absolute -top-0.5 -bottom-0.5 w-[2px]"
              style={{ left: `${milestone.expectedPctByToday}%`, background: 'var(--text)' }}
              title={`Expected by today: ${milestone.dueByYesterday}`}
            />
          )}
        </div>
      </section>

      {/* All done summary card (single card with completed tasks collapsed behind "Show completed") */}
      {allDone && (
        <section
          className="surface-card p-4 flex flex-col gap-2"
          style={{ borderColor: 'var(--ok)' }}
          aria-label="Daily summary"
        >
          <p className="t-18 font-semibold" style={{ color: 'var(--ok)' }}>
            All tasks finished
          </p>
          <p className="t-15" style={{ color: 'var(--text)' }}>
            Finished {doneTasks.length} {doneTasks.length === 1 ? 'task' : 'tasks'} ({finishedMinutesToday} min).
            {solvedTodayCount > 0 ? ` +${solvedTodayCount} today.` : ''} Milestone is now {milestone.solvedTotal} of {milestone.target}.
          </p>
          <p className="t-13" style={{ color: 'var(--text-secondary)' }}>
            Tomorrow: {tomorrowSummaryText}.
          </p>
          <button
            type="button"
            onClick={() => setShowCompleted((v) => !v)}
            className="tap-target px-3 rounded-[10px] t-13 font-medium self-start cursor-pointer"
            style={{ background: 'var(--surface-muted)', color: 'var(--text)', border: 'none' }}
          >
            {showCompleted ? `Hide completed (${tasks.length})` : `Show completed (${tasks.length})`}
          </button>
        </section>
      )}

      {/* 4. Today's tasks (hidden on gap empty state, and collapsed behind "Show completed" when all done) */}
      {!(tasks.length === 0 && missedDays >= 2) && (!allDone || showCompleted) && (
        <section className="flex flex-col gap-2" aria-label="Today's tasks">
          <div className="flex items-center justify-between">
            <h2 className="t-15 font-semibold" style={{ color: 'var(--text)' }}>
              Today&apos;s tasks
            </h2>
            {tasks.length > 0 && (
              <span className="t-13" style={{ color: 'var(--text-secondary)' }}>
                {doneTasks.length} / {tasks.length}
              </span>
            )}
          </div>

          {tasks.length === 0 ? (
            <div className="surface-card p-6 flex flex-col items-center text-center gap-3">
              <p className="t-15" style={{ color: 'var(--text-secondary)' }}>
                Nothing scheduled yet.
              </p>
              <button
                type="button"
                onClick={() => {
                  setPlanSmallDefault(false);
                  setPlanOpen(true);
                }}
                className="tap-target px-6 rounded-[10px] t-15 font-medium cursor-pointer"
                style={{ background: 'var(--accent)', color: 'var(--accent-text)', border: 'none' }}
              >
                Plan my day
              </button>
            </div>
          ) : (
          <div className="surface-card divide-y" style={{ borderColor: 'var(--border)' }}>
            {(() => {
              let devGroupRendered = false;
              return tasks.map((task) => {
                if (shouldGroupDev && task.area === 'development') {
                  if (devGroupRendered) return null;
                  devGroupRendered = true;
                  return (
                    <div key="dev-video-group" style={{ borderColor: 'var(--border)' }}>
                      <button
                        type="button"
                        aria-expanded={devGroupExpanded}
                        onClick={() => setDevGroupExpanded((v) => !v)}
                        className="tap-target w-full px-3 py-2 flex items-center justify-between gap-2 text-left cursor-pointer"
                        style={{ background: 'transparent', color: 'var(--text)', border: 'none' }}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {devGroupExpanded ? (
                            <ChevronDown size={18} style={{ color: 'var(--text-secondary)', flexShrink: 0 }} />
                          ) : (
                            <ChevronRight size={18} style={{ color: 'var(--text-secondary)', flexShrink: 0 }} />
                          )}
                          <span
                            className="t-15 font-medium truncate"
                            style={{
                              color: devGroupDoneCount === devTasks.length ? 'var(--text-secondary)' : 'var(--text)',
                              textDecoration: devGroupDoneCount === devTasks.length ? 'line-through' : 'none'
                            }}
                          >
                            {devGroupLabel}
                          </span>
                        </div>
                        <span className="t-13 shrink-0" style={{ color: 'var(--text-secondary)' }}>
                          {devGroupDoneCount} / {devTasks.length}
                        </span>
                      </button>
                      {devGroupExpanded && (
                        <div className="divide-y border-t" style={{ borderColor: 'var(--border)' }}>
                          {devTasks.map((dt) => renderTaskRow(dt, true))}
                        </div>
                      )}
                    </div>
                  );
                }
                return renderTaskRow(task);
              });
            })()}
          </div>
        )}

          {skippedTasks.length > 0 && (
            <p className="t-13" style={{ color: 'var(--text-secondary)' }}>
              {skippedTasks.length} skipped today. Skipped items never count as solved.
            </p>
          )}
          {!allDone &&
            tasks.length > 0 &&
            ((dayPlanPreview.devBehind?.overdueFromEarlierWeeks ?? 0) > 0 ||
              (dayPlanPreview.coreCsBehind?.overdueFromEarlierWeeks ?? 0) > 0 ||
              (dayPlanPreview.aptitudeBehind?.overdueFromEarlierWeeks ?? 0) > 0) && (
              <div
                className="t-13 px-3 py-2 rounded-[10px] flex flex-col gap-0.5"
                style={{ background: 'var(--warn-soft)', color: 'var(--warn)' }}
              >
                {dayPlanPreview.devBehind && dayPlanPreview.devBehind.overdueFromEarlierWeeks > 0 && (
                  <span>
                    Development: {dayPlanPreview.devBehind.overdueFromEarlierWeeks} behind from earlier weeks ({dayPlanPreview.devBehind.stillBehindAfterToday} still behind after today).
                  </span>
                )}
                {dayPlanPreview.coreCsBehind && dayPlanPreview.coreCsBehind.overdueFromEarlierWeeks > 0 && (
                  <span>
                    Core CS: {dayPlanPreview.coreCsBehind.overdueFromEarlierWeeks} behind from earlier weeks.
                  </span>
                )}
                {dayPlanPreview.aptitudeBehind && dayPlanPreview.aptitudeBehind.overdueFromEarlierWeeks > 0 && (
                  <span>
                    Aptitude: {dayPlanPreview.aptitudeBehind.overdueFromEarlierWeeks} behind from earlier weeks.
                  </span>
                )}
              </div>
            )}
          {!allDone && tasks.length > 0 && dayPlanPreview.overflow.length > 0 && (
            <div
              className="px-3 py-2 rounded-[10px] t-13 flex flex-col gap-1"
              style={{ background: 'var(--surface-muted)', color: 'var(--text-secondary)' }}
            >
              <span className="font-medium" style={{ color: 'var(--text)' }}>
                Did not fit today ({dayPlanPreview.availableMinutes}m limit)
              </span>
              {dayPlanPreview.overflow.map((item, idx) => (
                <span key={`${item.sourceId ?? item.title}-ov-${idx}`}>
                  {item.title} ({item.minutes}m)
                </span>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 5. This week */}
      <section className="flex flex-col gap-2" aria-label="This week">
        <h2 className="t-15 font-semibold" style={{ color: 'var(--text)' }}>
          This week
        </h2>
        <div className="surface-card divide-y" style={{ borderColor: 'var(--border)' }}>
          {weekSummary.areas.map((a) => {
            const open = expandedArea === a.area;
            return (
              <div key={a.area} style={{ borderColor: 'var(--border)' }}>
                <button
                  type="button"
                  onClick={() => setExpandedArea(open ? null : a.area)}
                  className="tap-target w-full px-4 py-2 flex items-center justify-between gap-2 text-left cursor-pointer"
                  style={{ background: 'transparent', color: 'var(--text)', border: 'none' }}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="t-15 font-medium truncate">{a.label}</span>
                    {a.isTodayArea && (
                      <span
                        className="t-13 px-2 py-0.5 rounded-[6px]"
                        style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                      >
                        Today
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0 t-13" style={{ color: 'var(--text-secondary)' }}>
                    <span style={{ color: 'var(--text)' }}>
                      {a.done} / {a.target}
                    </span>
                    <span>{a.left} left</span>
                    <ChevronRight size={16} />
                  </div>
                </button>
                {open && (
                  <div className="px-4 pb-3 flex flex-col gap-1" style={{ background: 'var(--bg)' }}>
                    {weekAreaItems.length === 0 ? (
                      <p className="t-13 py-2" style={{ color: 'var(--text-secondary)' }}>
                        No individual items listed for this week.
                      </p>
                    ) : (
                      weekAreaItems.map((item, idx) => (
                        <div
                          key={`${item.sourceId ?? item.title}-${idx}`}
                          className="flex items-center justify-between gap-2 py-1"
                        >
                          <span className="t-13 truncate" style={{ color: 'var(--text)' }}>
                            {item.title}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              void addTask(today, {
                                sourceId: item.sourceId,
                                title: item.title,
                                area: a.area,
                                minutes: item.minutes,
                                origin: 'manual',
                                url: item.url
                              })
                            }
                            className="tap-target px-3 rounded-[10px] t-13 font-medium shrink-0 cursor-pointer"
                            style={{ background: 'var(--surface)', color: 'var(--accent)', border: '1px solid var(--border)' }}
                          >
                            Add
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* 6. Streak, next milestone, unfinished older tasks */}
      <section className="surface-card p-4 flex flex-col gap-3" aria-label="Context">
        <div className="flex items-center justify-between gap-2">
          <span className="t-13" style={{ color: 'var(--text-secondary)' }}>
            Streak
          </span>
          <span className="t-15 font-medium" style={{ color: 'var(--text)' }}>
            {streak} {streak === 1 ? 'day' : 'days'}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2 border-t pt-3" style={{ borderColor: 'var(--border)' }}>
          <span className="t-13" style={{ color: 'var(--text-secondary)' }}>
            Next milestone
          </span>
          <span className="t-15 font-medium text-right" style={{ color: 'var(--text)' }}>
            {milestone.nextMilestoneLabel} · {formatShortDate(milestone.nextMilestoneEndDate)}
          </span>
        </div>
        {dueFollowUps.length > 0 && (
          <div className="border-t pt-3 flex flex-col gap-1.5" style={{ borderColor: 'var(--border)' }}>
            <span className="t-13 font-medium" style={{ color: 'var(--warn)' }}>
              Follow-ups due ({dueFollowUps.length})
            </span>
            {dueFollowUps.map((app) => (
              <span key={app.id} className="t-13" style={{ color: 'var(--text)' }}>
                {app.company} — {app.role}
              </span>
            ))}
          </div>
        )}
        {olderTasks.length > 0 && (
          <div className="border-t pt-3 flex flex-col gap-2" style={{ borderColor: 'var(--border)' }}>
            <span className="t-13 font-medium" style={{ color: 'var(--text-secondary)' }}>
              Unfinished earlier this week
            </span>
            {olderTasks.map(({ date: d, task }) => (
              <div key={`${d}-${task.id}`} className="flex items-center justify-between gap-2">
                <span className="t-13 truncate" style={{ color: 'var(--text)' }}>
                  {formatShortDate(d)} · {task.title}
                </span>
                <button
                  type="button"
                  onClick={() => void moveTaskToDate(d, today, task)}
                  className="tap-target px-3 rounded-[10px] t-13 font-medium shrink-0 cursor-pointer"
                  style={{ background: 'var(--surface-muted)', color: 'var(--text)', border: 'none' }}
                >
                  Move here
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <AddTaskModal open={addOpen} onClose={() => setAddOpen(false)} />
      <PlanMyDayModal
        open={planOpen}
        initialSmallDay={planSmallDefault}
        onClose={() => setPlanOpen(false)}
      />

      {/* Skip dialog */}
      {skippingTask && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(15,20,30,0.45)' }}
          onClick={() => setSkippingTask(null)}
        >
          <form
            className="surface-card w-full max-w-sm p-4 flex flex-col gap-3"
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              void skipTask(today, skippingTask, skipReason);
              setSkippingTask(null);
            }}
          >
            <h3 className="t-18 font-semibold" style={{ color: 'var(--text)' }}>
              Skip task
            </h3>
            <input
              type="text"
              value={skipReason}
              onChange={(e) => setSkipReason(e.target.value)}
              placeholder="Short reason (optional)"
              className="tap-target px-3 rounded-[10px]"
              style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSkippingTask(null)}
                className="tap-target px-4 rounded-[10px] cursor-pointer"
                style={{ background: 'var(--surface-muted)', color: 'var(--text)', border: 'none' }}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="tap-target px-4 rounded-[10px] font-medium cursor-pointer"
                style={{ background: 'var(--accent)', color: 'var(--accent-text)', border: 'none' }}
              >
                Skip
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit task dialog */}
      {editingTask && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(15,20,30,0.45)' }}
          onClick={() => setEditingTask(null)}
        >
          <form
            className="surface-card w-full max-w-sm p-4 flex flex-col gap-3"
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              void editTask(today, editingTask.id, {
                title: editTitle.trim() || editingTask.title,
                minutes: Math.max(1, Number(editMinutes) || editingTask.minutes)
              });
              setEditingTask(null);
            }}
          >
            <h3 className="t-18 font-semibold" style={{ color: 'var(--text)' }}>
              Edit task
            </h3>
            <input
              type="text"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              className="tap-target px-3 rounded-[10px]"
              style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
            />
            <input
              type="number"
              min={1}
              max={480}
              value={editMinutes}
              onChange={(e) => setEditMinutes(Number(e.target.value))}
              className="tap-target px-3 rounded-[10px]"
              style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingTask(null)}
                className="tap-target px-4 rounded-[10px] cursor-pointer"
                style={{ background: 'var(--surface-muted)', color: 'var(--text)', border: 'none' }}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="tap-target px-4 rounded-[10px] font-medium cursor-pointer"
                style={{ background: 'var(--accent)', color: 'var(--accent-text)', border: 'none' }}
              >
                Save
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
