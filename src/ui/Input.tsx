import type {
  InputHTMLAttributes,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react';

const CONTROL_CLS =
  'w-full px-3 py-2 text-[13px] bg-[var(--surface)] text-[var(--text)] border border-[var(--border)] rounded-[var(--radius)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none';

export function Input({
  className = '',
  ...props
}: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={`${CONTROL_CLS} ${className}`} {...props} />;
}

export function Select({
  className = '',
  ...props
}: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={`${CONTROL_CLS} ${className}`} {...props} />;
}

export function Textarea({
  className = '',
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={`${CONTROL_CLS} ${className}`} {...props} />;
}
