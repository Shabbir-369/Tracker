import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { useTracker } from '../data/repository';
import { todayIST } from '../engine/dates';

interface QuickLogModalProps {
  open: boolean;
  onClose: () => void;
}

type QuickKind = 'dsa' | 'sql' | 'aptitude' | 'core_cs' | 'mock';

export function QuickLogModal({ open, onClose }: QuickLogModalProps) {
  const { logProblemSession, upsertLog } = useTracker();
  const [kind, setKind] = useState<QuickKind>('dsa');
  const [title, setTitle] = useState('');
  const [minutes, setMinutes] = useState('25');
  const [status, setStatus] = useState<'Solved' | 'Solved with Hint' | 'Attempted'>('Solved');
  const [mistakeNote, setMistakeNote] = useState('');
  const [aptAttempted, setAptAttempted] = useState('20');
  const [aptCorrect, setAptCorrect] = useState('17');
  const [mockScore, setMockScore] = useState('75');

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const today = todayIST();

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = `ql_${Date.now().toString(36)}`;
    if (kind === 'dsa') {
      await logProblemSession({
        slug: title.trim() || 'custom-problem',
        problemName: title.trim() || 'Custom DSA Problem',
        status,
        durationSeconds: (Number(minutes) || 25) * 60,
        mistakeNote: mistakeNote.trim(),
        mode: 'manual',
      });
    } else if (kind === 'sql') {
      await upsertLog('sql', id, {
        id,
        date: today,
        problemName: title.trim() || 'SQL 50 Problem',
        solvedWithoutHelp: status === 'Solved',
        createdAt: Date.now(),
      });
    } else if (kind === 'aptitude') {
      await upsertLog('aptitude', id, {
        id,
        date: today,
        topic: title.trim() || 'Aptitude set',
        attempted: Number(aptAttempted) || 20,
        correct: Number(aptCorrect) || 0,
        minutes: Number(minutes) || 30,
        createdAt: Date.now(),
      });
    } else if (kind === 'core_cs') {
      await upsertLog('coreCs', id, {
        id,
        date: today,
        subject: 'OS',
        topic: title.trim() || 'Core CS topic',
        answeredAloud: true,
        createdAt: Date.now(),
      });
    } else if (kind === 'mock') {
      await upsertLog('mocks', id, {
        id,
        date: today,
        kind: 'dsa_mock',
        scorePct: Number(mockScore) || 0,
        notes: title.trim(),
        createdAt: Date.now(),
      });
    }

    setTitle('');
    setMistakeNote('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Quick log"
    >
      <div className="w-full max-w-md bg-[var(--surface)] border border-[var(--rule-strong)] rounded-[var(--radius-sm)] p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-[var(--rule)] pb-2.5">
          <h2 className="font-display text-lg font-bold">Quick log (Ctrl+K)</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-[var(--ink-muted)] hover:text-[var(--ink)]"
            aria-label="Close quick log"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSave(e)} className="space-y-3 text-sm">
          <label className="block space-y-1">
            <span className="text-xs text-[var(--ink-muted)]">Area</span>
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as QuickKind)}
              className="w-full px-2.5 py-1.5 border border-[var(--rule)] bg-[var(--paper)] rounded-[var(--radius-sm)]"
            >
              <option value="dsa">DSA problem (slug or name)</option>
              <option value="sql">SQL 50 problem</option>
              <option value="aptitude">Aptitude set</option>
              <option value="core_cs">Core CS topic</option>
              <option value="mock">Mock test score</option>
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-xs text-[var(--ink-muted)]">
              {kind === 'dsa' ? 'LeetCode slug or problem name' : 'Title / Topic'}
            </span>
            <input
              type="text"
              required
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={kind === 'dsa' ? 'e.g. two-sum' : 'Topic or note'}
              className="w-full px-2.5 py-1.5 border border-[var(--rule)] bg-[var(--paper)] rounded-[var(--radius-sm)]"
            />
          </label>

          {kind === 'dsa' && (
            <>
              <div className="grid grid-cols-2 gap-2">
                <label className="block space-y-1">
                  <span className="text-xs text-[var(--ink-muted)]">Status</span>
                  <select
                    value={status}
                    onChange={(e) =>
                      setStatus(e.target.value as 'Solved' | 'Solved with Hint' | 'Attempted')
                    }
                    className="w-full px-2 py-1.5 border border-[var(--rule)] bg-[var(--paper)] rounded-[var(--radius-sm)]"
                  >
                    <option value="Solved">Solved</option>
                    <option value="Solved with Hint">Solved with Hint</option>
                    <option value="Attempted">Attempted</option>
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="text-xs text-[var(--ink-muted)]">Minutes</span>
                  <input
                    type="number"
                    value={minutes}
                    onChange={(e) => setMinutes(e.target.value)}
                    className="w-full px-2 py-1.5 border border-[var(--rule)] bg-[var(--paper)] rounded-[var(--radius-sm)] tabular"
                  />
                </label>
              </div>
              <label className="block space-y-1">
                <span className="text-xs text-[var(--ink-muted)]">
                  One-line mistake note (hidden during re-solve)
                </span>
                <input
                  type="text"
                  value={mistakeNote}
                  onChange={(e) => setMistakeNote(e.target.value)}
                  placeholder="Optional: what tripped you?"
                  className="w-full px-2.5 py-1.5 border border-[var(--rule)] bg-[var(--paper)] rounded-[var(--radius-sm)]"
                />
              </label>
            </>
          )}

          {kind === 'aptitude' && (
            <div className="grid grid-cols-2 gap-2">
              <label className="block space-y-1">
                <span className="text-xs text-[var(--ink-muted)]">Attempted</span>
                <input
                  type="number"
                  value={aptAttempted}
                  onChange={(e) => setAptAttempted(e.target.value)}
                  className="w-full px-2 py-1.5 border border-[var(--rule)] bg-[var(--paper)] rounded-[var(--radius-sm)] tabular"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-[var(--ink-muted)]">Correct</span>
                <input
                  type="number"
                  value={aptCorrect}
                  onChange={(e) => setAptCorrect(e.target.value)}
                  className="w-full px-2 py-1.5 border border-[var(--rule)] bg-[var(--paper)] rounded-[var(--radius-sm)] tabular"
                />
              </label>
            </div>
          )}

          {kind === 'mock' && (
            <label className="block space-y-1">
              <span className="text-xs text-[var(--ink-muted)]">Score (%)</span>
              <input
                type="number"
                value={mockScore}
                onChange={(e) => setMockScore(e.target.value)}
                className="w-full px-2 py-1.5 border border-[var(--rule)] bg-[var(--paper)] rounded-[var(--radius-sm)] tabular"
              />
            </label>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 text-xs border border-[var(--rule)] rounded-[var(--radius-sm)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-3 py-1.5 text-xs font-semibold bg-[var(--route-blue)] text-white rounded-[var(--radius-sm)]"
            >
              Save log
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
