import React from 'react';
import { CANONICAL_PLAN } from '../plan';
import { Badge, Card, ProgressBar } from '../ui/components/Primitives';

const TRACKS = [
  { label: 'DSA New Problems (Jan–Jul)', current: 0, max: 450, unit: 'problems' },
  { label: 'DSA August Timed Re-solves', current: 0, max: 50, unit: 're-solves' },
  { label: 'SQL (LeetCode SQL 50)', current: 0, max: 50, unit: 'problems' },
  { label: 'Aptitude Questions (Aug target)', current: 0, max: 1150, unit: 'questions' },
  { label: 'Mock Interviews (Aug target)', current: 0, max: 19, unit: 'mocks' },
  { label: 'Daily Recording Prompts (Jan 1 – May 2)', current: 0, max: 122, unit: 'recordings' }
] as const;

export const ProgressPage: React.FC = () => {
  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Progress</h1>
          <p className="page-subtitle">
            Domain actuals derive strictly from authoritative active WorkLogs (implemented in Phase
            B3/E).
          </p>
        </div>
        <Badge tone="neutral">Insufficient history for forecast</Badge>
      </div>

      <div className="grid-2">
        {TRACKS.map((track) => (
          <Card key={track.label}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'baseline',
                gap: 8,
                marginBottom: 8
              }}
            >
              <strong>{track.label}</strong>
              <span className="tabular muted-text">
                {track.current} / {track.max} {track.unit}
              </span>
            </div>
            <ProgressBar value={track.current} max={track.max} label={track.label} />
          </Card>
        ))}
      </div>

      <Card>
        <h2 className="section-title" style={{ marginBottom: 10 }}>
          Independent Monthly Milestones (Jan–Aug 2027)
        </h2>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>End of</th>
                <th>DSA</th>
                <th>SQL 50</th>
                <th>Aptitude</th>
                <th>Mocks</th>
                <th>Applications</th>
                <th>Milestone</th>
              </tr>
            </thead>
            <tbody>
              {CANONICAL_PLAN.monthlyTargets.map((m) => (
                <tr key={m.monthIndex}>
                  <td>{m.endOfMonth}</td>
                  <td className="tabular">{m.dsaTargetText}</td>
                  <td className="tabular">{m.sqlTotal}</td>
                  <td className="tabular">{m.aptitudeCumulative}</td>
                  <td className="tabular">{m.mocksCumulative}</td>
                  <td>{m.applicationsTargetText}</td>
                  <td>{m.milestone}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
};
