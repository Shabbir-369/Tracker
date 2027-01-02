import React, { useEffect, useMemo, useState } from 'react';
import { useStore } from '../data/store';
import { formatDayMonth } from '../domain/calculations';
import { buildProgressReport, type DsaChartPoint } from '../domain/progress';

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug'];
const MONTH_START_IDX = [0, 31, 59, 90, 120, 151, 181, 212];

function toPolyline(points: DsaChartPoint[], getter: (p: DsaChartPoint) => number | null, maxY: number, w: number, h: number, padL: number, padR: number, padT: number, padB: number): string {
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const denom = Math.max(1, points.length - 1);
  const coords: string[] = [];
  points.forEach((p, idx) => {
    const val = getter(p);
    if (val === null) return;
    const x = padL + (idx / denom) * plotW;
    const y = padT + plotH - (val / maxY) * plotH;
    coords.push(`${x.toFixed(1)},${y.toFixed(1)}`);
  });
  return coords.join(' ');
}

function parseReviewAnswers(raw: string | undefined): [string, string, string] {
  if (!raw) return ['', '', ''];
  try {
    const p = JSON.parse(raw) as unknown;
    if (Array.isArray(p) && p.length === 3) {
      return [String(p[0] ?? ''), String(p[1] ?? ''), String(p[2] ?? '')];
    }
  } catch {
    // Plain text fallback
  }
  return [raw, '', ''];
}

