import { useMemo, useState } from 'react';
import { Copy, Check, Plus, Trash2 } from 'lucide-react';
import { useTracker } from '../data/repository';
import { daysBetweenIST, todayIST } from '../engine/dates';
import type { ApplicationLog, ApplicationStage } from '../types/logs';

const STAGES: { key: ApplicationStage; label: string }[] = [
  { key: 'to_apply', label: 'To apply' },
  { key: 'applied', label: 'Applied' },
  { key: 'referral_asked', label: 'Referral asked' },
  { key: 'oa', label: 'OA' },
  { key: 'interview', label: 'Interview' },
  { key: 'offer', label: 'Offer' },
  { key: 'rejected', label: 'Rejected' },
];

const COLD_EMAIL_TEMPLATE = `Subject: B.Tech CSE '27 (8+ CGPA, CodeSprint'26 winner) — SWE Intern / SDE-1

Hi [Name],

I'm Movie, a pre-final year CSE student (8+ CGPA, 450+ DSA in C++, MERN stack). I recently won CodeSprint'26 and shipped [Project Name] ([Live Link]).

I noticed [Company] is hiring for [Role]. I'd love 15 minutes or a referral if my background fits—my resume is attached.

Best,
Movie
[GitHub] · [LinkedIn]`;

const REFERRAL_TEMPLATE = `Hi [Name], hope you're doing well! I'm applying for [Role] ([Job ID/Link]) at [Company]. I'm a 2027 CSE grad (8+ CGPA, CodeSprint'26 winner, C++ DSA + MERN). Here is my live project: [Live Link]. If you're open to referring me, I'd really appreciate it—happy to share my tailored resume.`;

