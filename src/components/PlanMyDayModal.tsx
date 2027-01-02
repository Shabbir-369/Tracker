import React, { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { useStore } from '../data/store';
import { buildDayPlan } from '../domain/calculations';

interface Props {
  open: boolean;
  initialSmallDay?: boolean;
  onClose: () => void;
}

export const PlanMyDayModal: React.FC<Props> = ({ open, initialSmallDay = false, onClose }) => {
  const { today, data, applyDayPlan } = useStore();
  const [smallDay, setSmallDay] = useState(initialSmallDay);
  const [excluded, setExcluded] = useState<Set<number>>(new Set());
  const [applying, setApplying] = useState(false);

  useEffect(() => {
    if (open) {
      setSmallDay(initialSmallDay);
      setExcluded(new Set());
    }
  }, [open, initialSmallDay]);

  const preview = useMemo(
    () => buildDayPlan(today, data.profile, data.edits, data.progress, data.tasks, { smallDay }),
    [today, data.profile, data.edits, data.progress, data.tasks, smallDay]
  );

  if (!open) return null;

  const selectedItems = preview.items.filter((_, idx) => !excluded.has(idx));
  const selectedMinutes = selectedItems.reduce((sum, i) => sum + i.minutes, 0);

  const toggleIdx = (idx: number) => {
    setExcluded((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const handleApply = async () => {
    setApplying(true);
    try {
      await applyDayPlan(today, selectedItems);
      onClose();
    } finally {
      setApplying(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-end md:items-center justify-center p-0 md:p-4"
      style={{ background: 'rgba(15, 20, 30, 0.45)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Plan my day preview"
      onClick={onClose}
    >
      <div
        className="surface-card w-full max-w-lg rounded-b-none md:rounded-[10px] p-4 flex flex-col gap-3 max-h-[88vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div>
            <h2 className="t-18 font-semibold" style={{ color: 'var(--text)' }}>
              Plan my day
            </h2>
            <p className="t-13" style={{ color: 'var(--text-secondary)' }}>
              {selectedMinutes} / {preview.availableMinutes} min available
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="tap-target inline-flex items-center justify-center rounded-[10px] cursor-pointer"
            aria-label="Close"
            style={{ background: 'transparent', color: 'var(--text-secondary)', border: 'none' }}
          >
            <X size={20} />
          </button>
        </div>

        {preview.notice && (
          <p className="t-13 p-3 rounded-[10px]" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
            {preview.notice}
          </p>
        )}

        <label className="tap-target flex items-center gap-2 px-3 rounded-[10px] cursor-pointer" style={{ background: 'var(--surface-muted)' }}>
          <input
            type="checkbox"
            checked={smallDay}
            onChange={(e) => {
              setSmallDay(e.target.checked);
              setExcluded(new Set());
            }}
          />
          <span className="t-15" style={{ color: 'var(--text)' }}>
            Small day (1 re-solve, 1 new problem, recording)
          </span>
        </label>

        <div className="divide-y border rounded-[10px]" style={{ borderColor: 'var(--border)' }}>
          {preview.items.map((item, idx) => (
            <label
              key={`${item.sourceId ?? item.title}-${idx}`}
              className="tap-target px-3 py-2 flex items-center justify-between gap-2 cursor-pointer"
              style={{ borderColor: 'var(--border)' }}
            >
              <span className="flex items-center gap-3 min-w-0">
                <input
                  type="checkbox"
                  checked={!excluded.has(idx)}
                  onChange={() => toggleIdx(idx)}
                />
                <span className="t-15 truncate" style={{ color: 'var(--text)' }}>
                  {item.title}
                </span>
              </span>
              <span className="t-13 shrink-0" style={{ color: 'var(--text-secondary)' }}>
                {item.minutes}m
              </span>
            </label>
          ))}
        </div>

        {preview.overflow.length > 0 && (
          <div className="flex flex-col gap-1">
            <p className="t-13 font-medium" style={{ color: 'var(--warn)' }}>
              Did not fit today ({preview.overflow.length})
            </p>
            <div className="rounded-[10px] divide-y border" style={{ borderColor: 'var(--border)', background: 'var(--bg)' }}>
              {preview.overflow.map((item, idx) => (
                <div
                  key={`${item.sourceId ?? item.title}-ov-${idx}`}
                  className="px-3 py-2 flex items-center justify-between gap-2"
                  style={{ borderColor: 'var(--border)' }}
                >
                  <span className="t-13 truncate" style={{ color: 'var(--text-secondary)' }}>
                    {item.title}
                  </span>
                  <span className="t-13 shrink-0" style={{ color: 'var(--text-secondary)' }}>
                    {item.minutes}m
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        <p className="t-13" style={{ color: 'var(--text-secondary)' }}>
          Only untouched automatic tasks are replaced. Manual and completed tasks stay.
        </p>

        <div className="flex gap-2 justify-end">
          <button
            type="button"
            onClick={onClose}
            className="tap-target px-4 rounded-[10px] font-medium cursor-pointer"
            style={{ background: 'var(--surface-muted)', color: 'var(--text)', border: 'none' }}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={applying || selectedItems.length === 0}
            onClick={() => void handleApply()}
            className="tap-target px-4 rounded-[10px] font-medium cursor-pointer"
            style={{ background: 'var(--accent)', color: 'var(--accent-text)', border: 'none' }}
          >
            {applying ? 'Applying...' : `Accept ${selectedItems.length} tasks`}
          </button>
        </div>
      </div>
    </div>
  );
};
