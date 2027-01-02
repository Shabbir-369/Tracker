import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, Play, Plus, CheckSquare } from 'lucide-react';
import { PLAN } from '../plan';
import { formatProblemTitle } from '../domain/calculations';
import { useStore } from '../data/store';

export const SearchModal: React.FC = () => {
  const { searchOpen, setSearchOpen, openLogSheet, addTask, startTimer, today, data } = useStore();
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (searchOpen) {
      setQuery('');
      window.setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [searchOpen]);

  useEffect(() => {
    if (!searchOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSearchOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [searchOpen, setSearchOpen]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list: {
      id: string;
      title: string;
      meta: string;
      area: 'dsa' | 'resolve' | 'custom';
      minutes: number;
      url?: string;
    }[] = [];

    for (const p of PLAN.dsa.newProblems) {
      if (
        !q ||
        String(p.number).includes(q) ||
        p.title.toLowerCase().includes(q) ||
        p.topic.toLowerCase().includes(q)
      ) {
        list.push({
          id: p.id,
          title: formatProblemTitle(p),
          meta: p.topic,
          area: 'dsa',
          minutes: data.profile.estimates.newProblem,
          url: p.url
        });
      }
      if (list.length >= 16) break;
    }
    return list;
  }, [query, data.profile.estimates.newProblem]);

  if (!searchOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-12"
      style={{ background: 'rgba(15, 20, 30, 0.45)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Search"
      onClick={() => setSearchOpen(false)}
    >
      <div
        className="surface-card w-full max-w-lg flex flex-col max-h-[78vh] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 px-3 py-2 border-b" style={{ borderColor: 'var(--border)' }}>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search DSA problem number, title, or topic"
            className="tap-target flex-1 bg-transparent outline-none"
            style={{ color: 'var(--text)', border: 'none' }}
          />
          <button
            type="button"
            onClick={() => setSearchOpen(false)}
            className="tap-target inline-flex items-center justify-center rounded-[10px] cursor-pointer"
            aria-label="Close search"
            style={{ background: 'transparent', color: 'var(--text-secondary)', border: 'none' }}
          >
            <X size={18} />
          </button>
        </div>

        <div className="overflow-y-auto divide-y" style={{ borderColor: 'var(--border)' }}>
          {results.length === 0 ? (
            <p className="p-4 t-15" style={{ color: 'var(--text-secondary)' }}>
              No matching problems.
            </p>
          ) : (
            results.map((item) => (
              <div
                key={item.id}
                className="px-4 py-2 flex items-center justify-between gap-2"
                style={{ borderColor: 'var(--border)' }}
              >
                <div className="min-w-0 flex-1">
                  <p className="t-15 font-medium truncate" style={{ color: 'var(--text)' }}>
                    {item.title}
                  </p>
                  <p className="t-13 truncate" style={{ color: 'var(--text-secondary)' }}>
                    {item.meta}
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    aria-label={`Log ${item.title}`}
                    onClick={() => {
                      setSearchOpen(false);
                      openLogSheet({
                        sourceId: item.id,
                        date: today,
                        title: item.title,
                        area: item.area,
                        minutes: item.minutes
                      });
                    }}
                    className="tap-target inline-flex items-center justify-center rounded-[10px] cursor-pointer"
                    style={{ background: 'var(--surface-muted)', color: 'var(--text)', border: 'none' }}
                  >
                    <CheckSquare size={16} />
                  </button>
                  <button
                    type="button"
                    aria-label={`Add ${item.title} to today`}
                    onClick={() => {
                      void addTask(today, {
                        sourceId: item.id,
                        title: item.title,
                        area: item.area,
                        minutes: item.minutes,
                        origin: 'manual',
                        url: item.url
                      });
                      setSearchOpen(false);
                    }}
                    className="tap-target inline-flex items-center justify-center rounded-[10px] cursor-pointer"
                    style={{ background: 'var(--surface-muted)', color: 'var(--text)', border: 'none' }}
                  >
                    <Plus size={16} />
                  </button>
                  <button
                    type="button"
                    aria-label={`Start timer for ${item.title}`}
                    onClick={() => {
                      void startTimer({
                        sourceId: item.id,
                        date: today,
                        title: item.title,
                        area: item.area,
                        estimateMinutes: item.minutes
                      });
                      setSearchOpen(false);
                    }}
                    className="tap-target inline-flex items-center justify-center rounded-[10px] cursor-pointer"
                    style={{ background: 'var(--accent-soft)', color: 'var(--accent)', border: 'none' }}
                  >
                    <Play size={16} />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
