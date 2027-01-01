import React, { useEffect, useMemo, useState } from 'react';
import { useTracker } from '../../data/Repository';
import { CANONICAL_PLAN } from '../../plan';
import { ALL_WORK_CATEGORIES, CATEGORY_META, formatDurationCompact } from '../../domain/categoryMeta';
import type { WorkCategory } from '../../domain/models';
import { Badge, BottomSheet, Button } from './Primitives';
import { useToast } from './Toast';

export const QuickLogSheet: React.FC = () => {
  const {
    account,
    todayIst,
    quickLogPrefill,
    closeQuickLog,
    logWork,
    cancelStopTimer,
    finalizeStopTimer
  } = useTracker();
  const { showToast } = useToast();

  const [kind, setKind] = useState<WorkCategory>('dsa_new');
  const [date, setDate] = useState(todayIst);
  const [durationMin, setDurationMin] = useState('30');
  const [units, setUnits] = useState('1');
  const [problemSearch, setProblemSearch] = useState('');
  const [problemId, setProblemId] = useState('');
  const [notes, setNotes] = useState('');
  const [fillerWpm, setFillerWpm] = useState('');
  const [accuracyPct, setAccuracyPct] = useState('');
  const [scoreOutOf10, setScoreOutOf10] = useState('');
  const [confirmLongSession, setConfirmLongSession] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const allProblems = useMemo(() => {
    const map = new Map<string, { id: string; leetcodeNumber: number; title: string; isAug: boolean }>();
    for (const p of CANONICAL_PLAN.dsa.newProblems) {
      map.set(p.id, { id: p.id, leetcodeNumber: p.leetcodeNumber, title: p.title, isAug: false });
    }
    for (const p of CANONICAL_PLAN.dsa.augResolves) {
      if (!map.has(p.id)) {
        map.set(p.id, { id: p.id, leetcodeNumber: p.leetcodeNumber, title: p.title, isAug: true });
      }
    }
    return Array.from(map.values());
  }, []);

  useEffect(() => {
    if (!quickLogPrefill) return;
    const initKind = quickLogPrefill.kind ?? 'dsa_new';
    setKind(initKind);
    setDate(quickLogPrefill.date ?? todayIst);
    setDurationMin(String(quickLogPrefill.durationMin ?? CATEGORY_META[initKind].defaultDurationMin));
    setUnits(String(quickLogPrefill.units ?? 1));
    setProblemId(quickLogPrefill.problemId ?? '');
    if (quickLogPrefill.problemId) {
      const match = allProblems.find((p) => p.id === quickLogPrefill.problemId);
      setProblemSearch(match ? `LC ${match.leetcodeNumber} — ${match.title}` : quickLogPrefill.problemId);
    } else {
      setProblemSearch('');
    }
    setNotes(quickLogPrefill.notes ?? '');
    setFillerWpm('');
    setAccuracyPct('');
    setScoreOutOf10('');
    setConfirmLongSession(false);
    setError(null);
  }, [quickLogPrefill, todayIst, allProblems]);

  const matchingProblems = useMemo(() => {
    const q = problemSearch.trim().toLowerCase();
    if (!q) return allProblems.slice(0, 8);
    return allProblems
      .filter(
        (p) =>
          p.id.toLowerCase().includes(q) ||
          String(p.leetcodeNumber).includes(q) ||
          p.title.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [problemSearch, allProblems]);

  if (!quickLogPrefill || !account) return null;

  const isTimerStop = Boolean(quickLogPrefill.isFromTimerStop && quickLogPrefill.stopRequestId);
  const guardLimitMin = account.planOverrides.statusThresholds.longTimerGuardMin;
  const parsedDuration = Math.max(0, Number(durationMin) || 0);
  const requiresLongGuard = isTimerStop && parsedDuration > guardLimitMin;
  const isDsaCategory = kind === 'dsa_new' || kind === 'dsa_resolve';

  const handleClose = async () => {
    if (isTimerStop && quickLogPrefill.stopRequestId) {
      try {
        await cancelStopTimer(quickLogPrefill.stopRequestId);
        showToast({ message: 'Timer stop cancelled — returned to paused', tone: 'neutral' });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to cancel timer stop');
        return;
      }
    }
    closeQuickLog();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (requiresLongGuard && !confirmLongSession) {
      setError(
        `Session exceeds ${guardLimitMin} minutes (${formatDurationCompact(parsedDuration)}). Confirm to keep or trim the duration first.`
      );
      return;
    }

    const parsedUnits = Math.max(0, Number(units) || 0);
    if (parsedDuration < 0 || parsedDuration > 1440) {
      setError('Duration must be between 0 and 1440 minutes.');
      return;
    }
    if (parsedUnits < 0 || parsedUnits > 500) {
      setError('Units must be between 0 and 500.');
      return;
    }
    if (isDsaCategory && !problemId && parsedUnits > 0 && !isTimerStop) {
      setError('Select a DSA problem from the list so progress maps to its canonical LC ID.');
      return;
    }

    setSubmitting(true);
    try {
      const optionalMetrics = {
        ...(kind === 'recording' && fillerWpm.trim() !== ''
          ? { fillerWpm: Math.max(0, Math.min(400, Number(fillerWpm) || 0)) }
          : {}),
        ...(kind === 'aptitude' && accuracyPct.trim() !== ''
          ? { accuracyPct: Math.max(0, Math.min(100, Number(accuracyPct) || 0)) }
          : {}),
        ...(kind === 'mock' && scoreOutOf10.trim() !== ''
          ? { scoreOutOf10: Math.max(0, Math.min(10, Number(scoreOutOf10) || 0)) }
          : {})
      };

      if (isTimerStop && quickLogPrefill.stopRequestId) {
        await finalizeStopTimer({
          stopRequestId: quickLogPrefill.stopRequestId,
          overrideDurationMin: parsedDuration,
          confirmLongSession,
          units: parsedUnits,
          notes: notes.trim() || undefined
        });
        showToast({
          message: `Saved ${formatDurationCompact(parsedDuration)} timer session`,
          tone: 'positive'
        });
      } else {
        await logWork(
          {
            kind,
            date,
            durationMin: parsedDuration,
            units: parsedUnits,
            ...(problemId ? { problemId } : {}),
            ...(quickLogPrefill.taskId ? { taskId: quickLogPrefill.taskId } : {}),
            ...(quickLogPrefill.topicId ? { topicId: quickLogPrefill.topicId } : {}),
            ...(notes.trim() ? { notes: notes.trim() } : {}),
            ...optionalMetrics
          },
          `Log ${parsedUnits} ${CATEGORY_META[kind].shortLabel}${problemId ? ` (${problemId.toUpperCase()})` : ''}`
        );
        showToast({
          message: `Logged ${parsedUnits} ${CATEGORY_META[kind].unitLabel}${parsedUnits === 1 ? '' : 's'}`,
          tone: 'positive'
        });
      }
      closeQuickLog();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save work log');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <BottomSheet
      open
      onClose={() => void handleClose()}
      title={isTimerStop ? 'Save Timer Session' : 'Quick Log Work'}
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
      >
        {isTimerStop && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <Badge tone="accent">Two-Stage Stop Locked</Badge>
            <span className="muted-text" style={{ fontSize: 12 }}>
              {quickLogPrefill.label ?? 'Active timer session'}
            </span>
          </div>
        )}

        <div className="grid-2" style={{ gap: 10 }}>
          <label className="field">
            <span className="field-label">Category</span>
            <select
              className="input"
              aria-label="Log category"
              disabled={isTimerStop}
              value={kind}
              onChange={(e) => {
                const nextK = e.target.value as WorkCategory;
                setKind(nextK);
                if (!quickLogPrefill.durationMin) {
                  setDurationMin(String(CATEGORY_META[nextK].defaultDurationMin));
                }
              }}
            >
              {ALL_WORK_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_META[c].label}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span className="field-label">Date (IST)</span>
            <input
              className="input tabular"
              type="date"
              disabled={isTimerStop}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
        </div>

        {isDsaCategory && (
          <div className="field">
            <span className="field-label">DSA Problem (search by LC # or title)</span>
            <input
              className="input"
              type="search"
              placeholder="e.g. 493, Two Sum, LRU..."
              value={problemSearch}
              onChange={(e) => {
                setProblemSearch(e.target.value);
                setProblemId('');
              }}
            />
            {!problemId && matchingProblems.length > 0 && (
              <div className="picker-list">
                {matchingProblems.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className="picker-item"
                    onClick={() => {
                      setProblemId(p.id);
                      setProblemSearch(`LC ${p.leetcodeNumber} — ${p.title}`);
                    }}
                  >
                    <span className="mono">LC {p.leetcodeNumber}</span>
                    <span>{p.title}</span>
                  </button>
                ))}
              </div>
            )}
            {problemId && (
              <div className="muted-text" style={{ fontSize: 12 }}>
                Selected: <span className="mono">{problemId.toUpperCase()}</span>
              </div>
            )}
          </div>
        )}

        <div className="grid-2" style={{ gap: 10 }}>
          <label className="field">
            <span className="field-label">Duration (minutes)</span>
            <input
              className="input tabular"
              type="number"
              min={0}
              max={1440}
              value={durationMin}
              onChange={(e) => {
                setDurationMin(e.target.value);
                setConfirmLongSession(false);
              }}
            />
          </label>
          <label className="field">
            <span className="field-label">
              Units ({CATEGORY_META[kind].unitLabel}s)
            </span>
            <input
              className="input tabular"
              type="number"
              min={0}
              max={500}
              value={units}
              onChange={(e) => setUnits(e.target.value)}
            />
          </label>
        </div>

        {kind === 'recording' && (
          <label className="field">
            <span className="field-label">Filler words per minute (optional)</span>
            <input
              className="input tabular"
              type="number"
              min={0}
              max={400}
              placeholder="e.g. 3"
              value={fillerWpm}
              onChange={(e) => setFillerWpm(e.target.value)}
            />
          </label>
        )}

        {kind === 'aptitude' && (
          <label className="field">
            <span className="field-label">Accuracy % (optional)</span>
            <input
              className="input tabular"
              type="number"
              min={0}
              max={100}
              placeholder="e.g. 82"
              value={accuracyPct}
              onChange={(e) => setAccuracyPct(e.target.value)}
            />
          </label>
        )}

        {kind === 'mock' && (
          <label className="field">
            <span className="field-label">Mock Score / 10 (optional)</span>
            <input
              className="input tabular"
              type="number"
              min={0}
              max={10}
              step="0.5"
              placeholder="e.g. 7.5"
              value={scoreOutOf10}
              onChange={(e) => setScoreOutOf10(e.target.value)}
            />
          </label>
        )}

        <label className="field">
          <span className="field-label">
            Notes / PR link / takeaway (optional)
          </span>
          <textarea
            className="input"
            rows={2}
            placeholder="Approach, edge case, PR link, or mistake to remember..."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </label>

        {requiresLongGuard && (
          <div className="banner-box" data-tone="warning">
            <div style={{ fontWeight: 600, marginBottom: 4 }}>
              Long session guard (&gt; {guardLimitMin} min / 3 hours)
            </div>
            <p style={{ margin: '0 0 8px', fontSize: 12 }}>
              Elapsed time is {formatDurationCompact(parsedDuration)}. Trim the minutes above if you
              forgot to pause, or confirm explicitly to save the full time.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={confirmLongSession}
                  onChange={(e) => setConfirmLongSession(e.target.checked)}
                />
                <span>Keep {formatDurationCompact(parsedDuration)}</span>
              </label>
              <Button
                type="button"
                variant="secondary"
                style={{ minHeight: 30, fontSize: 12 }}
                onClick={() => setDurationMin(String(guardLimitMin))}
              >
                Trim to {guardLimitMin}m
              </Button>
            </div>
          </div>
        )}

        {error && (
          <div className="banner-box" data-tone="danger" role="alert">
            {error}
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, paddingTop: 4 }}>
          <Button type="button" variant="secondary" onClick={() => void handleClose()}>
            {isTimerStop ? 'Cancel (Resume paused)' : 'Cancel'}
          </Button>
          <Button type="submit" variant="primary" disabled={submitting}>
            {submitting ? 'Saving...' : isTimerStop ? 'Save Session' : 'Save Log'}
          </Button>
        </div>
      </form>
    </BottomSheet>
  );
};
