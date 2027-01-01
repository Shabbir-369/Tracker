import React from 'react';
import { Link } from 'react-router-dom';
import { useTracker } from '../data/Repository';
import { CANONICAL_PLAN } from '../plan';
import { Badge, Button, Card, ProgressBar } from '../ui/components/Primitives';

export const TodayPage: React.FC = () => {
  const { account, loading, displayName } = useTracker();

  if (loading || !account) {
    return (
      <Card>
        <p className="muted-text" style={{ margin: 0 }}>
          Loading daily workspace...
        </p>
      </Card>
    );
  }

  const janMilestone = CANONICAL_PLAN.monthlyTargets[0];
  const week1 = CANONICAL_PLAN.weeklyTargets[0];

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Hello, {displayName}</h1>
          <p className="page-subtitle">
            Phase B1/B2 foundation active · Batch {account.profile.passingYear} ·{' '}
            {CANONICAL_PLAN.meta.title} (Jan–Aug 2027)
          </p>
        </div>
        <Badge tone="neutral">Insufficient activity</Badge>
      </div>

      {/* Above-the-fold Milestone + Foundation Clarity */}
      <Card>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 8,
            marginBottom: 10
          }}
        >
          <div>
            <div className="muted-text" style={{ fontSize: 12 }}>
              First Monthly Milestone ({janMilestone?.endOfMonth})
            </div>
            <div style={{ fontWeight: 600, fontSize: 16 }}>
              {janMilestone?.milestone ?? 'Resume and LinkedIn ready'}
            </div>
          </div>
          <div className="tabular" style={{ fontWeight: 600 }}>
            0 / {janMilestone?.dsaTargetText ?? '74'} DSA
          </div>
        </div>
        <ProgressBar value={0} max={74} label="January DSA milestone progress" />
        <div
          className="muted-text"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            gap: 8,
            marginTop: 10
          }}
        >
          <span>Week 1 starts {week1?.startsLabel}: {week1?.dsaTopic}</span>
          <span>
            Canonical source: {CANONICAL_PLAN.dsa.newProblems.length} new DSA +{' '}
            {CANONICAL_PLAN.dsa.augResolves.length} Aug re-solves
          </span>
        </div>
      </Card>

      <div className="grid-2">
        <Card>
          <h2 className="section-title" style={{ marginBottom: 8 }}>
            Daily Task Execution (Phase B3/B4 Next)
          </h2>
          <p className="muted-text" style={{ marginTop: 0 }}>
            The IST date engine, Done/Skip/Undo, Quick Log, Two-Stage Timer, and Smart Assign
            scheduler will attach to this repository next in Milestones B3–B4.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <Link to="/plan" style={{ textDecoration: 'none' }}>
              <Button variant="primary">Explore Canonical Plan 2027</Button>
            </Link>
            <Link to="/settings" style={{ textDecoration: 'none' }}>
              <Button variant="secondary">Edit Profile & Passing Year</Button>
            </Link>
          </div>
        </Card>

        <Card>
          <h2 className="section-title" style={{ marginBottom: 8 }}>
            Your Day, in Order (Source Rule)
          </h2>
          <ol style={{ margin: 0, paddingLeft: 18 }}>
            {CANONICAL_PLAN.interviewPrep.yourDayInOrderSteps.map((step, i) => (
              <li key={i} style={{ marginBottom: 6 }}>
                {step}
              </li>
            ))}
          </ol>
        </Card>
      </div>
    </>
  );
};
