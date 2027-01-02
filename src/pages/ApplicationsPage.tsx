import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Check, Copy, ExternalLink, Plus, Trash2, X } from 'lucide-react';
import { PLAN, type PlanRun } from '../plan';
import { useStore } from '../data/store';
import { addDays, formatDayMonth, getWeekInfo } from '../domain/calculations';
import type { ApplicationRecord, ApplicationStage } from '../domain/types';

const STAGES: ApplicationStage[] = ['To apply', 'Applied', 'Assessment', 'Interview', 'Offer', 'Rejected'];

type AppTab = 'list' | 'sources' | 'templates';

const RunsInline: React.FC<{ runs?: PlanRun[]; fallback: string }> = ({ runs, fallback }) => {
  if (!runs || runs.length === 0) return <>{fallback}</>;
  return (
    <>
      {runs.map((r, i) =>
        r.url ? (
          <a key={i} href={r.url} target="_blank" rel="noreferrer" className="underline" style={{ color: 'var(--accent)' }}>
            {r.text}
          </a>
        ) : (
          <React.Fragment key={i}>{r.text}</React.Fragment>
        )
      )}
    </>
  );
};

function getBlockText(id: string): string {
  const b = PLAN.documentBlocks.find((x) => x.id === id);
  return b && b.kind !== 'table' ? b.text : '';
}

const HOW_TO_STEPS = ['blk-065', 'blk-066', 'blk-067', 'blk-068', 'blk-069', 'blk-070'].map(getBlockText);
const WEEKLY_RHYTHM = getBlockText('blk-071');

function stageStyle(stage: ApplicationStage): { bg: string; color: string } {
  if (stage === 'Offer' || stage === 'Interview') return { bg: 'var(--ok-soft)', color: 'var(--ok)' };
  if (stage === 'Assessment' || stage === 'Applied') return { bg: 'var(--accent-soft)', color: 'var(--accent)' };
  if (stage === 'Rejected') return { bg: 'var(--danger-soft)', color: 'var(--danger)' };
  return { bg: 'var(--surface-muted)', color: 'var(--text-secondary)' };
}

