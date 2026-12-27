import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTracker } from '../data/repository';
import { Sheet } from '../ui/Sheet';
import { Input } from '../ui/Input';

interface GlobalSearchSheetProps {
  open: boolean;
  onClose: () => void;
  onSelectProblem: (p: {
    problemId: string;
    problemName: string;
    topicId: string;
    subtopicId: string;
    link?: string;
  }) => void;
}

export function GlobalSearchSheet({
  open,
  onClose,
  onSelectProblem,
}: GlobalSearchSheetProps) {
  const { db, effectivePlan } = useTracker();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return { problems: [], sessions: [], sections: [] };

    const problems: {
      problemId: string;
      name: string;
      topicId: string;
      topicName: string;
      subtopicId: string;
      status: string;
      link?: string;
    }[] = [];

    for (const [tid, t] of Object.entries(db.curriculum || {})) {
      for (const [sid, s] of Object.entries(t.subtopics || {})) {
        for (const [pid, p] of Object.entries(s.problems || {})) {
          const hay = `${p.name} ${t.name} ${s.name} ${(p.tags || []).join(' ')}`.toLowerCase();
          if (hay.includes(q)) {
            problems.push({
              problemId: pid,
              name: p.name,
              topicId: tid,
              topicName: t.name,
              subtopicId: sid,
              status: p.latestStatus || db.settings.statuses[0] || 'Not Touched',
              link: p.link,
            });
          }
        }
      }
    }

    const sessions = Object.entries(db.sessions || {})
      .filter(([, s]) => !s.deletedAt)
      .filter(([, s]) =>
        `${s.problemName || s.label || ''} ${s.notes || ''} ${s.topicName || ''}`
          .toLowerCase()
          .includes(q)
      )
      .slice(0, 10)
      .map(([id, s]) => ({
        id,
        title: s.problemName || s.label || 'Session',
        sub: `${s.status || 'Study'} · ${Math.round((s.durationSeconds || 0) / 60)}m`,
      }));

    const sections = (effectivePlan?.sections || [])
      .filter(
        (sec) =>
          sec.title.toLowerCase().includes(q) ||
          sec.markdown.toLowerCase().includes(q)
      )
      .slice(0, 6);

    return {
      problems: problems.slice(0, 15),
      sessions,
      sections,
    };
  }, [query, db.curriculum, db.sessions, db.settings.statuses, effectivePlan]);

  return (
    <Sheet open={open} onClose={onClose} title="Search" subtitle="Press / anywhere to search problems, history, and plan.">
      <div className="space-y-4">
        <Input
          autoFocus
          type="search"
          placeholder="Search problems, sessions, plan sections..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />

        {query.trim() && (
          <div className="space-y-4 max-h-[55vh] overflow-y-auto">
            {results.problems.length > 0 && (
              <div className="space-y-1">
                <div className="text-[13px] font-medium text-[var(--text-muted)]">Problems</div>
                <div className="border border-[var(--border)] rounded-[var(--radius)] divide-y divide-[var(--border)]">
                  {results.problems.map((p) => (
                    <button
                      key={p.problemId}
                      type="button"
                      onClick={() => {
                        onClose();
                        onSelectProblem({
                          problemId: p.problemId,
                          problemName: p.name,
                          topicId: p.topicId,
                          subtopicId: p.subtopicId,
                          link: p.link,
                        });
                      }}
                      className="w-full text-left px-3 py-2 text-[13px] hover:bg-[var(--surface-subtle)] flex items-center justify-between gap-2"
                    >
                      <span className="font-medium truncate">{p.name}</span>
                      <span className="text-[var(--text-muted)] shrink-0">
                        {p.topicName} · {p.status}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {results.sessions.length > 0 && (
              <div className="space-y-1">
                <div className="text-[13px] font-medium text-[var(--text-muted)]">History</div>
                <div className="border border-[var(--border)] rounded-[var(--radius)] divide-y divide-[var(--border)]">
                  {results.sessions.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        onClose();
                        navigate('/dsa?tab=history');
                      }}
                      className="w-full text-left px-3 py-2 text-[13px] hover:bg-[var(--surface-subtle)] flex items-center justify-between gap-2"
                    >
                      <span className="font-medium truncate">{s.title}</span>
                      <span className="text-[var(--text-muted)] shrink-0">{s.sub}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {results.sections.length > 0 && (
              <div className="space-y-1">
                <div className="text-[13px] font-medium text-[var(--text-muted)]">Plan</div>
                <div className="border border-[var(--border)] rounded-[var(--radius)] divide-y divide-[var(--border)]">
                  {results.sections.map((sec, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        onClose();
                        navigate('/plan');
                      }}
                      className="w-full text-left px-3 py-2 text-[13px] hover:bg-[var(--surface-subtle)]"
                    >
                      {sec.title}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {results.problems.length === 0 &&
              results.sessions.length === 0 &&
              results.sections.length === 0 && (
                <div className="text-[13px] text-[var(--text-muted)] py-4 text-center">
                  No matches found.
                </div>
              )}
          </div>
        )}
      </div>
    </Sheet>
  );
}
