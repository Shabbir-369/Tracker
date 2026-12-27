import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Play,
  Plus,
  Edit2,
  Trash2,
  RotateCcw,
  RefreshCw,
  MoreVertical,
} from 'lucide-react';
import { useTracker } from '../data/repository';
import { computeProblemStatusOverview } from '../engine/dsa';
import { toISTDateKey } from '../engine/dates';
import type { LogSheetPrefill } from '../components/LogSheet';
import { Button } from '../ui/Button';
import { Input, Select, Textarea } from '../ui/Input';
import { Sheet } from '../ui/Sheet';
import { EmptyState } from '../ui/EmptyState';
import { useToast } from '../ui/Toast';
import type { SessionRecord } from '../types/tracker';

interface DsaPageProps {
  onOpenLogSheet: (prefill?: LogSheetPrefill) => void;
}

export function DsaPage({ onOpenLogSheet }: DsaPageProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = searchParams.get('tab') === 'history' ? 'history' : 'problems';

  const {
    db,
    startTimer,
    syncOfficialA2Z,
    applyCurriculumJson,
    saveCurriculumNode,
    deleteCurriculumNode,
    editSessionWithHistory,
    softDeleteSession,
    restoreSession,
  } = useTracker();
  const { showToast } = useToast();

  // Problems state
  const [probSearch, setProbSearch] = useState('');
  const [expandedTopics, setExpandedTopics] = useState<Set<string>>(new Set());
  const [expandedSubs, setExpandedSubs] = useState<Set<string>>(new Set());
  const [syncingA2Z, setSyncingA2Z] = useState(false);
  const [openProblemMenuId, setOpenProblemMenuId] = useState<string | null>(null);

  // Curriculum node editor sheet
  const [nodeModal, setNodeModal] = useState<{
    open: boolean;
    kind: 'topic' | 'subtopic' | 'problem';
    tid?: string;
    sid?: string;
    pid?: string;
  }>({ open: false, kind: 'topic' });
  const [nodeName, setNodeName] = useState('');
  const [nodeDiff, setNodeDiff] = useState('Medium');
  const [nodeLink, setNodeLink] = useState('');
  const [nodeTags, setNodeTags] = useState('');
  const [nodeNotes, setNodeNotes] = useState('');

  // History state
  const [histSearch, setHistSearch] = useState('');
  const [histTopic, setHistTopic] = useState('');
  const [histStatus, setHistStatus] = useState('');
  const [histFrom, setHistFrom] = useState('');
  const [histTo, setHistTo] = useState('');
  const [groupMode, setGroupMode] = useState<'day' | 'week'>('day');
  const [showTrash, setShowTrash] = useState(false);

  // Edit session sheet
  const [editSess, setEditSess] = useState<{ id: string; record: SessionRecord } | null>(
    null
  );
  const [editStatus, setEditStatus] = useState('');
  const [editMinutes, setEditMinutes] = useState('25');
  const [editNotes, setEditNotes] = useState('');

  const topics = useMemo(
    () =>
      Object.entries(db.curriculum || {})
        .map(([id, t]) => ({ id, ...t }))
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    [db.curriculum]
  );

  const activeSessions = useMemo(
    () =>
      Object.entries(db.sessions || {})
        .map(([id, s]) => ({ id, ...s }))
        .filter((s) => s && !s.deletedAt && s.startedAt)
        .sort((a, b) => Number(b.startedAt) - Number(a.startedAt)),
    [db.sessions]
  );

  const trashedSessions = useMemo(
    () =>
      Object.entries(db.sessions || {})
        .map(([id, s]) => ({ id, ...s }))
        .filter((s) => s && s.deletedAt)
        .sort((a, b) => Number(b.deletedAt) - Number(a.deletedAt)),
    [db.sessions]
  );

  const filteredSessions = useMemo(() => {
    const q = histSearch.trim().toLowerCase();
    return activeSessions.filter((s) => {
      if (histTopic && s.topicId !== histTopic) return false;
      if (histStatus && s.status !== histStatus) return false;
      const d = toISTDateKey(Number(s.startedAt));
      if (histFrom && d < histFrom) return false;
      if (histTo && d > histTo) return false;
      if (q) {
        const hay = `${s.problemName || s.label || ''} ${s.notes || ''} ${s.topicName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [activeSessions, histSearch, histTopic, histStatus, histFrom, histTo]);

  const groupedSessions = useMemo(() => {
    const map = new Map<string, typeof filteredSessions>();
    for (const s of filteredSessions) {
      const d = toISTDateKey(Number(s.startedAt));
      const key =
        groupMode === 'day'
          ? d
          : (() => {
              const dt = new Date(`${d}T00:00:00Z`);
              const delta = (dt.getUTCDay() + 6) % 7;
              dt.setUTCDate(dt.getUTCDate() - delta);
              return dt.toISOString().slice(0, 10);
            })();
      const list = map.get(key) ?? [];
      list.push(s);
      map.set(key, list);
    }
    return [...map.entries()];
  }, [filteredSessions, groupMode]);

  const openNodeEditor = (
    kind: 'topic' | 'subtopic' | 'problem',
    ids: { tid?: string; sid?: string; pid?: string } = {}
  ) => {
    if (kind === 'topic' && ids.tid) {
      setNodeName(db.curriculum[ids.tid]?.name || '');
    } else if (kind === 'subtopic' && ids.tid && ids.sid) {
      setNodeName(db.curriculum[ids.tid]?.subtopics?.[ids.sid]?.name || '');
    } else if (kind === 'problem' && ids.tid && ids.sid && ids.pid) {
      const p = db.curriculum[ids.tid]?.subtopics?.[ids.sid]?.problems?.[ids.pid];
      setNodeName(p?.name || '');
      setNodeDiff(p?.difficulty || 'Medium');
      setNodeLink(p?.link || '');
      setNodeTags((p?.tags || []).join(', '));
      setNodeNotes(p?.notes || '');
    } else {
      setNodeName('');
      setNodeDiff('Medium');
      setNodeLink('');
      setNodeTags('');
      setNodeNotes('');
    }
    setNodeModal({ open: true, kind, ...ids });
  };

  const handleSaveNode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nodeName.trim()) return;
    await saveCurriculumNode(
      nodeModal.kind,
      { tid: nodeModal.tid, sid: nodeModal.sid, pid: nodeModal.pid },
      {
        name: nodeName.trim(),
        difficulty: nodeDiff,
        link: nodeLink.trim(),
        tags: nodeTags
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean),
        notes: nodeNotes.trim(),
      }
    );
    setNodeModal({ open: false, kind: 'topic' });
    showToast('Curriculum saved', { tone: 'success' });
  };

  const handleDeleteNode = async (
    kind: 'topic' | 'subtopic' | 'problem',
    ids: { tid: string; sid?: string; pid?: string },
    label: string
  ) => {
    const snapshot = db.curriculum;
    await deleteCurriculumNode(kind, ids);
    showToast(`Deleted "${label}"`, {
      onUndo: () => applyCurriculumJson(snapshot),
    });
  };

  const handleSyncA2Z = async () => {
    setSyncingA2Z(true);
    try {
      const res = await syncOfficialA2Z();
      showToast(`Synced ${res.totalProblems} A2Z problems`, { tone: 'success' });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'A2Z sync failed', {
        tone: 'error',
      });
    } finally {
      setSyncingA2Z(false);
    }
  };

  const handleSaveEditSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editSess) return;
    await editSessionWithHistory(editSess.id, {
      status: editSess.record.type === 'problem' ? editStatus : null,
      durationSeconds: Math.max(60, (Number(editMinutes) || 1) * 60),
      notes: editNotes.trim(),
    });
    setEditSess(null);
    showToast('Session updated (previous version saved to history)', {
      tone: 'success',
    });
  };

  const statusOverview = useMemo(
    () =>
      computeProblemStatusOverview(
        db.curriculum,
        db.sessions,
        db.settings.statusSemantics,
        db.settings.statuses
      ),
    [db.curriculum, db.sessions, db.settings.statusSemantics, db.settings.statuses]
  );

  const q = probSearch.trim().toLowerCase();

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[var(--border)]">
        <div>
          <h1 className="text-[24px] font-semibold tracking-tight">DSA</h1>
          <p className="text-[13px] text-[var(--text-muted)] tabular">
            {statusOverview.solvedCount} solved
            {statusOverview.revisitCount > 0 && ` · ${statusOverview.revisitCount} to revisit`} ·{' '}
            Curriculum problems and session history.
          </p>
        </div>
        <Button variant="primary" onClick={() => onOpenLogSheet({ kind: 'dsa' })}>
          <Plus className="w-4 h-4" /> Log
        </Button>
      </header>

      {/* Sub-navigation: Problems | History */}
      <div className="flex items-center justify-between gap-3 border-b border-[var(--border)] pb-2">
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant={tab === 'problems' ? 'primary' : 'ghost'}
            onClick={() => setSearchParams({})}
          >
            Problems
          </Button>
          <Button
            size="sm"
            variant={tab === 'history' ? 'primary' : 'ghost'}
            onClick={() => setSearchParams({ tab: 'history' })}
          >
            History ({activeSessions.length})
          </Button>
        </div>
        {tab === 'problems' && (
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              onClick={() => void handleSyncA2Z()}
              disabled={syncingA2Z}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingA2Z ? 'animate-spin' : ''}`} />
              <span>{syncingA2Z ? 'Syncing…' : 'Sync A2Z'}</span>
            </Button>
            <Button size="sm" onClick={() => openNodeEditor('topic')}>
              <Plus className="w-3.5 h-3.5" /> Topic
            </Button>
          </div>
        )}
      </div>

      {/* PROBLEMS TAB */}
      {tab === 'problems' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex-1 min-w-[200px]">
              <Input
                type="search"
                placeholder="Filter topics or problems..."
                value={probSearch}
                onChange={(e) => setProbSearch(e.target.value)}
              />
            </div>
            <Button
              size="sm"
              onClick={() => {
                setExpandedTopics(new Set(topics.map((t) => t.id)));
                const subs = new Set<string>();
                for (const t of topics) {
                  for (const sid of Object.keys(t.subtopics || {})) {
                    subs.add(`${t.id}:${sid}`);
                  }
                }
                setExpandedSubs(subs);
              }}
            >
              Expand all
            </Button>
            <Button
              size="sm"
              onClick={() => {
                setExpandedTopics(new Set());
                setExpandedSubs(new Set());
              }}
            >
              Collapse
            </Button>
          </div>

          {topics.length === 0 ? (
            <EmptyState
              title="No DSA problems yet"
              description="Sync the official Striver A2Z catalog or import your plan-seed.json in Settings."
              action={
                <Button variant="primary" onClick={() => void handleSyncA2Z()}>
                  Sync official A2Z
                </Button>
              }
            />
          ) : (
            <div className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius)] divide-y divide-[var(--border)]">
              {topics.map((t) => {
                const subs = Object.entries(t.subtopics || {})
                  .map(([id, s]) => ({ id, ...s }))
                  .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

                const topicMatch = t.name.toLowerCase().includes(q);
                const visibleSubs = subs.filter((s) => {
                  if (!q || topicMatch || s.name.toLowerCase().includes(q)) return true;
                  return Object.values(s.problems || {}).some(
                    (p) =>
                      p.name.toLowerCase().includes(q) ||
                      (p.tags || []).some((tag) => tag.toLowerCase().includes(q))
                  );
                });

                if (q && !topicMatch && visibleSubs.length === 0) return null;

                const isOpen = !!q || expandedTopics.has(t.id);
                let totalProbs = 0;
                let solvedProbs = 0;
                for (const s of subs) {
                  for (const [pid] of Object.entries(s.problems || {})) {
                    totalProbs++;
                    if (statusOverview.byProblemId.get(pid)?.isSolved) solvedProbs++;
                  }
                }

                return (
                  <div key={t.id}>
                    <div className="px-4 py-3 flex items-center justify-between gap-2 hover:bg-[var(--surface-subtle)]">
                      <button
                        type="button"
                        onClick={() => {
                          const next = new Set(expandedTopics);
                          if (next.has(t.id)) next.delete(t.id);
                          else next.add(t.id);
                          setExpandedTopics(next);
                        }}
                        className="flex items-center gap-2 text-left flex-1 min-w-0"
                      >
                        {isOpen ? (
                          <ChevronDown className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                        ) : (
                          <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                        )}
                        <span className="text-[15px] font-medium truncate">{t.name}</span>
                        <span className="text-[13px] text-[var(--text-muted)] tabular">
                          {solvedProbs}/{totalProbs}
                        </span>
                      </button>
                      <div className="flex items-center gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => openNodeEditor('subtopic', { tid: t.id })}
                          title="Add sub-topic"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => openNodeEditor('topic', { tid: t.id })}
                          title="Edit topic"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            void handleDeleteNode('topic', { tid: t.id }, t.name)
                          }
                          title="Delete topic"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </div>

                    {isOpen && (
                      <div className="bg-[var(--bg)] border-t border-[var(--border)] divide-y divide-[var(--border)]">
                        {visibleSubs.map((s) => {
                          const probs = Object.entries(s.problems || {})
                            .map(([id, p]) => ({ id, ...p }))
                            .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
                          const subMatch = s.name.toLowerCase().includes(q);
                          const visibleProbs = probs.filter(
                            (p) =>
                              !q ||
                              topicMatch ||
                              subMatch ||
                              p.name.toLowerCase().includes(q) ||
                              (p.tags || []).some((tag) =>
                                tag.toLowerCase().includes(q)
                              )
                          );
                          const subKey = `${t.id}:${s.id}`;
                          const subOpen = !!q || expandedSubs.has(subKey);

                          return (
                            <div key={s.id}>
                              <div className="pl-8 pr-4 py-2 flex items-center justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const next = new Set(expandedSubs);
                                    if (next.has(subKey)) next.delete(subKey);
                                    else next.add(subKey);
                                    setExpandedSubs(next);
                                  }}
                                  className="flex items-center gap-2 text-left flex-1 min-w-0"
                                >
                                  {subOpen ? (
                                    <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                                  ) : (
                                    <ChevronRight className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                                  )}
                                  <span className="text-[13px] font-medium truncate">
                                    {s.name}
                                  </span>
                                  <span className="text-[13px] text-[var(--text-muted)] tabular">
                                    ({probs.length})
                                  </span>
                                </button>
                                <div className="flex items-center gap-1">
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={() =>
                                      openNodeEditor('problem', {
                                        tid: t.id,
                                        sid: s.id,
                                      })
                                    }
                                    title="Add problem"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={() =>
                                      void handleDeleteNode(
                                        'subtopic',
                                        { tid: t.id, sid: s.id },
                                        s.name
                                      )
                                    }
                                    title="Delete sub-topic"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </Button>
                                </div>
                              </div>

                              {subOpen && (
                                <div className="bg-[var(--surface)] border-t border-[var(--border)] divide-y divide-[var(--border)]">
                                  {visibleProbs.map((p) => {
                                    const entry = statusOverview.byProblemId.get(p.id);
                                    const st =
                                      entry?.effectiveStatus ||
                                      p.latestStatus ||
                                      db.settings.statuses[0] ||
                                      'Not Touched';
                                    const sem = db.settings.statusSemantics[st];
                                    const statusColor =
                                      entry?.isSolved || sem === 'solved' || sem === 'solved_hint'
                                        ? 'text-[var(--status-green)]'
                                        : sem === 'attempted' || sem === 'revisit'
                                          ? 'text-[var(--status-red)]'
                                          : 'text-[var(--text-muted)]';

                                    const startProblemTimer = () =>
                                      void startTimer({
                                        type: 'problem',
                                        topicId: t.id,
                                        subtopicId: s.id,
                                        problemId: p.id,
                                        topicName: t.name,
                                        subtopicName: s.name,
                                        problemName: p.name,
                                        link: p.link,
                                        estimateMinutes: 25,
                                      }).catch((err) =>
                                        showToast(
                                          err instanceof Error
                                            ? err.message
                                            : 'Timer already running',
                                          { tone: 'error' }
                                        )
                                      );

                                    const logThisProblem = () =>
                                      onOpenLogSheet({
                                        kind: 'dsa',
                                        problemId: p.id,
                                        problemName: p.name,
                                        topicId: t.id,
                                        subtopicId: s.id,
                                        url: p.link,
                                      });

                                    const editThisProblem = () =>
                                      openNodeEditor('problem', {
                                        tid: t.id,
                                        sid: s.id,
                                        pid: p.id,
                                      });

                                    const deleteThisProblem = () =>
                                      void handleDeleteNode(
                                        'problem',
                                        { tid: t.id, sid: s.id, pid: p.id },
                                        p.name
                                      );

                                    return (
                                      <div
                                        key={p.id}
                                        className="pl-6 sm:pl-12 pr-3 sm:pr-4 py-2.5 flex items-start sm:items-center justify-between gap-2 text-[13px]"
                                      >
                                        <div className="min-w-0 flex-1 space-y-1 sm:space-y-0 sm:flex sm:items-center sm:gap-2">
                                          <span className="font-medium block sm:inline break-words sm:truncate">
                                            {p.name}
                                          </span>
                                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                                            <span className="text-[var(--text-muted)]">
                                              {p.difficulty}
                                            </span>
                                            <span className={`font-medium ${statusColor}`}>
                                              {st}
                                            </span>
                                            {entry?.needsRevisit && (
                                              <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-[var(--status-red-bg)] text-[var(--status-red)]">
                                                Revisit
                                              </span>
                                            )}
                                            {p.link && (
                                              <a
                                                href={p.link}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="text-[var(--accent)] hover:underline inline-flex items-center"
                                                aria-label={`Open ${p.name}`}
                                              >
                                                <ExternalLink className="w-3.5 h-3.5" />
                                              </a>
                                            )}
                                          </div>
                                        </div>

                                        <div className="hidden sm:flex items-center gap-1 shrink-0">
                                          <Button
                                            size="sm"
                                            variant="ghost"
                                            onClick={startProblemTimer}
                                            title="Start timer"
                                          >
                                            <Play className="w-3.5 h-3.5" />
                                          </Button>
                                          <Button size="sm" onClick={logThisProblem}>
                                            Log
                                          </Button>
                                          <Button
                                            size="sm"
                                            variant="ghost"
                                            onClick={editThisProblem}
                                            title="Edit problem"
                                          >
                                            <Edit2 className="w-3.5 h-3.5" />
                                          </Button>
                                          <Button
                                            size="sm"
                                            variant="ghost"
                                            onClick={deleteThisProblem}
                                            title="Delete problem"
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
                                          </Button>
                                        </div>

                                        <div className="relative sm:hidden shrink-0">
                                          <Button
                                            size="sm"
                                            variant="ghost"
                                            aria-label={`Actions for ${p.name}`}
                                            aria-expanded={openProblemMenuId === p.id}
                                            onClick={() =>
                                              setOpenProblemMenuId(
                                                openProblemMenuId === p.id ? null : p.id
                                              )
                                            }
                                          >
                                            <MoreVertical className="w-4 h-4" />
                                          </Button>
                                          {openProblemMenuId === p.id && (
                                            <div
                                              role="menu"
                                              className="absolute right-0 top-full mt-1 z-20 w-40 border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius)] shadow-lg py-1"
                                            >
                                              <button
                                                type="button"
                                                className="w-full text-left px-3 py-1.5 text-[13px] hover:bg-[var(--surface-subtle)] flex items-center gap-2"
                                                onClick={() => {
                                                  setOpenProblemMenuId(null);
                                                  startProblemTimer();
                                                }}
                                              >
                                                <Play className="w-3.5 h-3.5" /> Start timer
                                              </button>
                                              <button
                                                type="button"
                                                className="w-full text-left px-3 py-1.5 text-[13px] hover:bg-[var(--surface-subtle)]"
                                                onClick={() => {
                                                  setOpenProblemMenuId(null);
                                                  logThisProblem();
                                                }}
                                              >
                                                Log problem
                                              </button>
                                              <button
                                                type="button"
                                                className="w-full text-left px-3 py-1.5 text-[13px] hover:bg-[var(--surface-subtle)] flex items-center gap-2"
                                                onClick={() => {
                                                  setOpenProblemMenuId(null);
                                                  editThisProblem();
                                                }}
                                              >
                                                <Edit2 className="w-3.5 h-3.5" /> Edit problem
                                              </button>
                                              <button
                                                type="button"
                                                className="w-full text-left px-3 py-1.5 text-[13px] text-[var(--status-red)] hover:bg-[var(--surface-subtle)] flex items-center gap-2"
                                                onClick={() => {
                                                  setOpenProblemMenuId(null);
                                                  deleteThisProblem();
                                                }}
                                              >
                                                <Trash2 className="w-3.5 h-3.5" /> Delete problem
                                              </button>
                                            </div>
                                          )}
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* HISTORY TAB */}
      {tab === 'history' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
            <div className="col-span-2">
              <Input
                type="search"
                placeholder="Search sessions..."
                value={histSearch}
                onChange={(e) => setHistSearch(e.target.value)}
              />
            </div>
            <Select
              value={histTopic}
              onChange={(e) => setHistTopic(e.target.value)}
            >
              <option value="">All topics</option>
              {topics.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
            <Select
              value={histStatus}
              onChange={(e) => setHistStatus(e.target.value)}
            >
              <option value="">All statuses</option>
              {db.settings.statuses.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </Select>
            <Select
              value={groupMode}
              onChange={(e) => setGroupMode(e.target.value as 'day' | 'week')}
            >
              <option value="day">By day</option>
              <option value="week">By week</option>
            </Select>
            <Button
              size="sm"
              variant={showTrash ? 'primary' : 'secondary'}
              onClick={() => setShowTrash((v) => !v)}
            >
              Trash ({trashedSessions.length})
            </Button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <Input
              type="date"
              value={histFrom}
              onChange={(e) => setHistFrom(e.target.value)}
              aria-label="From date"
            />
            <Input
              type="date"
              value={histTo}
              onChange={(e) => setHistTo(e.target.value)}
              aria-label="To date"
            />
          </div>

          {showTrash ? (
            <div className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius)] divide-y divide-[var(--border)]">
              {trashedSessions.length === 0 ? (
                <div className="p-6 text-center text-[13px] text-[var(--text-muted)]">
                  Trash is empty.
                </div>
              ) : (
                trashedSessions.map((s) => (
                  <div
                    key={s.id}
                    className="px-4 py-3 flex items-center justify-between gap-2 text-[13px]"
                  >
                    <div>
                      <div className="font-medium">
                        {s.problemName || s.label || 'Session'}
                      </div>
                      <div className="text-[var(--text-muted)] tabular">
                        {toISTDateKey(Number(s.startedAt))} ·{' '}
                        {Math.round((s.durationSeconds || 0) / 60)}m
                      </div>
                    </div>
                    <Button
                      size="sm"
                      onClick={() => void restoreSession(s.id)}
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Restore
                    </Button>
                  </div>
                ))
              )}
            </div>
          ) : groupedSessions.length === 0 ? (
            <EmptyState
              title="No sessions logged"
              description="Log a problem from Today or click Log above."
            />
          ) : (
            <div className="space-y-4">
              {groupedSessions.map(([dateKey, items]) => (
                <div key={dateKey} className="space-y-1">
                  <div className="text-[13px] font-medium text-[var(--text-muted)] tabular">
                    {groupMode === 'week' ? `Week of ${dateKey}` : dateKey}
                  </div>
                  <div className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius)] divide-y divide-[var(--border)]">
                    {items.map((s) => (
                      <div
                        key={s.id}
                        className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[13px]"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="font-medium truncate">
                              {s.problemName || s.label || 'General Study'}
                            </span>
                            {s.status && (
                              <span className="text-[var(--text-muted)]">
                                · {s.status}
                              </span>
                            )}
                            <span className="text-[var(--text-muted)] tabular">
                              · {Math.round((s.durationSeconds || 0) / 60)}m
                            </span>
                          </div>
                          {s.notes && (
                            <div className="text-[var(--text-muted)] truncate mt-0.5">
                              {s.notes}
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-1">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setEditSess({ id: s.id, record: s });
                              setEditStatus(
                                s.status || db.settings.statuses[0] || 'Not Touched'
                              );
                              setEditMinutes(
                                String(Math.max(1, Math.round((s.durationSeconds || 60) / 60)))
                              );
                              setEditNotes(s.notes || '');
                            }}
                            title="Edit session"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => void softDeleteSession(s.id)}
                            title="Move to trash"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Curriculum Node Editor Sheet */}
      <Sheet
        open={nodeModal.open}
        onClose={() => setNodeModal({ open: false, kind: 'topic' })}
        title={`Edit ${nodeModal.kind}`}
      >
        <form onSubmit={(e) => void handleSaveNode(e)} className="space-y-3">
          <label className="space-y-1 block">
            <span className="text-[13px] text-[var(--text-muted)]">Name</span>
            <Input
              autoFocus
              required
              value={nodeName}
              onChange={(e) => setNodeName(e.target.value)}
            />
          </label>
          {nodeModal.kind === 'problem' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1 block">
                  <span className="text-[13px] text-[var(--text-muted)]">Difficulty</span>
                  <Select
                    value={nodeDiff}
                    onChange={(e) => setNodeDiff(e.target.value)}
                  >
                    <option value="Easy">Easy</option>
                    <option value="Medium">Medium</option>
                    <option value="Hard">Hard</option>
                  </Select>
                </label>
                <label className="space-y-1 block">
                  <span className="text-[13px] text-[var(--text-muted)]">Tags</span>
                  <Input
                    placeholder="dp, array"
                    value={nodeTags}
                    onChange={(e) => setNodeTags(e.target.value)}
                  />
                </label>
              </div>
              <label className="space-y-1 block">
                <span className="text-[13px] text-[var(--text-muted)]">Link</span>
                <Input
                  type="url"
                  placeholder="https://leetcode.com/problems/..."
                  value={nodeLink}
                  onChange={(e) => setNodeLink(e.target.value)}
                />
              </label>
              <label className="space-y-1 block">
                <span className="text-[13px] text-[var(--text-muted)]">Notes</span>
                <Textarea
                  rows={2}
                  value={nodeNotes}
                  onChange={(e) => setNodeNotes(e.target.value)}
                />
              </label>
            </>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setNodeModal({ open: false, kind: 'topic' })}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              Save
            </Button>
          </div>
        </form>
      </Sheet>

      {/* Edit Session Sheet (preserves history/) */}
      <Sheet
        open={!!editSess}
        onClose={() => setEditSess(null)}
        title="Edit session"
        subtitle="Previous version is preserved in history/."
      >
        <form onSubmit={(e) => void handleSaveEditSession(e)} className="space-y-3">
          {editSess?.record.type === 'problem' && (
            <label className="space-y-1 block">
              <span className="text-[13px] text-[var(--text-muted)]">Status</span>
              <Select
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value)}
              >
                {db.settings.statuses.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
            </label>
          )}
          <label className="space-y-1 block">
            <span className="text-[13px] text-[var(--text-muted)]">Minutes</span>
            <Input
              type="number"
              min={1}
              value={editMinutes}
              onChange={(e) => setEditMinutes(e.target.value)}
            />
          </label>
          <label className="space-y-1 block">
            <span className="text-[13px] text-[var(--text-muted)]">Notes</span>
            <Textarea
              rows={3}
              value={editNotes}
              onChange={(e) => setEditNotes(e.target.value)}
            />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setEditSess(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              Save changes
            </Button>
          </div>
        </form>
      </Sheet>
    </div>
  );
}
