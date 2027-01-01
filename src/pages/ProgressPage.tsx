import React, { useMemo, useState } from 'react';
import { useTracker } from '../data/Repository';
import { getDaysInRangeIst, ROADMAP_END, ROADMAP_START } from '../domain/date/istDate';
import { getAllActiveLogs } from '../domain/logs/workLogEngine';
import type { WeeklyMetricKey } from '../domain/analytics/metrics';
import { CATEGORY_META, formatDurationCompact } from '../domain/categoryMeta';
import { Badge, Card, ProgressBar } from '../ui/components/Primitives';

const HEATMAP_DATES = getDaysInRangeIst(ROADMAP_START, ROADMAP_END);

export const ProgressPage: React.FC = () => {
  const { account, analytics } = useTracker();
  const [selectedWeeklyMetric, setSelectedWeeklyMetric] = useState<WeeklyMetricKey>('dsa_new');

  const activeLogs = useMemo(
    () => (account ? getAllActiveLogs(account.logsByMonth) : []),
    [account?.logsByMonth]
  );

  if (!analytics || !account) {
    return (
      <Card>
        <p className="muted-text" style={{ margin: 0 }}>
          Loading progress analytics...
        </p>
      </Card>
    );
  }

  const categoryCards = [
    { label: 'DSA New Problems (Jan–Jul)', current: analytics.categoryTotals.dsa_new, max: 450, unit: 'problems' },
    { label: 'DSA August Timed Re-solves', current: analytics.categoryTotals.dsa_resolve, max: 50, unit: 're-solves' },
    { label: 'Development Lectures', current: analytics.categoryTotals.dev, max: 110, unit: 'lectures' },
    { label: 'SQL (LeetCode SQL 50)', current: analytics.categoryTotals.sql, max: 50, unit: 'problems' },
    { label: 'Aptitude Questions (Aug target)', current: analytics.categoryTotals.aptitude, max: 1150, unit: 'questions' },
    { label: 'Mock Interviews (Aug target)', current: analytics.categoryTotals.mock, max: 19, unit: 'mocks' },
    { label: 'Daily Recordings (Jan 1 – May 2)', current: analytics.categoryTotals.recording, max: 122, unit: 'recordings' },
    { label: 'Core CS Topics Logged', current: analytics.categoryTotals.core_cs, max: 20, unit: 'topics' },
    { label: 'System Design (LLD / HLD)', current: analytics.categoryTotals.sys_design, max: 15, unit: 'designs' },
    { label: 'Applications Logged', current: analytics.categoryTotals.app_activity, max: 100, unit: 'actions' },
    { label: 'Interview Prep / STAR / PRs', current: analytics.categoryTotals.interview_skill, max: 25, unit: 'items' }
  ];

  // Time distribution by category
  const timeByCategory = new Map<string, number>();
  let totalMinutes = 0;
  for (const l of activeLogs) {
    totalMinutes += l.durationMin;
    timeByCategory.set(l.kind, (timeByCategory.get(l.kind) ?? 0) + l.durationMin);
  }

  const maxWeeklyBar = Math.max(
    1,
    ...analytics.weeklyProgress.map((w) => {
      const m = w.metrics[selectedWeeklyMetric];
      return Math.max(m.actual, m.target);
    })
  );

  // Mock score & Aptitude accuracy sparkline points
  const mockPoints = activeLogs
    .filter((l) => l.kind === 'mock' && typeof l.scoreOutOf10 === 'number')
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((l) => ({ date: l.date, val: l.scoreOutOf10! }));

  const aptPoints = activeLogs
    .filter((l) => l.kind === 'aptitude' && typeof l.accuracyPct === 'number')
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((l) => ({ date: l.date, val: l.accuracyPct! }));

  const heatmapLevel = (minutes: number): string => {
    if (minutes <= 0) return '0';
    if (minutes < 60) return '1';
    if (minutes < 150) return '2';
    if (minutes < 240) return '3';
    return '4';
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Progress & Analytics</h1>
          <p className="page-subtitle">
            Every number comes strictly from authoritative active WorkLogs (no blended overall score).
          </p>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <Badge tone="neutral">{analytics.activeStudyDaysTotal} active days</Badge>
          <Badge tone="neutral">{analytics.studyHoursTotal} study hrs</Badge>
          <Badge tone="neutral">
            {analytics.status}
          </Badge>
        </div>
      </div>

      {analytics.twoWeekReview.triggered && (
        <div className="banner-box" data-tone="warning">
          <strong>Two-week &lt; {analytics.twoWeekReview.thresholdPct}% review rule:</strong>{' '}
          {analytics.twoWeekReview.flaggedMetrics.map((f) => f.message).join(' ')}
        </div>
      )}

      {/* Signal Averages */}
      <div className="grid-3">
        <Card>
          <div className="muted-text" style={{ fontSize: 12 }}>Avg Aptitude Accuracy</div>
          <div className="tabular" style={{ fontSize: 20, fontWeight: 700 }}>
            {analytics.aptitudeAccuracyAvgPct !== null ? `${analytics.aptitudeAccuracyAvgPct}%` : '—'}
          </div>
          {aptPoints.length >= 2 && (
            <svg viewBox="0 0 120 28" style={{ width: '100%', height: 28, marginTop: 6 }} aria-label="Aptitude accuracy trend">
              <polyline
                fill="none"
                stroke="var(--accent)"
                strokeWidth="2"
                points={aptPoints
                  .map((p, i) => `${(i / Math.max(1, aptPoints.length - 1)) * 116 + 2},${26 - (p.val / 100) * 22}`)
                  .join(' ')}
              />
            </svg>
          )}
        </Card>
        <Card>
          <div className="muted-text" style={{ fontSize: 12 }}>Avg Filler Words / min</div>
          <div className="tabular" style={{ fontSize: 20, fontWeight: 700 }}>
            {analytics.recordingFillerAvgWpm !== null ? `${analytics.recordingFillerAvgWpm} wpm` : '—'}
          </div>
          <div className="muted-text" style={{ fontSize: 11, marginTop: 4 }}>
            Lower is clearer during recordings
          </div>
        </Card>
        <Card>
          <div className="muted-text" style={{ fontSize: 12 }}>Avg Mock Score</div>
          <div className="tabular" style={{ fontSize: 20, fontWeight: 700 }}>
            {analytics.mockScoreAvgOutOf10 !== null ? `${analytics.mockScoreAvgOutOf10} / 10` : '—'}
          </div>
          {mockPoints.length >= 2 && (
            <svg viewBox="0 0 120 28" style={{ width: '100%', height: 28, marginTop: 6 }} aria-label="Mock score trend">
              <polyline
                fill="none"
                stroke="var(--positive)"
                strokeWidth="2"
                points={mockPoints
                  .map((p, i) => `${(i / Math.max(1, mockPoints.length - 1)) * 116 + 2},${26 - (p.val / 10) * 22}`)
                  .join(' ')}
              />
            </svg>
          )}
        </Card>
      </div>

      {/* Category Progress Cards */}
      <div className="grid-2">
        {categoryCards.map((track) => (
          <Card key={track.label}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, marginBottom: 8 }}>
              <strong>{track.label}</strong>
              <span className="tabular muted-text">
                {track.current} / {track.max} {track.unit}
              </span>
            </div>
            <ProgressBar value={track.current} max={track.max} label={track.label} />
          </Card>
        ))}
      </div>

      {/* Weekly Target vs Actual SVG Bar Chart */}
      <Card>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 12 }}>
          <h2 className="section-title">Weekly Target vs Actual (Weeks 1–17)</h2>
          <select
            className="input"
            style={{ width: 'auto', minHeight: 32, fontSize: 12 }}
            aria-label="Select weekly chart metric"
            value={selectedWeeklyMetric}
            onChange={(e) => setSelectedWeeklyMetric(e.target.value as WeeklyMetricKey)}
          >
            <option value="dsa_new">DSA New Problems</option>
            <option value="dsa_resolve">Sunday Re-solves</option>
            <option value="dev">Development Lectures</option>
            <option value="sql">LeetCode SQL 50</option>
            <option value="aptitude">Aptitude Questions</option>
            <option value="app_activity">Applications</option>
          </select>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <svg
            viewBox="0 0 680 160"
            style={{ width: '100%', minWidth: 500, height: 160 }}
            role="img"
            aria-label="Weekly target versus actual bar chart"
          >
            {analytics.weeklyProgress.map((w, idx) => {
              const m = w.metrics[selectedWeeklyMetric];
              const xBase = idx * 39 + 14;
              const tH = Math.round((m.target / maxWeeklyBar) * 116);
              const aH = Math.round((m.actual / maxWeeklyBar) * 116);
              return (
                <g key={w.weekNumber}>
                  <rect
                    x={xBase}
                    y={130 - tH}
                    width={13}
                    height={tH}
                    rx={2}
                    fill="var(--border-strong)"
                  >
                    <title>{`Week ${w.weekNumber} Target: ${m.target}`}</title>
                  </rect>
                  <rect
                    x={xBase + 15}
                    y={130 - aH}
                    width={13}
                    height={aH}
                    rx={2}
                    fill="var(--accent)"
                  >
                    <title>{`Week ${w.weekNumber} Actual: ${m.actual}`}</title>
                  </rect>
                  <text
                    x={xBase + 14}
                    y={148}
                    textAnchor="middle"
                    fontSize={10}
                    fill="var(--text-muted)"
                  >
                    W{w.weekNumber}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
        <div className="muted-text" style={{ fontSize: 11, marginTop: 4 }}>
          Gray = Target · Accent = Actual logged units
        </div>
      </Card>

      {/* Study Consistency Heatmap (Jan–Aug 2027) */}
      <Card>
        <h2 className="section-title" style={{ marginBottom: 10 }}>
          Study Consistency Heatmap (Jan 1 – Aug 31, 2027 IST)
        </h2>
        <div className="heatmap-wrap">
          <div className="heatmap-grid" aria-label="Study consistency heatmap">
            {HEATMAP_DATES.map((d) => {
              const entry = analytics.activityByDate[d];
              const mins = entry?.minutes ?? 0;
              return (
                <div
                  key={d}
                  className="heatmap-cell"
                  data-level={heatmapLevel(mins)}
                  title={`${d}: ${formatDurationCompact(mins)} (${entry?.units ?? 0} units)`}
                />
              );
            })}
          </div>
        </div>
        <div className="muted-text" style={{ fontSize: 11, marginTop: 6 }}>
          Hover any square for date &amp; active minutes logged.
        </div>
      </Card>

      {/* Time Distribution */}
      {totalMinutes > 0 && (
        <Card>
          <h2 className="section-title" style={{ marginBottom: 10 }}>
            Time Distribution ({formatDurationCompact(totalMinutes)} total)
          </h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {Array.from(timeByCategory.entries())
              .sort(([, a], [, b]) => b - a)
              .map(([cat, mins]) => {
                const label =
                  CATEGORY_META[cat as keyof typeof CATEGORY_META]?.label ?? cat;
                const pct = Math.round((mins / totalMinutes) * 100);
                return (
                  <div key={cat}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 2 }}>
                      <span>{label}</span>
                      <span className="tabular muted-text">
                        {formatDurationCompact(mins)} ({pct}%)
                      </span>
                    </div>
                    <ProgressBar value={mins} max={totalMinutes} label={label} />
                  </div>
                );
              })}
          </div>
        </Card>
      )}

      {/* Per-Metric Conservative Forecasts */}
      <Card>
        <h2 className="section-title" style={{ marginBottom: 10 }}>
          Per-Metric 21-Day Forecasts (Conservative)
        </h2>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Metric</th>
                <th>Window</th>
                <th>Active Days</th>
                <th>Velocity/day</th>
                <th>Projected Finish / Status</th>
              </tr>
            </thead>
            <tbody>
              {Object.values(analytics.forecasts).map((fc) => (
                <tr key={fc.metricId}>
                  <td><strong>{fc.label}</strong></td>
                  <td className="tabular" style={{ fontSize: 12 }}>
                    {fc.calendarDaysInWindow}d ({fc.observationStartDate} – {fc.observationEndDate})
                  </td>
                  <td className="tabular">{fc.activeStudyDaysInWindow}</td>
                  <td className="tabular">
                    {fc.eligible ? fc.calendarVelocityPerDay.toFixed(2) : '—'}
                  </td>
                  <td style={{ fontSize: 12 }}>
                    {!fc.eligible ? (
                      <span className="muted-text">{fc.reasonIfIneligible}</span>
                    ) : fc.remainingUnits === 0 ? (
                      <Badge tone="positive">Completed</Badge>
                    ) : fc.exceedsRoadmapHorizon ? (
                      <span style={{ color: 'var(--warning)' }}>
                        Past Aug 31, 2027 at current pace (need {fc.requiredDailyToFinishOnTime}/day)
                      </span>
                    ) : (
                      <Badge tone="accent">{fc.projectedCompletionDate}</Badge>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Independent Monthly Milestones */}
      <Card>
        <h2 className="section-title" style={{ marginBottom: 10 }}>
          Independent Monthly Milestones (Jan–Aug 2027)
        </h2>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>End of</th>
                <th>DSA New</th>
                <th>SQL 50</th>
                <th>Aptitude</th>
                <th>Mocks</th>
                <th>Milestone</th>
              </tr>
            </thead>
            <tbody>
              {analytics.monthlyProgress.map((m) => (
                <tr key={m.monthIndex}>
                  <td>{m.endOfMonth}</td>
                  <td className="tabular">
                    {m.dsaNewActualCumulative} / {m.dsaNewTargetCumulative ?? '—'}
                  </td>
                  <td className="tabular">
                    {m.sqlActualCumulative} / {m.sqlTargetCumulative}
                  </td>
                  <td className="tabular">
                    {m.aptitudeActualCumulative} / {m.aptitudeTargetCumulative}
                  </td>
                  <td className="tabular">
                    {m.mocksActualCumulative} / {m.mocksTargetCumulative}
                  </td>
                  <td>{m.milestone}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
};
