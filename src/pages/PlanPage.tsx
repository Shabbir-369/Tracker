import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, Edit3, History, ExternalLink } from 'lucide-react';
import { useTracker } from '../data/repository';
import { todayIST } from '../engine/dates';

export function PlanPage() {
  const { db, effectivePlan, addPlanChange } = useTracker();
  const [query, setQuery] = useState('');
  const [editingWeekIdx, setEditingWeekIdx] = useState<number | null>(null);
  const [newDsaTotal, setNewDsaTotal] = useState('');
  const [newDevText, setNewDevText] = useState('');
  const [reason, setReason] = useState('');

  const q = query.trim().toLowerCase();

  const filteredSections = useMemo(() => {
    if (!effectivePlan) return [];
    return (effectivePlan.sections || []).filter(
      (s) =>
        !q ||
        s.title.toLowerCase().includes(q) ||
        s.markdown.toLowerCase().includes(q)
    );
  }, [effectivePlan, q]);

  const changesList = useMemo(
    () =>
      Object.values(db.plan.changes || {}).sort(
        (a, b) => Number(b.createdAt) - Number(a.createdAt)
      ),
    [db.plan.changes]
  );

  if (!effectivePlan || !db.plan.base) {
    return (
      <div className="space-y-4">
        <header className="pb-4 border-b border-[var(--rule)]">
          <h1 className="font-display text-2xl sm:text-3xl font-bold">Plan</h1>
        </header>
        <div className="border border-[var(--rule)] bg-[var(--surface)] rounded-[var(--radius-sm)] p-5 text-sm">
          Import <code>plan-seed.json</code> in{' '}
          <Link to="/settings" className="text-[var(--route-blue)] underline">
            Settings
          </Link>{' '}
          to search and edit your plan.
        </div>
      </div>
    );
  }

  const handleSaveWeekEdit = async (idx: number) => {
    const orig = effectivePlan.weeks[idx];
    if (!orig) return;
    const today = todayIST();
    const why = reason.trim() || 'Adjusted target';

    if (newDsaTotal && Number(newDsaTotal) !== orig.dsaSolvedTotal) {
      await addPlanChange({
        date: today,
        field: `weeks.${idx}.dsaSolvedTotal`,
        oldValue: orig.dsaSolvedTotal,
        newValue: Number(newDsaTotal),
        reason: why,
      });
    }
    if (newDevText.trim() && newDevText.trim() !== orig.development) {
      await addPlanChange({
        date: today,
        field: `weeks.${idx}.development`,
        oldValue: orig.development,
        newValue: newDevText.trim(),
        reason: why,
      });
    }
    setEditingWeekIdx(null);
    setNewDsaTotal('');
    setNewDevText('');
    setReason('');
  };

  return (
    <div className="space-y-6">
      <header className="pb-4 border-b border-[var(--rule)] flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold">Plan</h1>
          <p className="text-sm text-[var(--ink-muted)] mt-1">
            Searchable source plan, links, editable weekly targets, and append-only change
            history.
          </p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-[var(--ink-muted)] absolute left-2.5 top-2.5" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search plan sections & links..."
            className="w-full pl-8 pr-3 py-1.5 text-sm border border-[var(--rule)] bg-[var(--surface)] rounded-[var(--radius-sm)]"
          />
        </div>
      </header>

      {/* Editable Weekly Targets */}
      <section className="border border-[var(--rule)] bg-[var(--surface)] rounded-[var(--radius-sm)] p-4 space-y-3">
        <h2 className="font-display text-base font-bold">Weekly targets (editable)</h2>
        <div className="divide-y divide-[var(--rule)]">
          {effectivePlan.weeks.map((w, idx) => {
            const baseWeek = db.plan.base!.weeks[idx];
            const isEdited =
              baseWeek &&
              (baseWeek.dsaSolvedTotal !== w.dsaSolvedTotal ||
                baseWeek.development !== w.development);

            return (
              <div key={w.week} className="py-2.5 text-xs space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-display font-bold mr-2 tabular">Week {w.week}</span>
                    <span className="text-[var(--ink-muted)] tabular mr-2">
                      {w.start} – {w.end}
                    </span>
                    <span className="font-medium">
                      DSA: <strong className="tabular">{w.dsaSolvedTotal}</strong>
                    </span>
                    {isEdited && (
                      <span className="ml-2 text-[var(--ink-muted)] tabular">
                        (original: {baseWeek?.dsaSolvedTotal})
                      </span>
                    )}
                    <span className="mx-2 text-[var(--rule-strong)]">·</span>
                    <span>Dev: {w.development}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingWeekIdx(editingWeekIdx === idx ? null : idx);
                      setNewDsaTotal(String(w.dsaSolvedTotal));
                      setNewDevText(w.development);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-0.5 border border-[var(--rule)] rounded-[2px] text-[var(--ink-muted)] hover:text-[var(--ink)]"
                  >
                    <Edit3 className="w-3 h-3" /> Edit
                  </button>
                </div>

                {editingWeekIdx === idx && (
                  <div className="p-3 bg-[var(--paper)] border border-[var(--rule)] rounded-[var(--radius-sm)] grid sm:grid-cols-3 gap-2">
                    <label className="space-y-1 block">
                      <span className="text-[11px] text-[var(--ink-muted)]">DSA target</span>
                      <input
                        type="number"
                        value={newDsaTotal}
                        onChange={(e) => setNewDsaTotal(e.target.value)}
                        className="w-full px-2 py-1 border border-[var(--rule)] bg-[var(--surface)] rounded-[2px] tabular"
                      />
                    </label>
                    <label className="space-y-1 block sm:col-span-2">
                      <span className="text-[11px] text-[var(--ink-muted)]">Development</span>
                      <input
                        type="text"
                        value={newDevText}
                        onChange={(e) => setNewDevText(e.target.value)}
                        className="w-full px-2 py-1 border border-[var(--rule)] bg-[var(--surface)] rounded-[2px]"
                      />
                    </label>
                    <label className="space-y-1 block sm:col-span-2">
                      <span className="text-[11px] text-[var(--ink-muted)]">Reason for change</span>
                      <input
                        type="text"
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        placeholder="Why are you changing this target?"
                        className="w-full px-2 py-1 border border-[var(--rule)] bg-[var(--surface)] rounded-[2px]"
                      />
                    </label>
                    <div className="flex items-end gap-2">
                      <button
                        type="button"
                        onClick={() => void handleSaveWeekEdit(idx)}
                        className="px-3 py-1 bg-[var(--route-blue)] text-white font-semibold rounded-[2px]"
                      >
                        Save change
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingWeekIdx(null)}
                        className="px-2 py-1 text-[var(--ink-muted)]"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Change History */}
      {changesList.length > 0 && (
        <section className="border border-[var(--rule)] bg-[var(--surface)] rounded-[var(--radius-sm)] p-4 space-y-2">
          <h2 className="font-display text-base font-bold flex items-center gap-2">
            <History className="w-4 h-4 text-[var(--route-blue)]" />
            <span>Change history ({changesList.length})</span>
          </h2>
          <div className="divide-y divide-[var(--rule)] text-xs">
            {changesList.map((ch) => (
              <div key={ch.id} className="py-2 flex flex-wrap justify-between gap-2">
                <div>
                  <span className="font-mono text-[var(--ink-muted)] mr-2 tabular">{ch.date}</span>
                  <span className="font-semibold">{ch.field}</span>:{' '}
                  <span className="line-through text-[var(--ink-muted)]">{String(ch.oldValue)}</span>{' '}
                  → <strong className="text-[var(--route-blue)]">{String(ch.newValue)}</strong>
                </div>
                <span className="text-[var(--ink-muted)]">{ch.reason}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Aptitude & System Design Links */}
      <section className="border border-[var(--rule)] bg-[var(--surface)] rounded-[var(--radius-sm)] p-4 space-y-3">
        <h2 className="font-display text-base font-bold">Aptitude practice links</h2>
        <div className="grid sm:grid-cols-2 gap-2 text-xs">
          {effectivePlan.aptitudeLinks
            .filter((a) => !q || a.Topic.toLowerCase().includes(q))
            .map((a) => (
              <div
                key={a.Topic}
                className="flex items-center justify-between px-3 py-2 border border-[var(--rule)] bg-[var(--paper)] rounded-[var(--radius-sm)]"
              >
                <span className="font-medium">{a.Topic}</span>
                <div className="flex items-center gap-3">
                  <a
                    href={a.Lesson}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[var(--route-blue)] hover:underline inline-flex items-center gap-1"
                  >
                    Lesson <ExternalLink className="w-3 h-3" />
                  </a>
                  <a
                    href={a.Practice}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[var(--route-blue)] hover:underline inline-flex items-center gap-1"
                  >
                    Practice <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            ))}
        </div>
      </section>

      {/* Document Sections */}
      <section className="space-y-3">
        <h2 className="font-display text-base font-bold">
          Document sections ({filteredSections.length})
        </h2>
        <div className="border border-[var(--rule)] bg-[var(--surface)] rounded-[var(--radius-sm)] divide-y divide-[var(--rule)]">
          {filteredSections.map((sec, i) => (
            <details key={`${sec.title}_${i}`} className="px-4 py-3">
              <summary className="cursor-pointer font-display font-semibold text-sm">
                {sec.title}
              </summary>
              <pre className="mt-2 text-xs text-[var(--ink-muted)] whitespace-pre-wrap font-sans leading-relaxed">
                {sec.markdown}
              </pre>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}
