import type { ReactNode } from 'react';

interface RowProps {
  title: ReactNode;
  subtitle?: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
  muted?: boolean;
  onClick?: () => void;
}

export function Row({
  title,
  subtitle,
  meta,
  actions,
  muted = false,
  onClick,
}: RowProps) {
  return (
    <div className="py-3 px-4 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] last:border-b-0">
      <div
        className={`min-w-0 flex-1 ${onClick ? 'cursor-pointer' : ''}`}
        onClick={onClick}
      >
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`text-[15px] font-medium ${
              muted ? 'line-through text-[var(--text-muted)]' : 'text-[var(--text)]'
            }`}
          >
            {title}
          </span>
          {meta && (
            <span className="text-[13px] text-[var(--text-muted)] tabular">
              {meta}
            </span>
          )}
        </div>
        {subtitle && (
          <div className="text-[13px] text-[var(--text-muted)] mt-0.5">
            {subtitle}
          </div>
        )}
      </div>
      {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}
