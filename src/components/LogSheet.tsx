import React, { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { PLAN } from '../plan';
import { formatProblemTitle } from '../domain/calculations';
import { useStore } from '../data/store';
import type { ProgressStatus, TaskArea } from '../domain/types';

const STATUS_OPTIONS: { value: ProgressStatus; label: string }[] = [
  { value: 'solved', label: 'Solved' },
  { value: 'solved_help', label: 'Solved with help' },
  { value: 'attempted', label: 'Attempted' },
  { value: 'done', label: 'Done' },
  { value: 'skipped', label: 'Skipped' }
];

export const LogSheet: React.FC = () => {
  const { logSheet, closeLogSheet, logProgress, clearTimerAfterLog, today, data } = useStore();
  const [sourceId, setSourceId] = useState('');
  const [title, setTitle] = useState('');
  const [area, setArea] = useState<TaskArea>('dsa');
  const [status, setStatus] = useState<ProgressStatus>('solved');
  const [minutes, setMinutes] = useState(30);
  const [note, setNote] = useState('');
  const [mistake, setMistake] = useState('');
  const [query, setQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmLong, setConfirmLong] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!logSheet) return;
    setSourceId(logSheet.sourceId ?? '');
    setTitle(logSheet.title ?? '');
    setArea(logSheet.area ?? 'dsa');
    setStatus(logSheet.status ?? (logSheet.area === 'dsa' || logSheet.area === 'resolve' || !logSheet.area ? 'solved' : 'done'));
    setMinutes(logSheet.minutes ?? data.profile.estimates.newProblem);
    const existing = logSheet.sourceId ? data.progress[logSheet.sourceId] : undefined;
    setNote(existing?.note ?? '');
    setMistake(existing?.mistake ?? '');
    setQuery('');
    setErr(null);
    setConfirmLong(false);
  }, [logSheet, data.profile.estimates.newProblem, data.progress]);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return PLAN.dsa.newProblems
      .filter(
        (p) =>
          String(p.number).includes(q) ||
          p.title.toLowerCase().includes(q) ||
          p.topic.toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [query]);

  if (!logSheet) return null;

  const isDsa = area === 'dsa' || area === 'resolve';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (logSheet.fromTimer && minutes > 180 && !confirmLong) {
      setConfirmLong(true);
      return;
    }
    const finalSourceId = sourceId.trim() || `custom-log-${Date.now()}`;
    setSaving(true);
    setErr(null);
    try {
      await logProgress({
        sourceId: finalSourceId,
        taskId: logSheet.taskId,
        date: logSheet.date ?? today,
        area,
        status,
        minutes: Math.max(0, Number(minutes) || 0),
        note: note.trim(),
        mistake: mistake.trim()
      });
      if (logSheet.fromTimer) {
        await clearTimerAfterLog();
      }
      closeLogSheet();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Could not save log.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-end md:items-center justify-center p-0 md:p-4"
      style={{ background: 'rgba(15, 20, 30, 0.45)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Log work"
      onClick={closeLogSheet}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="surface-card w-full max-w-md rounded-b-none md:rounded-[10px] p-4 flex flex-col gap-3 max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between">
          <h2 className="t-18 font-semibold" style={{ color: 'var(--text)' }}>
            {title || 'Log work'}
          </h2>
          <button
            type="button"
            onClick={closeLogSheet}
            className="tap-target inline-flex items-center justify-center rounded-[10px] cursor-pointer"
            aria-label="Close"
            style={{ background: 'transparent', color: 'var(--text-secondary)', border: 'none' }}
          >
            <X size={20} />
          </button>
        </div>

        {!logSheet.sourceId && (
          <div className="flex flex-col gap-2">
            <label className="t-13 font-medium" style={{ color: 'var(--text-secondary)' }}>
              Find a problem
            </label>
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Number, title, or topic"
              className="tap-target px-3 rounded-[10px]"
              style={{
                background: 'var(--bg)',
                color: 'var(--text)',
                border: '1px solid var(--border)'
              }}
            />
            {matches.length > 0 && (
              <div className="border rounded-[10px] overflow-hidden" style={{ borderColor: 'var(--border)' }}>
                {matches.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setSourceId(p.id);
                      setTitle(formatProblemTitle(p));
                      setArea('dsa');
                      setQuery('');
                    }}
                    className="tap-target w-full px-3 py-2 text-left border-b last:border-b-0 cursor-pointer flex items-center justify-between gap-2"
                    style={{ background: 'var(--surface)', color: 'var(--text)', borderColor: 'var(--border)' }}
                  >
                    <span className="truncate t-15">
                      {formatProblemTitle(p)}
                    </span>
                    <span className="t-13 shrink-0" style={{ color: 'var(--text-secondary)' }}>
                      {p.topic}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor="log-status" className="t-13 font-medium" style={{ color: 'var(--text-secondary)' }}>
              Status
            </label>
            <select
              id="log-status"
              value={status}
              onChange={(e) => setStatus(e.target.value as ProgressStatus)}
              className="tap-target px-3 rounded-[10px]"
              style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
            >
              {STATUS_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="log-minutes" className="t-13 font-medium" style={{ color: 'var(--text-secondary)' }}>
              Minutes
            </label>
            <input
              id="log-minutes"
              type="number"
              min={0}
              max={600}
              value={minutes}
              onChange={(e) => {
                setMinutes(Number(e.target.value));
                setConfirmLong(false);
              }}
              className="tap-target px-3 rounded-[10px]"
              style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
            />
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="log-note" className="t-13 font-medium" style={{ color: 'var(--text-secondary)' }}>
            Short note
          </label>
          <input
            id="log-note"
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Key idea or summary"
            className="tap-target px-3 rounded-[10px]"
            style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
          />
        </div>

        {isDsa && (
          <div className="flex flex-col gap-1">
            <label htmlFor="log-mistake" className="t-13 font-medium" style={{ color: 'var(--text-secondary)' }}>
              What tripped me
            </label>
            <input
              id="log-mistake"
              type="text"
              value={mistake}
              onChange={(e) => setMistake(e.target.value)}
              placeholder="Edge case or wrong turn"
              className="tap-target px-3 rounded-[10px]"
              style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
            />
          </div>
        )}

        {confirmLong && (
          <p
            className="t-13 p-3 rounded-[10px]"
            style={{ background: 'var(--warn-soft)', color: 'var(--warn)' }}
          >
            This timer ran over 3 hours ({minutes} min). Press Save again to keep this time, or edit minutes first.
          </p>
        )}

        {err && (
          <p className="t-13 p-3 rounded-[10px]" style={{ background: 'var(--danger-soft)', color: 'var(--danger)' }}>
            {err}
          </p>
        )}

        <div className="flex gap-2 justify-end pt-1">
          <button
            type="button"
            onClick={closeLogSheet}
            className="tap-target px-4 rounded-[10px] font-medium cursor-pointer"
            style={{ background: 'var(--surface-muted)', color: 'var(--text)', border: 'none' }}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="tap-target px-4 rounded-[10px] font-medium cursor-pointer"
            style={{ background: 'var(--accent)', color: 'var(--accent-text)', border: 'none' }}
          >
            {saving ? 'Saving...' : 'Save'}
          </button>
        </div>
      </form>
    </div>
  );
};
