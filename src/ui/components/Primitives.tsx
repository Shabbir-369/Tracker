import React, { useEffect } from 'react';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost';
  iconOnly?: boolean;
}

export const Button: React.FC<ButtonProps> = ({
  variant = 'secondary',
  iconOnly = false,
  className = '',
  children,
  ...rest
}) => {
  return (
    <button
      className={`btn btn-${variant} ${iconOnly ? 'btn-icon' : ''} ${className}`.trim()}
      {...rest}
    >
      {children}
    </button>
  );
};

export interface BadgeProps {
  tone?: 'neutral' | 'accent' | 'positive' | 'warning' | 'danger';
  children: React.ReactNode;
}

export const Badge: React.FC<BadgeProps> = ({ tone = 'neutral', children }) => {
  return <span className={`badge badge-${tone}`}>{children}</span>;
};

export const Card: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className = '' }) => {
  return <section className={`card ${className}`.trim()}>{children}</section>;
};

export interface ProgressBarProps {
  value: number;
  max: number;
  label?: string;
}

export const ProgressBar: React.FC<ProgressBarProps> = ({ value, max, label }) => {
  const safeMax = max > 0 ? max : 1;
  const pct = Math.max(0, Math.min(100, Math.round((value / safeMax) * 100)));
  return (
    <div
      role="progressbar"
      aria-label={label ?? 'Progress'}
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={max}
      style={{
        width: '100%',
        height: 8,
        borderRadius: 999,
        background: 'var(--bg-subtle)',
        overflow: 'hidden'
      }}
    >
      <div
        style={{
          width: `${pct}%`,
          height: '100%',
          background: 'var(--accent)',
          borderRadius: 999,
          transition: 'width 180ms ease'
        }}
      />
    </div>
  );
};

export interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  wide?: boolean;
  children: React.ReactNode;
}

export const BottomSheet: React.FC<BottomSheetProps> = ({ open, onClose, title, wide = false, children }) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="sheet-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="sheet-panel" style={wide ? { maxWidth: 740 } : undefined}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderBottom: '1px solid var(--border)',
            paddingBottom: 10
          }}
        >
          <h2 className="section-title">{title}</h2>
          <Button variant="ghost" onClick={onClose} aria-label={`Close ${title}`}>
            Close
          </Button>
        </div>
        {children}
      </div>
    </div>
  );
};
