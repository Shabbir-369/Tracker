import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import type { UndoToken } from '../data/saveLog';
import { useTracker } from '../data/repository';

interface ToastItem {
  id: string;
  message: string;
  tone?: 'neutral' | 'error' | 'success';
  undo?: UndoToken;
}

interface ToastContextValue {
  showToast: (message: string, opts?: { tone?: 'neutral' | 'error' | 'success'; undo?: UndoToken }) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const { undoLog } = useTracker();
  const [toast, setToast] = useState<ToastItem | null>(null);

  const showToast = useCallback<ToastContextValue['showToast']>((message, opts) => {
    const id = String(Date.now());
    setToast({ id, message, tone: opts?.tone || 'neutral', undo: opts?.undo });
    window.setTimeout(() => {
      setToast((cur) => (cur?.id === id ? null : cur));
    }, 4500);
  }, []);

  const handleUndo = async () => {
    if (!toast?.undo) return;
    const token = toast.undo;
    setToast(null);
    await undoLog(token);
  };

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-16 sm:bottom-5 right-4 z-50 flex items-center gap-3 px-4 py-2.5 text-[13px] bg-[var(--surface)] text-[var(--text)] border border-[var(--border-strong)] rounded-[var(--radius)]"
        >
          <span
            className={
              toast.tone === 'error'
                ? 'text-[var(--status-red)] font-medium'
                : toast.tone === 'success'
                  ? 'text-[var(--status-green)] font-medium'
                  : ''
            }
          >
            {toast.message}
          </span>
          {toast.undo && (
            <button
              type="button"
              onClick={() => void handleUndo()}
              className="text-[var(--accent)] font-semibold hover:underline cursor-pointer"
            >
              Undo
            </button>
          )}
        </div>
      )}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}
