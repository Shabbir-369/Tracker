import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ExternalLink, Play, Plus, RotateCcw } from 'lucide-react';
import { useTracker } from '../data/Repository';
import { CANONICAL_PLAN } from '../plan';
import type { DsaPhase } from '../plan';
import type { DsaPersonalTag, DsaProblemStatus } from '../domain/models';
import { getAllLogs } from '../domain/logs/workLogEngine';
import { getYearMonth } from '../domain/date/istDate';
import { formatDurationCompact } from '../domain/categoryMeta';
import { Badge, BottomSheet, Button, Card } from '../ui/components/Primitives';
import { useToast } from '../ui/components/Toast';

const PAGE_STEP = 100;

export const DsaPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const {
    account,
    analytics,
    todayIst,
    openQuickLog,
    startTimer,
    undoWorkLog,
    updateDsaMeta
  } = useTracker();
  const { showToast } = useToast();

  const [tab, setTab] = useState<'problems' | 'history'>('problems');
  const [query, setQuery] = useState(searchParams.get('q') ?? '');
  const [phase, setPhase] = useState<'all' | DsaPhase>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | DsaProblemStatus>('all');
  const [tagFilter, setTagFilter] = useState<'all' | DsaPersonalTag>('all');
  const [visibleLimit, setVisibleLimit] = useState(PAGE_STEP);
  const [detailProblemId, setDetailProblemId] = useState<string | null>(null);

  // Detail modal state
  const [notesDraft, setNotesDraft] = useState('');
  const [mistakesDraft, setMistakesDraft] = useState('');
  const [tagDraft, setTagDraft] = useState<DsaPersonalTag>('none');
  const [reviewDateDraft, setReviewDateDraft] = useState('');

  useEffect(() => {
    const q = searchParams.get('q');
    if (q) setQuery(q);
  }, [searchParams]);

  const allLogs = useMemo(
    () => (account ? getAllLogs(account.logsByMonth) : []),
    [account?.logsByMonth]
  );

  const dsaLogs = useMemo(
    () =>
      allLogs
        .filter((l) => l.kind === 'dsa_new' || l.kind === 'dsa_resolve')
        .sort((a, b) => b.createdAtMs - a.createdAtMs),
    [allLogs]
  );

  const activeByProblem = useMemo(() => {
    const map = new Map<
      string,
      { hasNewSolved: boolean; hasAttempt: boolean; resolveCount: number; minutes: number }
    >();
    for (const l of dsaLogs) {
      if (l.status !== 'active' || !l.problemId) continue;
      const cur = map.get(l.problemId) ?? {
        hasNewSolved: false,
        hasAttempt: false,
        resolveCount: 0,
        minutes: 0
      };
      if (l.kind === 'dsa_new' && l.units > 0) cur.hasNewSolved = true;
      if (l.kind === 'dsa_new' && l.units === 0) cur.hasAttempt = true;
      if (l.kind === 'dsa_resolve' && l.units > 0) cur.resolveCount += l.units;
      cur.minutes += l.durationMin;
      map.set(l.problemId, cur);
    }
    return map;
  }, [dsaLogs]);

  const derivedStatusOf = (problemId: string): DsaProblemStatus => {
    const meta = account?.dsaProblems[problemId];
    if (meta?.personalTag === 'revisit') return 'revisit';
    const agg = activeByProblem.get(problemId);
    if (agg?.hasNewSolved) return 'solved';
    if (agg?.hasAttempt) return 'attempted';
    return 'not_touched';
  };

  const allItems = useMemo(() => {
    const combined = [
      ...CANONICAL_PLAN.dsa.newProblems.map((p) => ({ ...p, isReSolve: false })),
      ...CANONICAL_PLAN.dsa.augResolves.map((p) => ({ ...p, isReSolve: true }))
    ];
    const q = query.trim().toLowerCase();
    return combined.filter((item) => {
      if (phase !== 'all' && item.phase !== phase) return false;
      const st = derivedStatusOf(item.id);
      if (statusFilter !== 'all' && st !== statusFilter) return false;
      const tag = account?.dsaProblems[item.id]?.personalTag ?? 'none';
      if (tagFilter !== 'all' && tag !== tagFilter) return false;
      if (!q) return true;
      return (
        String(item.leetcodeNumber).includes(q) ||
        item.title.toLowerCase().includes(q) ||
        item.watchTopic.toLowerCase().includes(q) ||
        item.scheduleLabel.toLowerCase().includes(q)
      );
    });
  }, [phase, query, statusFilter, tagFilter, account?.dsaProblems, activeByProblem]);

  useEffect(() => {
    setVisibleLimit(PAGE_STEP);
  }, [query, phase, statusFilter, tagFilter]);

  const openDetails = (problemId: string) => {
    const meta = account?.dsaProblems[problemId];
    setDetailProblemId(problemId);
    setNotesDraft(meta?.notes ?? '');
    setMistakesDraft(meta?.mistakes ?? '');
    setTagDraft(meta?.personalTag ?? 'none');
    setReviewDateDraft(meta?.nextReviewDate ?? '');
  };

  const saveDetails = async () => {
    if (!detailProblemId) return;
    await updateDsaMeta(detailProblemId, {
      notes: notesDraft,
      mistakes: mistakesDraft,
      personalTag: tagDraft,
      ...(reviewDateDraft ? { nextReviewDate: reviewDateDraft } : {})
    });
    showToast({ message: `Saved notes for ${detailProblemId.toUpperCase()}`, tone: 'positive' });
    setDetailProblemId(null);
  };

  const displayedItems = allItems.slice(0, visibleLimit);
  const remainingCount = Math.max(0, allItems.length - displayedItems.length);
  const detailProblem = detailProblemId
    ? CANONICAL_PLAN.dsa.newProblems.find((p) => p.id === detailProblemId) ??
      CANONICAL_PLAN.dsa.augResolves.find((p) => p.id === detailProblemId) ??
      null
    : null;
  const detailLogs = detailProblemId ? dsaLogs.filter((l) => l.problemId === detailProblemId) : [];

  const solvedNew = analytics?.dsa.solvedNewCount ?? 0;
  const augSolved = analytics?.dsa.augReSolvedCount ?? 0;
  const totalMin = analytics?.dsa.totalMinutes ?? 0;
  const pendingHard = analytics?.dsa.pendingHardReviews ?? [];

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">DSA Roadmap & Logbook</h1>
          <p className="page-subtitle">
            {CANONICAL_PLAN.dsa.newProblems.length} unique new problems (Jan–Jul) +{' '}
            {CANONICAL_PLAN.dsa.augResolves.length} timed re-solves (Aug). Progress derives strictly
            from active WorkLogs.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <Badge tone={solvedNew > 0 ? 'positive' : 'neutral'}>{solvedNew} / 450 New Solved</Badge>
          <Badge tone={augSolved > 0 ? 'accent' : 'neutral'}>{augSolved} / 50 Aug Re-solves</Badge>
          <Badge tone="neutral">{formatDurationCompact(totalMin)} total</Badge>
        </div>
      </div>

      {pendingHard.length > 0 && (
        <div className="banner-box" data-tone="warning">
          <strong>7-day hard problem review rule (LC 493, 410, 4):</strong>{' '}
          {pendingHard
            .map(
              (hp) =>
                `LC ${hp.leetcodeNumber} due ${hp.dueDate}${hp.isDueOrOverdue ? ' (due now)' : ''}`
            )
            .join(' · ')}
        </div>
      )}

      <div className="tab-bar" role="tablist" aria-label="DSA sections">
        <button
          type="button"
          className="tab-btn"
          data-active={tab === 'problems' ? 'true' : 'false'}
          onClick={() => setTab('problems')}
        >
          Problems ({allItems.length})
        </button>
        <button
          type="button"
          className="tab-btn"
          data-active={tab === 'history' ? 'true' : 'false'}
          onClick={() => setTab('history')}
        >
          WorkLog History ({dsaLogs.length})
        </button>
      </div>

      {tab === 'problems' ? (
        <Card>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
            <input
              className="input"
              style={{ flex: '1 1 200px' }}
              type="search"
              aria-label="Search DSA problems"
              placeholder="Search by LC #, title, topic, or date..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <select
              className="input"
              style={{ width: 'auto', minWidth: 165 }}
              aria-label="Filter DSA phase"
              value={phase}
              onChange={(e) => setPhase(e.target.value as 'all' | DsaPhase)}
            >
              <option value="all">All phases (500 entries)</option>
              <option value="jan_daily">January Daily (74)</option>
              <option value="feb_daily">February Daily (76)</option>
              <option value="mar_apr_weekly">Mar–Apr Weekly (175)</option>
              <option value="may_jul_monthly">May–Jul Monthly (125)</option>
              <option value="aug_resolve">August Re-solves (50)</option>
            </select>
            <select
              className="input"
              style={{ width: 'auto', minWidth: 135 }}
              aria-label="Filter status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | DsaProblemStatus)}
            >
              <option value="all">All statuses</option>
              <option value="not_touched">Not touched</option>
              <option value="attempted">Attempted</option>
              <option value="solved">Solved</option>
              <option value="revisit">Revisit</option>
            </select>
            <select
              className="input"
              style={{ width: 'auto', minWidth: 125 }}
              aria-label="Filter tag"
              value={tagFilter}
              onChange={(e) => setTagFilter(e.target.value as 'all' | DsaPersonalTag)}
            >
              <option value="all">All tags</option>
              <option value="revisit">Revisit</option>
              <option value="hard">Hard</option>
              <option value="star">Star</option>
            </select>
          </div>

          <div className="muted-text" style={{ marginBottom: 10 }}>
            Showing {displayedItems.length} of {allItems.length} scheduled items in canonical order.
          </div>

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>ID</th>
                  <th>Problem</th>
                  <th>Schedule</th>
                  <th>Topic / Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {displayedItems.map((item) => {
                  const st = derivedStatusOf(item.id);
                  const agg = activeByProblem.get(item.id);
                  const tag = account?.dsaProblems[item.id]?.personalTag;
                  return (
                    <tr key={`${item.phase}-${item.orderIndex}-${item.id}`}>
                      <td className="tabular">{item.orderIndex}</td>
                      <td className="mono" style={{ whiteSpace: 'nowrap' }}>
                        <a href={item.url} target="_blank" rel="noreferrer">
                          LC {item.leetcodeNumber}
                        </a>
                      </td>
                      <td>
                        <div>{item.title}</div>
                        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 3 }}>
                          <Badge tone={item.isReSolve ? 'accent' : 'neutral'}>
                            {item.isReSolve ? 'Re-solve' : 'New'}
                          </Badge>
                          {item.isHardSevenDayReSolve && <Badge tone="warning">7-day re-solve</Badge>}
                          {tag && tag !== 'none' && <Badge tone="accent">{tag}</Badge>}
                        </div>
                      </td>
                      <td className="tabular" style={{ whiteSpace: 'nowrap' }}>{item.scheduleLabel}</td>
                      <td>
                        <div>{item.watchTopic}</div>
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 4, flexWrap: 'wrap' }}>
                          <Badge
                            tone={
                              st === 'solved'
                                ? 'positive'
                                : st === 'attempted' || st === 'revisit'
                                  ? 'warning'
                                  : 'neutral'
                            }
                          >
                            {st.replace('_', ' ')}
                          </Badge>
                          {agg && agg.resolveCount > 0 && (
                            <span className="muted-text tabular" style={{ fontSize: 11 }}>
                              {agg.resolveCount} re-solve(s)
                            </span>
                          )}
                          {agg && agg.minutes > 0 && (
                            <span className="muted-text tabular" style={{ fontSize: 11 }}>
                              {formatDurationCompact(agg.minutes)}
                            </span>
                          )}
                        </div>
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: 4, flexWrap: 'nowrap', whiteSpace: 'nowrap' }}>
                          <Button
                            variant="primary"
                            style={{ minHeight: 28, padding: '0 8px', fontSize: 12 }}
                            onClick={() =>
                              openQuickLog({
                                kind: item.isReSolve ? 'dsa_resolve' : 'dsa_new',
                                date: todayIst,
                                problemId: item.id,
                                durationMin: item.isReSolve ? 20 : 30,
                                units: 1,
                                label: `LC ${item.leetcodeNumber} — ${item.title}`
                              })
                            }
                          >
                            <Plus size={12} />
                            <span>Log</span>
                          </Button>
                          <Button
                            variant="secondary"
                            style={{ minHeight: 28, padding: '0 8px', fontSize: 12 }}
                            aria-label={`Start timer for LC ${item.leetcodeNumber}`}
                            onClick={() =>
                              void startTimer({
                                problemId: item.id,
                                category: item.isReSolve ? 'dsa_resolve' : 'dsa_new',
                                label: `LC ${item.leetcodeNumber}: ${item.title}`,
                                targetMinutes: item.isReSolve ? 20 : 30
                              })
                            }
                          >
                            <Play size={12} />
                          </Button>
                          <Button
                            variant="ghost"
                            style={{ minHeight: 28, padding: '0 8px', fontSize: 12 }}
                            onClick={() => openDetails(item.id)}
                          >
                            Details
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {remainingCount > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', marginTop: 14 }}>
              <Button variant="secondary" onClick={() => setVisibleLimit((prev) => prev + PAGE_STEP)}>
                Load next {Math.min(PAGE_STEP, remainingCount)} ({remainingCount} remaining)
              </Button>
              <Button variant="ghost" onClick={() => setVisibleLimit(allItems.length)}>
                Show all {allItems.length}
              </Button>
            </div>
          )}
        </Card>
      ) : (
        <Card>
          <h2 className="section-title" style={{ marginBottom: 10 }}>
            Authoritative DSA Session History
          </h2>
          {dsaLogs.length === 0 ? (
            <p className="muted-text" style={{ margin: 0 }}>
              No DSA sessions logged yet. Click Log or Start Timer on any problem to record your
              first session.
            </p>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Problem</th>
                    <th>Type</th>
                    <th>Time</th>
                    <th>Status</th>
                    <th>Notes</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {dsaLogs.map((log) => (
                    <tr key={log.id} style={{ opacity: log.status === 'reverted' ? 0.6 : 1 }}>
                      <td className="tabular">{log.date}</td>
                      <td className="mono">{log.problemId?.toUpperCase() ?? '—'}</td>
                      <td>
                        <Badge tone={log.kind === 'dsa_resolve' ? 'accent' : 'neutral'}>
                          {log.kind === 'dsa_resolve' ? 'Re-solve' : 'New'}
                        </Badge>
                      </td>
                      <td className="tabular">{formatDurationCompact(log.durationMin)}</td>
                      <td>
                        <Badge tone={log.status === 'active' ? 'positive' : 'neutral'}>
                          {log.status}
                        </Badge>
                      </td>
                      <td>{log.notes ?? '—'}</td>
                      <td>
                        {log.status === 'active' && (
                          <Button
                            variant="secondary"
                            style={{ minHeight: 28, padding: '0 8px', fontSize: 12 }}
                            onClick={() => {
                              void undoWorkLog(
                                getYearMonth(log.date),
                                log.id,
                                `Undo ${log.problemId?.toUpperCase() ?? 'DSA log'}`
                              );
                              showToast({ message: 'Reverted WorkLog safely', tone: 'neutral' });
                            }}
                          >
                            <RotateCcw size={12} />
                            <span>Undo</span>
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* Problem Details Sheet */}
      <BottomSheet
        open={Boolean(detailProblemId)}
        onClose={() => setDetailProblemId(null)}
        title={
          detailProblem
            ? `LC ${detailProblem.leetcodeNumber} — ${detailProblem.title}`
            : detailProblemId ?? 'Problem Details'
        }
      >
        {detailProblem && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <a
              href={detailProblem.url}
              target="_blank"
              rel="noreferrer"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 13 }}
            >
              <span>Open on LeetCode</span>
              <ExternalLink size={13} />
            </a>

            <div className="grid-2" style={{ gap: 10 }}>
              <label className="field">
                <span className="field-label">Personal tag</span>
                <select
                  className="input"
                  value={tagDraft}
                  onChange={(e) => setTagDraft(e.target.value as DsaPersonalTag)}
                >
                  <option value="none">None</option>
                  <option value="revisit">Revisit</option>
                  <option value="hard">Hard</option>
                  <option value="star">Star</option>
                </select>
              </label>
              <label className="field">
                <span className="field-label">Next revision date (optional)</span>
                <input
                  className="input tabular"
                  type="date"
                  value={reviewDateDraft}
                  onChange={(e) => setReviewDateDraft(e.target.value)}
                />
              </label>
            </div>

            <label className="field">
              <span className="field-label">Approach notes</span>
              <textarea
                className="input"
                rows={3}
                value={notesDraft}
                onChange={(e) => setNotesDraft(e.target.value)}
                placeholder="Pattern, time/space complexity, key insight..."
              />
            </label>

            <label className="field">
              <span className="field-label">Mistakes / edge cases</span>
              <textarea
                className="input"
                rows={2}
                value={mistakesDraft}
                onChange={(e) => setMistakesDraft(e.target.value)}
                placeholder="Off-by-one, empty input, integer overflow..."
              />
            </label>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <Button variant="secondary" onClick={() => setDetailProblemId(null)}>
                Cancel
              </Button>
              <Button variant="primary" onClick={() => void saveDetails()}>
                Save Notes
              </Button>
            </div>

            <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
              <strong style={{ fontSize: 13 }}>Session history ({detailLogs.length})</strong>
              {detailLogs.length === 0 ? (
                <p className="muted-text" style={{ margin: '4px 0 0', fontSize: 12 }}>
                  No sessions recorded for this problem yet.
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 6 }}>
                  {detailLogs.map((l) => (
                    <div
                      key={l.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 8,
                        fontSize: 12,
                        padding: 6,
                        border: '1px solid var(--border)',
                        borderRadius: 'var(--radius-sm)'
                      }}
                    >
                      <div>
                        <span className="tabular">{l.date}</span> · {l.kind} ·{' '}
                        {formatDurationCompact(l.durationMin)} ·{' '}
                        <Badge tone={l.status === 'active' ? 'positive' : 'neutral'}>
                          {l.status}
                        </Badge>
                      </div>
                      {l.status === 'active' && (
                        <Button
                          variant="ghost"
                          style={{ minHeight: 24, padding: '0 6px', fontSize: 11 }}
                          onClick={() => void undoWorkLog(getYearMonth(l.date), l.id)}
                        >
                          Undo
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </BottomSheet>
    </>
  );
};
