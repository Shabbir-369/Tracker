import React, { useEffect, useMemo, useState } from 'react';
import { CANONICAL_PLAN } from '../plan';
import type { DsaPhase } from '../plan';
import { Badge, Button, Card } from '../ui/components/Primitives';

const PAGE_STEP = 100;

export const DsaPage: React.FC = () => {
  const [query, setQuery] = useState('');
  const [phase, setPhase] = useState<'all' | DsaPhase>('all');
  const [visibleLimit, setVisibleLimit] = useState(PAGE_STEP);

  const allItems = useMemo(() => {
    const combined = [
      ...CANONICAL_PLAN.dsa.newProblems.map((p) => ({ ...p, isReSolve: false })),
      ...CANONICAL_PLAN.dsa.augResolves.map((p) => ({ ...p, isReSolve: true }))
    ];
    const q = query.trim().toLowerCase();
    return combined.filter((item) => {
      if (phase !== 'all' && item.phase !== phase) return false;
      if (!q) return true;
      return (
        String(item.leetcodeNumber).includes(q) ||
        item.title.toLowerCase().includes(q) ||
        item.watchTopic.toLowerCase().includes(q) ||
        item.scheduleLabel.toLowerCase().includes(q)
      );
    });
  }, [phase, query]);

  useEffect(() => {
    setVisibleLimit(PAGE_STEP);
  }, [query, phase]);

  const displayedItems = allItems.slice(0, visibleLimit);
  const remainingCount = Math.max(0, allItems.length - displayedItems.length);

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">DSA Roadmap Catalog</h1>
          <p className="page-subtitle">
            {CANONICAL_PLAN.dsa.newProblems.length} unique new problems (Jan–Jul) +{' '}
            {CANONICAL_PLAN.dsa.augResolves.length} timed re-solves (Aug) extracted directly from
            Plan, 2027.docx.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <Badge tone="neutral">0 / 450 New Solved</Badge>
          <Badge tone="neutral">0 / 50 Aug Re-solves</Badge>
        </div>
      </div>

      <Card>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
          <input
            className="input"
            style={{ flex: '1 1 220px' }}
            type="search"
            aria-label="Search DSA problems"
            placeholder="Search by LC #, title, topic, or date..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <select
            className="input"
            style={{ width: 'auto', minWidth: 180 }}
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
                <th>Topic / Plan</th>
                <th>Type</th>
              </tr>
            </thead>
            <tbody>
              {displayedItems.map((item) => (
                <tr key={`${item.phase}-${item.orderIndex}-${item.id}`}>
                  <td className="tabular">{item.orderIndex}</td>
                  <td className="mono">
                    <a href={item.url} target="_blank" rel="noreferrer">
                      LC {item.leetcodeNumber}
                    </a>
                  </td>
                  <td>
                    <span>{item.title}</span>
                    {item.isHardSevenDayReSolve && (
                      <span style={{ marginLeft: 6 }}>
                        <Badge tone="warning">7-day re-solve</Badge>
                      </span>
                    )}
                  </td>
                  <td className="tabular">{item.scheduleLabel}</td>
                  <td>{item.watchTopic}</td>
                  <td>
                    <Badge tone={item.isReSolve ? 'accent' : 'neutral'}>
                      {item.isReSolve ? 'Re-solve' : 'New'}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {remainingCount > 0 && (
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 10,
              alignItems: 'center',
              marginTop: 14
            }}
          >
            <Button
              variant="secondary"
              onClick={() => setVisibleLimit((prev) => prev + PAGE_STEP)}
            >
              Load next {Math.min(PAGE_STEP, remainingCount)} ({remainingCount} remaining)
            </Button>
            <Button variant="ghost" onClick={() => setVisibleLimit(allItems.length)}>
              Show all {allItems.length}
            </Button>
          </div>
        )}
      </Card>
    </>
  );
};
