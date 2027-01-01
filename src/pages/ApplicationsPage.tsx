import React, { useMemo, useState } from 'react';
import { Copy, ExternalLink, Plus, Trash2 } from 'lucide-react';
import { useTracker } from '../data/Repository';
import { CANONICAL_PLAN } from '../plan';
import { ALL_APPLICATION_STAGES } from '../domain/categoryMeta';
import { buildOutreachTemplates } from '../domain/applications/templates';
import { addDaysIst } from '../domain/date/istDate';
import type { ApplicationRecord, ApplicationStage } from '../domain/models';
import { Badge, BottomSheet, Button, Card } from '../ui/components/Primitives';
import { useToast } from '../ui/components/Toast';

export const ApplicationsPage: React.FC = () => {
  const {
    account,
    analytics,
    displayName,
    todayIst,
    upsertApplication,
    deleteApplication
  } = useTracker();
  const { showToast } = useToast();

  const [tab, setTab] = useState<'pipeline' | 'templates' | 'portals'>('pipeline');
  const [stageFilter, setStageFilter] = useState<'all' | ApplicationStage>('all');
  const [query, setQuery] = useState('');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<ApplicationRecord | null>(null);
  const [templateAppId, setTemplateAppId] = useState('');

  // Form state
  const [company, setCompany] = useState('');
  const [role, setRole] = useState('');
  const [roleType, setRoleType] = useState('Intern');
  const [location, setLocation] = useState('');
  const [jobUrl, setJobUrl] = useState('');
  const [stage, setStage] = useState<ApplicationStage>('To research');
  const [replyReceived, setReplyReceived] = useState(false);
  const [appliedAtDate, setAppliedAtDate] = useState('');
  const [deadlineDate, setDeadlineDate] = useState('');
  const [followUpDate, setFollowUpDate] = useState('');
  const [assessmentAt, setAssessmentAt] = useState('');
  const [interviewAt, setInterviewAt] = useState('');
  const [offerAt, setOfferAt] = useState('');
  const [source, setSource] = useState('');
  const [stipendOrCtc, setStipendOrCtc] = useState('');
  const [batchEligibility, setBatchEligibility] = useState('');
  const [contactName, setContactName] = useState('');
  const [contactInfo, setContactInfo] = useState('');
  const [referredBy, setReferredBy] = useState('');
  const [resumeVersion, setResumeVersion] = useState('');
  const [notes, setNotes] = useState('');
  const [interviewNotes, setInterviewNotes] = useState('');
  const [result, setResult] = useState('');

  const allApps = useMemo(
    () =>
      Object.values(account?.applications ?? {}).sort((a, b) => b.updatedAtMs - a.updatedAtMs),
    [account?.applications]
  );

  const filteredApps = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allApps.filter((a) => {
      if (stageFilter !== 'all' && a.stage !== stageFilter) return false;
      if (!q) return true;
      return (
        a.company.toLowerCase().includes(q) ||
        a.role.toLowerCase().includes(q) ||
        (a.location ?? '').toLowerCase().includes(q) ||
        (a.contactName ?? '').toLowerCase().includes(q)
      );
    });
  }, [allApps, stageFilter, query]);

  const dueFollowUps = useMemo(
    () =>
      allApps.filter(
        (a) =>
          a.followUpDate &&
          a.followUpDate <= todayIst &&
          a.stage !== 'Offer' &&
          a.stage !== 'Rejected' &&
          a.stage !== 'Withdrawn'
      ),
    [allApps, todayIst]
  );

  const openNew = () => {
    setEditing(null);
    setCompany('');
    setRole('');
    setRoleType('Intern');
    setLocation('');
    setJobUrl('');
    setStage('Applied');
    setReplyReceived(false);
    setAppliedAtDate(todayIst);
    setDeadlineDate('');
    setFollowUpDate(addDaysIst(todayIst, 5));
    setAssessmentAt('');
    setInterviewAt('');
    setOfferAt('');
    setSource('');
    setStipendOrCtc('');
    setBatchEligibility(String(account?.profile.passingYear ?? 2028));
    setContactName('');
    setContactInfo('');
    setReferredBy('');
    setResumeVersion('');
    setNotes('');
    setInterviewNotes('');
    setResult('');
    setSheetOpen(true);
  };

  const openEdit = (a: ApplicationRecord) => {
    setEditing(a);
    setCompany(a.company);
    setRole(a.role);
    setRoleType(a.roleType ?? '');
    setLocation(a.location ?? '');
    setJobUrl(a.jobUrl ?? '');
    setStage(a.stage);
    setReplyReceived(a.replyReceived);
    setAppliedAtDate(a.appliedAtDate ?? '');
    setDeadlineDate(a.deadlineDate ?? '');
    setFollowUpDate(a.followUpDate ?? '');
    setAssessmentAt(a.assessmentAt ?? '');
    setInterviewAt(a.interviewAt ?? '');
    setOfferAt(a.offerAt ?? '');
    setSource(a.source ?? '');
    setStipendOrCtc(a.stipendOrCtc ?? '');
    setBatchEligibility(a.batchEligibility ?? '');
    setContactName(a.contactName ?? '');
    setContactInfo(a.contactInfo ?? '');
    setReferredBy(a.referredBy ?? '');
    setResumeVersion(a.resumeVersion ?? '');
    setNotes(a.notes ?? '');
    setInterviewNotes(a.interviewNotes ?? '');
    setResult(a.result ?? '');
    setSheetOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!company.trim() || !role.trim()) return;
    await upsertApplication({
      id: editing?.id ?? '',
      company: company.trim(),
      role: role.trim(),
      stage,
      replyReceived,
      ...(roleType.trim() ? { roleType: roleType.trim() } : {}),
      ...(location.trim() ? { location: location.trim() } : {}),
      ...(jobUrl.trim() ? { jobUrl: jobUrl.trim() } : {}),
      ...(appliedAtDate ? { appliedAtDate } : {}),
      ...(deadlineDate ? { deadlineDate } : {}),
      ...(followUpDate ? { followUpDate } : {}),
      ...(assessmentAt ? { assessmentAt } : {}),
      ...(interviewAt ? { interviewAt } : {}),
      ...(offerAt ? { offerAt } : {}),
      ...(source.trim() ? { source: source.trim() } : {}),
      ...(stipendOrCtc.trim() ? { stipendOrCtc: stipendOrCtc.trim() } : {}),
      ...(batchEligibility.trim() ? { batchEligibility: batchEligibility.trim() } : {}),
      ...(contactName.trim() ? { contactName: contactName.trim() } : {}),
      ...(contactInfo.trim() ? { contactInfo: contactInfo.trim() } : {}),
      ...(referredBy.trim() ? { referredBy: referredBy.trim() } : {}),
      ...(resumeVersion.trim() ? { resumeVersion: resumeVersion.trim() } : {}),
      ...(notes.trim() ? { notes: notes.trim() } : {}),
      ...(interviewNotes.trim() ? { interviewNotes: interviewNotes.trim() } : {}),
      ...(result.trim() ? { result: result.trim() } : {}),
      ...(editing ? { createdAtMs: editing.createdAtMs } : {})
    });
    showToast({ message: editing ? 'Application updated' : 'Application added', tone: 'positive' });
    setSheetOpen(false);
  };

  const stats = analytics?.applications;
  const selectedTemplateApp = allApps.find((a) => a.id === templateAppId) ?? null;
  const templates = account
    ? buildOutreachTemplates(account.profile, displayName, selectedTemplateApp)
    : [];

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast({ message: `Copied ${label}`, tone: 'positive' });
    } catch {
      showToast({ message: 'Clipboard unavailable in this browser context', tone: 'warning' });
    }
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Applications & Outreach</h1>
          <p className="page-subtitle">
            10-stage pipeline with explicit reply/event flags, 5-day follow-up reminders, and
            profile-driven templates (Batch {account?.profile.passingYear ?? 2028}).
          </p>
        </div>
        <Button variant="primary" onClick={openNew}>
          <Plus size={15} />
          <span>New Application</span>
        </Button>
      </div>

      {/* Explicit Statistics Strip */}
      {stats && (
        <div className="grid-3">
          <Card>
            <div className="muted-text" style={{ fontSize: 12 }}>Submitted / Total</div>
            <div className="tabular" style={{ fontSize: 20, fontWeight: 700 }}>
              {stats.submittedApplications} / {stats.totalCount}
            </div>
            <div className="muted-text" style={{ fontSize: 12 }}>
              This week: {stats.thisWeekCount}
            </div>
          </Card>
          <Card>
            <div className="muted-text" style={{ fontSize: 12 }}>Replies & Interviews</div>
            <div className="tabular" style={{ fontSize: 20, fontWeight: 700 }}>
              {stats.repliesCount} · {stats.interviewsCount}
            </div>
            <div className="muted-text" style={{ fontSize: 12 }}>
              Reply rate:{' '}
              {stats.replyRatePct !== null
                ? `${stats.repliesCount}/${stats.submittedApplications} (${stats.replyRatePct}%)`
                : '—'}
            </div>
          </Card>
          <Card>
            <div className="muted-text" style={{ fontSize: 12 }}>Assessments & Offers</div>
            <div className="tabular" style={{ fontSize: 20, fontWeight: 700 }}>
              {stats.assessmentsCount} · {stats.offersCount}
            </div>
            <div className="muted-text" style={{ fontSize: 12 }}>
              Offer rate:{' '}
              {stats.offerRatePct !== null
                ? `${stats.offersCount}/${stats.submittedApplications} (${stats.offerRatePct}%)`
                : '—'}
            </div>
          </Card>
        </div>
      )}

      {dueFollowUps.length > 0 && (
        <div className="banner-box" data-tone="warning">
          <strong>Follow-up due ({dueFollowUps.length}):</strong>{' '}
          {dueFollowUps.map((a) => `${a.company} (${a.followUpDate})`).join(', ')}
        </div>
      )}

      <div className="tab-bar" role="tablist">
        <button
          type="button"
          className="tab-btn"
          data-active={tab === 'pipeline' ? 'true' : 'false'}
          onClick={() => setTab('pipeline')}
        >
          Pipeline ({allApps.length})
        </button>
        <button
          type="button"
          className="tab-btn"
          data-active={tab === 'templates' ? 'true' : 'false'}
          onClick={() => setTab('templates')}
        >
          Outreach Templates
        </button>
        <button
          type="button"
          className="tab-btn"
          data-active={tab === 'portals' ? 'true' : 'false'}
          onClick={() => setTab('portals')}
        >
          Canonical Portals
        </button>
      </div>

      {tab === 'pipeline' && (
        <Card>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
            <input
              className="input"
              style={{ flex: '1 1 200px' }}
              type="search"
              placeholder="Search company, role, location..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <select
              className="input"
              style={{ width: 'auto', minWidth: 165 }}
              aria-label="Filter stage"
              value={stageFilter}
              onChange={(e) => setStageFilter(e.target.value as 'all' | ApplicationStage)}
            >
              <option value="all">All 10 stages</option>
              {ALL_APPLICATION_STAGES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          {filteredApps.length === 0 ? (
            <p className="muted-text" style={{ margin: 0 }}>
              No applications in this view yet. Add a company to track deadlines, referrals, and
              5-day follow-ups.
            </p>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Company & Role</th>
                    <th>Stage</th>
                    <th>Applied / Follow-up</th>
                    <th>Signals</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredApps.map((app) => (
                    <tr key={app.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{app.company}</div>
                        <div className="muted-text" style={{ fontSize: 12 }}>
                          {app.role}
                          {app.location ? ` · ${app.location}` : ''}
                        </div>
                        {app.jobUrl && (
                          <a
                            href={app.jobUrl}
                            target="_blank"
                            rel="noreferrer"
                            style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12 }}
                          >
                            <span>Job Link</span>
                            <ExternalLink size={11} />
                          </a>
                        )}
                      </td>
                      <td>
                        <Badge
                          tone={
                            app.stage === 'Offer'
                              ? 'positive'
                              : app.stage === 'Rejected' || app.stage === 'Withdrawn'
                                ? 'danger'
                                : app.stage === 'Interview' || app.stage === 'Assessment'
                                  ? 'accent'
                                  : 'neutral'
                          }
                        >
                          {app.stage}
                        </Badge>
                      </td>
                      <td className="tabular" style={{ fontSize: 12 }}>
                        <div>Applied: {app.appliedAtDate ?? '—'}</div>
                        <div>Follow-up: {app.followUpDate ?? '—'}</div>
                      </td>
                      <td>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                          {app.replyReceived && <Badge tone="positive">Reply</Badge>}
                          {app.assessmentAt && <Badge tone="accent">OA</Badge>}
                          {app.interviewAt && <Badge tone="accent">Interview</Badge>}
                          {app.offerAt && <Badge tone="positive">Offer</Badge>}
                        </div>
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: 4 }}>
                          <Button
                            variant="secondary"
                            style={{ minHeight: 28, padding: '0 8px', fontSize: 12 }}
                            onClick={() => openEdit(app)}
                          >
                            Edit
                          </Button>
                          <Button
                            variant="ghost"
                            iconOnly
                            style={{ minHeight: 28, minWidth: 28 }}
                            aria-label={`Delete ${app.company}`}
                            onClick={() => void deleteApplication(app.id)}
                          >
                            <Trash2 size={13} />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {tab === 'templates' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <Card>
            <label className="field">
              <span className="field-label">Pre-fill with application (optional)</span>
              <select
                className="input"
                value={templateAppId}
                onChange={(e) => setTemplateAppId(e.target.value)}
              >
                <option value="">Generic template (placeholders)</option>
                {allApps.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.company} — {a.role}
                  </option>
                ))}
              </select>
            </label>
          </Card>

          <div className="grid-2">
            {templates.map((tpl) => (
              <Card key={tpl.id}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <h2 className="section-title">{tpl.title}</h2>
                  <Button
                    variant="secondary"
                    style={{ minHeight: 28, padding: '0 8px', fontSize: 12 }}
                    onClick={() => void copyText(`${tpl.subject}\n\n${tpl.body}`, tpl.title)}
                  >
                    <Copy size={13} />
                    <span>Copy</span>
                  </Button>
                </div>
                <div className="muted-text" style={{ fontSize: 12, marginBottom: 6 }}>
                  <strong>Subject:</strong> {tpl.subject}
                </div>
                <pre
                  style={{
                    whiteSpace: 'pre-wrap',
                    fontFamily: 'var(--font-sans)',
                    fontSize: 12,
                    margin: 0,
                    padding: 10,
                    background: 'var(--bg-subtle)',
                    borderRadius: 'var(--radius-md)'
                  }}
                >
                  {tpl.body}
                </pre>
              </Card>
            ))}
          </div>
        </div>
      )}

      {tab === 'portals' && (
        <>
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
      )}

      {/* Add / Edit Application Sheet */}
      <BottomSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={editing ? `Edit ${editing.company}` : 'New Application'}
      >
        <form onSubmit={(e) => void handleSave(e)} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="grid-2" style={{ gap: 10 }}>
            <label className="field">
              <span className="field-label">Company *</span>
              <input required className="input" value={company} onChange={(e) => setCompany(e.target.value)} />
            </label>
            <label className="field">
              <span className="field-label">Role *</span>
              <input required className="input" value={role} onChange={(e) => setRole(e.target.value)} />
            </label>
          </div>
          <div className="grid-2" style={{ gap: 10 }}>
            <label className="field">
              <span className="field-label">Stage</span>
              <select
                className="input"
                value={stage}
                onChange={(e) => setStage(e.target.value as ApplicationStage)}
              >
                {ALL_APPLICATION_STAGES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field-label">Location</span>
              <input className="input" value={location} onChange={(e) => setLocation(e.target.value)} />
            </label>
          </div>
          <div className="grid-2" style={{ gap: 10 }}>
            <label className="field">
              <span className="field-label">Role type</span>
              <input className="input" value={roleType} onChange={(e) => setRoleType(e.target.value)} />
            </label>
            <label className="field">
              <span className="field-label">Job link</span>
              <input className="input" type="url" value={jobUrl} onChange={(e) => setJobUrl(e.target.value)} />
            </label>
          </div>
          <div className="grid-3" style={{ gap: 8 }}>
            <label className="field">
              <span className="field-label">Applied date</span>
              <input className="input tabular" type="date" value={appliedAtDate} onChange={(e) => setAppliedAtDate(e.target.value)} />
            </label>
            <label className="field">
              <span className="field-label">Deadline</span>
              <input className="input tabular" type="date" value={deadlineDate} onChange={(e) => setDeadlineDate(e.target.value)} />
            </label>
            <label className="field">
              <span className="field-label">Follow-up date</span>
              <input className="input tabular" type="date" value={followUpDate} onChange={(e) => setFollowUpDate(e.target.value)} />
            </label>
          </div>
          <div className="grid-3" style={{ gap: 8 }}>
            <label className="field">
              <span className="field-label">Assessment date</span>
              <input className="input tabular" type="date" value={assessmentAt} onChange={(e) => setAssessmentAt(e.target.value)} />
            </label>
            <label className="field">
              <span className="field-label">Interview date</span>
              <input className="input tabular" type="date" value={interviewAt} onChange={(e) => setInterviewAt(e.target.value)} />
            </label>
            <label className="field">
              <span className="field-label">Offer date</span>
              <input className="input tabular" type="date" value={offerAt} onChange={(e) => setOfferAt(e.target.value)} />
            </label>
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
            <input
              type="checkbox"
              checked={replyReceived}
              onChange={(e) => setReplyReceived(e.target.checked)}
            />
            <span>Reply received (counted explicitly in Reply Rate)</span>
          </label>
          <div className="grid-2" style={{ gap: 10 }}>
            <label className="field">
              <span className="field-label">Source / Portal</span>
              <input className="input" value={source} onChange={(e) => setSource(e.target.value)} />
            </label>
            <label className="field">
              <span className="field-label">Stipend / CTC</span>
              <input className="input" value={stipendOrCtc} onChange={(e) => setStipendOrCtc(e.target.value)} />
            </label>
          </div>
          <div className="grid-2" style={{ gap: 10 }}>
            <label className="field">
              <span className="field-label">Batch / Eligibility</span>
              <input className="input" value={batchEligibility} onChange={(e) => setBatchEligibility(e.target.value)} />
            </label>
            <label className="field">
              <span className="field-label">Resume version</span>
              <input className="input" value={resumeVersion} onChange={(e) => setResumeVersion(e.target.value)} />
            </label>
          </div>
          <div className="grid-3" style={{ gap: 8 }}>
            <label className="field">
              <span className="field-label">Contact name</span>
              <input className="input" value={contactName} onChange={(e) => setContactName(e.target.value)} />
            </label>
            <label className="field">
              <span className="field-label">Contact info</span>
              <input className="input" value={contactInfo} onChange={(e) => setContactInfo(e.target.value)} />
            </label>
            <label className="field">
              <span className="field-label">Referred by</span>
              <input className="input" value={referredBy} onChange={(e) => setReferredBy(e.target.value)} />
            </label>
          </div>
          <label className="field">
            <span className="field-label">Notes</span>
            <textarea className="input" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label">Interview notes</span>
            <textarea className="input" rows={2} value={interviewNotes} onChange={(e) => setInterviewNotes(e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label">Result (explicit outcome)</span>
            <input className="input" value={result} onChange={(e) => setResult(e.target.value)} />
          </label>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <Button type="button" variant="secondary" onClick={() => setSheetOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              Save Application
            </Button>
          </div>
        </form>
      </BottomSheet>
    </>
  );
};
