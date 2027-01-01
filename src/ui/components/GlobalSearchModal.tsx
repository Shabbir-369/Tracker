import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTracker } from '../../data/Repository';
import { CANONICAL_PLAN } from '../../plan';
import { Badge, BottomSheet } from './Primitives';

interface SearchResult {
  key: string;
  group: string;
  title: string;
  subtitle: string;
  route: string;
}

export const GlobalSearchModal: React.FC = () => {
  const { account, searchOpen, setSearchOpen } = useTracker();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');

  const results = useMemo<SearchResult[]>(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const out: SearchResult[] = [];

    // 1. DSA Problems (500 scheduled)
    for (const p of CANONICAL_PLAN.dsa.newProblems) {
      if (
        String(p.leetcodeNumber).includes(q) ||
        p.title.toLowerCase().includes(q) ||
        p.watchTopic.toLowerCase().includes(q)
      ) {
        out.push({
          key: `dsa-${p.id}-${p.orderIndex}`,
          group: 'DSA',
          title: `LC ${p.leetcodeNumber} — ${p.title}`,
          subtitle: `${p.scheduleLabel} · ${p.watchTopic}`,
          route: `/dsa?q=${encodeURIComponent(String(p.leetcodeNumber))}`
        });
      }
      if (out.length >= 10) break;
    }

    // 2. Applications
    for (const app of Object.values(account?.applications ?? {})) {
      if (
        app.company.toLowerCase().includes(q) ||
        app.role.toLowerCase().includes(q) ||
        app.stage.toLowerCase().includes(q)
      ) {
        out.push({
          key: `app-${app.id}`,
          group: 'Application',
          title: `${app.company} — ${app.role}`,
          subtitle: `Stage: ${app.stage}`,
          route: '/applications'
        });
      }
    }

    // 3. Weekly Plan
    for (const wk of CANONICAL_PLAN.weeklyTargets) {
      if (
        wk.dsaTopic.toLowerCase().includes(q) ||
        wk.coreCs.toLowerCase().includes(q) ||
        wk.developmentLectures.toLowerCase().includes(q)
      ) {
        out.push({
          key: `wk-${wk.weekNumber}`,
          group: 'Plan',
          title: `Week ${wk.weekNumber}: ${wk.dsaTopic}`,
          subtitle: `${wk.startsLabel} · Dev: ${wk.developmentLectures} · Core CS: ${wk.coreCs}`,
          route: '/plan'
        });
      }
    }

    // 4. Recording Prompts
    for (const wk of CANONICAL_PLAN.recording.weeks) {
      for (const [idx, topic] of wk.topics.entries()) {
        if (topic.toLowerCase().includes(q)) {
          out.push({
            key: `rec-${wk.weekNumber}-${idx}`,
            group: 'Recording',
            title: topic,
            subtitle: `Week ${wk.weekNumber} (${wk.weekOf})`,
            route: '/plan'
          });
        }
        if (out.length >= 24) break;
      }
      if (out.length >= 24) break;
    }

    return out.slice(0, 20);
  }, [account?.applications, query]);

  if (!searchOpen) return null;

  return (
    <BottomSheet
      open
      onClose={() => {
        setSearchOpen(false);
        setQuery('');
      }}
      title="Search Tracker (/)"
    >
      <input
        autoFocus
        className="input"
        type="search"
        aria-label="Global search"
        placeholder="Search LC #, problem, week topic, application, recording prompt..."
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {query.trim() === '' ? (
        <p className="muted-text" style={{ margin: 0 }}>
          Type to search across 500 DSA entries, applications, 17 canonical weeks, and 122
          recording topics. Press <span className="mono">Ctrl+K</span> to quick log.
        </p>
      ) : results.length === 0 ? (
        <p className="muted-text" style={{ margin: 0 }}>
          No matches for “{query}”.
        </p>
      ) : (
        <div className="picker-list" style={{ maxHeight: 320 }}>
          {results.map((r) => (
            <button
              key={r.key}
              type="button"
              className="picker-item"
              style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 2 }}
              onClick={() => {
                setSearchOpen(false);
                setQuery('');
                navigate(r.route);
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Badge tone="neutral">{r.group}</Badge>
                <strong style={{ fontSize: 13 }}>{r.title}</strong>
              </div>
              <span className="muted-text" style={{ fontSize: 12 }}>
                {r.subtitle}
              </span>
            </button>
          ))}
        </div>
      )}
    </BottomSheet>
  );
};
