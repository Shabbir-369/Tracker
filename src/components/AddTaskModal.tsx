import React, { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { PLAN } from '../plan';
import { useStore } from '../data/store';
import { formatProblemTitle, getDailyPlan } from '../domain/calculations';
import type { TaskArea } from '../domain/types';

interface Props {
  open: boolean;
  onClose: () => void;
}

type SourceTab = 'week' | 'dsa' | 'own';

export const AddTaskModal: React.FC<Props> = ({ open, onClose }) => {
  const { today, data, addTask } = useStore();
  const [tab, setTab] = useState<SourceTab>('week');
  const [title, setTitle] = useState('');
  const [minutes, setMinutes] = useState(30);
  const [area, setArea] = useState<TaskArea>('custom');
  const [query, setQuery] = useState('');

  const weekItems = useMemo(() => {
    const dp = getDailyPlan(today, data.profile, data.edits);
    const out: { sourceId?: string; title: string; area: TaskArea; minutes: number; url?: string }[] = [];
    for (const p of dp.newProblems) {
      out.push({ sourceId: p.id, title: formatProblemTitle(p), area: 'dsa', minutes: data.profile.estimates.newProblem, url: p.url });
    }
    for (const v of dp.devVideos) {
      out.push({ sourceId: v.id, title: v.title, area: 'development', minutes: data.profile.estimates.devVideo });
    }
    if (dp.recording) {
      out.push({ sourceId: dp.recording.id, title: `Recording: ${dp.recording.text}`, area: 'recording', minutes: data.profile.estimates.recording });
    }
    for (const s of dp.shortItems) {
      out.push({ sourceId: s.sourceId, title: s.title, area: s.area, minutes: s.minutes });
    }
    return out;
  }, [today, data.profile, data.edits]);

  const dsaMatches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return PLAN.dsa.newProblems
      .filter((p) => !q || String(p.number).includes(q) || p.title.toLowerCase().includes(q) || p.topic.toLowerCase().includes(q))
      .slice(0, 12);
  }, [query]);

  if (!open) return null;

  const handleOwnSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await addTask(today, {
      title: title.trim(),
      area,
      minutes: Math.max(1, Number(minutes) || 30),
      origin: 'manual'
    });
    setTitle('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-end md:items-center justify-center p-0 md:p-4"
      style={{ background: 'rgba(15, 20, 30, 0.45)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Add task"
      onClick={onClose}
    >
      <div
        className="surface-card w-full max-w-lg rounded-b-none md:rounded-[10px] p-4 flex flex-col gap-3 max-h-[85vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="t-18 font-semibold" style={{ color: 'var(--text)' }}>
            Add task
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="tap-target inline-flex items-center justify-center rounded-[10px] cursor-pointer"
            aria-label="Close"
            style={{ background: 'transparent', color: 'var(--text-secondary)', border: 'none' }}
          >
            <X size={20} />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1 p-1 rounded-[10px]" style={{ background: 'var(--surface-muted)' }}>
          {(['week', 'dsa', 'own'] as SourceTab[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className="tap-target rounded-[8px] t-13 font-medium cursor-pointer"
              style={{
                background: tab === t ? 'var(--surface)' : 'transparent',
                color: tab === t ? 'var(--text)' : 'var(--text-secondary)',
                border: 'none'
              }}
            >
              {t === 'week' ? 'This week' : t === 'dsa' ? 'DSA problem' : 'My own'}
            </button>
          ))}
        </div>

        {tab === 'week' && (
          <div className="divide-y border rounded-[10px]" style={{ borderColor: 'var(--border)' }}>
            {weekItems.map((item, idx) => (
              <button
                key={`${item.sourceId ?? item.title}-${idx}`}
                type="button"
                onClick={() => {
                  void addTask(today, { ...item, origin: 'manual' });
                  onClose();
                }}
                className="tap-target w-full px-3 py-2 flex items-center justify-between gap-2 text-left cursor-pointer"
                style={{ background: 'transparent', color: 'var(--text)', borderColor: 'var(--border)' }}
              >
                <span className="t-15 truncate">{item.title}</span>
                <span className="t-13 shrink-0" style={{ color: 'var(--text-secondary)' }}>
                  {item.minutes}m
                </span>
              </button>
            ))}
          </div>
        )}

        {tab === 'dsa' && (
          <div className="flex flex-col gap-2">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search problem number or title"
              className="tap-target px-3 rounded-[10px]"
              style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
            />
            <div className="divide-y border rounded-[10px]" style={{ borderColor: 'var(--border)' }}>
              {dsaMatches.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    void addTask(today, {
                      sourceId: p.id,
                      title: formatProblemTitle(p),
                      area: 'dsa',
                      minutes: data.profile.estimates.newProblem,
                      origin: 'manual',
                      url: p.url
                    });
                    onClose();
                  }}
                  className="tap-target w-full px-3 py-2 flex items-center justify-between gap-2 text-left cursor-pointer"
                  style={{ background: 'transparent', color: 'var(--text)', borderColor: 'var(--border)' }}
                >
                  <span className="t-15 truncate">
                    {formatProblemTitle(p)}
                  </span>
                  <span className="t-13 shrink-0" style={{ color: 'var(--text-secondary)' }}>
                    {p.topic}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {tab === 'own' && (
          <form onSubmit={handleOwnSubmit} className="flex flex-col gap-3">
            <div className="flex flex-col gap-1">
              <label htmlFor="own-title" className="t-13 font-medium" style={{ color: 'var(--text-secondary)' }}>
                Title
              </label>
              <input
                id="own-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="What do you want to finish?"
                className="tap-target px-3 rounded-[10px]"
                style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1">
                <label htmlFor="own-minutes" className="t-13 font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Minutes
                </label>
                <input
                  id="own-minutes"
                  type="number"
                  min={1}
                  max={480}
                  value={minutes}
                  onChange={(e) => setMinutes(Number(e.target.value))}
                  className="tap-target px-3 rounded-[10px]"
                  style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
                />
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="own-area" className="t-13 font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Area
                </label>
                <select
                  id="own-area"
                  value={area}
                  onChange={(e) => setArea(e.target.value as TaskArea)}
                  className="tap-target px-3 rounded-[10px]"
                  style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
                >
                  <option value="custom">My own</option>
                  <option value="dsa">DSA</option>
                  <option value="development">Development</option>
                  <option value="coreCs">Core CS</option>
                  <option value="sql">SQL</option>
                  <option value="aptitude">Aptitude</option>
                  <option value="applications">Applications</option>
                </select>
              </div>
            </div>
            <p className="t-13" style={{ color: 'var(--text-secondary)' }}>
              My own tasks count toward today, not plan targets.
            </p>
            <button
              type="submit"
              className="tap-target px-4 rounded-[10px] font-medium cursor-pointer self-end"
              style={{ background: 'var(--accent)', color: 'var(--accent-text)', border: 'none' }}
            >
              Add to today
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
