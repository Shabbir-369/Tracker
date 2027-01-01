import React, { useState } from 'react';
import { CANONICAL_PLAN } from '../plan';
import { Badge, Card } from '../ui/components/Primitives';
import { PlanOverridesPanel } from './PlanOverridesPanel';

type PlanTab =
  | 'overview'
  | 'weekly_monthly'
  | 'dsa'
  | 'core_design'
  | 'recording_apt'
  | 'outreach'
  | 'notes'
  | 'personalize';

const PLAN_TABS: { id: PlanTab; label: string }[] = [
  { id: 'overview', label: 'Overview & Calendar' },
  { id: 'weekly_monthly', label: 'Weekly & Monthly' },
  { id: 'dsa', label: 'DSA (450 + 50)' },
  { id: 'core_design', label: 'Core CS & Design' },
  { id: 'recording_apt', label: 'Recording & Aptitude' },
  { id: 'outreach', label: 'Prep, Outreach & Skills' },
  { id: 'notes', label: 'Source Discrepancies' },
  { id: 'personalize', label: 'Personalize Plan' }
];

export const PlanPage: React.FC = () => {
  const [tab, setTab] = useState<PlanTab>('overview');
  const [dsaFilter, setDsaFilter] = useState<'jan' | 'feb' | 'mar_apr' | 'may_aug'>('jan');

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">{CANONICAL_PLAN.meta.title}</h1>
          <p className="page-subtitle">{CANONICAL_PLAN.meta.subtitle}</p>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          <Badge tone="accent">Bundled Canonical Source</Badge>
          <Badge tone="neutral">{CANONICAL_PLAN.meta.hyperlinkCount} Links</Badge>
        </div>
      </div>

      <div className="tab-bar" role="tablist" aria-label="Canonical roadmap sections">
        {PLAN_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className="tab-btn"
            data-active={tab === t.id ? 'true' : 'false'}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <Card>
            <h2 className="section-title" style={{ marginBottom: 12 }}>
              College calendar 2027
            </h2>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Event</th>
                    <th>Mode</th>
                  </tr>
                </thead>
                <tbody>
                  {CANONICAL_PLAN.collegeCalendar.map((row) => (
                    <tr key={row.id}>
                      <td className="tabular">{row.when}</td>
                      <td>{row.event}</td>
                      <td>{row.mode}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <div className="grid-2">
            <Card>
              <h2 className="section-title" style={{ marginBottom: 8 }}>
                {CANONICAL_PLAN.overview.doFirstHeading}
              </h2>
              <p style={{ marginTop: 0 }}>
                {CANONICAL_PLAN.overview.doFirstIntro.text}{' '}
                {CANONICAL_PLAN.overview.doFirstIntro.links[0] && (
                  <>
                    (
                    <a
                      href={CANONICAL_PLAN.overview.doFirstIntro.links[0].url}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {CANONICAL_PLAN.overview.doFirstIntro.links[0].anchorText}
                    </a>
                    )
                  </>
                )}
              </p>
              <ul style={{ margin: '8px 0 0', paddingLeft: 18 }}>
                {CANONICAL_PLAN.overview.doFirstBullets.map((b, idx) => (
                  <li key={idx} style={{ marginBottom: 6 }}>
                    {b}
                  </li>
                ))}
              </ul>
            </Card>

            <Card>
              <h2 className="section-title" style={{ marginBottom: 8 }}>
                {CANONICAL_PLAN.overview.readThisFirstHeading}
              </h2>
              <p style={{ marginTop: 0 }}>{CANONICAL_PLAN.overview.readThisFirstIntro}</p>
              <ul style={{ margin: '8px 0 0', paddingLeft: 18 }}>
                {CANONICAL_PLAN.overview.readThisFirstBullets.map((b, idx) => (
                  <li key={idx} style={{ marginBottom: 6 }}>
                    {b}
                  </li>
                ))}
              </ul>
            </Card>
          </div>

          <Card>
            <h2 className="section-title" style={{ marginBottom: 12 }}>
              Weekly routine
            </h2>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Area</th>
                    <th>Each weekday</th>
                    <th>Each weekend day</th>
                  </tr>
                </thead>
                <tbody>
                  {CANONICAL_PLAN.weeklyRoutine.rows.map((r, i) => (
                    <tr key={i}>
                      <td>{r.area}</td>
                      <td className="tabular">{r.eachWeekday}</td>
                      <td className="tabular">{r.eachWeekendDay}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="muted-text" style={{ marginTop: 12, marginBottom: 4 }}>
              {CANONICAL_PLAN.weeklyRoutine.restNote}
            </p>
            <p className="muted-text" style={{ margin: 0 }}>
              {CANONICAL_PLAN.weeklyRoutine.contestAndReSolveRule}
            </p>
          </Card>

          <div className="grid-2">
            <Card>
              <h2 className="section-title" style={{ marginBottom: 8 }}>
                {CANONICAL_PLAN.interviewPrep.yourDayInOrderHeading}
              </h2>
              <ol style={{ margin: 0, paddingLeft: 18 }}>
                {CANONICAL_PLAN.interviewPrep.yourDayInOrderSteps.map((step, idx) => (
                  <li key={idx} style={{ marginBottom: 6 }}>
                    {step}
                  </li>
                ))}
              </ol>
            </Card>

            <Card>
              <h2 className="section-title" style={{ marginBottom: 8 }}>
                {CANONICAL_PLAN.interviewPrep.alsoPartOfPlanHeading}
              </h2>
              <ul style={{ margin: 0, paddingLeft: 18 }}>
                {CANONICAL_PLAN.interviewPrep.alsoPartOfPlanBullets.map((rule, idx) => (
                  <li key={idx} style={{ marginBottom: 6 }}>
                    {rule}
                  </li>
                ))}
              </ul>
            </Card>
          </div>

          <Card>
            <h2 className="section-title" style={{ marginBottom: 12 }}>
              Resources and how to measure them
            </h2>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Area</th>
                    <th>Learn and practise from</th>
                    <th>Measure</th>
                    <th>Done by</th>
                  </tr>
                </thead>
                <tbody>
                  {CANONICAL_PLAN.resources.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <strong>{r.area}</strong>
                      </td>
                      <td>{r.source}</td>
                      <td>{r.measure}</td>
                      <td className="tabular">{r.doneBy}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {tab === 'weekly_monthly' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <Card>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 10 }}>
              <h2 className="section-title">Week by week: January to April (Wk 1–17)</h2>
              <Badge tone="neutral">Independent Source Table</Badge>
            </div>
            <p className="muted-text" style={{ marginTop: 0 }}>
              {CANONICAL_PLAN.weeklyTargetsIntro}
            </p>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Wk</th>
                    <th>Starts</th>
                    <th>DSA topic</th>
                    <th>Solved</th>
                    <th>Development (playlist lectures)</th>
                    <th>Core CS</th>
                    <th>Apply</th>
                    <th>SQL total</th>
                    <th>Aptitude topic (Questions)</th>
                  </tr>
                </thead>
                <tbody>
                  {CANONICAL_PLAN.weeklyTargets.map((w) => (
                    <tr key={w.weekNumber}>
                      <td className="tabular">{w.weekNumber}</td>
                      <td className="tabular">{w.startsLabel}</td>
                      <td>{w.dsaTopic}</td>
                      <td className="tabular">{w.dsaRunningTotal}</td>
                      <td>{w.developmentLectures}</td>
                      <td>{w.coreCs}</td>
                      <td className="tabular">{w.applyTarget}</td>
                      <td className="tabular">{w.sqlRunningTotal}</td>
                      <td>
                        {w.aptitudeTopic} ({w.aptitudeQuestions})
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
              <h3 className="section-title" style={{ fontSize: 14, marginBottom: 4 }}>
                Syllabus by week: SQL and aptitude
              </h3>
              <p className="muted-text" style={{ margin: 0 }}>
                {CANONICAL_PLAN.sqlAndAptitudeNote}
              </p>
            </div>
          </Card>

          <Card>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 10 }}>
              <h2 className="section-title">Monthly targets (running totals)</h2>
              <Badge tone="neutral">Independent Source Table</Badge>
            </div>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>End of</th>
                    <th>DSA</th>
                    <th>SQL 50</th>
                    <th>Aptitude questions</th>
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
                      <td className="tabular">{m.aptitudeCumulative.toLocaleString('en-US')}</td>
                      <td className="tabular">{m.mocksCumulative}</td>
                      <td>{m.applicationsTargetText}</td>
                      <td>{m.milestone}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {CANONICAL_PLAN.monthlyNotes.map((note, idx) => (
              <p key={idx} className="muted-text" style={{ marginTop: 10, marginBottom: 0 }}>
                {note}
              </p>
            ))}
          </Card>
        </div>
      )}

      {tab === 'dsa' && (
        <Card>
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 10, marginBottom: 12 }}>
            <div>
              <h2 className="section-title">
                {dsaFilter === 'jan'
                  ? 'January: day-by-day DSA list'
                  : dsaFilter === 'feb'
                    ? 'February: day-by-day DSA list (76 problems)'
                    : dsaFilter === 'mar_apr'
                      ? 'March and April: DSA by week'
                      : 'May to August: DSA by month'}
              </h2>
              <p className="muted-text" style={{ margin: '4px 0 0' }}>
                {dsaFilter === 'jan'
                  ? CANONICAL_PLAN.dsa.janNote
                  : dsaFilter === 'feb'
                    ? CANONICAL_PLAN.dsa.febNote
                    : dsaFilter === 'mar_apr'
                      ? CANONICAL_PLAN.dsa.marAprNote
                      : CANONICAL_PLAN.dsa.mayAugInternshipNote}
              </p>
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {(
                [
                  ['jan', 'Jan (74)'],
                  ['feb', 'Feb (76)'],
                  ['mar_apr', 'Mar–Apr (175)'],
                  ['may_aug', 'May–Aug (125+50)']
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className="tab-btn"
                  data-active={dsaFilter === id ? 'true' : 'false'}
                  onClick={() => setDsaFilter(id)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {dsaFilter === 'jan' && (
            <>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Watch</th>
                      <th>Solve on LeetCode</th>
                    </tr>
                  </thead>
                  <tbody>
                    {CANONICAL_PLAN.dsa.janDailySchedule.map((row) => (
                      <tr key={row.isoDate}>
                        <td className="tabular">{row.dateLabel}</td>
                        <td>{row.watch}</td>
                        <td className="tabular">
                          {row.problemIds.map((pid, idx) => {
                            const p = CANONICAL_PLAN.dsa.newProblems.find((x) => x.id === pid);
                            return (
                              <React.Fragment key={pid}>
                                {idx > 0 && ', '}
                                <a href={p?.url} target="_blank" rel="noreferrer">
                                  {p?.leetcodeNumber}
                                </a>
                              </React.Fragment>
                            );
                          })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="muted-text" style={{ marginTop: 10, marginBottom: 0 }}>
                {CANONICAL_PLAN.dsa.janHardRule}
              </p>
            </>
          )}

          {dsaFilter === 'feb' && (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Feb</th>
                    <th>Topic</th>
                    <th>Solve</th>
                  </tr>
                </thead>
                <tbody>
                  {CANONICAL_PLAN.dsa.febDailySchedule.map((row) => (
                    <tr key={row.isoDate}>
                      <td className="tabular">{row.febDay}</td>
                      <td>{row.topic}</td>
                      <td className="tabular">
                        {row.problemIds.map((pid, idx) => {
                          const p = CANONICAL_PLAN.dsa.newProblems.find((x) => x.id === pid);
                          return (
                            <React.Fragment key={pid}>
                              {idx > 0 && ', '}
                              <a href={p?.url} target="_blank" rel="noreferrer">
                                {p?.leetcodeNumber}
                              </a>
                            </React.Fragment>
                          );
                        })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {dsaFilter === 'mar_apr' && (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Week</th>
                    <th>Topic</th>
                    <th>Solve</th>
                  </tr>
                </thead>
                <tbody>
                  {CANONICAL_PLAN.dsa.marAprWeeklySchedule.map((row) => (
                    <tr key={row.weekLabel}>
                      <td className="tabular">{row.weekLabel}</td>
                      <td>{row.topic}</td>
                      <td className="tabular">
                        {row.problemIds.map((pid, idx) => {
                          const p = CANONICAL_PLAN.dsa.newProblems.find((x) => x.id === pid);
                          return (
                            <React.Fragment key={pid}>
                              {idx > 0 && ', '}
                              <a href={p?.url} target="_blank" rel="noreferrer">
                                {p?.leetcodeNumber}
                              </a>
                            </React.Fragment>
                          );
                        })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {dsaFilter === 'may_aug' && (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Month</th>
                    <th>Plan</th>
                    <th>Solve</th>
                  </tr>
                </thead>
                <tbody>
                  {CANONICAL_PLAN.dsa.mayAugMonthlySchedule.map((row) => {
                    const isAug = row.month === 'August';
                    const sourceList = isAug
                      ? CANONICAL_PLAN.dsa.augResolves
                      : CANONICAL_PLAN.dsa.newProblems;
                    return (
                      <tr key={row.month}>
                        <td>{row.month}</td>
                        <td>{row.plan}</td>
                        <td className="tabular">
                          {row.problemIds.map((pid, idx) => {
                            const p = sourceList.find((x) => x.id === pid);
                            return (
                              <React.Fragment key={`${row.month}-${pid}`}>
                                {idx > 0 && ', '}
                                <a href={p?.url} target="_blank" rel="noreferrer">
                                  {p?.leetcodeNumber}
                                </a>
                              </React.Fragment>
                            );
                          })}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {tab === 'core_design' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <Card>
            <h2 className="section-title" style={{ marginBottom: 6 }}>
              Core CS: exact topics by week
            </h2>
            <p className="muted-text" style={{ marginTop: 0 }}>
              {CANONICAL_PLAN.coreCsNote}
            </p>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Wk</th>
                    <th>Topics</th>
                    <th>Watch</th>
                  </tr>
                </thead>
                <tbody>
                  {CANONICAL_PLAN.coreCsTopics.map((c) => (
                    <tr key={c.id}>
                      <td className="tabular">{c.weekLabel}</td>
                      <td>{c.topics}</td>
                      <td>{c.watch}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card>
            <h2 className="section-title" style={{ marginBottom: 6 }}>
              System design: exact list ({CANONICAL_PLAN.systemDesign.length} periods)
            </h2>
            <p className="muted-text" style={{ marginTop: 0 }}>
              {CANONICAL_PLAN.systemDesignNote}
            </p>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>When</th>
                    <th>LLD: code it</th>
                    <th>HLD: draw and explain</th>
                  </tr>
                </thead>
                <tbody>
                  {CANONICAL_PLAN.systemDesign.map((row) => (
                    <tr key={row.id}>
                      <td className="tabular">{row.when}</td>
                      <td>
                        <div>{row.lldText}</div>
                        {row.lldLinks.length > 0 && (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
                            {row.lldLinks.map((lnk, i) => (
                              <a key={i} href={lnk.url} target="_blank" rel="noreferrer">
                                {lnk.anchorText}
                              </a>
                            ))}
                          </div>
                        )}
                      </td>
                      <td>
                        <div>{row.hldText}</div>
                        {row.hldLinks.length > 0 && (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
                            {row.hldLinks.map((lnk, i) => (
                              <a key={i} href={lnk.url} target="_blank" rel="noreferrer">
                                {lnk.anchorText}
                              </a>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card>
            <h2 className="section-title" style={{ marginBottom: 6 }}>
              Core CS and tool links
            </h2>
            <p className="muted-text" style={{ marginTop: 0 }}>
              {CANONICAL_PLAN.coreCsToolLinks.intro}
            </p>
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              {CANONICAL_PLAN.coreCsToolLinks.groups.map((grp) => (
                <li key={grp.blockId} style={{ marginBottom: 8 }}>
                  <div>{grp.text}</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 2 }}>
                    {grp.links.map((lnk, i) => (
                      <a key={i} href={lnk.url} target="_blank" rel="noreferrer">
                        {lnk.anchorText}
                      </a>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      )}

      {tab === 'recording_apt' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <Card>
            <h2 className="section-title" style={{ marginBottom: 6 }}>
              Daily recording topics
            </h2>
            <p className="muted-text" style={{ marginTop: 0 }}>
              {CANONICAL_PLAN.recording.protocol}
            </p>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Week of</th>
                    <th>Topics, one a day</th>
                  </tr>
                </thead>
                <tbody>
                  {CANONICAL_PLAN.recording.weeks.map((rw) => (
                    <tr key={rw.weekNumber}>
                      <td className="tabular">{rw.weekOf}</td>
                      <td>{rw.topicsText}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="muted-text" style={{ marginTop: 10, marginBottom: 0 }}>
              {CANONICAL_PLAN.recording.postAprilRotationNote}
            </p>
          </Card>

          <Card>
            <h2 className="section-title" style={{ marginBottom: 6 }}>
              Aptitude links
            </h2>
            <p className="muted-text" style={{ marginTop: 0 }}>
              {CANONICAL_PLAN.sqlAndAptitudeNote}
            </p>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Topic</th>
                    <th>Lesson</th>
                    <th>Practice</th>
                  </tr>
                </thead>
                <tbody>
                  {CANONICAL_PLAN.aptitudeLinks.map((a) => (
                    <tr key={a.id}>
                      <td>{a.topic}</td>
                      <td>
                        <a href={a.lessonUrl} target="_blank" rel="noreferrer">
                          {a.lessonLabel}
                        </a>
                      </td>
                      <td>
                        <a href={a.practiceUrl} target="_blank" rel="noreferrer">
                          {a.practiceLabel}
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {tab === 'outreach' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <Card>
            <h2 className="section-title" style={{ marginBottom: 8 }}>
              {CANONICAL_PLAN.interviewPrep.heading}
            </h2>
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              {CANONICAL_PLAN.interviewPrep.bullets.map((b, i) => (
                <li key={i} style={{ marginBottom: 6 }}>
                  {b}
                </li>
              ))}
            </ul>
          </Card>

          <Card>
            <h2 className="section-title" style={{ marginBottom: 4 }}>
              Applications and outreach
            </h2>
            <h3 className="section-title" style={{ fontSize: 14, marginBottom: 10 }}>
              Where to apply
            </h3>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Where</th>
                    <th>Best for</th>
                    <th>How often</th>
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

          <div className="grid-2">
            <Card>
              <h2 className="section-title" style={{ marginBottom: 8 }}>
                How to apply, step by step
              </h2>
              <ol style={{ margin: '0 0 12px', paddingLeft: 18 }}>
                {CANONICAL_PLAN.applicationsAndOutreach.howToApplySteps.map((s, idx) => (
                  <li key={idx} style={{ marginBottom: 4 }}>
                    {s}
                  </li>
                ))}
              </ol>
              <p className="muted-text" style={{ marginBottom: 10 }}>
                {CANONICAL_PLAN.applicationsAndOutreach.weeklySplit}
              </p>
              <p style={{ fontSize: 12, background: 'var(--bg-subtle)', padding: 10, borderRadius: 6 }}>
                {CANONICAL_PLAN.applicationsAndOutreach.referralTemplate}
              </p>
              <p style={{ fontSize: 12, background: 'var(--bg-subtle)', padding: 10, borderRadius: 6, marginBottom: 0 }}>
                {CANONICAL_PLAN.applicationsAndOutreach.coldEmailTemplate}
              </p>
            </Card>

            <Card>
              <h2 className="section-title" style={{ marginBottom: 8 }}>
                Interview skills to add
              </h2>
              <p className="muted-text" style={{ marginTop: 0 }}>
                {CANONICAL_PLAN.interviewPrep.skillsIntro}
              </p>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Skill</th>
                      <th>When</th>
                      <th>Target</th>
                    </tr>
                  </thead>
                  <tbody>
                    {CANONICAL_PLAN.interviewPrep.skills.map((s) => (
                      <tr key={s.id}>
                        <td>{s.skill}</td>
                        <td>{s.when}</td>
                        <td className="tabular">{s.target}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        </div>
      )}

      {tab === 'notes' && (
        <Card>
          <h2 className="section-title" style={{ marginBottom: 6 }}>
            Source Discrepancies & Preserved Notes
          </h2>
          <p className="muted-text" style={{ marginTop: 0 }}>
            Every discrepancy in Plan, 2027.docx is preserved verbatim in the canonical data rather
            than silently altered.
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {CANONICAL_PLAN.sourceDiscrepancies.map((d) => (
              <div
                key={d.id}
                style={{
                  padding: 12,
                  border: '1px solid var(--border)',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--bg-subtle)'
                }}
              >
                <div style={{ fontWeight: 600, fontSize: 14 }}>{d.title}</div>
                <div className="muted-text" style={{ fontSize: 12, marginTop: 2 }}>
                  {d.sourceLocations}
                </div>
                <div style={{ fontSize: 13, marginTop: 6 }}>{d.summary}</div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {tab === 'personalize' && <PlanOverridesPanel />}
    </>
  );
};
