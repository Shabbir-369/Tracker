import React, { useEffect, useState } from 'react';
import { ExternalLink, Play, X } from 'lucide-react';
import { useStore } from '../data/store';
import type { ProgressStatus } from '../domain/types';
import { formatDayMonth } from '../domain/calculations';
import { statusLabel, type UnifiedProblem } from '../domain/dsa';

interface Props {
  problem: UnifiedProblem | null;
  isResolve?: boolean;
  onClose: () => void;
}

const STATUS_OPTIONS: { value: ProgressStatus; label: string }[] = [
  { value: 'unseen', label: 'Not started' },
  { value: 'attempted', label: 'Attempted' },
  { value: 'solved_help', label: 'Solved with help' },
  { value: 'solved', label: 'Solved' }
];

export const ProblemSheet: React.FC<Props> = ({ problem, isResolve = false, onClose }) => {
  const { data, today, logProgress, startTimer } = useStore();
  const existing = problem ? data.progress[problem.id] : undefined;
  const isRetry = !isResolve && Boolean(existing && existing.status === 'attempted' && !existing.firstSolvedDate);
  const hideMistakeInitially = isResolve;

  const [status, setStatus] = useState<ProgressStatus | ''>('');
  const [minutes, setMinutes] = useState(30);
  const [note, setNote] = useState('');
  const [mistake, setMistake] = useState('');
  const [mistakeRevealed, setMistakeRevealed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!problem) return;
    const rec = data.progress[problem.id];
    // Never preselect old status — user chooses explicitly before saving.
    setStatus('');
    setMinutes(isResolve ? data.profile.estimates.resolve : data.profile.estimates.newProblem);
    setNote(rec?.note ?? '');
    setMistake(rec?.mistake ?? '');
    setMistakeRevealed(!isResolve);
    setErr(null);
  }, [problem, isResolve, data.progress, data.profile.estimates.newProblem, data.profile.estimates.resolve]);

  if (!problem) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!status) {
      setErr('Choose a status before saving.');
      return;
    }
    setSaving(true);
    setErr(null);
    try {
      await logProgress({
        sourceId: problem.id,
        date: today,
        area: isResolve ? 'resolve' : 'dsa',
        status,
        minutes: Math.max(0, Number(minutes) || 0),
        note: note.trim(),
        mistake: mistake.trim(),
        isResolve
      });
      onClose();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Could not save attempt.');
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
      aria-label={problem.displayTitle}
      onClick={onClose}
    >
      <form
        onSubmit={handleSave}
        onClick={(e) => e.stopPropagation()}
        className="surface-card w-full max-w-lg rounded-b-none md:rounded-[10px] p-4 flex flex-col gap-3 max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="t-18 font-semibold break-words" style={{ color: 'var(--text)' }}>
              {problem.displayTitle}
            </h2>
            <p className="t-13" style={{ color: 'var(--text-secondary)' }}>
              {problem.topic}
              {problem.difficulty ? ` · ${problem.difficulty}` : ''}
              {isResolve ? ' · Re-solve' : isRetry ? ' · Retry' : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="tap-target inline-flex items-center justify-center rounded-[10px] shrink-0 cursor-pointer"
            style={{ background: 'transparent', color: 'var(--text-secondary)', border: 'none' }}
          >
            <X size={20} />
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          {problem.url && (
            <a
              href={problem.url}
              target="_blank"
              rel="noreferrer"
              className="tap-target px-3 rounded-[10px] inline-flex items-center gap-1.5 t-13 font-medium no-underline"
              style={{
                background: 'var(--surface-muted)',
                color: 'var(--text)',
                border: '1px solid var(--border)'
              }}
            >
              Open on LeetCode <ExternalLink size={14} />
            </a>
          )}
          <button
            type="button"
            onClick={() => {
              void startTimer({
                sourceId: problem.id,
                date: today,
                title: problem.displayTitle,
                area: isResolve ? 'resolve' : 'dsa',
                estimateMinutes: isResolve
                  ? data.profile.estimates.resolve
                  : data.profile.estimates.newProblem
              });
              onClose();
            }}
            className="tap-target px-3 rounded-[10px] inline-flex items-center gap-1.5 t-13 font-medium cursor-pointer"
            style={{ background: 'var(--accent-soft)', color: 'var(--accent)', border: 'none' }}
          >
            <Play size={14} /> Start timer
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor="prob-status" className="t-13 font-medium" style={{ color: 'var(--text-secondary)' }}>
              Status
            </label>
            <select
              id="prob-status"
              value={status}
              onChange={(e) => setStatus(e.target.value as ProgressStatus | '')}
              className="tap-target px-3 rounded-[10px]"
              style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
            >
              <option value="">Choose status...</option>
              {STATUS_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="prob-minutes" className="t-13 font-medium" style={{ color: 'var(--text-secondary)' }}>
              Minutes
            </label>
            <input
              id="prob-minutes"
              type="number"
              min={0}
              max={480}
              value={minutes}
              onChange={(e) => setMinutes(Number(e.target.value))}
              className="tap-target px-3 rounded-[10px]"
              style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
            />
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="prob-note" className="t-13 font-medium" style={{ color: 'var(--text-secondary)' }}>
            Note
          </label>
          <textarea
            id="prob-note"
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Approach or key idea"
            className="px-3 py-2 rounded-[10px] resize-y"
            style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
          />
        </div>

        <div className="flex flex-col gap-1">
          <span className="t-13 font-medium" style={{ color: 'var(--text-secondary)' }}>
            What tripped me
          </span>
          {hideMistakeInitially && !mistakeRevealed ? (
            <button
              type="button"
              onClick={() => setMistakeRevealed(true)}
              className="tap-target px-3 rounded-[10px] t-13 font-medium text-left cursor-pointer"
              style={{
                background: 'var(--surface-muted)',
                color: 'var(--text)',
                border: '1px dashed var(--border)'
              }}
            >
              Show what tripped me
            </button>
          ) : (
            <textarea
              aria-label="What tripped me"
              rows={2}
              value={mistake}
              onChange={(e) => setMistake(e.target.value)}
              placeholder="Edge case or wrong turn"
              className="px-3 py-2 rounded-[10px] resize-y"
              style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
            />
          )}
        </div>

        {existing && (
          <div className="border-t pt-2 flex flex-col gap-1" style={{ borderColor: 'var(--border)' }}>
            <p className="t-13" style={{ color: 'var(--text-secondary)' }}>
              Current: {statusLabel(existing.status)} · {existing.attempts}{' '}
              {existing.attempts === 1 ? 'attempt' : 'attempts'} · {existing.minutes}m
              {existing.lastDate ? ` · Last: ${formatDayMonth(existing.lastDate)}` : ''}
            </p>
          </div>
        )}

        {err && (
          <p className="t-13 p-2 rounded-[10px]" style={{ background: 'var(--danger-soft)', color: 'var(--danger)' }}>
            {err}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="tap-target px-4 rounded-[10px] font-medium cursor-pointer"
            style={{ background: 'var(--surface-muted)', color: 'var(--text)', border: 'none' }}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!status || saving}
            className="tap-target px-4 rounded-[10px] font-medium cursor-pointer disabled:opacity-50"
            style={{ background: 'var(--accent)', color: 'var(--accent-text)', border: 'none' }}
          >
            {saving ? 'Saving...' : 'Save log'}
          </button>
        </div>
      </form>
    </div>
  );
};
