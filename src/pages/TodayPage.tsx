import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Play,
  Pause,
  Square,
  Check,
  SkipForward,
  RotateCcw,
  Clock,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  Eye,
} from 'lucide-react';
import { useTracker } from '../data/repository';
import { formatISTDisplay, todayIST } from '../engine/dates';
import { buildCompactDay, buildDaySchedule, type ScheduledTask } from '../engine/scheduler';
import {
  computeHintFreeShare,
  extractSlug,
  indexCurriculumBySlug,
} from '../engine/dsa';
import { computeRunningStatus } from '../engine/analytics';
import { RouteLine } from '../components/RouteLine';
import type { ProblemStatus } from '../types/tracker';

function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  return [h, m, rem].map((v) => String(v).padStart(2, '0')).join(':');
}

export function TodayPage() {
  const {
    db,
    effectivePlan,
    updateDailyTask,
    saveRecording,
    toggleGithubCommit,
    logProblemSession,
    startProblemTimer,
    toggleTimerPause,
    stopAndSaveTimer,
    discardTimer,
  } = useTracker();

  const [selectedDate, setSelectedDate] = useState<string>(() => todayIST());
  const [compactMode, setCompactMode] = useState(false);
  const [showCalc, setShowCalc] = useState(false);
  const [skipTaskId, setSkipTaskId] = useState<string | null>(null);
  const [skipReason, setSkipReason] = useState('');
  const [revealedMistakes, setRevealedMistakes] = useState<Record<string, boolean>>({});
  const [recWpm, setRecWpm] = useState('');
  const [recFix, setRecFix] = useState('');
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    if (!db.activeTimer || db.activeTimer.isPaused) return;
    const id = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [db.activeTimer]);

  const schedule = useMemo(() => {
    if (!effectivePlan) return null;
    return buildDaySchedule(selectedDate, effectivePlan, db.sessions, db.daily);
  }, [selectedDate, effectivePlan, db.sessions, db.daily]);

  const runningStatus = useMemo(() => {
    if (!effectivePlan) return null;
    return computeRunningStatus(selectedDate, effectivePlan, db.sessions);
  }, [selectedDate, effectivePlan, db.sessions]);

  const hintFree = useMemo(() => computeHintFreeShare(db.sessions), [db.sessions]);
  const curriculumBySlug = useMemo(
    () => indexCurriculumBySlug(db.curriculum),
    [db.curriculum]
  );

  const activeTimerSeconds = useMemo(() => {
    const t = db.activeTimer;
    if (!t) return 0;
    let total = Number(t.elapsedBeforeRun || 0);
    if (!t.isPaused && t.runningSince) {
      total += Math.floor((nowTick - Number(t.runningSince)) / 1000);
    }
    return Math.max(0, total);
  }, [db.activeTimer, nowTick]);

  if (!effectivePlan || !schedule || !runningStatus) {
    return (
      <div className="space-y-4">
        <header className="pb-4 border-b border-[var(--rule)]">
          <h1 className="font-display text-2xl sm:text-3xl font-bold">Today</h1>
          <p className="text-sm text-[var(--ink-muted)] mt-1">
            Import your <code>plan-seed.json</code> in Settings to activate your 2027 timetable.
          </p>
        </header>
        <div className="border border-[var(--rule)] bg-[var(--surface)] rounded-[var(--radius-sm)] p-5 space-y-3">
          <p className="text-sm">
            No plan loaded yet. Upload <code>plan-seed.json</code> once in Settings — it stays
            private in your database and is never bundled into the app.
          </p>
          <Link
            to="/settings"
            className="inline-flex items-center px-3 py-2 text-sm font-semibold bg-[var(--route-blue)] text-white rounded-[var(--radius-sm)]"
          >
            Go to Settings to import plan
          </Link>
        </div>
      </div>
    );
  }

  const dayLog = db.daily[selectedDate];
  const visibleTasks: ScheduledTask[] = compactMode
    ? buildCompactDay(schedule, 45)
    : schedule.tasks;

  const doneCount = visibleTasks.filter(
    (t) => dayLog?.tasks?.[t.id]?.status === 'done'
  ).length;

  const handleMarkDone = async (task: ScheduledTask) => {
    await updateDailyTask(selectedDate, {
      taskId: task.id,
      status: 'done',
      completedAt: Date.now(),
      minutes: task.estimateMinutes,
    });
  };

  const handleSkipSubmit = async (task: ScheduledTask) => {
    await updateDailyTask(selectedDate, {
      taskId: task.id,
      status: 'skipped',
      reason: skipReason.trim() || 'No reason given',
      completedAt: Date.now(),
    });
    setSkipTaskId(null);
    setSkipReason('');
  };

  const handleUndo = async (task: ScheduledTask) => {
    await updateDailyTask(selectedDate, {
      taskId: task.id,
      status: 'pending',
    });
  };

  const handleProblemTick = async (
    slug: string,
    url: string,
    status: ProblemStatus
  ) => {
    const prettyName = slug
      .split('-')
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');
    await logProblemSession({
      slug,
      problemName: prettyName,
      url,
      status,
      durationSeconds: 1500,
      mode: 'manual',
    });
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <header className="pb-4 border-b border-[var(--rule)] flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
            {schedule.mode === 'pre_start'
              ? `Starts in ${schedule.countdownDays} day${schedule.countdownDays === 1 ? '' : 's'}`
              : 'Today'}
          </h1>
          <div className="flex flex-wrap items-center gap-3 text-sm text-[var(--ink-muted)] mt-1">
            <span className="tabular">{formatISTDisplay(selectedDate)}</span>
            {schedule.activeEvent && (
              <span className="px-2 py-0.5 text-xs font-semibold border border-[var(--station-yellow)] bg-[var(--station-yellow)] text-[var(--station-yellow-ink)] rounded-[2px]">
                {schedule.activeEvent.name}
              </span>
            )}
            {schedule.week && (
              <span className="font-display font-semibold">
                Week {schedule.week.week} · {schedule.week.dsaTopic}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <label className="text-xs text-[var(--ink-muted)] flex items-center gap-1.5">
            <span>Date</span>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="px-2 py-1 text-xs border border-[var(--rule)] bg-[var(--surface)] rounded-[var(--radius-sm)] tabular"
            />
          </label>
          <button
            type="button"
            onClick={() => setCompactMode((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold border rounded-[var(--radius-sm)] ${
              compactMode
                ? 'border-[var(--route-blue)] bg-[var(--route-blue-bg)] text-[var(--route-blue)]'
                : 'border-[var(--rule)] bg-[var(--surface)] text-[var(--ink)]'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>{compactMode ? '45-min mode on' : 'I only have 45 min'}</span>
          </button>
        </div>
      </header>

      {/* Railway Route Line */}
      <RouteLine
        actualSolved={runningStatus.actualSolved}
        expectedByToday={runningStatus.expectedByToday}
        monthlyTargets={effectivePlan.monthlyTargets}
        statusLabel={runningStatus.label}
        statusState={runningStatus.state}
      />

      {/* Running status + Hint-free share bar */}
      <div className="border border-[var(--rule)] bg-[var(--surface)] rounded-[var(--radius-sm)] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-sm">
        <div className="flex flex-wrap items-center gap-4">
          <button
            type="button"
            onClick={() => setShowCalc((v) => !v)}
            className="inline-flex items-center gap-1 font-medium text-[var(--ink)] hover:text-[var(--route-blue)]"
          >
            <span>Status: {runningStatus.label}</span>
            {showCalc ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
          <span className="text-[var(--ink-muted)] tabular">
            Hint-free share:{' '}
            <strong
              className={
                hintFree.sharePct >= db.settings.thresholds.hintFreeTargetPct
                  ? 'text-[var(--on-time)]'
                  : 'text-[var(--late)]'
              }
            >
              {hintFree.sharePct}%
            </strong>{' '}
            (target {db.settings.thresholds.hintFreeTargetPct}%+)
          </span>
        </div>
        <div className="text-xs text-[var(--ink-muted)] tabular">
          {doneCount}/{visibleTasks.length} tasks done · {schedule.totalMinutes} min planned
        </div>
      </div>

      {showCalc && (
        <div className="border border-[var(--rule)] bg-[var(--surface-alt)] rounded-[var(--radius-sm)] px-4 py-2.5 text-xs text-[var(--ink-muted)] tabular">
          {runningStatus.calculationNote}
        </div>
      )}

      {/* Active Shared Timer Banner */}
      {db.activeTimer && (
        <div className="border-2 border-[var(--route-blue)] bg-[var(--surface)] rounded-[var(--radius-sm)] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs text-[var(--route-blue)] font-semibold">
              Live timer (synced with /dsa/)
            </div>
            <div className="font-display font-bold text-base">
              {db.activeTimer.problemName || db.activeTimer.label || 'Study session'}
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="font-mono text-xl font-bold tabular">
              {formatClock(activeTimerSeconds)}
            </span>
            <button
              type="button"
              onClick={() => void toggleTimerPause()}
              className="px-2.5 py-1.5 text-xs font-semibold border border-[var(--rule)] rounded-[var(--radius-sm)] inline-flex items-center gap-1"
            >
              {db.activeTimer.isPaused ? (
                <>
                  <Play className="w-3.5 h-3.5" /> Resume
                </>
              ) : (
                <>
                  <Pause className="w-3.5 h-3.5" /> Pause
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => void stopAndSaveTimer('Solved')}
              className="px-2.5 py-1.5 text-xs font-semibold bg-[var(--on-time)] text-white rounded-[var(--radius-sm)] inline-flex items-center gap-1"
            >
              <Square className="w-3.5 h-3.5" /> Save as Solved
            </button>
            <button
              type="button"
              onClick={() => void discardTimer()}
              className="px-2 py-1.5 text-xs text-[var(--late)] hover:underline"
            >
              Discard
            </button>
          </div>
        </div>
      )}

      {/* Ordered Timetable */}
      <section aria-label="Today's timetable" className="border border-[var(--rule)] bg-[var(--surface)] rounded-[var(--radius-sm)] divide-y divide-[var(--rule)]">
        {visibleTasks.map((task) => {
          const completion = dayLog?.tasks?.[task.id];
          const isDone = completion?.status === 'done';
          const isSkipped = completion?.status === 'skipped';

          return (
            <div key={task.id} className="px-4 py-3.5 space-y-2.5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2.5">
                    <span className="font-display text-xs font-semibold text-[var(--ink-muted)] tabular w-12 shrink-0">
                      {task.estimateMinutes}m
                    </span>
                    <span
                      className={`font-semibold text-sm ${
                        isDone ? 'line-through text-[var(--ink-muted)]' : 'text-[var(--ink)]'
                      }`}
                    >
                      {task.title}
                    </span>
                    {isSkipped && (
                      <span className="text-xs px-1.5 py-0.5 bg-[var(--surface-alt)] border border-[var(--rule)] rounded-[2px] text-[var(--ink-muted)]">
                        Skipped: {completion?.reason}
                      </span>
                    )}
                  </div>
                  {task.detail && (
                    <p className="text-xs text-[var(--ink-muted)] mt-0.5 pl-[58px]">
                      {task.detail}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {isDone || isSkipped ? (
                    <button
                      type="button"
                      onClick={() => void handleUndo(task)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border border-[var(--rule)] rounded-[var(--radius-sm)] text-[var(--ink-muted)] hover:text-[var(--ink)]"
                    >
                      <RotateCcw className="w-3 h-3" /> Undo
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleMarkDone(task)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold bg-[var(--on-time)] text-white rounded-[var(--radius-sm)]"
                      >
                        <Check className="w-3.5 h-3.5" /> Done
                      </button>
                      <button
                        type="button"
                        onClick={() => setSkipTaskId(task.id)}
                        className="inline-flex items-center gap-1 px-2 py-1 text-xs border border-[var(--rule)] rounded-[var(--radius-sm)] text-[var(--ink-muted)] hover:text-[var(--ink)]"
                      >
                        <SkipForward className="w-3 h-3" /> Skip
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Skip Reason Input */}
              {skipTaskId === task.id && (
                <div className="pl-[58px] flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={skipReason}
                    onChange={(e) => setSkipReason(e.target.value)}
                    placeholder="Reason for skipping..."
                    className="flex-1 min-w-[200px] px-2.5 py-1 text-xs border border-[var(--rule)] bg-[var(--paper)] rounded-[var(--radius-sm)]"
                  />
                  <button
                    type="button"
                    onClick={() => void handleSkipSubmit(task)}
                    className="px-2.5 py-1 text-xs font-semibold bg-[var(--ink)] text-[var(--paper)] rounded-[var(--radius-sm)]"
                  >
                    Confirm skip
                  </button>
                  <button
                    type="button"
                    onClick={() => setSkipTaskId(null)}
                    className="px-2 py-1 text-xs text-[var(--ink-muted)]"
                  >
                    Cancel
                  </button>
                </div>
              )}

              {/* DSA Problems inside task */}
              {task.problems && task.problems.length > 0 && (
                <div className="pl-[58px] space-y-1.5">
                  {task.problems.map((prob) => {
                    const slug = extractSlug(prob.slug || prob.url);
                    const indexed = curriculumBySlug.get(slug);
                    const status = indexed?.problem.latestStatus || 'Not Touched';
                    const latestSession = indexed
                      ? Object.values(db.sessions).find(
                          (s) => s.problemId === indexed.problemId && s.mistakeNote
                        )
                      : undefined;
                    const mistakeShown = !!revealedMistakes[slug];

                    return (
                      <div
                        key={slug}
                        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border border-[var(--rule)] bg-[var(--paper)] rounded-[var(--radius-sm)] text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-mono font-semibold text-[var(--ink-muted)] tabular">
                            #{prob.number}
                          </span>
                          <a
                            href={prob.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-semibold text-[var(--route-blue)] hover:underline inline-flex items-center gap-1 truncate"
                          >
                            <span>{indexed?.problem.name || prob.slug}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>
                          <span className="px-1.5 py-0.5 border border-[var(--rule)] rounded-[2px] text-[11px] text-[var(--ink-muted)]">
                            {status}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1">
                          {latestSession?.mistakeNote && (
                            <button
                              type="button"
                              onClick={() =>
                                setRevealedMistakes((prev) => ({
                                  ...prev,
                                  [slug]: !prev[slug],
                                }))
                              }
                              className="inline-flex items-center gap-1 px-2 py-0.5 border border-[var(--rule)] rounded-[2px] text-[var(--ink-muted)]"
                            >
                              <Eye className="w-3 h-3" />
                              {mistakeShown ? latestSession.mistakeNote : 'Mistake note'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              void startProblemTimer({
                                slug,
                                problemName: indexed?.problem.name || prob.slug,
                                url: prob.url,
                              })
                            }
                            className="px-2 py-0.5 border border-[var(--rule)] rounded-[2px] hover:bg-[var(--surface)]"
                            title="Start shared timer"
                          >
                            ▶ Timer
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleProblemTick(slug, prob.url, 'Solved')}
                            className="px-2 py-0.5 border border-[var(--on-time)] text-[var(--on-time)] rounded-[2px] hover:bg-[var(--on-time-bg)] font-semibold"
                          >
                            Solved
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void handleProblemTick(slug, prob.url, 'Solved with Hint')
                            }
                            className="px-2 py-0.5 border border-[var(--rule)] text-[var(--ink-muted)] rounded-[2px] hover:bg-[var(--surface)]"
                          >
                            Hint
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Recording quick log inline */}
              {task.area === 'recording' && (
                <div className="pl-[58px] flex flex-wrap items-center gap-2 text-xs">
                  <input
                    type="number"
                    min={0}
                    max={300}
                    placeholder="WPM"
                    value={recWpm || (dayLog?.recording?.wpm ?? '')}
                    onChange={(e) => setRecWpm(e.target.value)}
                    className="w-20 px-2 py-1 border border-[var(--rule)] bg-[var(--paper)] rounded-[var(--radius-sm)] tabular"
                  />
                  <input
                    type="text"
                    placeholder="One fix for next recording"
                    value={recFix || (dayLog?.recording?.oneFix ?? '')}
                    onChange={(e) => setRecFix(e.target.value)}
                    className="flex-1 min-w-[180px] px-2.5 py-1 border border-[var(--rule)] bg-[var(--paper)] rounded-[var(--radius-sm)]"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      void saveRecording(selectedDate, {
                        done: true,
                        wpm: recWpm ? Number(recWpm) : undefined,
                        oneFix: recFix.trim() || undefined,
                      })
                    }
                    className="px-2.5 py-1 border border-[var(--rule)] bg-[var(--surface-alt)] rounded-[var(--radius-sm)] font-semibold"
                  >
                    Save clip log
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </section>

      {/* Daily GitHub Commit Check */}
      <div className="border border-[var(--rule)] bg-[var(--surface)] rounded-[var(--radius-sm)] px-4 py-3 flex items-center justify-between text-sm">
        <label className="flex items-center gap-2.5 cursor-pointer">
          <input
            type="checkbox"
            checked={!!dayLog?.githubCommit}
            onChange={(e) => void toggleGithubCommit(selectedDate, e.target.checked)}
            className="w-4 h-4 accent-[var(--on-time)]"
          />
          <span>Pushed today&apos;s code / notes to GitHub</span>
        </label>
        <a
          href="/dsa/"
          className="text-xs font-semibold text-[var(--route-blue)] hover:underline"
        >
          Open full DSA curriculum →
        </a>
      </div>

      {/* Backlog (never auto-moved) */}
      {schedule.backlog.length > 0 && (
        <section className="border border-[var(--rule)] bg-[var(--surface)] rounded-[var(--radius-sm)] p-4 space-y-2">
          <div className="flex items-baseline justify-between">
            <h2 className="font-display text-sm font-bold">
              Backlog ({schedule.backlog.length} unscheduled from earlier days)
            </h2>
            <span className="text-xs text-[var(--ink-muted)]">
              Missed work stays here until you reschedule or drop it.
            </span>
          </div>
          <div className="divide-y divide-[var(--rule)]">
            {schedule.backlog.slice(0, 6).map((b) => (
              <div
                key={`${b.date}_${b.task.id}`}
                className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div>
                  <span className="font-mono text-[var(--ink-muted)] mr-2 tabular">{b.date}</span>
                  <span className="font-medium">{b.task.title}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      void updateDailyTask(b.date, {
                        taskId: b.task.id,
                        status: 'rescheduled',
                        rescheduledTo: selectedDate,
                      })
                    }
                    className="px-2 py-0.5 border border-[var(--route-blue)] text-[var(--route-blue)] rounded-[2px]"
                  >
                    Move to today
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void updateDailyTask(b.date, {
                        taskId: b.task.id,
                        status: 'dropped',
                        reason: 'Dropped from backlog',
                      })
                    }
                    className="px-2 py-0.5 border border-[var(--rule)] text-[var(--ink-muted)] rounded-[2px]"
                  >
                    Drop
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
