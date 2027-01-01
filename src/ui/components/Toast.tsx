import React, { createContext, useCallback, useContext, useState } from 'react';
import { Button } from './Primitives';

export interface ToastItem {
  id: string;
  message: string;
  tone?: 'neutral' | 'positive' | 'warning' | 'danger';
  actionLabel?: string;
  onAction?: () => void | Promise<void>;
}

interface ToastContextValue {
  showToast: (toast: Omit<ToastItem, 'id'>) => void;
}

const ToastContext = createContext<ToastContextValue>({ showToast: () => {} });

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (toast: Omit<ToastItem, 'id'>) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-2), { ...toast, id }]);
      window.setTimeout(() => dismiss(id), 5500);
    },
    [dismiss]
  );

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      {toasts.length > 0 && (
        <div className="toast-stack" role="status" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className="toast-item" data-tone={t.tone ?? 'neutral'}>
              <span>{t.message}</span>
              <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                {t.actionLabel && t.onAction && (
                  <Button
                    variant="ghost"
                    style={{ minHeight: 28, padding: '0 8px', fontSize: 12 }}
                    onClick={() => {
                      const fn = t.onAction!;
                      dismiss(t.id);
                      void fn();
                    }}
                  >
                    {t.actionLabel}
                  </Button>
                )}
                <Button
                  variant="ghost"
                  style={{ minHeight: 28, padding: '0 8px', fontSize: 12 }}
                  onClick={() => dismiss(t.id)}
                  aria-label="Dismiss notification"
                >
                  ×
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </ToastContext.Provider>
  );
};

export function useToast(): ToastContextValue {
  return useContext(ToastContext);
}