export const ProgressPage: React.FC = () => {
  const { data, today, loadApplications, isPreview, updatePlanEdit, logDayMetrics } = useStore();

  useEffect(() => {
    if (!isPreview) {
      void loadApplications();
    }
  }, [isPreview, loadApplications]);

  const report = useMemo(
    () =>
      buildProgressReport(
        today,
        data.profile,
        data.edits,
        data.progress,
        data.tasks,
        data.days,
        data.applications
      ),
    [today, data.profile, data.edits, data.progress, data.tasks, data.days, data.applications]
  );

  // Sunday review answers persisted via edits[reviewKey] -> commitAtomic -> History
  const [ans, setAns] = useState<[string, string, string]>(['', '', '']);
  const [reviewSaved, setReviewSaved] = useState(false);

  useEffect(() => {
    setAns(parseReviewAnswers(data.edits[report.sundayReview.reviewKey]?.note));
    setReviewSaved(false);
  }, [report.sundayReview.reviewKey, data.edits]);

  // Quick metrics entry (aptitude accuracy, mock score, filler words)
  const [metricsOpen, setMetricsOpen] = useState(false);
  const [aptVal, setAptVal] = useState('');
  const [mockVal, setMockVal] = useState('');
  const [fillerVal, setFillerVal] = useState('');

  const handleOpenMetrics = () => {
    const cur = data.days[today];
    setAptVal(typeof cur?.aptitudeAccuracy === 'number' ? String(cur.aptitudeAccuracy) : '');
    setMockVal(typeof cur?.mockScore === 'number' ? String(cur.mockScore) : '');
    setFillerVal(typeof cur?.fillerWpm === 'number' ? String(cur.fillerWpm) : '');
    setMetricsOpen(true);
  };

  const handleSaveMetrics = async (e: React.FormEvent) => {
    e.preventDefault();
    await logDayMetrics(today, {
      aptitudeAccuracy: aptVal.trim() === '' ? null : Number(aptVal),
      mockScore: mockVal.trim() === '' ? null : Number(mockVal),
      fillerWpm: fillerVal.trim() === '' ? null : Number(fillerVal)
    });
    setMetricsOpen(false);
  };

  const handleSaveReview = async (e: React.FormEvent) => {
    e.preventDefault();
    await updatePlanEdit(report.sundayReview.reviewKey, { note: JSON.stringify(ans) });
    setReviewSaved(true);
  };

  // DSA chart geometry
  const W = 640;
  const H = 250;
  const padL = 40;
  const padR = 12;
  const padT = 16;
  const padB = 28;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const rawMax = Math.max(
    450,
    ...report.chartSeries.map((p) => Math.max(p.originalTarget, p.editedTarget, p.actual ?? 0))
  );
  const maxY = Math.ceil(rawMax / 50) * 50;
  const yTicks = [0, Math.round(maxY / 3 / 50) * 50, Math.round((maxY * 2) / 3 / 50) * 50, maxY];

  const todayIdx = report.chartSeries.findIndex((p) => p.date === today);
  const todayX = todayIdx >= 0 ? padL + (todayIdx / Math.max(1, report.chartSeries.length - 1)) * plotW : null;
  const todayActual = todayIdx >= 0 ? report.chartSeries[todayIdx]?.actual ?? 0 : 0;
  const todayY = padT + plotH - (todayActual / maxY) * plotH;

  const origPoly = toPolyline(report.chartSeries, (p) => p.originalTarget, maxY, W, H, padL, padR, padT, padB);
  const editPoly = toPolyline(report.chartSeries, (p) => p.editedTarget, maxY, W, H, padL, padR, padT, padB);
  const actPoly = toPolyline(report.chartSeries, (p) => p.actual, maxY, W, H, padL, padR, padT, padB);

  // Weekly hours chart geometry
  const maxHours = Math.max(4, Math.ceil(Math.max(...report.weeklyHours.map((w) => w.hours), 0) / 4) * 4);
  const bwPadL = 34;
  const bwPadR = 10;
  const bwPadT = 12;
  const bwPadB = 26;
  const bwW = 640;
  const bwH = 170;
  const bwPlotW = bwW - bwPadL - bwPadR;
  const bwPlotH = bwH - bwPadT - bwPadB;
  const barSlot = bwPlotW / Math.max(1, report.weeklyHours.length);

  // Heatmap geometry (fits 36 cols cleanly inside 390px viewport with zero horizontal scroll)
  const hmCols = Math.max(...report.heatmap.map((c) => c.col), 0) + 1;
  const cellStep = 12;
  const hmW = hmCols * cellStep + 4;
  const hmH = 7 * cellStep + 20;

  return (
    <div className="flex flex-col gap-5">
      {/* 1. Heading + one honest sentence */}
      <section className="flex flex-col gap-1.5">
        <h1 className="t-24 font-semibold" style={{ color: 'var(--text)' }}>
          Progress
        </h1>
        <p className="t-15" style={{ color: 'var(--text)' }}>
          {report.statusSentence}
        </p>
      </section>

      {/* 2. Area gap table (stacked rows on phone, full table on desktop) */}
      <section className="flex flex-col gap-2" aria-label="Area targets and gap">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="t-15 font-semibold" style={{ color: 'var(--text)' }}>
            By area
          </h2>
          <span className="t-13" style={{ color: 'var(--text-secondary)' }}>
            Due through end of yesterday
          </span>
        </div>

        {/* Phone stacked rows */}
        <div className="surface-card divide-y md:hidden" style={{ borderColor: 'var(--border)' }}>
          {report.areaGaps.map((r) => {
            const gapText = r.gap > 0 ? `+${r.gap} ahead` : r.gap < 0 ? `${Math.abs(r.gap)} behind` : 'On track';
            const gapColor = r.gap < 0 ? 'var(--warn)' : r.gap > 0 ? 'var(--ok)' : 'var(--text-secondary)';
            return (
              <div key={r.area} className="px-4 py-3 flex items-center justify-between gap-3" style={{ borderColor: 'var(--border)' }}>
                <div className="min-w-0">
                  <p className="t-15 font-medium" style={{ color: 'var(--text)' }}>{r.label}</p>
                  <p className="t-13" style={{ color: 'var(--text-secondary)' }}>
                    {r.done} done · {r.targetByToday} target
                  </p>
                </div>
                <span className="t-13 font-semibold shrink-0" style={{ color: gapColor }}>
                  {gapText}
                </span>
              </div>
            );
          })}
        </div>

        {/* Desktop table */}
        <div className="hidden md:block surface-card overflow-hidden">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b t-13" style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}>
                <th className="px-4 py-2.5 font-medium">Area</th>
                <th className="px-4 py-2.5 font-medium text-right">Target by today</th>
                <th className="px-4 py-2.5 font-medium text-right">Done</th>
                <th className="px-4 py-2.5 font-medium text-right">Gap</th>
              </tr>
            </thead>
            <tbody className="divide-y t-15" style={{ borderColor: 'var(--border)' }}>
              {report.areaGaps.map((r) => {
                const gapText = r.gap > 0 ? `+${r.gap} ahead` : r.gap < 0 ? `${Math.abs(r.gap)} behind` : 'On track';
                const gapColor = r.gap < 0 ? 'var(--warn)' : r.gap > 0 ? 'var(--ok)' : 'var(--text-secondary)';
                return (
                  <tr key={r.area} style={{ borderColor: 'var(--border)' }}>
                    <td className="px-4 py-2.5 font-medium" style={{ color: 'var(--text)' }}>{r.label}</td>
                    <td className="px-4 py-2.5 text-right" style={{ color: 'var(--text-secondary)' }}>{r.targetByToday}</td>
                    <td className="px-4 py-2.5 text-right" style={{ color: 'var(--text)' }}>{r.done}</td>
                    <td className="px-4 py-2.5 text-right t-13 font-semibold" style={{ color: gapColor }}>{gapText}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* 3. DSA cumulative line chart (original target, edited target, actual) */}
      <section className="surface-card p-4 flex flex-col gap-3" aria-label="DSA progress chart">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="t-15 font-semibold" style={{ color: 'var(--text)' }}>
            DSA problems over time
          </h2>
          <div className="flex flex-wrap items-center gap-3 t-13" style={{ color: 'var(--text-secondary)' }}>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block w-3 h-0.5" style={{ background: 'var(--accent)' }} />
              Actual
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block w-3 h-0.5" style={{ background: 'var(--text-secondary)' }} />
              Original target
            </span>
            {report.hasEditedTarget && (
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block w-3 border-t-2 border-dashed" style={{ borderColor: 'var(--warn)' }} />
                Edited target
              </span>
            )}
          </div>
        </div>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full h-auto block"
          role="img"
          aria-label="DSA line chart showing original target, edited target, and actual solved problems"
        >
          {yTicks.map((t) => {
            const y = padT + plotH - (t / maxY) * plotH;
            return (
              <g key={t}>
                <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="var(--border)" strokeWidth="1" />
                <text x={padL - 8} y={y + 4} textAnchor="end" fontSize="11" fill="var(--text-secondary)">
                  {t}
                </text>
              </g>
            );
          })}
          {MONTH_LABELS.map((m, i) => {
            const x = padL + (MONTH_START_IDX[i]! / Math.max(1, report.chartSeries.length - 1)) * plotW;
            return (
              <text key={m} x={x} y={H - 8} fontSize="11" fill="var(--text-secondary)">
                {m}
              </text>
            );
          })}
          {todayX !== null && (
            <line
              x1={todayX}
              y1={padT}
              x2={todayX}
              y2={padT + plotH}
              stroke="var(--border)"
              strokeWidth="1"
              strokeDasharray="3 3"
            />
          )}
          <polyline fill="none" stroke="var(--text-secondary)" strokeWidth="1.75" points={origPoly} />
          {report.hasEditedTarget && (
            <polyline fill="none" stroke="var(--warn)" strokeWidth="2" strokeDasharray="6 4" points={editPoly} />
          )}
          <polyline fill="none" stroke="var(--accent)" strokeWidth="2.5" points={actPoly} />
          {todayX !== null && (
            <circle cx={todayX} cy={todayY} r="4" fill="var(--accent)" />
          )}
        </svg>
      </section>

      {/* 4. Activity heatmap + Hours per week */}
      <section className="surface-card p-4 flex flex-col gap-3" aria-label="Activity heatmap">
        <div className="flex items-center justify-between gap-2">
          <h2 className="t-15 font-semibold" style={{ color: 'var(--text)' }}>
            Activity heatmap
          </h2>
          <div className="flex items-center gap-1 t-13" style={{ color: 'var(--text-secondary)' }}>
            <span>Less</span>
            {[0, 0.25, 0.5, 0.75, 1].map((op, i) => (
              <span
                key={i}
                className="inline-block w-2.5 h-2.5 rounded-[2px]"
                style={{
                  background: i === 0 ? 'var(--surface-muted)' : 'var(--accent)',
                  opacity: i === 0 ? 1 : op
                }}
              />
            ))}
            <span>More</span>
          </div>
        </div>
        <svg viewBox={`0 0 ${hmW} ${hmH}`} className="w-full h-auto block" role="img" aria-label="Daily study minutes heatmap from Jan to Aug 2027">
          {MONTH_LABELS.map((m, i) => {
            const firstCell = report.heatmap[MONTH_START_IDX[i]!];
            if (!firstCell) return null;
            return (
              <text key={m} x={firstCell.col * cellStep + 2} y={11} fontSize="10" fill="var(--text-secondary)">
                {m}
              </text>
            );
          })}
          {report.heatmap.map((cell) => {
            const op = cell.level === 0 ? 1 : cell.level * 0.25;
            return (
              <rect
                key={cell.date}
                x={cell.col * cellStep + 2}
                y={18 + cell.row * cellStep}
                width={9.5}
                height={9.5}
                rx={2}
                fill={cell.level === 0 ? 'var(--surface-muted)' : 'var(--accent)'}
                fillOpacity={op}
              >
                <title>{`${formatDayMonth(cell.date)}: ${cell.minutes} min`}</title>
              </rect>
            );
          })}
        </svg>
      </section>

      <section className="surface-card p-4 flex flex-col gap-3" aria-label="Hours per week">
        <h2 className="t-15 font-semibold" style={{ color: 'var(--text)' }}>
          Hours per week
        </h2>
        <svg viewBox={`0 0 ${bwW} ${bwH}`} className="w-full h-auto block" role="img" aria-label="Study hours per week bar chart">
          {[0, maxHours / 2, maxHours].map((h) => {
            const y = bwPadT + bwPlotH - (h / maxHours) * bwPlotH;
            return (
              <g key={h}>
                <line x1={bwPadL} y1={y} x2={bwW - bwPadR} y2={y} stroke="var(--border)" strokeWidth="1" />
                <text x={bwPadL - 6} y={y + 4} textAnchor="end" fontSize="11" fill="var(--text-secondary)">
                  {`${h}h`}
                </text>
              </g>
            );
          })}
          {report.weeklyHours.map((wk, idx) => {
            const barW = Math.max(8, Math.min(36, barSlot * 0.62));
            const cx = bwPadL + idx * barSlot + barSlot / 2;
            const barH = (wk.hours / maxHours) * bwPlotH;
            const y = bwPadT + bwPlotH - barH;
            return (
              <g key={wk.weekNumber}>
                <rect x={cx - barW / 2} y={y} width={barW} height={Math.max(0, barH)} rx={3} fill="var(--accent)">
                  <title>{`${wk.label}: ${wk.hours}h`}</title>
                </rect>
                <text x={cx} y={bwH - 8} textAnchor="middle" fontSize="11" fill="var(--text-secondary)">
                  {wk.label}
                </text>
              </g>
            );
          })}
        </svg>
      </section>

      {/* 5. Aptitude accuracy, mock scores, filler words */}
      <section className="surface-card p-4 flex flex-col gap-3" aria-label="Study scores">
        <div className="flex items-center justify-between gap-2">
          <h2 className="t-15 font-semibold" style={{ color: 'var(--text)' }}>
            Scores and communication
          </h2>
          <button
            type="button"
            onClick={handleOpenMetrics}
            className="tap-target px-3 rounded-[10px] t-13 font-medium cursor-pointer"
            style={{ background: 'var(--surface-muted)', color: 'var(--text)', border: 'none' }}
          >
            Log today
          </button>
        </div>
        <div className="divide-y t-13" style={{ borderColor: 'var(--border)' }}>
          {[
            { label: 'Aptitude accuracy', unit: '%', items: report.aptitudeAccuracy },
            { label: 'Mock scores', unit: '/10', items: report.mockScores },
            { label: 'Filler words', unit: '/min', items: report.fillerWords }
          ].map((m) => {
            const latest = m.items[m.items.length - 1];
            return (
              <div key={m.label} className="py-2.5 flex items-center justify-between gap-3" style={{ borderColor: 'var(--border)' }}>
                <div>
                  <p className="t-15 font-medium" style={{ color: 'var(--text)' }}>{m.label}</p>
                  <p className="t-13" style={{ color: 'var(--text-secondary)' }}>
                    {m.items.length === 0
                      ? 'No entries yet'
                      : m.items.slice(-4).map((x) => `${formatDayMonth(x.date)}: ${x.value}${m.unit}`).join(' · ')}
                  </p>
                </div>
                <span className="t-15 font-semibold shrink-0" style={{ color: latest ? 'var(--text)' : 'var(--text-secondary)' }}>
                  {latest ? `${latest.value}${m.unit}` : '—'}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* 6. Milestones with planned dates + Forecast */}
      <section className="flex flex-col gap-2" aria-label="Milestones and forecast">
        <h2 className="t-15 font-semibold" style={{ color: 'var(--text)' }}>
          Milestones
        </h2>
        <div className="surface-card p-3 t-13" style={{ background: 'var(--surface-muted)', color: 'var(--text)' }}>
          <span className="font-semibold">Forecast: </span>
          <span>{report.forecast.message}</span>
        </div>

        {/* Phone stacked rows */}
        <div className="surface-card divide-y md:hidden" style={{ borderColor: 'var(--border)' }}>
          {report.milestones.map((m) => (
            <div key={m.id} className="px-4 py-3 flex items-start justify-between gap-2" style={{ borderColor: 'var(--border)' }}>
              <div className="min-w-0">
                <p className="t-15 font-medium" style={{ color: 'var(--text)' }}>
                  {m.monthLabel} · {formatDayMonth(m.endDate)}
                </p>
                <p className="t-13" style={{ color: 'var(--text-secondary)' }}>
                  {m.milestoneText}
                </p>
                <p className="t-13" style={{ color: 'var(--text-secondary)' }}>
                  DSA {m.effectiveTarget}{m.isEdited ? ` (original: ${m.originalTarget})` : ''} · Mocks {m.mocksTarget} · Apps {m.appsTarget}
                </p>
              </div>
              <span
                className="t-13 font-semibold shrink-0"
                style={{ color: m.reached ? 'var(--ok)' : 'var(--text-secondary)' }}
              >
                {m.reached ? 'Reached' : 'Pending'}
              </span>
            </div>
          ))}
        </div>

        {/* Desktop table */}
        <div className="hidden md:block surface-card overflow-hidden">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b t-13" style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}>
                <th className="px-4 py-2.5 font-medium">Month</th>
                <th className="px-4 py-2.5 font-medium">Planned date</th>
                <th className="px-4 py-2.5 font-medium text-right">DSA</th>
                <th className="px-4 py-2.5 font-medium">Milestone</th>
                <th className="px-4 py-2.5 font-medium text-right">State</th>
              </tr>
            </thead>
            <tbody className="divide-y t-15" style={{ borderColor: 'var(--border)' }}>
              {report.milestones.map((m) => (
                <tr key={m.id} style={{ borderColor: 'var(--border)' }}>
                  <td className="px-4 py-2.5 font-medium" style={{ color: 'var(--text)' }}>{m.monthLabel}</td>
                  <td className="px-4 py-2.5" style={{ color: 'var(--text-secondary)' }}>{formatDayMonth(m.endDate)}</td>
                  <td className="px-4 py-2.5 text-right" style={{ color: 'var(--text)' }}>
                    {m.effectiveTarget}
                    {m.isEdited && (
                      <span className="t-13 ml-1" style={{ color: 'var(--text-secondary)' }}>
                        (original: {m.originalTarget})
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 t-13" style={{ color: 'var(--text-secondary)' }}>{m.milestoneText}</td>
                  <td className="px-4 py-2.5 text-right t-13 font-semibold" style={{ color: m.reached ? 'var(--ok)' : 'var(--text-secondary)' }}>
                    {m.reached ? 'Reached' : 'Pending'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 7. Sunday review (auto-filled + 3 short answers) */}
      <section className="surface-card p-4 flex flex-col gap-3" aria-label="Sunday review">
        <div>
          <h2 className="t-18 font-semibold" style={{ color: 'var(--text)' }}>
            Sunday review
          </h2>
          <p className="t-13" style={{ color: 'var(--text-secondary)' }}>
            Week {report.sundayReview.weekNumber} · {formatDayMonth(report.sundayReview.weekStart)} to {formatDayMonth(report.sundayReview.weekEnd)}
          </p>
        </div>

        <div className="p-3 rounded-[10px] flex flex-col gap-1.5 t-13" style={{ background: 'var(--surface-muted)', color: 'var(--text)' }}>
          <p>
            <span className="font-semibold">{report.sundayReview.activeDaysThisWeek}</span> active days ·{' '}
            <span className="font-semibold">{Math.round((report.sundayReview.minutesThisWeek / 60) * 10) / 10}h</span> logged ·{' '}
            <span className="font-semibold">{report.sundayReview.dsaSolvedThisWeek}</span> DSA solved this week
          </p>
          <p style={{ color: 'var(--text-secondary)' }}>
            {report.sundayReview.areas.map((a) => `${a.label}: ${a.done}/${a.target}`).join(' · ')}
          </p>
        </div>

        <form onSubmit={handleSaveReview} className="flex flex-col gap-3">
          {[
            'What went well this week?',
            'What got in the way?',
            'One adjustment for next week?'
          ].map((label, idx) => (
            <div key={label} className="flex flex-col gap-1">
              <label htmlFor={`rev-q-${idx}`} className="t-13 font-medium" style={{ color: 'var(--text-secondary)' }}>
                {label}
              </label>
              <textarea
                id={`rev-q-${idx}`}
                rows={2}
                value={ans[idx]}
                onChange={(e) => {
                  const next: [string, string, string] = [...ans] as [string, string, string];
                  next[idx] = e.target.value;
                  setAns(next);
                  setReviewSaved(false);
                }}
                className="px-3 py-2 rounded-[10px] resize-y"
                style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
              />
            </div>
          ))}
          <div className="flex items-center justify-end gap-3">
            {reviewSaved && (
              <span className="t-13 font-medium" style={{ color: 'var(--ok)' }}>
                Review saved
              </span>
            )}
            <button
              type="submit"
              className="tap-target px-4 rounded-[10px] font-medium cursor-pointer"
              style={{ background: 'var(--accent)', color: 'var(--accent-text)', border: 'none' }}
            >
              Save review
            </button>
          </div>
        </form>
      </section>

      {/* Log scores modal */}
      {metricsOpen && (
        <div
          className="fixed inset-0 z-40 flex items-end md:items-center justify-center p-0 md:p-4"
          style={{ background: 'rgba(15,20,30,0.45)' }}
          role="dialog"
          aria-modal="true"
          aria-label="Log scores for today"
          onClick={() => setMetricsOpen(false)}
        >
          <form
            onSubmit={handleSaveMetrics}
            onClick={(e) => e.stopPropagation()}
            className="surface-card w-full max-w-sm rounded-b-none md:rounded-[10px] p-4 flex flex-col gap-3"
          >
            <h3 className="t-18 font-semibold" style={{ color: 'var(--text)' }}>
              Log scores ({formatDayMonth(today)})
            </h3>
            <div className="flex flex-col gap-1">
              <label htmlFor="m-apt" className="t-13 font-medium" style={{ color: 'var(--text-secondary)' }}>
                Aptitude accuracy (%)
              </label>
              <input
                id="m-apt"
                type="number"
                min={0}
                max={100}
                value={aptVal}
                onChange={(e) => setAptVal(e.target.value)}
                className="tap-target px-3 rounded-[10px]"
                style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="m-mock" className="t-13 font-medium" style={{ color: 'var(--text-secondary)' }}>
                Mock score (out of 10)
              </label>
              <input
                id="m-mock"
                type="number"
                min={0}
                max={10}
                step={0.5}
                value={mockVal}
                onChange={(e) => setMockVal(e.target.value)}
                className="tap-target px-3 rounded-[10px]"
                style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="m-filler" className="t-13 font-medium" style={{ color: 'var(--text-secondary)' }}>
                Filler words per minute
              </label>
              <input
                id="m-filler"
                type="number"
                min={0}
                max={60}
                step={0.5}
                value={fillerVal}
                onChange={(e) => setFillerVal(e.target.value)}
                className="tap-target px-3 rounded-[10px]"
                style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setMetricsOpen(false)}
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