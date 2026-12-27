import type { ReactNode } from 'react';

interface EmptyStateProps {
  title: string;
  description?: string;
  action?: ReactNode;
}

export function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <div className="py-8 px-4 text-center border border-dashed border-[var(--border)] rounded-[var(--radius)] space-y-2">
      <div className="text-[15px] font-medium text-[var(--text)]">{title}</div>
      {description && (
        <p className="text-[13px] text-[var(--text-muted)] max-w-md mx-auto">
          {description}
        </p>
      )}
      {action && <div className="pt-2">{action}</div>}
    </div>
  );
}
