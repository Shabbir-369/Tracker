import type { ButtonHTMLAttributes, ReactNode } from 'react';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md';
  children: ReactNode;
}

export function Button({
  variant = 'secondary',
  size = 'md',
  className = '',
  children,
  ...props
}: ButtonProps) {
  const base =
    'inline-flex items-center justify-center gap-1.5 font-medium rounded-[var(--radius)] transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer';
  const sizes = {
    sm: 'px-2.5 py-1 text-[13px] min-h-[32px]',
    md: 'px-3.5 py-2 text-[13px] min-h-[36px]',
  }[size];
  const variants = {
    primary: 'bg-[var(--accent)] text-[var(--accent-fg)] border border-[var(--accent)] hover:opacity-90',
    secondary:
      'bg-[var(--surface)] text-[var(--text)] border border-[var(--border)] hover:bg-[var(--surface-subtle)]',
    ghost: 'bg-transparent text-[var(--text-muted)] border border-transparent hover:text-[var(--text)] hover:bg-[var(--surface-subtle)]',
    danger:
      'bg-transparent text-[var(--status-red)] border border-[var(--status-red)] hover:bg-[var(--status-red-bg)]',
  }[variant];

  return (
    <button className={`${base} ${sizes} ${variants} ${className}`} {...props}>
      {children}
    </button>
  );
}
