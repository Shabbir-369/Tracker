import React from 'react';
import { CANONICAL_PLAN } from '../plan';
import { Badge, Card } from '../ui/components/Primitives';

export const ApplicationsPage: React.FC = () => {
  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Applications & Outreach</h1>
          <p className="page-subtitle">
            10-stage pipeline & profile-driven templates arrive in Phase E; canonical portals &
            steps are ready now.
          </p>
        </div>
        <Badge tone="neutral">5-day follow-up cadence</Badge>
      </div>

      <Card>
        <h2 className="section-title" style={{ marginBottom: 10 }}>
          Canonical Portals (Where to Apply)
        </h2>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Portal / Target</th>
                <th>Best for</th>
                <th>Cadence</th>
              </tr>
            </thead>
            <tbody>
              {CANONICAL_PLAN.applicationsAndOutreach.portals.map((p) => (
                <tr key={p.id}>
                  <td>
                    <div>{p.whereText}</div>
                    {p.links.length > 0 && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
                        {p.links.map((lnk, i) => (
                          <a key={i} href={lnk.url} target="_blank" rel="noreferrer">
                            {lnk.anchorText}
                          </a>
                        ))}
                      </div>
                    )}
                  </td>
                  <td>{p.bestFor}</td>
                  <td>{p.howOften}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card>
        <h2 className="section-title" style={{ marginBottom: 8 }}>
          How to Apply, Step by Step
        </h2>
        <ol style={{ margin: '0 0 10px', paddingLeft: 18 }}>
          {CANONICAL_PLAN.applicationsAndOutreach.howToApplySteps.map((step, i) => (
            <li key={i} style={{ marginBottom: 4 }}>
              {step}
            </li>
          ))}
        </ol>
        <p className="muted-text" style={{ margin: 0 }}>
          {CANONICAL_PLAN.applicationsAndOutreach.weeklySplit}
        </p>
      </Card>
    </>
  );
};
