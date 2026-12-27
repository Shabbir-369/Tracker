import type { MonthlyTarget } from '../types/plan';

interface RouteLineProps {
  actualSolved: number;
  expectedByToday: number;
  totalTarget?: number; // default 450
  monthlyTargets: MonthlyTarget[];
  statusLabel: string;
  statusState: 'on_time' | 'ahead' | 'late';
}

const HALTS = [
  { key: 'Jan', target: 74, label: 'Jan 31', note: 'Resume' },
  { key: 'Feb', target: 150, label: 'Feb 28', note: 'JS + Fest' },
  { key: 'Mar', target: 250, label: 'Mar 31', note: 'React + MST-1' },
  { key: 'Apr', target: 325, label: 'Apr 30', note: 'Node + MST-2' },
  { key: 'May', target: 345, label: 'May 31', note: 'End-sems' },
  { key: 'Jun', target: 400, label: 'Jun 30', note: 'Proj 1 + LLD' },
  { key: 'Jul', target: 450, label: 'Jul 31', note: '450 DSA' },
  { key: 'Aug', target: 450, label: 'Aug 31', note: 'Placement' },
];

export function RouteLine({
  actualSolved,
  expectedByToday,
  totalTarget = 450,
  monthlyTargets,
  statusLabel,
  statusState,
}: RouteLineProps) {
  const actualPct = Math.min(100, Math.max(0, (actualSolved / totalTarget) * 100));
  const expectedPct = Math.min(100, Math.max(0, (expectedByToday / totalTarget) * 100));

  const statusColor =
    statusState === 'late'
      ? 'text-[var(--late)] border-[var(--late)] bg-[var(--late-bg)]'
      : 'text-[var(--on-time)] border-[var(--on-time)] bg-[var(--on-time-bg)]';

  return (
    <section
      aria-label="Placement route line"
      className="border border-[var(--rule)] bg-[var(--surface)] rounded-[var(--radius-sm)] px-4 py-4 sm:px-5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
        <div className="flex items-baseline gap-3">
          <h2 className="font-display text-sm font-semibold text-[var(--ink-muted)]">
            Route 2027 · 450 DSA Track
          </h2>
          <span className="font-display text-sm font-bold tabular text-[var(--ink)]">
            {actualSolved} / {totalTarget}
          </span>
        </div>
        <span
          className={`inline-flex items-center px-2 py-0.5 text-xs font-semibold border rounded-[var(--radius-sm)] tabular ${statusColor}`}
        >
          {statusLabel}
        </span>
      </div>

      {/* Desktop Horizontal Route Line */}
      <div className="hidden md:block pt-5 pb-2">
        <div className="relative h-14">
          {/* Base Track */}
          <div className="absolute left-0 right-0 top-6 h-1 bg-[var(--rule)] rounded-full" />

          {/* Completed Track */}
          <div
            className="absolute left-0 top-6 h-1 bg-[var(--route-blue)] rounded-full transition-all duration-300"
            style={{ width: `${actualPct}%` }}
          />

          {/* Monthly Halts */}
          {HALTS.map((h, idx) => {
            const posPct = (idx / (HALTS.length - 1)) * 100;
            const cleared = actualSolved >= h.target && (h.key !== 'Aug' || actualSolved >= 450);
            const mt = monthlyTargets[idx];
            const title = mt ? `${h.label}: ${mt.Milestone}` : h.note;
            return (
              <div
                key={h.key}
                className="absolute top-6 -translate-x-1/2 flex flex-col items-center"
                style={{ left: `${posPct}%` }}
                title={title}
              >
                <span
                  className={`w-2.5 h-2.5 -mt-[3px] rounded-full border ${
                    cleared
                      ? 'bg-[var(--on-time)] border-[var(--on-time)]'
                      : 'bg-[var(--surface)] border-[var(--rule-strong)]'
                  }`}
                />
                <span className="mt-1.5 font-display text-[11px] font-semibold text-[var(--ink)] tabular">
                  {h.key}
                </span>
                <span className="text-[10px] text-[var(--ink-muted)] tabular">
                  {h.target}
                </span>
              </div>
            );
          })}

          {/* Timetable Marker (Expected) */}
          <div
            className="absolute top-1 -translate-x-1/2 flex flex-col items-center pointer-events-none"
            style={{ left: `${expectedPct}%` }}
          >
            <span className="px-1.5 py-0.5 text-[10px] font-display font-semibold bg-[var(--surface-alt)] text-[var(--ink-muted)] border border-[var(--rule-strong)] rounded-[2px] whitespace-nowrap tabular">
              Timetable ({expectedByToday})
            </span>
            <span className="w-0.5 h-3 bg-[var(--ink-muted)]" />
          </div>

          {/* You Are Here Marker (Actual) */}
          <div
            className="absolute top-4 -translate-x-1/2 flex flex-col items-center pointer-events-none z-10"
            style={{ left: `${actualPct}%` }}
          >
            <span className="w-4 h-4 rounded-full bg-[var(--station-yellow)] border-2 border-[var(--ink)] shadow-sm" />
            <span className="mt-0.5 px-1.5 py-0.5 text-[10px] font-display font-bold bg-[var(--station-yellow)] text-[var(--station-yellow-ink)] border border-[var(--ink)] rounded-[2px] whitespace-nowrap tabular">
              You ({actualSolved})
            </span>
          </div>
        </div>
      </div>

      {/* Mobile Vertical Route Line */}
      <div className="md:hidden space-y-2 relative pl-5 border-l-2 border-[var(--rule)] ml-2 my-2">
        <div className="flex items-center justify-between text-xs py-1">
          <span className="flex items-center gap-2 font-semibold text-[var(--ink)]">
            <span className="w-3 h-3 -ml-[27px] rounded-full bg-[var(--station-yellow)] border-2 border-[var(--ink)]" />
            You are here
          </span>
          <span className="font-display font-bold tabular">{actualSolved} solved</span>
        </div>
        <div className="flex items-center justify-between text-xs py-1 text-[var(--ink-muted)]">
          <span className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 -ml-[26px] rounded-full bg-[var(--ink-muted)]" />
            Timetable
          </span>
          <span className="font-display tabular">{expectedByToday} expected</span>
        </div>
        <div className="grid grid-cols-4 gap-1.5 pt-2 border-t border-[var(--rule)]">
          {HALTS.map((h) => {
            const cleared = actualSolved >= h.target;
            return (
              <div
                key={h.key}
                className={`px-2 py-1 text-[11px] border rounded-[2px] tabular ${
                  cleared
                    ? 'border-[var(--on-time)] bg-[var(--on-time-bg)] text-[var(--on-time)] font-semibold'
                    : 'border-[var(--rule)] text-[var(--ink-muted)]'
                }`}
              >
                <span className="font-display">{h.key}</span> · {h.target}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