export function ApplicationsPage() {
  const { db, upsertLog, deleteLog } = useTracker();
  const today = todayIST();
  const followUpDays = db.settings.thresholds.followUpDays || 5;

  const [company, setCompany] = useState('');
  const [role, setRole] = useState('');
  const [tier, setTier] = useState<ApplicationLog['tier']>('20+_LPA');
  const [channel, setChannel] = useState<ApplicationLog['channel']>('off_campus');
  const stage: ApplicationStage = 'applied';
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const apps = useMemo(
    () =>
      Object.values(db.logs.applications || {}).sort(
        (a, b) => Number(b.updatedAt) - Number(a.updatedAt)
      ),
    [db.logs.applications]
  );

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

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!company.trim() || !role.trim()) return;
    const id = `app_${Date.now().toString(36)}`;
    const now = Date.now();
    await upsertLog('applications', id, {
      id,
      company: company.trim(),
      role: role.trim(),
      tier,
      channel,
      stage,
      appliedDate: today,
      createdAt: now,
      updatedAt: now,
    });
    setCompany('');
    setRole('');
  };

  const handleStageChange = async (app: ApplicationLog, nextStage: ApplicationStage) => {
    await upsertLog('applications', app.id, {
      ...app,
      stage: nextStage,
      appliedDate:
        nextStage !== 'to_apply' && !app.appliedDate ? today : app.appliedDate,
      updatedAt: Date.now(),
    });
  };

  const handleMarkFollowedUp = async (app: ApplicationLog) => {
    await upsertLog('applications', app.id, {
      ...app,
      lastFollowUpDate: today,
      updatedAt: Date.now(),
    });
  };

  const copyTemplate = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  return (
    <div className="space-y-6">
      <header className="pb-4 border-b border-[var(--rule)]">
        <h1 className="font-display text-2xl sm:text-3xl font-bold">Applications</h1>
        <p className="text-sm text-[var(--ink-muted)] mt-1">
          Off-campus, referral, and campus pipeline. Follow-up alert triggers after {followUpDays}{' '}
          days.
        </p>
      </header>

      {/* Follow-up Due Alert */}
      {dueFollowUps.length > 0 && (
        <section className="border border-[var(--station-yellow)] bg-[var(--surface)] rounded-[var(--radius-sm)] p-4 space-y-2">
          <h2 className="font-display text-sm font-bold">
            Follow-up due ({dueFollowUps.length})
          </h2>
          <div className="divide-y divide-[var(--rule)] text-xs">
            {dueFollowUps.map((a) => (
              <div key={a.id} className="py-2 flex items-center justify-between gap-2">
                <span>
                  <strong>{a.company}</strong> — {a.role} (since{' '}
                  {a.lastFollowUpDate || a.appliedDate})
                </span>
                <button
                  type="button"
                  onClick={() => void handleMarkFollowedUp(a)}
                  className="px-2.5 py-1 border border-[var(--route-blue)] text-[var(--route-blue)] rounded-[2px] font-semibold"
                >
                  Mark followed up
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Add Application Form */}
      <form
        onSubmit={(e) => void handleAdd(e)}
        className="border border-[var(--rule)] bg-[var(--surface)] rounded-[var(--radius-sm)] p-4 grid sm:grid-cols-6 gap-2.5 text-xs"
      >
        <input
          type="text"
          required
          placeholder="Company"
          value={company}
          onChange={(e) => setCompany(e.target.value)}
          className="sm:col-span-2 px-2.5 py-1.5 border border-[var(--rule)] bg-[var(--paper)] rounded-[var(--radius-sm)]"
        />
        <input
          type="text"
          required
          placeholder="Role"
          value={role}
          onChange={(e) => setRole(e.target.value)}
          className="px-2.5 py-1.5 border border-[var(--rule)] bg-[var(--paper)] rounded-[var(--radius-sm)]"
        />
        <select
          value={tier}
          onChange={(e) => setTier(e.target.value as ApplicationLog['tier'])}
          className="px-2 py-1.5 border border-[var(--rule)] bg-[var(--paper)] rounded-[var(--radius-sm)]"
        >
          <option value="20+_LPA">20+ LPA</option>
          <option value="8-15_LPA">8–15 LPA</option>
          <option value="internship">Internship</option>
        </select>
        <select
          value={channel}
          onChange={(e) => setChannel(e.target.value as ApplicationLog['channel'])}
          className="px-2 py-1.5 border border-[var(--rule)] bg-[var(--paper)] rounded-[var(--radius-sm)]"
        >
          <option value="off_campus">Off-campus</option>
          <option value="referral">Referral</option>
          <option value="cold_email">Cold email</option>
          <option value="campus">Campus</option>
        </select>
        <button
          type="submit"
          className="inline-flex items-center justify-center gap-1 px-3 py-1.5 bg-[var(--route-blue)] text-white font-semibold rounded-[var(--radius-sm)]"
        >
          <Plus className="w-3.5 h-3.5" /> Add
        </button>
      </form>

      {/* Pipeline Table */}
      <section className="border border-[var(--rule)] bg-[var(--surface)] rounded-[var(--radius-sm)] overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-[var(--rule)] bg-[var(--surface-alt)] text-[var(--ink-muted)] font-display">
              <th className="py-2.5 px-3">Company</th>
              <th className="py-2.5 px-3">Role</th>
              <th className="py-2.5 px-3">Tier</th>
              <th className="py-2.5 px-3">Channel</th>
              <th className="py-2.5 px-3">Stage</th>
              <th className="py-2.5 px-3">Applied</th>
              <th className="py-2.5 px-3"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--rule)]">
            {apps.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-6 px-4 text-center text-[var(--ink-muted)]">
                  No applications logged yet. Start applying from Week 1.
                </td>
              </tr>
            ) : (
              apps.map((a) => (
                <tr key={a.id} className="hover:bg-[var(--surface-alt)]">
                  <td className="py-2 px-3 font-semibold">{a.company}</td>
                  <td className="py-2 px-3">{a.role}</td>
                  <td className="py-2 px-3 tabular">{a.tier}</td>
                  <td className="py-2 px-3">{a.channel}</td>
                  <td className="py-2 px-3">
                    <select
                      value={a.stage}
                      onChange={(e) =>
                        void handleStageChange(a, e.target.value as ApplicationStage)
                      }
                      className="px-2 py-1 border border-[var(--rule)] bg-[var(--paper)] rounded-[2px]"
                    >
                      {STAGES.map((s) => (
                        <option key={s.key} value={s.key}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-2 px-3 tabular text-[var(--ink-muted)]">
                    {a.appliedDate || '—'}
                  </td>
                  <td className="py-2 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => void deleteLog('applications', a.id)}
                      className="p-1 text-[var(--ink-muted)] hover:text-[var(--late)]"
                      aria-label={`Delete ${a.company}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>

      {/* Templates */}
      <div className="grid sm:grid-cols-2 gap-4">
        <section className="border border-[var(--rule)] bg-[var(--surface)] rounded-[var(--radius-sm)] p-4 space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-bold">Cold email (&lt;120 words)</h2>
            <button
              type="button"
              onClick={() => void copyTemplate('cold', COLD_EMAIL_TEMPLATE)}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border border-[var(--rule)] rounded-[2px]"
            >
              {copiedKey === 'cold' ? (
                <>
                  <Check className="w-3 h-3 text-[var(--on-time)]" /> Copied
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" /> Copy
                </>
              )}
            </button>
          </div>
          <pre className="text-xs text-[var(--ink-muted)] whitespace-pre-wrap font-sans">
            {COLD_EMAIL_TEMPLATE}
          </pre>
        </section>

        <section className="border border-[var(--rule)] bg-[var(--surface)] rounded-[var(--radius-sm)] p-4 space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-bold">Referral message</h2>
            <button
              type="button"
              onClick={() => void copyTemplate('ref', REFERRAL_TEMPLATE)}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border border-[var(--rule)] rounded-[2px]"
            >
              {copiedKey === 'ref' ? (
                <>
                  <Check className="w-3 h-3 text-[var(--on-time)]" /> Copied
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" /> Copy
                </>
              )}
            </button>
          </div>
          <pre className="text-xs text-[var(--ink-muted)] whitespace-pre-wrap font-sans">
            {REFERRAL_TEMPLATE}
          </pre>
        </section>
      </div>
    </div>
  );
}
