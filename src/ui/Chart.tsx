interface LineSeries {
  label: string;
  color: string;
  dashed?: boolean;
  values: number[];
}

interface LineChartProps {
  labels: string[];
  series: LineSeries[];
  maxY?: number;
  ariaLabel: string;
}

export function SimpleLineChart({
  labels,
  series,
  maxY = 460,
  ariaLabel,
}: LineChartProps) {
  const w = 560;
  const h = 180;
  const toX = (i: number) =>
    labels.length <= 1 ? 36 : 36 + (i / (labels.length - 1)) * (w - 56);
  const toY = (v: number) => h - 24 - (v / maxY) * (h - 40);
  const ticks = [0, Math.round(maxY / 3), Math.round((maxY * 2) / 3), maxY];

  return (
    <div className="overflow-x-auto">
      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="w-full max-w-[640px] h-auto"
        role="img"
        aria-label={ariaLabel}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line
              x1={32}
              x2={w - 12}
              y1={toY(t)}
              y2={toY(t)}
              stroke="var(--border)"
              strokeWidth={1}
            />
            <text
              x={28}
              y={toY(t) + 3}
              textAnchor="end"
              fontSize={11}
              fill="var(--text-muted)"
            >
              {t}
            </text>
          </g>
        ))}
        {series.map((s) => {
          const d = s.values
            .map(
              (v, i) =>
                `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(v).toFixed(1)}`
            )
            .join(' ');
          return (
            <path
              key={s.label}
              d={d}
              fill="none"
              stroke={s.color}
              strokeWidth={s.dashed ? 1.5 : 2}
              strokeDasharray={s.dashed ? '4 3' : undefined}
            />
          );
        })}
        {labels.map((lab, i) => (
          <text
            key={lab}
            x={toX(i)}
            y={h - 6}
            textAnchor="middle"
            fontSize={11}
            fill="var(--text-muted)"
          >
            {lab}
          </text>
        ))}
      </svg>
    </div>
  );
}

interface BarItem {
  label: string;
  value: number;
  title?: string;
}

export function SimpleBarChart({ items }: { items: BarItem[] }) {
  const max = Math.max(1, ...items.map((x) => x.value));
  return (
    <div className="grid grid-flow-col auto-cols-fr gap-2 items-end h-28 pt-2">
      {items.map((item) => {
        const pct = item.value === 0 ? 0 : Math.max(4, Math.round((item.value / max) * 100));
        return (
          <div key={item.label} className="flex flex-col items-center gap-1 h-full justify-end">
            <div
              className="w-full flex-1 flex items-end bg-[var(--surface-subtle)] border border-[var(--border)] rounded-[4px] overflow-hidden"
              title={item.title || `${item.label}: ${item.value}`}
            >
              <div
                className="w-full bg-[var(--accent)]"
                style={{ height: `${pct}%` }}
              />
            </div>
            <span className="text-[11px] text-[var(--text-muted)] truncate max-w-full tabular">
              {item.label}
            </span>
          </div>
        );
      })}
    </div>
  );
}
