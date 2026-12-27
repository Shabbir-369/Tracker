import { useMemo, useState } from 'react';
import type { PlanSeed } from '../types/plan';
import {
  buildWeekSplitProposal,
  type WeeklySummary,
} from '../engine/weekly';
import { useTracker } from '../data/repository';
import { Sheet } from '../ui/Sheet';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { useToast } from '../ui/Toast';

interface SplitWeekSheetProps {
  open: boolean;
  onClose: () => void;
  startDate: string;
  summary: WeeklySummary;
  plan: PlanSeed;
}

export function SplitWeekSheet({
  open,
  onClose,
  startDate,
  summary,
  plan,
}: SplitWeekSheetProps) {
  const { db, saveLog } = useTracker();
  const { showToast } = useToast();

  const [busyDates, setBusyDates] = useState<Set<string>>(() => {
    const s = new Set<string>();
    for (const [d, log] of Object.entries(db.daily || {})) {
      if (log.busy) s.add(d);
    }
    return s;
  });

  const [hoursByDate, setHoursByDate] = useState<Record<string, number>>(() => {
    const m: Record<string, number> = {};
    for (const [d, log] of Object.entries(db.daily || {})) {
      if (log.availableMinutes !== undefined) {
        m[d] = Number((log.availableMinutes / 60).toFixed(1));
      }
    }
    return m;
  });

  const proposal = useMemo(
    () =>
      buildWeekSplitProposal({
        startDate,
        summary,
        plan,
        busyDates,
        hoursByDate,
      }),
    [startDate, summary, plan, busyDates, hoursByDate]
  );

  const toggleBusy = (date: string) => {
    setBusyDates((prev) => {
      const next = new Set(prev);
      if (next.has(date)) next.delete(date);
      else next.add(date);
      return next;
    });
  };

  const handleAccept = async () => {
    try {
      await saveLog({
        kind: 'apply_week_split',
        days: proposal.map((p) => ({
          date: p.date,
          busy: p.isBusy,
          availableMinutes: p.availableMinutes,
          todos: p.todos,
        })),
      });
      showToast('Week split saved to timetable', { tone: 'success' });
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save split', {
        tone: 'error',
      });
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={`Split Week ${summary.week.week}`}
      subtitle="Preview how remaining weekly work spreads across your remaining days. Nothing changes until you accept."
      wide
    >
      <div className="space-y-4">
        <div className="border border-[var(--border)] rounded-[var(--radius)] divide-y divide-[var(--border)] max-h-[55vh] overflow-y-auto text-[13px]">
          {proposal.map((day) => (
            <div key={day.date} className="p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <strong className="tabular">{day.date}</strong>
                  <span className="text-[var(--text-muted)]">· {day.modeLabel}</span>
                </div>
                <div className="flex items-center gap-3">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={day.isBusy}
                      onChange={() => toggleBusy(day.date)}
                    />
                    <span>Busy</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5">
                    <span className="text-[var(--text-muted)]">Hours</span>
                    <div className="w-16">
                      <Input
                        type="number"
                        min={0}
                        max={16}
                        step={0.5}
                        disabled={day.isBusy}
                        value={
                          hoursByDate[day.date] !== undefined
                            ? hoursByDate[day.date]
                            : Number((day.availableMinutes / 60).toFixed(1))
                        }
                        onChange={(e) =>
                          setHoursByDate((prev) => ({
                            ...prev,
                            [day.date]: Number(e.target.value),
                          }))
                        }
                      />
                    </div>
                  </label>
                </div>
              </div>

              {day.todos.length === 0 ? (
                <div className="text-[var(--text-muted)]">
                  {day.isBusy ? 'Busy — no new work scheduled.' : 'No extra items.'}
                </div>
              ) : (
                <div className="pl-2 space-y-0.5 text-[var(--text-muted)]">
                  <div className="text-[var(--text)] font-medium tabular">
                    {day.todos.length} item(s) · {day.assignedMinutes}m / {day.availableMinutes}m
                  </div>
                  {day.todos.map((t) => (
                    <div key={t.id}>
                      • {t.title} ({t.estimateMinutes}m)
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border)]">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" variant="primary" onClick={() => void handleAccept()}>
            Accept split
          </Button>
        </div>
      </div>
    </Sheet>
  );
}
