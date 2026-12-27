import { useMemo, useState } from 'react';
import { Copy, Check, Plus, Edit2, Trash2 } from 'lucide-react';
import { useTracker } from '../data/repository';
import { daysBetweenIST, todayIST } from '../engine/dates';
import type { ApplicationLog, ApplicationStage } from '../types/logs';
import { Button } from '../ui/Button';
import { Input, Select, Textarea } from '../ui/Input';
import { Sheet } from '../ui/Sheet';
import { EmptyState } from '../ui/EmptyState';
import { useToast } from '../ui/Toast';

const STAGES: { key: ApplicationStage; label: string }[] = [
  { key: 'to_apply', label: 'To apply' },
  { key: 'applied', label: 'Applied' },
  { key: 'referral_asked', label: 'Referral asked' },
  { key: 'oa', label: 'OA' },
  { key: 'interview', label: 'Interview' },
  { key: 'offer', label: 'Offer' },
  { key: 'rejected', label: 'Rejected' },
];

export function ApplicationsPage() {
  const { db, displayName, passingYear, upsertLog, deleteLog } = useTracker();
  const { showToast } = useToast();
  const today = todayIST();
  const followUpDays = db.settings.thresholds.followUpDays || 5;

  const senderName = displayName || '[Your Name]';
  const shortYear = String(passingYear).slice(-2);

  const coldEmailTemplate = `Subject: B.Tech CSE '${shortYear} ([CGPA], [Notable Achievement]) — SWE Intern / SDE-1

Hi [Name],

I'm ${senderName}, a pre-final year CSE student (${passingYear} grad, [CGPA], 450+ DSA in C++, MERN stack). I recently shipped [Project Name] ([Live Link]).

I noticed [Company] is hiring for [Role]. I'd love 15 minutes or a referral if my background fits—my resume is attached.

Best,
${senderName}`;

  const referralTemplate = `Hi [Name], hope you're doing well! I'm applying for [Role] ([Job ID/Link]) at [Company]. I'm a ${passingYear} CSE grad ([CGPA], C++ DSA + MERN). Here is my live project: [Live Link]. If you're open to referring me, I'd really appreciate it.`;

  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState('');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<ApplicationLog | null>(null);

  const [company, setCompany] = useState('');
  const [role, setRole] = useState('');
  const [tier, setTier] = useState<ApplicationLog['tier']>('20+_LPA');
  const [channel, setChannel] = useState<ApplicationLog['channel']>('off_campus');
  const [stage, setStage] = useState<ApplicationStage>('applied');
  const [link, setLink] = useState('');
  const [referralContact, setReferralContact] = useState('');
  const [notes, setNotes] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const apps = useMemo(
    () =>
      Object.values(db.logs.applications || {}).sort(
        (a, b) => Number(b.updatedAt) - Number(a.updatedAt)
      ),
    [db.logs.applications]
  );

  const filteredApps = useMemo(() => {
    const q = search.trim().toLowerCase();
    return apps.filter((a) => {
      if (stageFilter && a.stage !== stageFilter) return false;
      if (q && !`${a.company} ${a.role} ${a.notes || ''}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [apps, search, stageFilter]);

  const dueFollowUps = useMemo(
    () =>
      apps.filter((a) => {
        if (!['applied', 'referral_asked'].includes(a.stage)) return false;
        const refDate = a.lastFollowUpDate || a.appliedDate;
        if (!refDate) return false;
        return daysBetweenIST(refDate, today) >= followUpDays;
      }),
    [apps, today, followUpDays]
  );

  const openEditor = (app?: ApplicationLog) => {
    if (app) {
      setEditing(app);
      setCompany(app.company);
      setRole(app.role);
      setTier(app.tier);
      setChannel(app.channel);
      setStage(app.stage);
      setLink(app.link || '');
      setReferralContact(app.referralContact || '');
      setNotes(app.notes || '');
    } else {
      setEditing(null);
      setCompany('');
      setRole('');
      setTier('20+_LPA');
      setChannel('off_campus');
      setStage('applied');
      setLink('');
      setReferralContact('');
      setNotes('');
    }
    setSheetOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!company.trim() || !role.trim()) return;
    const now = Date.now();
    const id = editing?.id || `app_${now.toString(36)}`;
    await upsertLog('applications', id, {
      id,
      company: company.trim(),
      role: role.trim(),
      tier,
      channel,
      stage,
      appliedDate:
        editing?.appliedDate || (stage === 'to_apply' ? undefined : today),
      lastFollowUpDate: editing?.lastFollowUpDate,
      link: link.trim(),
      referralContact: referralContact.trim(),
      notes: notes.trim(),
      createdAt: editing?.createdAt || now,
      updatedAt: now,
    });
    setSheetOpen(false);
    showToast(editing ? 'Application updated' : 'Application added', {
      tone: 'success',
    });
  };

  const copyTemplate = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[var(--border)]">
        <div>
          <h1 className="text-[24px] font-semibold tracking-tight">Applications</h1>
          <p className="text-[13px] text-[var(--text-muted)]">
            {apps.length} total · Follow-up alerts after {followUpDays} days.
          </p>
        </div>
        <Button variant="primary" onClick={() => openEditor()}>
          <Plus className="w-4 h-4" /> Add application
        </Button>
      </header>

      {dueFollowUps.length > 0 && (
        <section className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius)] p-4 space-y-2">
          <div className="text-[15px] font-medium">
            Follow-up due ({dueFollowUps.length})
          </div>
          <div className="divide-y divide-[var(--border)] text-[13px]">
            {dueFollowUps.map((a) => (
              <div key={a.id} className="py-2 flex items-center justify-between gap-2">
                <span>
                  <strong>{a.company}</strong> — {a.role} (since{' '}
                  {a.lastFollowUpDate || a.appliedDate})
                </span>
                <Button
                  size="sm"
                  onClick={() =>
                    void upsertLog('applications', a.id, {
                      ...a,
                      lastFollowUpDate: today,
                      updatedAt: Date.now(),
                    }).then(() => showToast('Marked followed up', { tone: 'success' }))
                  }
                >
                  Mark followed up
                </Button>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <div className="sm:col-span-2">
          <Input
            type="search"
            placeholder="Search company, role, notes..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Select value={stageFilter} onChange={(e) => setStageFilter(e.target.value)}>
          <option value="">All stages</option>
          {STAGES.map((s) => (
            <option key={s.key} value={s.key}>
              {s.label}
            </option>
          ))}
        </Select>
      </div>

      {filteredApps.length === 0 ? (
        <EmptyState
          title="No applications match"
          description="Add your first application or clear the filter."
        />
      ) : (
        <div className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius)] overflow-x-auto">
          <table className="block md:table w-full text-left border-collapse text-[13px]">
            <thead className="hidden md:table-header-group">
              <tr className="border-b border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-muted)]">
                <th className="py-2.5 px-3 font-medium">Company</th>
                <th className="py-2.5 px-3 font-medium">Role</th>
                <th className="py-2.5 px-3 font-medium">Tier</th>
                <th className="py-2.5 px-3 font-medium">Stage</th>
                <th className="py-2.5 px-3 font-medium">Applied</th>
                <th className="py-2.5 px-3"></th>
              </tr>
            </thead>
            <tbody className="block md:table-row-group divide-y divide-[var(--border)]">
              {filteredApps.map((a) => (
                <tr
                  key={a.id}
                  className="grid grid-cols-[1fr_auto] items-center gap-x-2 gap-y-1.5 p-3 md:table-row md:p-0 hover:bg-[var(--surface-subtle)]"
                >
                  <td className="font-medium break-words md:py-2.5 md:px-3 md:order-none order-1">
                    {a.company}
                  </td>
                  <td className="text-[var(--text-muted)] md:text-[var(--text)] col-span-2 md:py-2.5 md:px-3 md:order-none order-3 break-words">
                    {a.role}
                  </td>
                  <td className="tabular text-[var(--text-muted)] md:py-2.5 md:px-3 md:order-none order-4">
                    {a.tier.replace(/_/g, ' ')}
                  </td>
                  <td className="md:py-2.5 md:px-3 md:order-none order-5">
                    <Select
                      value={a.stage}
                      onChange={(e) =>
                        void upsertLog('applications', a.id, {
                          ...a,
                          stage: e.target.value as ApplicationStage,
                          appliedDate:
                            e.target.value !== 'to_apply' && !a.appliedDate
                              ? today
                              : a.appliedDate,
                          updatedAt: Date.now(),
                        })
                      }
                    >
                      {STAGES.map((s) => (
                        <option key={s.key} value={s.key}>
                          {s.label}
                        </option>
                      ))}
                    </Select>
                  </td>
                  <td className="tabular text-[var(--text-muted)] md:py-2.5 md:px-3 md:order-none order-6 justify-self-end md:text-left">
                    {a.appliedDate || '—'}
                  </td>
                  <td className="md:py-2.5 md:px-3 text-right whitespace-nowrap md:order-none order-2 justify-self-end">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => openEditor(a)}
                      title="Edit application"
                      aria-label="Edit application"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        const snapshot = a;
                        void deleteLog('applications', a.id).then(() =>
                          showToast(`Deleted "${snapshot.company}"`, {
                            onUndo: () => upsertLog('applications', snapshot.id, snapshot),
                          })
                        );
                      }}
                      title="Delete application"
                      aria-label="Delete application"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Templates */}
      <div className="grid sm:grid-cols-2 gap-4">
        <section className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius)] p-4 space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-[15px] font-medium">Cold email (&lt;120 words)</h2>
            <Button
              size="sm"
              onClick={() => void copyTemplate('cold', coldEmailTemplate)}
            >
              {copiedKey === 'cold' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[var(--status-green)]" /> Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" /> Copy
                </>
              )}
            </Button>
          </div>
          <pre className="text-[13px] text-[var(--text-muted)] whitespace-pre-wrap font-sans">
            {coldEmailTemplate}
          </pre>
        </section>

        <section className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius)] p-4 space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-[15px] font-medium">Referral message</h2>
            <Button
              size="sm"
              onClick={() => void copyTemplate('ref', referralTemplate)}
            >
              {copiedKey === 'ref' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[var(--status-green)]" /> Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" /> Copy
                </>
              )}
            </Button>
          </div>
          <pre className="text-[13px] text-[var(--text-muted)] whitespace-pre-wrap font-sans">
            {referralTemplate}
          </pre>
        </section>
      </div>

      <Sheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={editing ? 'Edit application' : 'Add application'}
      >
        <form onSubmit={(e) => void handleSave(e)} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1 block">
              <span className="text-[13px] text-[var(--text-muted)]">Company</span>
              <Input
                autoFocus
                required
                value={company}
                onChange={(e) => setCompany(e.target.value)}
              />
            </label>
            <label className="space-y-1 block">
              <span className="text-[13px] text-[var(--text-muted)]">Role</span>
              <Input
                required
                value={role}
                onChange={(e) => setRole(e.target.value)}
              />
            </label>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <label className="space-y-1 block">
              <span className="text-[13px] text-[var(--text-muted)]">Tier</span>
              <Select
                value={tier}
                onChange={(e) => setTier(e.target.value as ApplicationLog['tier'])}
              >
                <option value="20+_LPA">20+ LPA</option>
                <option value="8-15_LPA">8–15 LPA</option>
                <option value="internship">Internship</option>
              </Select>
            </label>
            <label className="space-y-1 block">
              <span className="text-[13px] text-[var(--text-muted)]">Channel</span>
              <Select
                value={channel}
                onChange={(e) =>
                  setChannel(e.target.value as ApplicationLog['channel'])
                }
              >
                <option value="off_campus">Off-campus</option>
                <option value="referral">Referral</option>
                <option value="cold_email">Cold email</option>
                <option value="campus">Campus</option>
              </Select>
            </label>
            <label className="space-y-1 block">
              <span className="text-[13px] text-[var(--text-muted)]">Stage</span>
              <Select
                value={stage}
                onChange={(e) => setStage(e.target.value as ApplicationStage)}
              >
                {STAGES.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.label}
                  </option>
                ))}
              </Select>
            </label>
          </div>
          <label className="space-y-1 block">
            <span className="text-[13px] text-[var(--text-muted)]">Job link</span>
            <Input
              type="url"
              value={link}
              onChange={(e) => setLink(e.target.value)}
              placeholder="https://..."
            />
          </label>
          <label className="space-y-1 block">
            <span className="text-[13px] text-[var(--text-muted)]">Referral contact</span>
            <Input
              value={referralContact}
              onChange={(e) => setReferralContact(e.target.value)}
            />
          </label>
          <label className="space-y-1 block">
            <span className="text-[13px] text-[var(--text-muted)]">Notes</span>
            <Textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setSheetOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              Save
            </Button>
          </div>
        </form>
      </Sheet>
    </div>
  );
}
