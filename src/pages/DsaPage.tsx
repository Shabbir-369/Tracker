import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronDown, ChevronRight, Plus, Trash2, Edit2, RotateCcw } from 'lucide-react';
import { useStore } from '../data/store';
import { buildDayPlan, formatDayMonth, isSolvedStatus, isSunday } from '../domain/calculations';
import {
  buildHistoryList,
  buildRoadmapGroups,
  findUnifiedProblemById,
  getCanonicalProblems,
  getCustomProblems,
  getDueRevisions,
  getStriverCatalogueProblems,
  statusLabel,
  type HistoryEntry,
  type UnifiedProblem
} from '../domain/dsa';
import type { AttemptRecord, ProgressStatus } from '../domain/types';
import { ProblemSheet } from '../components/ProblemSheet';

type DsaView = 'up-next' | 'roadmap' | 'revise' | 'all' | 'striver' | 'history';

const VIEWS: { id: DsaView; label: string }[] = [
  { id: 'up-next', label: 'Up next' },
  { id: 'roadmap', label: 'Roadmap' },
  { id: 'revise', label: 'Revise' },
  { id: 'all', label: 'All problems' },
  { id: 'striver', label: 'Striver sheet' },
  { id: 'history', label: 'History' }
];

function badgeStyle(label: string): { bg: string; color: string } {
  if (label === 'Solved' || label === 'Solved with help' || label === 'Done') {
    return { bg: 'var(--ok-soft)', color: 'var(--ok)' };
  }
  if (label === 'Attempted' || label === 'Retry') {
    return { bg: 'var(--warn-soft)', color: 'var(--warn)' };
  }
  return { bg: 'var(--surface-muted)', color: 'var(--text-secondary)' };
}

const ProblemRow: React.FC<{
  problem: UnifiedProblem;
  badgeText: string;
  subtitle: string;
  onOpen: () => void;
}> = ({ problem, badgeText, subtitle, onOpen }) => {
  const sc = badgeStyle(badgeText);
  return (
    <button
      type="button"
      onClick={onOpen}
      className="tap-target w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer"
      style={{ background: 'transparent', color: 'var(--text)', border: 'none' }}
    >
      <div className="min-w-0 flex-1">
        <p className="t-15 font-medium leading-snug break-words" style={{ color: 'var(--text)' }}>
          {problem.displayTitle}
        </p>
        {subtitle && (
          <p className="t-13 leading-snug break-words" style={{ color: 'var(--text-secondary)' }}>
            {subtitle}
          </p>
        )}
      </div>
      <span
        className="t-13 px-2 py-0.5 rounded-[6px] shrink-0 font-medium"
        style={{ background: sc.bg, color: sc.color }}
      >
        {badgeText}
      </span>
    </button>
  );
};

