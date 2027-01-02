import React from 'react';

export const PlaceholderPage: React.FC<{ title: string; step: string }> = ({ title, step }) => (
  <section className="surface-card p-6 flex flex-col gap-2">
    <h1 className="t-24 font-semibold" style={{ color: 'var(--text)' }}>
      {title}
    </h1>
    <p className="t-15" style={{ color: 'var(--text-secondary)' }}>
      Scheduled for {step}.
    </p>
  </section>
);
