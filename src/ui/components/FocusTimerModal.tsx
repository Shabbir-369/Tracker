import React, { useEffect, useMemo, useState } from 'react';
import { ExternalLink, Pause, Play, Square, Trash2 } from 'lucide-react';
import { useTracker } from '../../data/Repository';
import { CANONICAL_PLAN } from '../../plan';
import { computeTimerElapsedMs } from '../../domain/timer/timerMachine';
import { formatClockMs, formatDurationCompact } from '../../domain/categoryMeta';
import { Badge, BottomSheet, Button, ProgressBar } from './Primitives';

export const FocusTimerModal: React.FC = () => {
  const {
    account,
    focusTimerOpen,
    setFocusTimerOpen,
    pauseTimer,
    resumeTimer,
    discardTimer,
    updateTimerNotes,
    claimStopTimer,
    openQuickLog
  } = useTracker();

  const [nowMs, setNowMs] = useState(Date.now());
  const [notesDraft, setNotesDraft] = useState('');

  const timer = account?.timer;

  useEffect(() => {
    if (!focusTimerOpen || !timer || timer.state !== 'running') return;
    const id = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [focusTimerOpen, timer?.state]);

  useEffect(() => {
    if (focusTimerOpen && timer) {
      setNotesDraft(timer.notes ?? '');
      setNowMs(Date.now());
    }
  }, [focusTimerOpen, timer?.activeTimerId]);

  const linkedProblem = useMemo(() => {
    if (!timer?.activeProblemId) return null;
    return (
      CANONICAL_PLAN.dsa.newProblems.find((p) => p.id === timer.activeProblemId) ??
      CANONICAL_PLAN.dsa.augResolves.find((p) => p.id === timer.activeProblemId) ??
      null
    );
  }, [timer?.activeProblemId]);

  if (!focusTimerOpen || !timer || timer.state === 'idle') return null;

  const elapsedMs = computeTimerElapsedMs(timer, nowMs);
  const elapsedMin = Math.round(elapsedMs / 60_000);
  const targetMin = timer.targetMinutes ?? 30;

  const handleStop = async () => {
    const stopRequestId = await claimStopTimer();
    setFocusTimerOpen(false);
    openQuickLog({
      kind: timer.category ?? 'dsa_new',
      durationMin: Math.max(1, Math.round(elapsedMs / 60_000)),
      units: 1,
      problemId: timer.activeProblemId ?? undefined,
      taskId: timer.activeTaskId ?? undefined,
      notes: notesDraft || timer.notes || undefined,
      label: timer.label || 'Timer session',
      stopRequestId,
      isFromTimerStop: true,
      frozenElapsedMs: elapsedMs
    });
  };

  return (
    <BottomSheet open onClose={() => setFocusTimerOpen(false)} title="Focus Timer">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
          <div>
            <div style={{ fontWeight: 600, fontSize: 16 }}>
              {timer.label || 'Focused Session'}
            </div>
            {linkedProblem && (
              <a
                href={linkedProblem.url}
                target="_blank"
                rel="noreferrer"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 13 }}
              >
                <span className="mono">LC {linkedProblem.leetcodeNumber}</span>
                <span>{linkedProblem.title}</span>
                <ExternalLink size={13} />
              </a>
            )}
          </div>
          <Badge tone={timer.syncState === 'provisional_offline' ? 'warning' : 'accent'}>
            {timer.syncState === 'provisional_offline' ? 'Provisional (Offline)' : timer.state}
          </Badge>
        </div>

        <div style={{ textAlign: 'center', padding: '12px 0' }}>
          <div className="mono" style={{ fontSize: 40, fontWeight: 700, letterSpacing: '-0.02em' }}>
            {formatClockMs(elapsedMs)}
          </div>
          <div className="muted-text" style={{ marginTop: 4 }}>
            {elapsedMin} min elapsed · Estimate: {formatDurationCompact(targetMin)}
          </div>
        </div>

        <ProgressBar
          value={Math.min(elapsedMin, targetMin)}
          max={targetMin}
          label="Elapsed time against estimate"
        />

        <label className="field">
          <span className="field-label">Scratchpad notes (saved to timer)</span>
          <textarea
            className="input"
            rows={4}
            placeholder="Edge cases, approach sketch, complexity thoughts..."
            value={notesDraft}
            onChange={(e) => setNotesDraft(e.target.value)}
            onBlur={() => {
              if (notesDraft !== (timer.notes ?? '')) {
                void updateTimerNotes(notesDraft);
              }
            }}
          />
        </label>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: 8 }}>
            {timer.state === 'running' ? (
              <Button variant="secondary" onClick={() => void pauseTimer()}>
                <Pause size={15} />
                <span>Pause</span>
              </Button>
            ) : timer.state === 'paused' ? (
              <Button variant="secondary" onClick={() => void resumeTimer()}>
                <Play size={15} />
                <span>Resume</span>
              </Button>
            ) : null}
            <Button variant="primary" onClick={() => void handleStop()}>
              <Square size={14} />
              <span>Stop & Log</span>
            </Button>
          </div>
          <Button
            variant="ghost"
            onClick={() => {
              void discardTimer();
              setFocusTimerOpen(false);
            }}
          >
            <Trash2 size={14} />
            <span>Discard</span>
          </Button>
        </div>
      </div>
    </BottomSheet>
  );
};
