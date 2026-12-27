import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Edit2, ExternalLink, Plus } from 'lucide-react';
import { useTracker } from '../data/repository';
import { formatPlanTitle } from '../data/backup';
import { todayIST } from '../engine/dates';
import { Button } from '../ui/Button';
import { Input, Select, Textarea } from '../ui/Input';
import { Sheet } from '../ui/Sheet';
import { EmptyState } from '../ui/EmptyState';
import { useToast } from '../ui/Toast';

export function PlanPage() {
  const { db, displayName, effectivePlan, addPlanChange, upsertLog } = useTracker();
  const { showToast } = useToast();
  const today = todayIST();

  const [tab, setTab] = useState<'targets' | 'document' | 'interview' | 'resources'>('targets');
  const [query, setQuery] = useState('');

  // Generic target editor sheet (works for weeks, monthlyTargets, calendar)
  const [editTarget, setEditTarget] = useState<{
    title: string;
    fields: { path: string; label: string; value: string | number; type?: 'number' | 'text' | 'date' }[];
  } | null>(null);
  const [editValues, setEditValues] = useState<Record<string, string>>({});
  const [editReason, setEditReason] = useState('');

  // Interview Bank state
  const [storyTitle, setStoryTitle] = useState('');
  const [storyS, setStoryS] = useState('');
  const [storyT, setStoryT] = useState('');
  const [storyA, setStoryA] = useState('');
  const [storyR, setStoryR] = useState('');
  const [defProj, setDefProj] = useState('');
  const [defWhat, setDefWhat] = useState('');
  const [defWhy, setDefWhy] = useState('');
  const [defBroke, setDefBroke] = useState('');
  const [defChange, setDefChange] = useState('');

  const changesList = useMemo(
    () =>
      Object.values(db.plan.changes || {}).sort(
        (a, b) => Number(b.createdAt) - Number(a.createdAt)
      ),
    [db.plan.changes]
  );

  if (!effectivePlan || !db.plan.base) {
    return (
      <div className="space-y-6">
        <header className="pb-4 border-b border-[var(--border)]">
          <h1 className="text-[24px] font-semibold tracking-tight">Plan</h1>
        </header>
        <EmptyState
          title="Import your plan first"
          description="Upload plan-seed.json in Settings to view and edit your plan."
          action={
            <Link to="/settings">
              <Button variant="primary">Open Settings</Button>
            </Link>
          }
        />
      </div>
    );
  }

  const openEditor = (
    title: string,
    fields: { path: string; label: string; value: string | number; type?: 'number' | 'text' | 'date' }[]
  ) => {
    const vals: Record<string, string> = {};
    for (const f of fields) vals[f.path] = String(f.value);
    setEditValues(vals);
    setEditReason('');
    setEditTarget({ title, fields });
  };

  const handleSaveTarget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    const why = editReason.trim() || 'Adjusted in Plan';
    for (const f of editTarget.fields) {
      const nextRaw = editValues[f.path] ?? '';
      const nextVal = f.type === 'number' ? Number(nextRaw) : nextRaw.trim();
      if (String(nextVal) !== String(f.value)) {
        await addPlanChange({
          date: today,
          field: f.path,
          oldValue: f.value,
          newValue: nextVal,
          reason: why,
        });
      }
    }
    setEditTarget(null);
    showToast('Plan updated and recorded in history', { tone: 'success' });
  };

  const q = query.trim().toLowerCase();
  const stories = Object.values(db.logs.stories || {});
  const defences = Object.values(db.logs.resumeDefence || {});

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[var(--border)]">
        <div>
          <h1 className="text-[24px] font-semibold tracking-tight">
            {formatPlanTitle(effectivePlan.title, displayName)}
          </h1>
          <p className="text-[13px] text-[var(--text-muted)]">
            Targets, dates, document sections, interview bank, and resources.
          </p>
        </div>
        <div className="w-full sm:w-64">
          <Input
            type="search"
            placeholder="Search plan..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </header>

      <div className="flex flex-wrap gap-2 border-b border-[var(--border)] pb-2">
        {(
          [
            ['targets', 'Targets & Dates'],
            ['document', 'Document'],
            ['interview', 'Interview bank'],
            ['resources', 'Resources & Links'],
          ] as const
        ).map(([key, label]) => (
          <Button
            key={key}
            size="sm"
            variant={tab === key ? 'primary' : 'ghost'}
            onClick={() => setTab(key)}
          >
            {label}
          </Button>
        ))}
      </div>

      {/* TARGETS & DATES (ALL EDITABLE) */}
      {tab === 'targets' && (
        <div className="space-y-6">
          {/* Calendar Events */}
          <section className="space-y-2">
            <h2 className="text-[18px] font-semibold">College calendar</h2>
            <div className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius)] divide-y divide-[var(--border)] text-[13px]">
              {(effectivePlan.calendar || []).map((ev, idx) => (
                <div key={ev.name} className="px-4 py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <span className="font-medium">{ev.name}</span>{' '}
                    <span className="text-[var(--text-muted)] tabular">
                      {ev.start} – {ev.end} ({ev.type})
                    </span>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label="Edit"
                    onClick={() =>
                      openEditor(`Edit ${ev.name}`, [
                        { path: `calendar.${idx}.start`, label: 'Start date', value: ev.start, type: 'date' },
                        { path: `calendar.${idx}.end`, label: 'End date', value: ev.end, type: 'date' },
                      ])
                    }
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              ))}
            </div>
          </section>

          {/* Monthly Targets */}
          <section className="space-y-2">
            <h2 className="text-[18px] font-semibold">Monthly targets</h2>
            <div className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius)] divide-y divide-[var(--border)] text-[13px]">
              {(effectivePlan.monthlyTargets || []).map((m, idx) => (
                <div key={m['End of']} className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-medium mr-2">{m['End of']}</span>
                    <span className="text-[var(--text-muted)] tabular">
                      DSA {m.DSA} · SQL {m['SQL 50']} · Apt {m['Aptitude questions']} · Mocks {m.Mocks} · {m.Milestone}
                    </span>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label="Edit"
                    onClick={() =>
                      openEditor(`Edit ${m['End of']} target`, [
                        { path: `monthlyTargets.${idx}.DSA`, label: 'DSA target', value: m.DSA },
                        { path: `monthlyTargets.${idx}.SQL 50`, label: 'SQL 50', value: m['SQL 50'] },
                        { path: `monthlyTargets.${idx}.Aptitude questions`, label: 'Aptitude', value: m['Aptitude questions'] },
                        { path: `monthlyTargets.${idx}.Milestone`, label: 'Milestone', value: m.Milestone },
                      ])
                    }
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              ))}
            </div>
          </section>

          {/* Weekly Targets */}
          <section className="space-y-2">
            <h2 className="text-[18px] font-semibold">Weekly targets</h2>
            <div className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius)] divide-y divide-[var(--border)] text-[13px]">
              {(effectivePlan.weeks || []).map((w, idx) => (
                <div key={w.week} className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <span className="font-medium mr-2 tabular">Week {w.week}</span>
                    <span className="text-[var(--text-muted)] tabular mr-2">
                      {w.start} – {w.end}
                    </span>
                    <span>
                      DSA <strong>{w.dsaSolvedTotal}</strong> · {w.dsaTopic} · Dev: {w.development}
                    </span>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label="Edit"
                    onClick={() =>
                      openEditor(`Edit Week ${w.week}`, [
                        { path: `weeks.${idx}.start`, label: 'Start date', value: w.start, type: 'date' },
                        { path: `weeks.${idx}.end`, label: 'End date', value: w.end, type: 'date' },
                        { path: `weeks.${idx}.dsaSolvedTotal`, label: 'DSA cumulative target', value: w.dsaSolvedTotal, type: 'number' },
                        { path: `weeks.${idx}.dsaTopic`, label: 'DSA topic', value: w.dsaTopic },
                        { path: `weeks.${idx}.development`, label: 'Development', value: w.development },
                        { path: `weeks.${idx}.coreCs`, label: 'Core CS', value: w.coreCs },
                        { path: `weeks.${idx}.applications`, label: 'Applications', value: w.applications },
                        { path: `weeks.${idx}.sqlTotal`, label: 'SQL cumulative', value: w.sqlTotal, type: 'number' },
                        { path: `weeks.${idx}.aptitudeQuestions`, label: 'Aptitude Qs', value: w.aptitudeQuestions, type: 'number' },
                      ])
                    }
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              ))}
            </div>
          </section>

          {/* Change History */}
          {changesList.length > 0 && (
            <section className="space-y-2">
              <h2 className="text-[18px] font-semibold">
                Change history ({changesList.length})
              </h2>
              <div className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius)] divide-y divide-[var(--border)] text-[13px]">
                {changesList.map((ch) => (
                  <div key={ch.id} className="px-4 py-2 flex flex-wrap justify-between gap-2">
                    <span>
                      <span className="text-[var(--text-muted)] tabular mr-2">{ch.date}</span>
                      <strong>{ch.field}</strong>: {String(ch.oldValue)} →{' '}
                      <strong className="text-[var(--accent)]">{String(ch.newValue)}</strong>
                    </span>
                    <span className="text-[var(--text-muted)]">{ch.reason}</span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* DOCUMENT SECTIONS */}
      {tab === 'document' && (
        <div className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius)] divide-y divide-[var(--border)]">
          {(effectivePlan.sections || [])
            .filter(
              (s) =>
                !q ||
                s.title.toLowerCase().includes(q) ||
                s.markdown.toLowerCase().includes(q)
            )
            .map((sec, i) => (
              <details key={i} className="px-4 py-3">
                <summary className="cursor-pointer text-[15px] font-medium">
                  {sec.title}
                </summary>
                <pre className="mt-2 text-[13px] text-[var(--text-muted)] whitespace-pre-wrap font-sans leading-relaxed">
                  {sec.markdown}
                </pre>
              </details>
            ))}
        </div>
      )}

      {/* INTERVIEW BANK */}
      {tab === 'interview' && (
        <div className="space-y-6">
          <section className="space-y-3">
            <h2 className="text-[18px] font-semibold">STAR stories ({stories.length}/10)</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const id = `star_${Date.now().toString(36)}`;
                void upsertLog('stories', id, {
                  id,
                  title: storyTitle.trim(),
                  situation: storyS.trim(),
                  task: storyT.trim(),
                  action: storyA.trim(),
                  result: storyR.trim(),
                  updatedAt: Date.now(),
                }).then(() => {
                  setStoryTitle('');
                  setStoryS('');
                  setStoryT('');
                  setStoryA('');
                  setStoryR('');
                  showToast('STAR story saved', { tone: 'success' });
                });
              }}
              className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius)] p-4 grid sm:grid-cols-2 gap-3"
            >
              <div className="sm:col-span-2">
                <Input
                  required
                  placeholder="Story title"
                  value={storyTitle}
                  onChange={(e) => setStoryTitle(e.target.value)}
                />
              </div>
              <Textarea rows={2} required placeholder="Situation" value={storyS} onChange={(e) => setStoryS(e.target.value)} />
              <Textarea rows={2} required placeholder="Task" value={storyT} onChange={(e) => setStoryT(e.target.value)} />
              <Textarea rows={2} required placeholder="Action" value={storyA} onChange={(e) => setStoryA(e.target.value)} />
              <Textarea rows={2} required placeholder="Result" value={storyR} onChange={(e) => setStoryR(e.target.value)} />
              <div className="sm:col-span-2">
                <Button type="submit" size="sm" variant="primary">
                  <Plus className="w-3.5 h-3.5" /> Add story
                </Button>
              </div>
            </form>
            {stories.length > 0 && (
              <div className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius)] divide-y divide-[var(--border)] text-[13px]">
                {stories.map((s) => (
                  <div key={s.id} className="p-4 space-y-1">
                    <div className="font-medium text-[15px]">{s.title}</div>
                    <div>S: {s.situation}</div>
                    <div>T: {s.task}</div>
                    <div>A: {s.action}</div>
                    <div>R: {s.result}</div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-3">
            <h2 className="text-[18px] font-semibold">Resume defence sheet ({defences.length})</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const id = `def_${Date.now().toString(36)}`;
                void upsertLog('resumeDefence', id, {
                  id,
                  project: defProj.trim(),
                  what: defWhat.trim(),
                  why: defWhy.trim(),
                  whatBroke: defBroke.trim(),
                  wouldChange: defChange.trim(),
                }).then(() => {
                  setDefProj('');
                  setDefWhat('');
                  setDefWhy('');
                  setDefBroke('');
                  setDefChange('');
                  showToast('Resume defence saved', { tone: 'success' });
                });
              }}
              className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius)] p-4 grid sm:grid-cols-2 gap-3"
            >
              <div className="sm:col-span-2">
                <Input required placeholder="Project name" value={defProj} onChange={(e) => setDefProj(e.target.value)} />
              </div>
              <Textarea rows={2} required placeholder="What did you build?" value={defWhat} onChange={(e) => setDefWhat(e.target.value)} />
              <Textarea rows={2} required placeholder="Why this architecture?" value={defWhy} onChange={(e) => setDefWhy(e.target.value)} />
              <Textarea rows={2} required placeholder="What broke?" value={defBroke} onChange={(e) => setDefBroke(e.target.value)} />
              <Textarea rows={2} required placeholder="What would you change?" value={defChange} onChange={(e) => setDefChange(e.target.value)} />
              <div className="sm:col-span-2">
                <Button type="submit" size="sm" variant="primary">
                  <Plus className="w-3.5 h-3.5" /> Add defence
                </Button>
              </div>
            </form>
            {defences.length > 0 && (
              <div className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius)] divide-y divide-[var(--border)] text-[13px]">
                {defences.map((d) => (
                  <div key={d.id} className="p-4 space-y-1">
                    <div className="font-medium text-[15px]">{d.project}</div>
                    <div>What: {d.what}</div>
                    <div>Why: {d.why}</div>
                    <div>What broke: {d.whatBroke}</div>
                    <div>Would change: {d.wouldChange}</div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-2">
            <h2 className="text-[18px] font-semibold">System design checklist</h2>
            <div className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius)] divide-y divide-[var(--border)] text-[13px]">
              {(effectivePlan.systemDesign || []).map((sd, idx) => {
                const lldId = `des_lld_${idx}`;
                const st = db.logs.designs[lldId]?.status || 'planned';
                return (
                  <div key={idx} className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                    <span>
                      <strong className="mr-2">{sd.When}</strong>
                      LLD: {sd['LLD: code it']} · HLD: {sd['HLD: draw and explain']}
                    </span>
                    <Select
                      className="w-32"
                      value={st}
                      onChange={(e) =>
                        void upsertLog('designs', lldId, {
                          id: lldId,
                          date: today,
                          kind: 'LLD',
                          title: sd['LLD: code it'],
                          status: e.target.value as 'planned' | 'coded' | 'explained',
                          createdAt: Date.now(),
                        })
                      }
                    >
                      <option value="planned">Planned</option>
                      <option value="coded">Coded</option>
                      <option value="explained">Explained</option>
                    </Select>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* RESOURCES & LINKS */}
      {tab === 'resources' && (
        <div className="space-y-4">
          <div className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius)] divide-y divide-[var(--border)] text-[13px]">
            {(effectivePlan.aptitudeLinks || [])
              .filter((a) => !q || a.Topic.toLowerCase().includes(q))
              .map((a) => (
                <div key={a.Topic} className="px-4 py-2.5 flex items-center justify-between">
                  <span className="font-medium">{a.Topic}</span>
                  <div className="flex items-center gap-4">
                    <a
                      href={a.Lesson}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[var(--accent)] hover:underline inline-flex items-center gap-1"
                    >
                      Lesson <ExternalLink className="w-3 h-3" />
                    </a>
                    <a
                      href={a.Practice}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[var(--accent)] hover:underline inline-flex items-center gap-1"
                    >
                      Practice <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* Target Editor Sheet */}
      <Sheet
        open={!!editTarget}
        onClose={() => setEditTarget(null)}
        title={editTarget?.title || 'Edit target'}
        subtitle="Changes are appended to plan/changes; original targets remain intact."
      >
        <form onSubmit={(e) => void handleSaveTarget(e)} className="space-y-3">
          {editTarget?.fields.map((f) => (
            <label key={f.path} className="space-y-1 block">
              <span className="text-[13px] text-[var(--text-muted)]">{f.label}</span>
              <Input
                type={f.type || 'text'}
                value={editValues[f.path] ?? ''}
                onChange={(e) =>
                  setEditValues((prev) => ({ ...prev, [f.path]: e.target.value }))
                }
              />
            </label>
          ))}
          <label className="space-y-1 block">
            <span className="text-[13px] text-[var(--text-muted)]">Reason for change</span>
            <Input
              required
              placeholder="Why are you changing this?"
              value={editReason}
              onChange={(e) => setEditReason(e.target.value)}
            />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setEditTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              Save change
            </Button>
          </div>
        </form>
      </Sheet>
    </div>
  );
}
