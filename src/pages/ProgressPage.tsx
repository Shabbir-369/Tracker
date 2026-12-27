import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useTracker } from '../data/repository';
import { addDaysIST, toISTDateKey, todayIST } from '../engine/dates';
import {
  computeHintFreeShare,
  computeProblemStatusOverview,
  computeStudyStreak,
  summarizeProblemSessions,
} from '../engine/dsa';
import {
  compute14DayForecast,
  computeRecoveryOptions,
  computeRunningStatus,
} from '../engine/analytics';
import { buildDaySchedule, isTaskCompleted } from '../engine/scheduler';
import { SimpleBarChart, SimpleLineChart } from '../ui/Chart';
import { EmptyState } from '../ui/EmptyState';
import { Button } from '../ui/Button';

export function ProgressPage() {
  const { db, effectivePlan } = useTracker();
  const today = todayIST();
  const semantics = db.settings.statusSemantics;
  const [openWeek, setOpenWeek] = useState<number | null>(null);

  const summaries = useMemo(
    () => summarizeProblemSessions(db.sessions, semantics, today),
    [db.sessions, semantics, today]
  );
  const hintFree = useMemo(
    () => computeHintFreeShare(db.sessions, semantics, today),
    [db.sessions, semantics, today]
  );
  const streak = useMemo(
    () => computeStudyStreak(db.sessions, today),
    [db.sessions, today]
  );

  const running = useMemo(
    () =>
      effectivePlan
        ? computeRunningStatus(today, effectivePlan, db.sessions, semantics)
        : null,
    [today, effectivePlan, db.sessions, semantics]
  );

  const forecast = useMemo(
    () =>
      effectivePlan
        ? compute14DayForecast(today, effectivePlan, db.sessions, semantics)
        : null,
    [today, effectivePlan, db.sessions, semantics]
  );

  const recovery = useMemo(
    () =>
      running && running.deltaProblems < 0
        ? computeRecoveryOptions(Math.abs(running.deltaProblems))
        : [],
    [running]
  );

  // Study hours, 12-week velocity, and 26-week heatmap
  const { totalHours, dayMinutes, weeklyBars } = useMemo(() => {
    let sec = 0;
    const map: Record<string, number> = {};
    for (const s of Object.values(db.sessions || {})) {
      if (!s || s.deletedAt) continue;
      const d = toISTDateKey(Number(s.startedAt));
      const dur = Number(s.durationSeconds || 0);
      sec += dur;
      map[d] = (map[d] || 0) + Math.round(dur / 60);
    }

    const bars: { label: string; value: number }[] = [];
    for (let i = 7; i >= 0; i--) {
      const start = addDaysIST(today, -i * 7 - 6);
      let mins = 0;
      for (let j = 0; j < 7; j++) {
        mins += map[addDaysIST(start, j)] || 0;
      }
      bars.push({ label: start.slice(5), value: mins });
    }

    return {
      totalHours: (sec / 3600).toFixed(1),
      dayMinutes: map,
      weeklyBars: bars,
    };
  }, [db.sessions, today]);

  const heatmapDays = useMemo(() => {
    const out: { date: string; mins: number }[] = [];
    for (let i = 83; i >= 0; i--) {
      const d = addDaysIST(today, -i);
      out.push({ date: d, mins: dayMinutes[d] || 0 });
    }
    return out;
  }, [today, dayMinutes]);

  const statusMix = useMemo(
    () =>
      computeProblemStatusOverview(
        db.curriculum,
        db.sessions,
        semantics,
        db.settings.statuses,
        today
      ),
    [db.curriculum, db.sessions, semantics, db.settings.statuses, today]
  );

  const pastReviews = useMemo(
    () =>
      Object.values(db.logs.reviews || {}).sort(
        (a, b) => Number(b.createdAt) - Number(a.createdAt)
      ),
    [db.logs.reviews]
  );

  if (!effectivePlan || !db.plan.base) {
    return (
      <div className="space-y-6">
        <header className="pb-4 border-b border-[var(--border)]">
          <h1 className="text-[24px] font-semibold tracking-tight">Progress</h1>
        </header>
        <EmptyState
          title="Import your plan first"
          description="Upload plan-seed.json in Settings to see targets and forecasts."
          action={
            <Link to="/settings">
              <Button variant="primary">Open Settings</Button>
            </Link>
          }
        />
      </div>
    );
  }

  const months = effectivePlan.monthlyTargets.map((m, i) => {
    const baseNum = parseInt(db.plan.base!.monthlyTargets[i]?.DSA || '0', 10) || 0;
    const curNum = parseInt(m.DSA, 10) || 0;
    const monthEnd = `2027-${String(i + 1).padStart(2, '0')}-31`;
    let actual = 0;
    for (const s of summaries.values()) {
      if (s.firstSolvedDate && s.firstSolvedDate <= monthEnd) actual++;
    }
    return { label: m['End of'], base: baseNum, current: curNum, actual };
  });

  const sqlDone = Object.keys(db.logs.sql || {}).length;
  const aptLogs = Object.values(db.logs.aptitude || {});
  const aptAttempted = aptLogs.reduce((s, a) => s + a.attempted, 0);
  const aptCorrect = aptLogs.reduce((s, a) => s + a.correct, 0);
  const aptAcc = aptAttempted > 0 ? Math.round((aptCorrect / aptAttempted) * 100) : 0;
  const apps = Object.values(db.logs.applications || {});
  const sentApps = apps.filter((a) => a.stage !== 'to_apply');
  const repliedApps = sentApps.filter((a) =>
    ['oa', 'interview', 'offer', 'rejected'].includes(a.stage)
  );
  const replyRate =
    sentApps.length > 0 ? Math.round((repliedApps.length / sentApps.length) * 100) : 0;
  const prsMerged = Object.values(db.logs.prs || {}).filter(
    (p) => p.status === 'merged'
  ).length;
  const devHours = (
    Object.values(db.logs.development || {}).reduce((s, d) => s + d.minutes, 0) / 60
  ).toFixed(1);

  return (
    <div className="space-y-6">
      <header className="pb-4 border-b border-[var(--border)] flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h1 className="text-[24px] font-semibold tracking-tight">Progress</h1>
          <p className="text-[13px] text-[var(--text-muted)]">
            {running?.label} · {streak.current}d streak (longest {streak.longest}d) · {totalHours}h logged
          </p>
        </div>
        {forecast && (
          <div className="text-[13px] text-[var(--text-muted)] tabular">
            14d pace: <strong className="text-[var(--text)]">{forecast.pacePerDay}/day</strong>
            {forecast.projectedDate && ` · Next halt ${forecast.projectedDate}`}
          </div>
        )}
      </header>

      {/* Recovery Options if behind */}
      {recovery.length > 0 && (
        <section className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius)] p-4 space-y-2">
          <div className="text-[15px] font-medium text-[var(--status-red)]">
            Recovery options ({Math.abs(running!.deltaProblems)} problems behind)
          </div>
          <div className="grid sm:grid-cols-3 gap-3 text-[13px]">
            {recovery.map((opt) => (
              <div
                key={opt.id}
                className="p-3 border border-[var(--border)] bg-[var(--bg)] rounded-[var(--radius)]"
              >
                <div className="font-medium">{opt.title}</div>
                <div className="text-[var(--text-muted)] mt-0.5">{opt.description}</div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* DSA Trajectory */}
      <section className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius)] p-4 space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-[18px] font-semibold">DSA trajectory (450 target)</h2>
          <span className="text-[13px] text-[var(--text-muted)] tabular">
            {running?.actualSolved ?? 0} solved · {hintFree.sharePct}% without hint
          </span>
        </div>
        <p className="text-[13px] text-[var(--text-muted)]">
          Dashed: original plan · Blue: current target · Green: actual unique problems.
        </p>
        <SimpleLineChart
          labels={months.map((m) => m.label)}
          series={[
            { label: 'Original', color: 'var(--text-muted)', dashed: true, values: months.map((m) => m.base) },
            { label: 'Current', color: 'var(--accent)', values: months.map((m) => m.current) },
            { label: 'Actual', color: 'var(--status-green)', values: months.map((m) => m.actual) },
          ]}
          ariaLabel="DSA trajectory chart"
        />
      </section>

      {/* Key Area Summary */}
      <section className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius)] divide-y divide-[var(--border)] text-[13px]">
        <div className="px-4 py-2.5 flex justify-between">
          <span>SQL 50</span>
          <strong className="tabular">{sqlDone} / 50</strong>
        </div>
        <div className="px-4 py-2.5 flex justify-between">
          <span>Aptitude accuracy</span>
          <strong className="tabular">{aptAttempted} Qs · {aptAcc}%</strong>
        </div>
        <div className="px-4 py-2.5 flex justify-between">
          <span>Development & PRs</span>
          <strong className="tabular">{devHours}h · {prsMerged} merged PRs</strong>
        </div>
        <div className="px-4 py-2.5 flex justify-between">
          <span>Applications reply rate</span>
          <strong className="tabular">{sentApps.length} sent · {replyRate}%</strong>
        </div>
      </section>

      {/* Heatmap & Weekly Velocity */}
      <div className="grid sm:grid-cols-2 gap-4">
        <section className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius)] p-4 space-y-2">
          <h2 className="text-[15px] font-semibold">12-week study heatmap</h2>
          <p className="text-[13px] text-[var(--text-muted)]">
            {heatmapDays.filter((d) => d.mins > 0).length} active days in the last 84 days.
          </p>
          <div className="grid grid-cols-12 gap-1">
            {heatmapDays.map((d) => (
              <div
                key={d.date}
                title={`${d.date}: ${d.mins}m`}
                className={`h-3.5 rounded-[2px] border border-[var(--border)] ${
                  d.mins === 0
                    ? 'bg-[var(--surface-subtle)]'
                    : d.mins < 45
                      ? 'bg-[var(--accent-subtle)]'
                      : 'bg-[var(--status-green)]'
                }`}
              />
            ))}
          </div>
        </section>

        <section className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius)] p-4 space-y-2">
          <h2 className="text-[15px] font-semibold">Weekly study minutes (8 weeks)</h2>
          <SimpleBarChart items={weeklyBars} />
        </section>
      </div>

      {/* Curriculum Status Mix */}
      <section className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius)] p-4 space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-[15px] font-semibold">
            Status mix ({statusMix.totalProblems} problems · {statusMix.solvedCount} solved)
          </h2>
          {statusMix.revisitCount > 0 && (
            <span className="text-[12px] text-[var(--status-red)] tabular">
              {statusMix.revisitCount} flagged Revisit
            </span>
          )}
        </div>
        <div className="space-y-1.5 text-[13px]">
          {db.settings.statuses.map((st) => {
            const c = statusMix.statusCounts[st] || 0;
            const pct = statusMix.totalProblems
              ? Math.round((c / statusMix.totalProblems) * 100)
              : 0;
            return (
              <div key={st} className="grid grid-cols-[130px_1fr_48px] items-center gap-3">
                <span className="truncate">{st}</span>
                <div className="h-2 bg-[var(--surface-subtle)] rounded-full overflow-hidden">
                  <div className="h-full bg-[var(--accent)]" style={{ width: `${pct}%` }} />
                </div>
                <span className="text-right text-[var(--text-muted)] tabular">{c}</span>
              </div>
            );
          })}
        </div>
      </section>

      {/* Week-by-week Journey */}
      <section className="space-y-2">
        <h2 className="text-[18px] font-semibold">Week-by-week journey</h2>
        <div className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius)] divide-y divide-[var(--border)]">
          {effectivePlan.weeks.map((w) => {
            const isOpen = openWeek === w.week;
            let actualSolved = 0;
            for (const s of summaries.values()) {
              if (s.firstSolvedDate && s.firstSolvedDate <= w.end) actualSolved++;
            }
            let planned = 0;
            let done = 0;
            if (isOpen) {
              let cur = w.start;
              while (cur <= w.end) {
                const sched = buildDaySchedule(cur, effectivePlan, db.sessions, db.daily, semantics, {
                  includeBacklog: false,
                });
                planned += sched.tasks.length;
                for (const t of sched.tasks) {
                  if (isTaskCompleted(t, db.daily[cur])) done++;
                }
                cur = addDaysIST(cur, 1);
              }
            }

            return (
              <div key={w.week}>
                <button
                  type="button"
                  onClick={() => setOpenWeek(isOpen ? null : w.week)}
                  className="w-full px-4 py-2.5 flex items-center justify-between gap-2 text-left text-[13px] hover:bg-[var(--surface-subtle)]"
                >
                  <span className="flex items-center gap-2 font-medium">
                    {isOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                    <span>Week {w.week}</span>
                    <span className="text-[var(--text-muted)] tabular">
                      {w.start} – {w.end}
                    </span>
                  </span>
                  <span className="text-[var(--text-muted)] tabular">
                    {actualSolved} / {w.dsaSolvedTotal} DSA
                  </span>
                </button>
                {isOpen && (
                  <div className="px-10 pb-3 pt-1 text-[13px] text-[var(--text-muted)] space-y-1">
                    <div>
                      Topic: <strong className="text-[var(--text)]">{w.dsaTopic}</strong> · Tasks:{' '}
                      <strong className="text-[var(--text)] tabular">{done}/{planned}</strong>
                    </div>
                    <div>Dev: {w.development} · Core CS: {w.coreCs}</div>
                    <div>Aptitude: {w.aptitudeTopic} ({w.aptitudeQuestions} Qs) · SQL target: {w.sqlTotal}</div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Past Sunday Reviews */}
      {pastReviews.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-[18px] font-semibold">Past weekly reviews</h2>
          <div className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius)] divide-y divide-[var(--border)] text-[13px]">
            {pastReviews.map((r) => (
              <div key={r.id} className="p-4 space-y-1">
                <div className="font-medium">
                  Week {r.weekNumber} · <span className="text-[var(--text-muted)] tabular">{r.date}</span>
                </div>
                <div>Worked: {r.workedWell}</div>
                <div>Slowed down: {r.slowedDown}</div>
                <div>Next focus: {r.nextWeekFocus}</div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
