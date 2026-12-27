import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useTracker } from '../data/repository';
import { addDaysIST, toISTDateKey, todayIST } from '../engine/dates';
import { computeHintFreeShare, summarizeProblemSessions } from '../engine/dsa';
import {
  compute14DayForecast,
  computeRecoveryOptions,
  computeRunningStatus,
} from '../engine/analytics';

export function ProgressPage() {
  const { db, effectivePlan } = useTracker();
  const today = todayIST();

  const summaries = useMemo(() => summarizeProblemSessions(db.sessions), [db.sessions]);
  const hintFree = useMemo(() => computeHintFreeShare(db.sessions), [db.sessions]);

  const running = useMemo(
    () => (effectivePlan ? computeRunningStatus(today, effectivePlan, db.sessions) : null),
    [today, effectivePlan, db.sessions]
  );

  const forecast = useMemo(
    () => (effectivePlan ? compute14DayForecast(today, effectivePlan, db.sessions) : null),
    [today, effectivePlan, db.sessions]
  );

  const recovery = useMemo(
    () => (running && running.deltaProblems < 0 ? computeRecoveryOptions(Math.abs(running.deltaProblems)) : []),
    [running]
  );

  // Study hours & heatmap
  const { totalHours, dayMinutes } = useMemo(() => {
    let sec = 0;
    const map: Record<string, number> = {};
    for (const s of Object.values(db.sessions || {})) {
      if (!s || s.deletedAt) continue;
      const d = toISTDateKey(Number(s.startedAt));
      const dur = Number(s.durationSeconds || 0);
      sec += dur;
      map[d] = (map[d] || 0) + Math.round(dur / 60);
    }
    return { totalHours: (sec / 3600).toFixed(1), dayMinutes: map };
  }, [db.sessions]);

  // 12-week heatmap cells
  const heatmapDays = useMemo(() => {
    const out: { date: string; mins: number }[] = [];
    for (let i = 83; i >= 0; i--) {
      const d = addDaysIST(today, -i);
      out.push({ date: d, mins: dayMinutes[d] || 0 });
    }
    return out;
  }, [today, dayMinutes]);

  // Logs metrics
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
  const replyRate = sentApps.length > 0 ? Math.round((repliedApps.length / sentApps.length) * 100) : 0;

  const mocks = Object.values(db.logs.mocks || {}).sort((a, b) => a.date.localeCompare(b.date));
  const recordings = Object.values(db.daily || {})
    .filter((d) => d.recording?.done && d.recording.wpm)
    .sort((a, b) => a.date.localeCompare(b.date));

  if (!effectivePlan || !db.plan.base) {
    return (
      <div className="space-y-4">
        <header className="pb-4 border-b border-[var(--rule)]">
          <h1 className="font-display text-2xl sm:text-3xl font-bold">Progress</h1>
        </header>
        <div className="border border-[var(--rule)] bg-[var(--surface)] rounded-[var(--radius-sm)] p-5 text-sm">
          Import <code>plan-seed.json</code> in{' '}
          <Link to="/settings" className="text-[var(--route-blue)] underline">
            Settings
          </Link>{' '}
          to view targets and forecasts.
        </div>
      </div>
    );
  }

  // Monthly DSA trajectory points: Original vs Current vs Actual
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

  const maxY = 460;
  const chartW = 560;
  const chartH = 180;
  const toX = (idx: number) => 36 + (idx / (months.length - 1)) * (chartW - 56);
  const toY = (val: number) => chartH - 24 - (val / maxY) * (chartH - 40);

  const pathFor = (getter: (m: (typeof months)[number]) => number) =>
    months.map((m, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(getter(m)).toFixed(1)}`).join(' ');

  return (
    <div className="space-y-6">
      <header className="pb-4 border-b border-[var(--rule)]">
        <h1 className="font-display text-2xl sm:text-3xl font-bold">Progress</h1>
        <p className="text-sm text-[var(--ink-muted)] mt-1">
          Original target, current target, and actuals. Every chart states one conclusion.
        </p>
      </header>

      {/* Forecast & Recovery */}
      {forecast && running && (
        <section className="border border-[var(--rule)] bg-[var(--surface)] rounded-[var(--radius-sm)] p-4 space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display text-base font-bold">14-day pace & milestone forecast</h2>
            <span className="text-xs font-semibold tabular text-[var(--route-blue)]">
              {forecast.pacePerDay} problems/day (last 14d)
            </span>
          </div>
          <p className="text-sm text-[var(--ink)]">
            Next halt: <strong>{forecast.nextMilestoneLabel}</strong> ({forecast.targetProblems} DSA).{' '}
            {forecast.projectedDate
              ? `At your current 14-day pace, you reach it on ${forecast.projectedDate}.`
              : 'Log solved problems to project your arrival date.'}
          </p>

          {recovery.length > 0 && (
            <div className="pt-2 border-t border-[var(--rule)] space-y-2">
              <div className="text-xs font-semibold text-[var(--late)]">
                Recovery options ({Math.abs(running.deltaProblems)} problems behind):
              </div>
              <div className="grid sm:grid-cols-3 gap-2">
                {recovery.map((opt) => (
                  <div
                    key={opt.id}
                    className="p-2.5 border border-[var(--rule)] bg-[var(--paper)] rounded-[var(--radius-sm)] text-xs"
                  >
                    <div className="font-semibold">{opt.title}</div>
                    <div className="text-[var(--ink-muted)] mt-0.5">{opt.description}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* DSA Original vs Current vs Actual SVG Chart */}
      <section className="border border-[var(--rule)] bg-[var(--surface)] rounded-[var(--radius-sm)] p-4 space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-base font-bold">DSA cumulative trajectory</h2>
          <div className="flex items-center gap-3 text-xs text-[var(--ink-muted)]">
            <span>Dashed: Original</span>
            <span className="text-[var(--route-blue)]">Blue: Current target</span>
            <span className="text-[var(--on-time)]">Green: Actual</span>
          </div>
        </div>
        <p className="text-xs text-[var(--ink-muted)]">
          Conclusion: You have solved {running?.actualSolved ?? 0} of 450 unique problems ({hintFree.sharePct}% without hint).
        </p>
        <div className="overflow-x-auto">
          <svg
            viewBox={`0 0 ${chartW} ${chartH}`}
            className="w-full max-w-[640px] h-auto"
            role="img"
            aria-label="DSA cumulative trajectory chart"
          >
            {[0, 150, 300, 450].map((tick) => (
              <g key={tick}>
                <line
                  x1={32}
                  x2={chartW - 12}
                  y1={toY(tick)}
                  y2={toY(tick)}
                  stroke="var(--rule)"
                  strokeWidth={1}
                />
                <text
                  x={28}
                  y={toY(tick) + 3}
                  textAnchor="end"
                  fontSize={10}
                  fill="var(--ink-muted)"
                >
                  {tick}
                </text>
              </g>
            ))}
            <path
              d={pathFor((m) => m.base)}
              fill="none"
              stroke="var(--ink-muted)"
              strokeWidth={1.5}
              strokeDasharray="4 3"
            />
            <path
              d={pathFor((m) => m.current)}
              fill="none"
              stroke="var(--route-blue)"
              strokeWidth={2}
            />
            <path
              d={pathFor((m) => m.actual)}
              fill="none"
              stroke="var(--on-time)"
              strokeWidth={2.5}
            />
            {months.map((m, i) => (
              <text
                key={m.label}
                x={toX(i)}
                y={chartH - 6}
                textAnchor="middle"
                fontSize={10}
                fill="var(--ink-muted)"
              >
                {m.label}
              </text>
            ))}
          </svg>
        </div>
      </section>

      {/* Core Metrics Table (SQL, Aptitude, Applications, Hours) */}
      <section className="border border-[var(--rule)] bg-[var(--surface)] rounded-[var(--radius-sm)] divide-y divide-[var(--rule)] text-sm">
        <div className="px-4 py-3 flex flex-wrap justify-between gap-2">
          <div>
            <strong>SQL 50</strong>
            <div className="text-xs text-[var(--ink-muted)]">
              Conclusion: {sqlDone}/50 completed ({50 - sqlDone} remaining by Apr).
            </div>
          </div>
          <span className="font-display font-bold tabular">{sqlDone} / 50</span>
        </div>
        <div className="px-4 py-3 flex flex-wrap justify-between gap-2">
          <div>
            <strong>Aptitude</strong>
            <div className="text-xs text-[var(--ink-muted)]">
              Conclusion: {aptAttempted} questions logged at {aptAcc}% accuracy (target 80%+).
            </div>
          </div>
          <span className="font-display font-bold tabular">
            {aptAttempted} Qs · {aptAcc}%
          </span>
        </div>
        <div className="px-4 py-3 flex flex-wrap justify-between gap-2">
          <div>
            <strong>Applications</strong>
            <div className="text-xs text-[var(--ink-muted)]">
              Conclusion: {sentApps.length} sent with {replyRate}% reply rate ({repliedApps.length} replies).
            </div>
          </div>
          <span className="font-display font-bold tabular">
            {sentApps.length} sent · {replyRate}%
          </span>
        </div>
        <div className="px-4 py-3 flex flex-wrap justify-between gap-2">
          <div>
            <strong>Study hours logged</strong>
            <div className="text-xs text-[var(--ink-muted)]">
              Conclusion: {totalHours} hours recorded across DSA and study sessions.
            </div>
          </div>
          <span className="font-display font-bold tabular">{totalHours}h</span>
        </div>
      </section>

      {/* 12-week Study Heatmap */}
      <section className="border border-[var(--rule)] bg-[var(--surface)] rounded-[var(--radius-sm)] p-4 space-y-2">
        <h2 className="font-display text-base font-bold">12-week study heatmap</h2>
        <p className="text-xs text-[var(--ink-muted)]">
          Conclusion: {heatmapDays.filter((d) => d.mins > 0).length} active days in the last 84 days.
        </p>
        <div className="grid grid-cols-12 sm:grid-cols-[repeat(28,minmax(0,1fr))] gap-1">
          {heatmapDays.map((d) => {
            const bg =
              d.mins === 0
                ? 'bg-[var(--surface-alt)]'
                : d.mins < 45
                  ? 'bg-[var(--route-blue-bg)]'
                  : 'bg-[var(--on-time)]';
            return (
              <div
                key={d.date}
                title={`${d.date}: ${d.mins} min`}
                className={`h-3.5 rounded-[2px] border border-[var(--rule)] ${bg}`}
              />
            );
          })}
        </div>
      </section>

      {/* Mocks & Recordings */}
      <div className="grid sm:grid-cols-2 gap-4">
        <section className="border border-[var(--rule)] bg-[var(--surface)] rounded-[var(--radius-sm)] p-4 space-y-2">
          <h2 className="font-display text-base font-bold">Mock scores</h2>
          <p className="text-xs text-[var(--ink-muted)]">
            Conclusion:{' '}
            {mocks.length > 0
              ? `Latest mock scored ${mocks[mocks.length - 1]!.scorePct}% (${mocks.length} total).`
              : 'No mocks logged yet; first mock is scheduled at end of Feb.'}
          </p>
          <div className="divide-y divide-[var(--rule)] text-xs tabular">
            {mocks.slice(-5).map((m) => (
              <div key={m.id} className="py-1.5 flex justify-between">
                <span>
                  {m.date} · {m.kind}
                </span>
                <strong>{m.scorePct}%</strong>
              </div>
            ))}
          </div>
        </section>

        <section className="border border-[var(--rule)] bg-[var(--surface)] rounded-[var(--radius-sm)] p-4 space-y-2">
          <h2 className="font-display text-base font-bold">Speaking & filler-word pace</h2>
          <p className="text-xs text-[var(--ink-muted)]">
            Conclusion:{' '}
            {recordings.length > 0
              ? `Latest clip at ${recordings[recordings.length - 1]!.recording?.wpm} WPM. Compare against your Jan 1 baseline.`
              : 'No speaking clips logged yet; record 10 min/day on Today.'}
          </p>
          <div className="divide-y divide-[var(--rule)] text-xs tabular">
            {recordings.slice(-5).map((r) => (
              <div key={r.date} className="py-1.5 flex justify-between">
                <span>{r.date}</span>
                <span>
                  <strong>{r.recording?.wpm} WPM</strong>
                  {r.recording?.oneFix ? ` · ${r.recording.oneFix}` : ''}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
