import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';

interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
  wide?: boolean;
}

export function Sheet({
  open,
  onClose,
  title,
  subtitle,
  children,
  wide = false,
}: SheetProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full ${
          wide ? 'sm:max-w-2xl' : 'sm:max-w-lg'
        } max-h-[90vh] overflow-y-auto bg-[var(--surface)] border border-[var(--border)] rounded-t-[var(--radius)] sm:rounded-[var(--radius)]`}
      >
        <div className="px-5 py-4 border-b border-[var(--border)] flex items-start justify-between gap-4 sticky top-0 bg-[var(--surface)] z-10">
          <div>
            <h2 className="text-[18px] font-semibold leading-tight">{title}</h2>
            {subtitle && (
              <p className="text-[13px] text-[var(--text-muted)] mt-0.5">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-[var(--radius)] text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-subtle)]"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}