export const DsaPage: React.FC = () => {
  const { today, data, addCustomDsaProblem, updateAttempt, removeAttempt, restoreAttempt } = useStore();
  const [searchParams, setSearchParams] = useSearchParams();

  const rawView = searchParams.get('view') as DsaView | null;
  const view: DsaView = rawView && VIEWS.some((v) => v.id === rawView) ? rawView : 'up-next';

  const openId = searchParams.get('open');
  const openAsResolve = searchParams.get('resolve') === '1';

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ProgressStatus>('all');
  const [monthFilter, setMonthFilter] = useState<string>('all');
  const [topicFilter, setTopicFilter] = useState<string>('all');
  const [allLimit, setAllLimit] = useState(40);
  const [striverLimit, setStriverLimit] = useState(40);
  const [striverTopic, setStriverTopic] = useState<string>('all');
  const [expandedMonths, setExpandedMonths] = useState<Set<string>>(new Set(['2027-01']));
  const [waitingOpen, setWaitingOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newTopic, setNewTopic] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [editingEntry, setEditingEntry] = useState<HistoryEntry | null>(null);
  const [editStatus, setEditStatus] = useState<ProgressStatus>('solved');
  const [editMinutes, setEditMinutes] = useState(30);
  const [editNote, setEditNote] = useState('');
  const [deletedUndo, setDeletedUndo] = useState<{ sourceId: string; attempt: AttemptRecord } | null>(null);

  const setView = (next: DsaView) => {
    const params = new URLSearchParams(searchParams);
    params.set('view', next);
    params.delete('open');
    params.delete('resolve');
    setSearchParams(params, { replace: true });
  };

  const openProblem = (id: string, isResolve = false) => {
    const params = new URLSearchParams(searchParams);
    params.set('view', view);
    params.set('open', id);
    if (isResolve) params.set('resolve', '1');
    else params.delete('resolve');
    setSearchParams(params, { replace: true });
  };

  const closeProblem = () => {
    const params = new URLSearchParams(searchParams);
    params.delete('open');
    params.delete('resolve');
    setSearchParams(params, { replace: true });
  };

  const canonical = useMemo(() => getCanonicalProblems(), []);
  const customProblems = useMemo(() => getCustomProblems(data.custom), [data.custom]);
  const allCombined = useMemo(() => [...canonical, ...customProblems], [canonical, customProblems]);
  const striverAll = useMemo(() => getStriverCatalogueProblems(), []);

  const openProbObj = useMemo(
    () => (openId ? findUnifiedProblemById(openId, data.custom) : null),
    [openId, data.custom]
  );

  // Up next: today's planned DSA problems + following unsolved problems (never-solved Attempted stays here as "Retry")
  const upNextList = useMemo(() => {
    const preview = buildDayPlan(today, data.profile, data.edits, data.progress, data.tasks);
    const todayIds = preview.items
      .filter((i) => i.area === 'dsa' && i.sourceId)
      .map((i) => i.sourceId!);
    const todaySet = new Set(todayIds);
    const todayProbs = todayIds
      .map((id) => canonical.find((p) => p.id === id))
      .filter((p): p is UnifiedProblem => Boolean(p));
    const following = canonical
      .filter((p) => !todaySet.has(p.id) && !isSolvedStatus(data.progress[p.id]?.status) && !data.edits[p.id]?.hidden)
      .slice(0, 12);
    return { todayProbs, following };
  }, [today, data.profile, data.edits, data.progress, data.tasks, canonical]);

  const roadmapGroups = useMemo(() => buildRoadmapGroups(data.progress, data.edits), [data.progress, data.edits]);
  const reviseQueue = useMemo(
    () => getDueRevisions(data.progress, data.custom, today),
    [data.progress, data.custom, today]
  );
  const dueTodayLimit = isSunday(today) ? 5 : 1;
  const reviseToday = reviseQueue.slice(0, dueTodayLimit);
  const reviseWaiting = reviseQueue.slice(dueTodayLimit);

  const historyEntries = useMemo(
    () => buildHistoryList(data.progress, data.custom),
    [data.progress, data.custom]
  );

  const uniqueTopics = useMemo(
    () => [...new Set(allCombined.map((p) => p.topic))].sort(),
    [allCombined]
  );
  const striverTopics = useMemo(
    () => [...new Set(striverAll.map((p) => p.topic))],
    [striverAll]
  );

  const filteredAll = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allCombined.filter((p) => {
      const rec = data.progress[p.id];
      const st: ProgressStatus = rec?.status ?? 'unseen';
      if (statusFilter !== 'all' && st !== statusFilter) return false;
      if (monthFilter !== 'all' && p.month !== monthFilter) return false;
      if (topicFilter !== 'all' && p.topic !== topicFilter) return false;
      if (
        q &&
        !p.displayTitle.toLowerCase().includes(q) &&
        !p.topic.toLowerCase().includes(q) &&
        !(p.number !== null && String(p.number).includes(q))
      ) {
        return false;
      }
      return true;
    });
  }, [allCombined, data.progress, query, statusFilter, monthFilter, topicFilter]);

  const filteredStriver = useMemo(() => {
    const q = query.trim().toLowerCase();
    return striverAll.filter((p) => {
      if (striverTopic !== 'all' && p.topic !== striverTopic) return false;
      if (q && !p.displayTitle.toLowerCase().includes(q) && !p.topic.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [striverAll, striverTopic, query]);

  const solvedTotal = useMemo(
    () => canonical.filter((p) => isSolvedStatus(data.progress[p.id]?.status)).length,
    [canonical, data.progress]
  );

  const toggleMonth = (m: string) => {
    setExpandedMonths((prev) => {
      const next = new Set(prev);
      if (next.has(m)) next.delete(m);
      else next.add(m);
      return next;
    });
  };

  const labelForUpNext = (id: string): string => {
    const rec = data.progress[id];
    if (rec?.status === 'attempted' && !rec.firstSolvedDate) return 'Retry';
    return statusLabel(rec?.status);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-baseline justify-between gap-2">
        <h1 className="t-24 font-semibold" style={{ color: 'var(--text)' }}>
          DSA
        </h1>
        <span className="t-13" style={{ color: 'var(--text-secondary)' }}>
          {solvedTotal} / {canonical.length} solved
        </span>
      </div>

      {/* Two rows of three — every view visible, nothing cut off */}
      <div className="grid grid-cols-3 gap-1.5" role="tablist" aria-label="DSA views">
        {VIEWS.map((v) => {
          const active = view === v.id;
          return (
            <button
              key={v.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setView(v.id)}
              className="tap-target px-2 rounded-[10px] t-13 font-medium cursor-pointer text-center"
              style={{
                background: active ? 'var(--accent-soft)' : 'var(--surface)',
                color: active ? 'var(--accent)' : 'var(--text-secondary)',
                border: `1px solid ${active ? 'var(--accent)' : 'var(--border)'}`
              }}
            >
              {v.label}
            </button>
          );
        })}
      </div>

      {/* 1. Up next */}
      {view === 'up-next' && (
        <div className="flex flex-col gap-4">
          <section className="flex flex-col gap-2">
            <h2 className="t-15 font-semibold" style={{ color: 'var(--text)' }}>
              Today
            </h2>
            {upNextList.todayProbs.length === 0 ? (
              <p className="surface-card p-4 t-15" style={{ color: 'var(--text-secondary)' }}>
                No new problems left today.
              </p>
            ) : (
              <div className="surface-card divide-y" style={{ borderColor: 'var(--border)' }}>
                {upNextList.todayProbs.map((p) => {
                  const rec = data.progress[p.id];
                  const sub = [p.topic, rec?.lastDate ? formatDayMonth(rec.lastDate) : ''].filter(Boolean).join(' · ');
                  return (
                    <ProblemRow
                      key={p.id}
                      problem={p}
                      badgeText={labelForUpNext(p.id)}
                      subtitle={sub}
                      onOpen={() => openProblem(p.id)}
                    />
                  );
                })}
              </div>
            )}
          </section>

          <section className="flex flex-col gap-2">
            <h2 className="t-15 font-semibold" style={{ color: 'var(--text)' }}>
              Following
            </h2>
            <div className="surface-card divide-y" style={{ borderColor: 'var(--border)' }}>
              {upNextList.following.map((p) => {
                const rec = data.progress[p.id];
                const sub = [p.topic, rec?.lastDate ? formatDayMonth(rec.lastDate) : ''].filter(Boolean).join(' · ');
                return (
                  <ProblemRow
                    key={p.id}
                    problem={p}
                    badgeText={labelForUpNext(p.id)}
                    subtitle={sub}
                    onOpen={() => openProblem(p.id)}
                  />
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* 2. Roadmap — single topic on day heading, no repeated count or topic */}
      {view === 'roadmap' && (
        <div className="flex flex-col gap-2">
          {roadmapGroups.map((m) => {
            const isOpen = expandedMonths.has(m.month);
            const pct = m.total > 0 ? Math.round((m.solved / m.total) * 100) : 0;
            return (
              <section key={m.month} className="surface-card overflow-hidden">
                <button
                  type="button"
                  onClick={() => toggleMonth(m.month)}
                  className="tap-target w-full px-4 py-3 flex items-center justify-between gap-2 text-left cursor-pointer"
                  style={{ background: 'transparent', color: 'var(--text)', border: 'none' }}
                >
                  <div className="min-w-0 flex-1 flex flex-col gap-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="t-15 font-semibold">{m.label}</span>
                      <span className="t-13" style={{ color: 'var(--text-secondary)' }}>
                        {m.solved} / {m.total}
                        {m.total !== m.originalTotal ? ` (original: ${m.originalTotal})` : ''}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full overflow-hidden" style={{ background: 'var(--surface-muted)' }}>
                      <div className="h-full rounded-full" style={{ width: `${pct}%`, background: 'var(--accent)' }} />
                    </div>
                  </div>
                  {isOpen ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
                </button>
                {isOpen && (
                  <div className="border-t divide-y" style={{ borderColor: 'var(--border)' }}>
                    {m.buckets.map((b) => {
                      const singleTopic = b.topics.length === 1 ? b.topics[0]!.topic : null;
                      return (
                        <div key={b.key} className="px-4 py-2 flex flex-col gap-1" style={{ borderColor: 'var(--border)' }}>
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="t-13 font-semibold" style={{ color: 'var(--text)' }}>
                              {b.label}
                              {singleTopic ? ` · ${singleTopic}` : ''}
                            </span>
                            <span className="t-13 shrink-0" style={{ color: 'var(--text-secondary)' }}>
                              {b.solved} / {b.total}
                            </span>
                          </div>
                          <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
                            {b.topics.flatMap((tp) => tp.problems).map((p) => {
                              const rec = data.progress[p.id];
                              const sub = [
                                !singleTopic ? p.topic : '',
                                rec?.lastDate ? formatDayMonth(rec.lastDate) : ''
                              ]
                                .filter(Boolean)
                                .join(' · ');
                              return (
                                <ProblemRow
                                  key={p.id}
                                  problem={p}
                                  badgeText={statusLabel(rec?.status)}
                                  subtitle={sub}
                                  onOpen={() => openProblem(p.id)}
                                />
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* 3. Revise — today's due (1, or 5 Sunday), failed first; rest under collapsed Waiting (n) */}
      {view === 'revise' && (
        <div className="flex flex-col gap-3">
          <p className="t-13" style={{ color: 'var(--text-secondary)' }}>
            Due after 3, 7, and 21 days — failed re-solves first. Hints stay hidden until you ask.
          </p>
          {reviseToday.length === 0 ? (
            <div className="surface-card p-6 text-center t-15" style={{ color: 'var(--text-secondary)' }}>
              Nothing due for revision today.
            </div>
          ) : (
            <div className="surface-card divide-y" style={{ borderColor: 'var(--border)' }}>
              {reviseToday.map((item) => (
                <ProblemRow
                  key={item.problem.id}
                  problem={item.problem}
                  badgeText={item.reason === 'failure' ? 'Retry' : statusLabel(data.progress[item.problem.id]?.status)}
                  subtitle={`Due ${formatDayMonth(item.dueDate)} · ${item.reason === 'failure' ? 'Failed re-solve' : `${item.reason} review`}`}
                  onOpen={() => openProblem(item.problem.id, true)}
                />
              ))}
            </div>
          )}

          {reviseWaiting.length > 0 && (
            <div className="surface-card overflow-hidden">
              <button
                type="button"
                onClick={() => setWaitingOpen((v) => !v)}
                className="tap-target w-full px-4 py-2 flex items-center justify-between t-15 font-medium cursor-pointer"
                style={{ background: 'transparent', color: 'var(--text)', border: 'none' }}
              >
                <span>Waiting ({reviseWaiting.length})</span>
                {waitingOpen ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
              </button>
              {waitingOpen && (
                <div className="border-t divide-y" style={{ borderColor: 'var(--border)' }}>
                  {reviseWaiting.map((item) => (
                    <ProblemRow
                      key={item.problem.id}
                      problem={item.problem}
                      badgeText={statusLabel(data.progress[item.problem.id]?.status)}
                      subtitle={`Due ${formatDayMonth(item.dueDate)} · ${item.reason === 'failure' ? 'Failed re-solve' : `${item.reason} review`}`}
                      onOpen={() => openProblem(item.problem.id, true)}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 4. All problems */}
      {view === 'all' && (
        <div className="flex flex-col gap-3">
          <div className="flex gap-2">
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setAllLimit(40);
              }}
              placeholder="Search number, title, or topic"
              className="tap-target flex-1 min-w-0 px-3 rounded-[10px]"
              style={{ background: 'var(--surface)', color: 'var(--text)', border: '1px solid var(--border)' }}
            />
            <button
              type="button"
              onClick={() => setAddOpen(true)}
              className="tap-target px-3 rounded-[10px] inline-flex items-center gap-1 t-13 font-medium shrink-0 cursor-pointer"
              style={{ background: 'var(--accent)', color: 'var(--accent-text)', border: 'none' }}
            >
              <Plus size={16} /> Add
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | ProgressStatus)}
              className="tap-target px-2 rounded-[10px] t-13"
              style={{ background: 'var(--surface)', color: 'var(--text)', border: '1px solid var(--border)' }}
            >
              <option value="all">All status</option>
              <option value="unseen">Not started</option>
              <option value="attempted">Attempted</option>
              <option value="solved_help">With help</option>
              <option value="solved">Solved</option>
            </select>
            <select
              aria-label="Filter by month"
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              className="tap-target px-2 rounded-[10px] t-13"
              style={{ background: 'var(--surface)', color: 'var(--text)', border: '1px solid var(--border)' }}
            >
              <option value="all">All months</option>
              <option value="2027-01">Jan</option>
              <option value="2027-02">Feb</option>
              <option value="2027-03">Mar</option>
              <option value="2027-04">Apr</option>
              <option value="2027-05">May</option>
              <option value="2027-06">Jun</option>
              <option value="2027-07">Jul</option>
            </select>
            <select
              aria-label="Filter by topic"
              value={topicFilter}
              onChange={(e) => setTopicFilter(e.target.value)}
              className="tap-target px-2 rounded-[10px] t-13"
              style={{ background: 'var(--surface)', color: 'var(--text)', border: '1px solid var(--border)' }}
            >
              <option value="all">All topics</option>
              {uniqueTopics.map((tp) => (
                <option key={tp} value={tp}>
                  {tp}
                </option>
              ))}
            </select>
          </div>

          <p className="t-13" style={{ color: 'var(--text-secondary)' }}>
            Showing {Math.min(allLimit, filteredAll.length)} of {filteredAll.length}
          </p>

          <div className="surface-card divide-y" style={{ borderColor: 'var(--border)' }}>
            {filteredAll.slice(0, allLimit).map((p) => {
              const rec = data.progress[p.id];
              const sub = [p.topic, rec?.lastDate ? formatDayMonth(rec.lastDate) : ''].filter(Boolean).join(' · ');
              return (
                <ProblemRow
                  key={p.id}
                  problem={p}
                  badgeText={statusLabel(rec?.status)}
                  subtitle={sub}
                  onOpen={() => openProblem(p.id)}
                />
              );
            })}
          </div>

          {allLimit < filteredAll.length && (
            <button
              type="button"
              onClick={() => setAllLimit((n) => n + 60)}
              className="tap-target w-full rounded-[10px] t-13 font-medium cursor-pointer"
              style={{ background: 'var(--surface)', color: 'var(--accent)', border: '1px solid var(--border)' }}
            >
              Load more ({filteredAll.length - allLimit} left)
            </button>
          )}
        </div>
      )}

      {/* 5. Striver sheet */}
      {view === 'striver' && (
        <div className="flex flex-col gap-3">
          <p className="t-13" style={{ color: 'var(--text-secondary)' }}>
            {striverAll.length} entries. Matching problems share your roadmap progress.
          </p>
          <div className="flex gap-2">
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setStriverLimit(40);
              }}
              placeholder="Search sheet"
              className="tap-target flex-1 min-w-0 px-3 rounded-[10px]"
              style={{ background: 'var(--surface)', color: 'var(--text)', border: '1px solid var(--border)' }}
            />
            <select
              aria-label="Filter sheet by section"
              value={striverTopic}
              onChange={(e) => {
                setStriverTopic(e.target.value);
                setStriverLimit(40);
              }}
              className="tap-target px-2 rounded-[10px] t-13 max-w-[140px]"
              style={{ background: 'var(--surface)', color: 'var(--text)', border: '1px solid var(--border)' }}
            >
              <option value="all">All steps</option>
              {striverTopics.map((tp) => (
                <option key={tp} value={tp}>
                  {tp}
                </option>
              ))}
            </select>
          </div>
          <div className="surface-card divide-y" style={{ borderColor: 'var(--border)' }}>
            {filteredStriver.slice(0, striverLimit).map((p, idx) => {
              const rec = data.progress[p.id];
              const sub = [p.topic, p.difficulty ?? '', rec?.lastDate ? formatDayMonth(rec.lastDate) : '']
                .filter(Boolean)
                .join(' · ');
              return (
                <ProblemRow
                  key={`${p.id}-${idx}`}
                  problem={p}
                  badgeText={statusLabel(rec?.status)}
                  subtitle={sub}
                  onOpen={() => openProblem(p.id)}
                />
              );
            })}
          </div>
          {striverLimit < filteredStriver.length && (
            <button
              type="button"
              onClick={() => setStriverLimit((n) => n + 60)}
              className="tap-target w-full rounded-[10px] t-13 font-medium cursor-pointer"
              style={{ background: 'var(--surface)', color: 'var(--accent)', border: '1px solid var(--border)' }}
            >
              Load more ({filteredStriver.length - striverLimit} left)
            </button>
          )}
        </div>
      )}

      {/* 6. History */}
      {view === 'history' && (
        <div className="flex flex-col gap-2">
          {deletedUndo && (
            <div
              className="px-3 py-2 rounded-[10px] flex items-center justify-between gap-2"
              style={{ background: 'var(--surface-muted)', color: 'var(--text)' }}
              role="status"
            >
              <span className="t-13">Attempt removed.</span>
              <button
                type="button"
                onClick={() => {
                  const u = deletedUndo;
                  setDeletedUndo(null);
                  void restoreAttempt(u.sourceId, u.attempt);
                }}
                className="tap-target px-3 rounded-[10px] inline-flex items-center gap-1 t-13 font-medium cursor-pointer"
                style={{ background: 'var(--surface)', color: 'var(--accent)', border: '1px solid var(--border)' }}
              >
                <RotateCcw size={14} /> Undo
              </button>
            </div>
          )}

          {historyEntries.length === 0 ? (
            <div className="surface-card p-6 text-center t-15" style={{ color: 'var(--text-secondary)' }}>
              No attempts logged yet.
            </div>
          ) : (
            <div className="surface-card divide-y" style={{ borderColor: 'var(--border)' }}>
              {historyEntries.map((h) => {
                const label = statusLabel(h.status);
                const sc = badgeStyle(label);
                return (
                  <div
                    key={`${h.sourceId}-${h.attemptId}`}
                    className="px-3 py-2.5 flex items-start justify-between gap-2"
                    style={{ borderColor: 'var(--border)' }}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="t-15 font-medium break-words" style={{ color: 'var(--text)' }}>
                        {h.problemTitle}
                      </p>
                      <p className="t-13" style={{ color: 'var(--text-secondary)' }}>
                        {h.date ? formatDayMonth(h.date) : 'No date'} · {h.minutes}m{h.isResolve ? ' · Re-solve' : ''}
                      </p>
                      {h.note && (
                        <p className="t-13 mt-0.5 break-words" style={{ color: 'var(--text-secondary)' }}>
                          {h.note}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <span
                        className="t-13 px-2 py-0.5 rounded-[6px] font-medium"
                        style={{ background: sc.bg, color: sc.color }}
                      >
                        {label}
                      </span>
                      <button
                        type="button"
                        aria-label={`Edit attempt for ${h.problemTitle}`}
                        onClick={() => {
                          setEditingEntry(h);
                          setEditStatus(h.status);
                          setEditMinutes(h.minutes);
                          setEditNote(h.note ?? '');
                        }}
                        className="tap-target inline-flex items-center justify-center rounded-[10px] cursor-pointer"
                        style={{ background: 'transparent', color: 'var(--text-secondary)', border: 'none' }}
                      >
                        <Edit2 size={15} />
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove attempt for ${h.problemTitle}`}
                        onClick={() => {
                          void removeAttempt(h.sourceId, h.attemptId).then((removed) => {
                            if (removed) setDeletedUndo({ sourceId: h.sourceId, attempt: removed });
                          });
                        }}
                        className="tap-target inline-flex items-center justify-center rounded-[10px] cursor-pointer"
                        style={{ background: 'transparent', color: 'var(--danger)', border: 'none' }}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      <ProblemSheet problem={openProbObj} isResolve={openAsResolve} onClose={closeProblem} />

      {/* Add custom problem dialog */}
      {addOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(15,20,30,0.45)' }}
          onClick={() => setAddOpen(false)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newTitle.trim()) return;
              void addCustomDsaProblem({ title: newTitle, topic: newTopic, url: newUrl }).then(() => {
                setNewTitle('');
                setNewTopic('');
                setNewUrl('');
                setAddOpen(false);
              });
            }}
            onClick={(e) => e.stopPropagation()}
            className="surface-card w-full max-w-sm p-4 flex flex-col gap-3"
          >
            <h2 className="t-18 font-semibold" style={{ color: 'var(--text)' }}>
              Add problem
            </h2>
            <input
              type="text"
              required
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Title (e.g. LC 999: Custom Drill)"
              className="tap-target px-3 rounded-[10px]"
              style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
            />
            <input
              type="text"
              value={newTopic}
              onChange={(e) => setNewTopic(e.target.value)}
              placeholder="Topic"
              className="tap-target px-3 rounded-[10px]"
              style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
            />
            <input
              type="url"
              value={newUrl}
              onChange={(e) => setNewUrl(e.target.value)}
              placeholder="LeetCode link (optional)"
              className="tap-target px-3 rounded-[10px]"
              style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="tap-target px-4 rounded-[10px] cursor-pointer"
                style={{ background: 'var(--surface-muted)', color: 'var(--text)', border: 'none' }}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="tap-target px-4 rounded-[10px] font-medium cursor-pointer"
                style={{ background: 'var(--accent)', color: 'var(--accent-text)', border: 'none' }}
              >
                Save
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit attempt dialog */}
      {editingEntry && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(15,20,30,0.45)' }}
          onClick={() => setEditingEntry(null)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void updateAttempt(editingEntry.sourceId, editingEntry.attemptId, {
                status: editStatus,
                minutes: Math.max(0, Number(editMinutes) || 0),
                note: editNote.trim()
              }).then(() => setEditingEntry(null));
            }}
            onClick={(e) => e.stopPropagation()}
            className="surface-card w-full max-w-sm p-4 flex flex-col gap-3"
          >
            <h2 className="t-18 font-semibold" style={{ color: 'var(--text)' }}>
              Edit attempt
            </h2>
            <p className="t-13" style={{ color: 'var(--text-secondary)' }}>
              {editingEntry.problemTitle}
            </p>
            <select
              value={editStatus}
              onChange={(e) => setEditStatus(e.target.value as ProgressStatus)}
              className="tap-target px-3 rounded-[10px]"
              style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
            >
              <option value="attempted">Attempted</option>
              <option value="solved_help">Solved with help</option>
              <option value="solved">Solved</option>
            </select>
            <input
              type="number"
              min={0}
              max={480}
              value={editMinutes}
              onChange={(e) => setEditMinutes(Number(e.target.value))}
              className="tap-target px-3 rounded-[10px]"
              style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
            />
            <input
              type="text"
              value={editNote}
              onChange={(e) => setEditNote(e.target.value)}
              placeholder="Note"
              className="tap-target px-3 rounded-[10px]"
              style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingEntry(null)}
                className="tap-target px-4 rounded-[10px] cursor-pointer"
                style={{ background: 'var(--surface-muted)', color: 'var(--text)', border: 'none' }}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="tap-target px-4 rounded-[10px] font-medium cursor-pointer"
                style={{ background: 'var(--accent)', color: 'var(--accent-text)', border: 'none' }}
              >
                Save
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