export const ApplicationsPage: React.FC = () => {
  const { data, today, loadApplications, saveApplication, deleteApplication, isPreview } = useStore();
  const [searchParams, setSearchParams] = useSearchParams();

  const rawTab = searchParams.get('tab') as AppTab | null;
  const tab: AppTab = rawTab === 'sources' || rawTab === 'templates' ? rawTab : 'list';
  const openId = searchParams.get('open');

  const [query, setQuery] = useState('');
  const [stageFilter, setStageFilter] = useState<'all' | ApplicationStage>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Partial<ApplicationRecord> | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isPreview) {
      void loadApplications();
    }
  }, [isPreview, loadApplications]);

  useEffect(() => {
    if (openId === 'new') {
      setDraft({
        company: '',
        role: '',
        link: '',
        source: '',
        stage: 'To apply',
        appliedDate: '',
        followUpDate: '',
        referrals: '',
        referralStatus: '',
        checklist: [false, false, false, false, false, false],
        notes: ''
      });
    } else if (openId && data.applications[openId]) {
      setDraft({ ...data.applications[openId]! });
    } else if (!openId) {
      setDraft(null);
    }
  }, [openId, data.applications]);

  const setTab = (next: AppTab) => {
    const params = new URLSearchParams(searchParams);
    params.set('tab', next);
    params.delete('open');
    setSearchParams(params, { replace: true });
  };

  const openEditor = (id: string) => {
    const params = new URLSearchParams(searchParams);
    params.set('tab', 'list');
    params.set('open', id);
    setSearchParams(params, { replace: true });
  };

  const closeEditor = () => {
    const params = new URLSearchParams(searchParams);
    params.delete('open');
    setSearchParams(params, { replace: true });
  };

  const week = useMemo(() => getWeekInfo(today), [today]);
  const weekAppTarget = useMemo(() => {
    if (!week.inPlanTable) return 0;
    const row = PLAN.tables.weekByWeek.rows[week.weekNumber - 1];
    const txt = (row?.cells[6]?.text ?? '').trim();
    return /^\d+$/.test(txt) ? Number(txt) : txt.toLowerCase() === 'resume' ? 1 : 0;
  }, [week]);

  const allApps = useMemo(
    () => Object.values(data.applications).sort((a, b) => b.updatedAt - a.updatedAt),
    [data.applications]
  );

  const appliedThisWeek = useMemo(
    () =>
      allApps.filter(
        (a) => a.appliedDate && a.appliedDate >= week.start && a.appliedDate <= week.end
      ).length,
    [allApps, week]
  );

  const referralsThisWeek = useMemo(
    () =>
      allApps.filter(
        (a) =>
          Boolean(a.referrals?.trim()) &&
          ((a.appliedDate && a.appliedDate >= week.start && a.appliedDate <= week.end) ||
            (!a.appliedDate && a.stage !== 'To apply'))
      ).length,
    [allApps, week]
  );

  const filteredApps = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allApps.filter((a) => {
      if (stageFilter !== 'all' && a.stage !== stageFilter) return false;
      if (
        q &&
        !a.company.toLowerCase().includes(q) &&
        !a.role.toLowerCase().includes(q) &&
        !(a.source ?? '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [allApps, query, stageFilter]);

  const passingYear = String(data.profile.passingYear || 2028);
  const referralTemplate = getBlockText('blk-072').replace(/^Referral message:\s*/i, '').replace(/2028/g, passingYear);
  const coldEmailTemplate = getBlockText('blk-073').replace(/^Cold email to a startup:\s*/i, '').replace(/2028/g, passingYear);

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Clipboard may be unavailable in headless test context
    }
    setCopiedId(id);
    window.setTimeout(() => setCopiedId(null), 1800);
  };

  const handleStageQuickChange = async (app: ApplicationRecord, stage: ApplicationStage) => {
    const appliedDate = app.appliedDate || (stage === 'Applied' ? today : '');
    const followUpDate =
      app.followUpDate || (stage === 'Applied' && appliedDate ? addDays(appliedDate, 5) : '');
    await saveApplication({
      ...app,
      stage,
      ...(appliedDate ? { appliedDate } : {}),
      ...(followUpDate ? { followUpDate } : {})
    });
  };

  const handleSaveDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft?.company?.trim() || !draft?.role?.trim()) return;
    setSaving(true);
    try {
      const stage = draft.stage ?? 'To apply';
      const appliedDate = draft.appliedDate || (stage === 'Applied' ? today : '');
      const followUpDate =
        draft.followUpDate || (appliedDate ? addDays(appliedDate, 5) : '');
      await saveApplication({
        ...(draft.id ? { id: draft.id } : {}),
        company: draft.company,
        role: draft.role,
        link: draft.link?.trim() || undefined,
        source: draft.source?.trim() || undefined,
        stage,
        appliedDate: appliedDate || undefined,
        followUpDate: followUpDate || undefined,
        referrals: draft.referrals?.trim() || undefined,
        referralStatus: draft.referralStatus?.trim() || undefined,
        checklist: draft.checklist ?? [false, false, false, false, false, false],
        notes: draft.notes?.trim() || undefined
      });
      closeEditor();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="t-24 font-semibold" style={{ color: 'var(--text)' }}>
          Applications
        </h1>
        <button
          type="button"
          onClick={() => openEditor('new')}
          className="tap-target px-3 rounded-[10px] inline-flex items-center gap-1 t-13 font-medium cursor-pointer"
          style={{ background: 'var(--accent)', color: 'var(--accent-text)', border: 'none' }}
        >
          <Plus size={16} /> Add
        </button>
      </div>

      {/* This week summary + Fri/Sat/Sun rhythm */}
      <section className="surface-card p-3 flex flex-col gap-1.5" aria-label="This week applications">
        <div className="flex items-center justify-between gap-2 t-15">
          <span className="font-semibold" style={{ color: 'var(--text)' }}>
            This week
          </span>
          <span className="t-13" style={{ color: 'var(--text-secondary)' }}>
            {appliedThisWeek} / {weekAppTarget} applied · {referralsThisWeek} {referralsThisWeek === 1 ? 'referral' : 'referrals'}
          </span>
        </div>
        <p className="t-13" style={{ color: 'var(--text-secondary)' }}>
          {WEEKLY_RHYTHM}
        </p>
      </section>

      <div className="grid grid-cols-3 gap-1.5" role="tablist" aria-label="Applications tabs">
        {([
          { id: 'list', label: 'Applications' },
          { id: 'sources', label: 'Where to apply' },
          { id: 'templates', label: 'Templates' }
        ] as const).map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(t.id)}
              className="tap-target px-2 rounded-[10px] t-13 font-medium cursor-pointer text-center"
              style={{
                background: active ? 'var(--accent-soft)' : 'var(--surface)',
                color: active ? 'var(--accent)' : 'var(--text-secondary)',
                border: `1px solid ${active ? 'var(--accent)' : 'var(--border)'}`
              }}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* 1. List */}
      {tab === 'list' && (
        <div className="flex flex-col gap-3">
          {allApps.length === 0 ? (
            <div className="surface-card p-6 flex flex-col items-center text-center gap-3">
              <p className="t-15 font-medium" style={{ color: 'var(--text)' }}>
                No applications yet
              </p>
              <p className="t-13" style={{ color: 'var(--text-secondary)' }}>
                Track each role, referral, and 5-day follow-up in one place.
              </p>
              <button
                type="button"
                onClick={() => openEditor('new')}
                className="tap-target px-4 rounded-[10px] t-15 font-medium cursor-pointer"
                style={{ background: 'var(--accent)', color: 'var(--accent-text)', border: 'none' }}
              >
                Add first application
              </button>
            </div>
          ) : (
            <>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search company or role"
                  className="tap-target flex-1 min-w-0 px-3 rounded-[10px]"
                  style={{ background: 'var(--surface)', color: 'var(--text)', border: '1px solid var(--border)' }}
                />
                <select
                  aria-label="Filter by stage"
                  value={stageFilter}
                  onChange={(e) => setStageFilter(e.target.value as 'all' | ApplicationStage)}
                  className="tap-target px-2 rounded-[10px] t-13"
                  style={{ background: 'var(--surface)', color: 'var(--text)', border: '1px solid var(--border)' }}
                >
                  <option value="all">All stages</option>
                  {STAGES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-2">
                {filteredApps.map((app) => {
                  const sc = stageStyle(app.stage);
                  const followUpDue =
                    Boolean(app.followUpDate) &&
                    app.followUpDate! <= today &&
                    app.stage !== 'Offer' &&
                    app.stage !== 'Rejected';
                  const checkedCount = (app.checklist ?? []).filter(Boolean).length;
                  return (
                    <div key={app.id} className="surface-card p-3 flex flex-col gap-2">
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => openEditor(app.id)}
                          className="min-w-0 flex-1 text-left cursor-pointer"
                          style={{ background: 'transparent', border: 'none', padding: 0 }}
                        >
                          <p className="t-15 font-semibold break-words" style={{ color: 'var(--text)' }}>
                            {app.company}
                          </p>
                          <p className="t-13 break-words" style={{ color: 'var(--text-secondary)' }}>
                            {app.role}
                            {app.source ? ` · ${app.source}` : ''}
                          </p>
                        </button>
                        <select
                          aria-label={`Stage for ${app.company}`}
                          value={app.stage}
                          onChange={(e) => void handleStageQuickChange(app, e.target.value as ApplicationStage)}
                          className="tap-target px-2 rounded-[8px] t-13 font-medium shrink-0 cursor-pointer"
                          style={{ background: sc.bg, color: sc.color, border: 'none' }}
                        >
                          {STAGES.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 t-13" style={{ color: 'var(--text-secondary)' }}>
                        {app.appliedDate && <span>Applied {formatDayMonth(app.appliedDate)}</span>}
                        {app.followUpDate && (
                          <span style={{ color: followUpDue ? 'var(--warn)' : 'var(--text-secondary)', fontWeight: followUpDue ? 600 : 400 }}>
                            {followUpDue ? `Follow-up due ${formatDayMonth(app.followUpDate)}` : `Follow-up ${formatDayMonth(app.followUpDate)}`}
                          </span>
                        )}
                        {app.referrals && <span>Referral: {app.referralStatus || app.referrals}</span>}
                        <span>Steps {checkedCount}/6</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* 2. Where to apply */}
      {tab === 'sources' && (
        <div className="surface-card divide-y" style={{ borderColor: 'var(--border)' }}>
          {PLAN.tables.whereToApply.rows.map((row) => (
            <div key={row.id} className="p-3 flex flex-col gap-1 t-13" style={{ borderColor: 'var(--border)' }}>
              {row.cells.map((cell, ci) => (
                <div key={ci} className="break-words">
                  <span className="font-medium" style={{ color: 'var(--text-secondary)' }}>
                    {PLAN.tables.whereToApply.headers[ci]}:{' '}
                  </span>
                  <span style={{ color: 'var(--text)' }}>
                    <RunsInline runs={cell.runs} fallback={cell.text} />
                  </span>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}

      {/* 3. Templates */}
      {tab === 'templates' && (
        <div className="flex flex-col gap-3">
          {[
            { id: 'ref', title: 'Referral message', text: referralTemplate },
            { id: 'cold', title: 'Cold email to a startup', text: coldEmailTemplate }
          ].map((tpl) => (
            <section key={tpl.id} className="surface-card p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="t-15 font-semibold" style={{ color: 'var(--text)' }}>
                  {tpl.title}
                </h2>
                <button
                  type="button"
                  onClick={() => void handleCopy(tpl.id, tpl.text)}
                  className="tap-target px-3 rounded-[10px] inline-flex items-center gap-1.5 t-13 font-medium cursor-pointer"
                  style={{ background: 'var(--accent-soft)', color: 'var(--accent)', border: 'none' }}
                >
                  {copiedId === tpl.id ? <><Check size={14} /> Copied</> : <><Copy size={14} /> Copy</>}
                </button>
              </div>
              <p className="t-15 leading-relaxed whitespace-pre-wrap break-words" style={{ color: 'var(--text)' }}>
                {tpl.text}
              </p>
            </section>
          ))}
        </div>
      )}

      {/* Application detail / edit sheet */}
      {draft && (
        <div
          className="fixed inset-0 z-40 flex items-end md:items-center justify-center p-0 md:p-4"
          style={{ background: 'rgba(15,20,30,0.45)' }}
          role="dialog"
          aria-modal="true"
          aria-label={draft.id ? draft.company : 'Add application'}
          onClick={closeEditor}
        >
          <form
            onSubmit={handleSaveDraft}
            onClick={(e) => e.stopPropagation()}
            className="surface-card w-full max-w-lg rounded-b-none md:rounded-[10px] p-4 flex flex-col gap-3 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="t-18 font-semibold" style={{ color: 'var(--text)' }}>
                {draft.id ? draft.company : 'Add application'}
              </h2>
              <button
                type="button"
                onClick={closeEditor}
                aria-label="Close"
                className="tap-target inline-flex items-center justify-center rounded-[10px] cursor-pointer"
                style={{ background: 'transparent', color: 'var(--text-secondary)', border: 'none' }}
              >
                <X size={20} />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2">
              <input
                type="text"
                required
                placeholder="Company"
                value={draft.company ?? ''}
                onChange={(e) => setDraft({ ...draft, company: e.target.value })}
                className="tap-target px-3 rounded-[10px]"
                style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
              />
              <input
                type="text"
                required
                placeholder="Role"
                value={draft.role ?? ''}
                onChange={(e) => setDraft({ ...draft, role: e.target.value })}
                className="tap-target px-3 rounded-[10px]"
                style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
              />
              <div className="flex gap-2">
                <input
                  type="url"
                  placeholder="Job link (optional)"
                  value={draft.link ?? ''}
                  onChange={(e) => setDraft({ ...draft, link: e.target.value })}
                  className="tap-target flex-1 min-w-0 px-3 rounded-[10px]"
                  style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
                />
                {draft.link && (
                  <a
                    href={draft.link}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="Open job link"
                    className="tap-target px-3 rounded-[10px] inline-flex items-center justify-center"
                    style={{ background: 'var(--surface-muted)', color: 'var(--text)' }}
                  >
                    <ExternalLink size={16} />
                  </a>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  placeholder="Source"
                  value={draft.source ?? ''}
                  onChange={(e) => setDraft({ ...draft, source: e.target.value })}
                  className="tap-target px-3 rounded-[10px]"
                  style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
                />
                <select
                  aria-label="Application stage"
                  value={draft.stage ?? 'To apply'}
                  onChange={(e) => setDraft({ ...draft, stage: e.target.value as ApplicationStage })}
                  className="tap-target px-3 rounded-[10px]"
                  style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
                >
                  {STAGES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="flex flex-col gap-1">
                  <label htmlFor="app-applied" className="t-13" style={{ color: 'var(--text-secondary)' }}>
                    Applied date
                  </label>
                  <input
                    id="app-applied"
                    type="date"
                    value={draft.appliedDate ?? ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDraft({
                        ...draft,
                        appliedDate: val,
                        followUpDate: val ? addDays(val, 5) : draft.followUpDate ?? ''
                      });
                    }}
                    className="tap-target px-3 rounded-[10px]"
                    style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="app-followup" className="t-13" style={{ color: 'var(--text-secondary)' }}>
                    Follow-up date
                  </label>
                  <input
                    id="app-followup"
                    type="date"
                    value={draft.followUpDate ?? ''}
                    onChange={(e) => setDraft({ ...draft, followUpDate: e.target.value })}
                    className="tap-target px-3 rounded-[10px]"
                    style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  placeholder="Referral people"
                  value={draft.referrals ?? ''}
                  onChange={(e) => setDraft({ ...draft, referrals: e.target.value })}
                  className="tap-target px-3 rounded-[10px]"
                  style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
                />
                <input
                  type="text"
                  placeholder="Referral status"
                  value={draft.referralStatus ?? ''}
                  onChange={(e) => setDraft({ ...draft, referralStatus: e.target.value })}
                  className="tap-target px-3 rounded-[10px]"
                  style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
                />
              </div>
              <textarea
                rows={2}
                placeholder="Notes"
                value={draft.notes ?? ''}
                onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                className="px-3 py-2 rounded-[10px] resize-y"
                style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
              />
            </div>

            {/* 6 how-to steps checklist per application */}
            <div className="flex flex-col gap-1 border-t pt-2" style={{ borderColor: 'var(--border)' }}>
              <p className="t-13 font-semibold" style={{ color: 'var(--text)' }}>
                How to apply checklist
              </p>
              {HOW_TO_STEPS.map((stepText, idx) => {
                const list = draft.checklist ?? [false, false, false, false, false, false];
                const checked = Boolean(list[idx]);
                return (
                  <label key={idx} className="tap-target flex items-start gap-2 py-1 cursor-pointer t-13" style={{ color: 'var(--text)' }}>
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={checked}
                      onChange={() => {
                        const next = [...list];
                        while (next.length < 6) next.push(false);
                        next[idx] = !checked;
                        setDraft({ ...draft, checklist: next });
                      }}
                    />
                    <span>{stepText}</span>
                  </label>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              {draft.id ? (
                <button
                  type="button"
                  onClick={() => {
                    const id = draft.id!;
                    void deleteApplication(id).then(closeEditor);
                  }}
                  className="tap-target px-3 rounded-[10px] inline-flex items-center gap-1 t-13 cursor-pointer"
                  style={{ background: 'transparent', color: 'var(--danger)', border: 'none' }}
                >
                  <Trash2 size={15} /> Delete
                </button>
              ) : (
                <span />
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={closeEditor}
                  className="tap-target px-4 rounded-[10px] cursor-pointer"
                  style={{ background: 'var(--surface-muted)', color: 'var(--text)', border: 'none' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="tap-target px-4 rounded-[10px] font-medium cursor-pointer"
                  style={{ background: 'var(--accent)', color: 'var(--accent-text)', border: 'none' }}
                >
                  {saving ? 'Saving...' : 'Save'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
