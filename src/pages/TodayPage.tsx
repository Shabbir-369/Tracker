import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  ExternalLink,
  Play,
  Plus,
  RotateCcw,
} from 'lucide-react';
import { useTracker } from '../data/repository';
import { addDaysIST, formatISTDisplay, isSundayIST, todayIST } from '../engine/dates';
import {
  buildCompactDay,
  buildDaySchedule,
  findWeekForDate,
  isTaskCompleted,
  type ScheduledTask,
} from '../engine/scheduler';
import { extractSlug, indexCurriculumBySlug, summarizeProblemSessions } from '../engine/dsa';
import { computeRunningStatus, evaluatePlanRules } from '../engine/analytics';
import type { LogSheetKind, LogSheetPrefill } from '../components/LogSheet';
import { Button } from '../ui/Button';
import { Input, Textarea } from '../ui/Input';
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
    startTimer,
    addPlanChange,
    upsertLog,
  } = useTracker();
  const { showToast } = useToast();

  const [selectedDate, setSelectedDate] = useState<string>(() => todayIST());
  const [compactMode, setCompactMode] = useState(false);
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);
  const [skipTaskId, setSkipTaskId] = useState<string | null>(null);
  const [skipReason, setSkipReason] = useState('');
  const [showBacklog, setShowBacklog] = useState(false);
  const [revealedMistakes, setRevealedMistakes] = useState<Record<string, boolean>>({});

  // Sunday review state (shown on Today when selectedDate is Sunday)
  const [workedWell, setWorkedWell] = useState('');
  const [slowedDown, setSlowedDown] = useState('');
  const [nextFocus, setNextFocus] = useState('');

  const semantics = db.settings.statusSemantics;
  const curriculumBySlug = useMemo(
    () => indexCurriculumBySlug(db.curriculum),
    [db.curriculum]
  );

  const schedule = useMemo(() => {
    if (!effectivePlan) return null;
    return buildDaySchedule(selectedDate, effectivePlan, db.sessions, db.daily, semantics);
  }, [selectedDate, effectivePlan, db.sessions, db.daily, semantics]);

  const running = useMemo(() => {
    if (!effectivePlan) return null;
    return computeRunningStatus(selectedDate, effectivePlan, db.sessions, semantics);
  }, [selectedDate, effectivePlan, db.sessions, semantics]);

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

  if (!effectivePlan || !schedule || !running) {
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
    if (task.area === 'setup') {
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
      title: task.area === 'dsa_new' || task.area === 'dsa_resolve' ? undefined : task.detail || task.title,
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

  const handleApproveRule = async () => {
    const rule = rules[0];
    if (!rule?.proposedChange) return;
    await addPlanChange(rule.proposedChange);
    showToast('Plan updated from suggestion', { tone: 'success' });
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
      if (s.firstSolvedDate && s.firstSolvedDate >= currentWeek.start && s.firstSolvedDate <= currentWeek.end) {
        solvedInWeek++;
      }
    }
    return { planned, done, solvedInWeek };
  })();

  const handleSaveSundayReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentWeek) return;
    const id = `rev_${currentWeek.week}_${selectedDate}`;
    await upsertLog('reviews', id, {
      id,
      weekNumber: currentWeek.week,
      date: selectedDate,
      workedWell: workedWell.trim(),
      slowedDown: slowedDown.trim(),
      nextWeekFocus: nextFocus.trim(),
      acceptedSuggestions: [],
      createdAt: Date.now(),
    });
    setWorkedWell('');
    setSlowedDown('');
    setNextFocus('');
    showToast('Sunday review saved', { tone: 'success' });
  };

  return (
    <div className="max-w-[760px] mx-auto space-y-6">
      {/* 1. Date and Status Line + Single Main Log Button */}
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-[24px] font-semibold tracking-tight">
              {schedule.mode === 'pre_start'
                ? `${schedule.countdownDays} days to start`
                : formatISTDisplay(selectedDate)}
            </h1>
            <span
              className={`text-[13px] font-medium px-2 py-0.5 rounded-[var(--radius)] tabular ${
                running.state === 'late'
                  ? 'text-[var(--status-red)] bg-[var(--status-red-bg)]'
                  : 'text-[var(--status-green)] bg-[var(--status-green-bg)]'
              }`}
            >
              {running.label}
            </span>
          </div>
          <div className="flex items-center gap-3 mt-1 text-[13px] text-[var(--text-muted)]">
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              aria-label="Select date"
              className="bg-transparent border-b border-[var(--border)] text-[13px] tabular focus:outline-none focus:border-[var(--accent)]"
            />
            {schedule.activeEvent && <span>· {schedule.activeEvent.name}</span>}
            {schedule.week && <span>· Week {schedule.week.week}</span>}
            <button
              type="button"
              onClick={() => setCompactMode((v) => !v)}
              className={`inline-flex items-center gap-1 hover:text-[var(--text)] ${
                compactMode ? 'text-[var(--accent)] font-medium' : ''
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>{compactMode ? '45m mode' : '45m'}</span>
            </button>
          </div>
        </div>

        <Button variant="primary" onClick={() => onOpenLogSheet({ date: selectedDate })}>
          <Plus className="w-4 h-4" /> Log
        </Button>
      </header>

      {/* 2. One Progress Bar for the Day */}
      <div className="space-y-1.5">
        <div className="flex justify-between text-[13px] text-[var(--text-muted)] tabular">
          <span>
            {doneCount} of {visibleTasks.length} completed
          </span>
          <span>{progressPct}%</span>
        </div>
        <div className="h-1.5 w-full bg-[var(--surface-subtle)] rounded-full overflow-hidden">
          <div
            className="h-full bg-[var(--accent)] transition-all duration-200"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {/* 3. One Suggestion at a Time (only when a rule fires) */}
      {rules.length > 0 && (
        <div className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius)] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-[13px]">
          <div className="min-w-0 flex-1">
            <span className="font-medium">{rules[0]!.title}:</span>{' '}
            <span className="text-[var(--text-muted)]">{rules[0]!.explanation}</span>
          </div>
          {rules[0]!.proposedChange && (
            <Button size="sm" onClick={() => void handleApproveRule()}>
              {rules[0]!.actionLabel}
            </Button>
          )}
        </div>
      )}

      {/* 4. Ordered Tasks (title, time estimate, Done, Skip; details expand on tap) */}
      <section
        aria-label="Daily tasks"
        className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius)] divide-y divide-[var(--border)]"
      >
        {visibleTasks.map((task) => {
          const entry = dayLog?.tasks?.[task.id];
          const isDone = isTaskCompleted(task, dayLog);
          const isSkipped = entry?.status === 'skipped';
          const isExpanded = expandedTaskId === task.id;
          const isDsaTask = task.area === 'dsa_new' || task.area === 'dsa_resolve';

          return (
            <div key={task.id} className="px-4 py-3 space-y-2">
              <div className="flex items-center justify-between gap-3">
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
                  {isSkipped && (
                    <span className="text-[13px] text-[var(--text-muted)] truncate">
                      ({entry?.reason})
                    </span>
                  )}
                </button>

                <div className="flex items-center gap-2 shrink-0">
                  {isSkipped || (!isDsaTask && isDone) ? (
                    <Button size="sm" variant="ghost" onClick={() => void handleUndoTask(task)}>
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
                      <Button size="sm" onClick={() => handleDoneClick(task)}>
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
                        const status =
                          indexed?.problem.latestStatus ||
                          db.settings.statuses[0] ||
                          'Not Touched';
                        const mistakeSession = indexed
                          ? Object.values(db.sessions).find(
                              (s) => !s.deletedAt && s.problemId === indexed.problemId && s.mistakeNote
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
                                  })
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
        })}
      </section>

      {/* 5. Backlog as One Quiet Line with Count */}
      {schedule.backlog.length > 0 && (
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => setShowBacklog((v) => !v)}
            className="text-[13px] text-[var(--text-muted)] hover:text-[var(--text)] flex items-center gap-1.5"
          >
            {showBacklog ? (
              <ChevronDown className="w-3.5 h-3.5" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5" />
            )}
            <span>Backlog: {schedule.backlog.length} uncompleted task(s) from earlier days</span>
          </button>

          {showBacklog && (
            <div className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius)] divide-y divide-[var(--border)] text-[13px]">
              {schedule.backlog.slice(0, 8).map((b) => (
                <div
                  key={`${b.date}_${b.task.id}`}
                  className="px-4 py-2 flex items-center justify-between gap-2"
                >
                  <span>
                    <span className="text-[var(--text-muted)] tabular mr-2">{b.date}</span>
                    <span className="font-medium">{b.task.title}</span>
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
        </div>
      )}

      {/* 6. On Sunday, Weekly Review Appears Here */}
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
        </section>
      )}
    </div>
  );
}
