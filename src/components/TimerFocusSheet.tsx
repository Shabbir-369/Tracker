import { useEffect, useState } from 'react';
import { ExternalLink, Pause, Play, Square, X } from 'lucide-react';
import { useTracker } from '../data/repository';
import { Sheet } from '../ui/Sheet';
import { Button } from '../ui/Button';
import { Textarea } from '../ui/Input';

interface TimerFocusSheetProps {
  open: boolean;
  elapsedSeconds: number;
  onClose: () => void;
  onStop: () => void;
  onRequestDiscard: () => void;
}

function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  return [h, m, rem].map((v) => String(v).padStart(2, '0')).join(':');
}

export function TimerFocusSheet({
  open,
  elapsedSeconds,
  onClose,
  onStop,
  onRequestDiscard,
}: TimerFocusSheetProps) {
  const { db, toggleTimerPause, updateTimerNotes } = useTracker();
  const timer = db.activeTimer;
  const [notes, setNotes] = useState(timer?.notes || '');

  useEffect(() => {
    if (open && timer) {
      setNotes(timer.notes || '');
    }
  }, [open, timer?.sessionDraftId]);

  if (!timer) return null;

  const estMin = timer.estimateMinutes || 25;
  const estSec = estMin * 60;
  const pct = Math.min(100, Math.round((elapsedSeconds / estSec) * 100));
  const overEstimate = elapsedSeconds > estSec;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={timer.problemName || timer.label || 'Focus session'}
      subtitle={
        [timer.topicName, timer.subtopicName].filter(Boolean).join(' · ') ||
        'Live timer'
      }
    >
      <div className="space-y-5">
        {timer.link && (
          <div>
            <a
              href={timer.link}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--accent)] hover:underline"
            >
              <span>Open problem link</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        )}

        <div className="p-4 border border-[var(--border)] bg-[var(--bg)] rounded-[var(--radius)] space-y-3">
          <div className="flex items-baseline justify-between">
            <span className="font-mono text-[32px] font-semibold tabular leading-none">
              {formatClock(elapsedSeconds)}
            </span>
            <span
              className={`text-[13px] tabular ${
                overEstimate ? 'text-[var(--status-red)] font-medium' : 'text-[var(--text-muted)]'
              }`}
            >
              Target: {estMin}m ({pct}%)
            </span>
          </div>
          <div className="h-1.5 w-full bg-[var(--surface-subtle)] rounded-full overflow-hidden">
            <div
              className={`h-full transition-all ${
                overEstimate ? 'bg-[var(--status-red)]' : 'bg-[var(--accent)]'
              }`}
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>

        <label className="space-y-1.5 block">
          <span className="text-[13px] text-[var(--text-muted)]">
            Session notes (saved to timer)
          </span>
          <Textarea
            rows={4}
            placeholder="Approach, edge cases, what tripped you..."
            value={notes}
            onChange={(e) => {
              setNotes(e.target.value);
              void updateTimerNotes(e.target.value);
            }}
          />
        </label>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border)]">
          <Button
            variant="danger"
            size="sm"
            onClick={() => {
              onClose();
              onRequestDiscard();
            }}
          >
            <X className="w-3.5 h-3.5" /> Discard
          </Button>
          <div className="flex items-center gap-2">
            <Button size="sm" onClick={() => void toggleTimerPause()}>
              {timer.isPaused ? (
                <>
                  <Play className="w-3.5 h-3.5" /> Resume
                </>
              ) : (
                <>
                  <Pause className="w-3.5 h-3.5" /> Pause
                </>
              )}
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                onClose();
                onStop();
              }}
            >
              <Square className="w-3.5 h-3.5" /> Stop & log
            </Button>
          </div>
        </div>
      </div>
    </Sheet>
  );
}
