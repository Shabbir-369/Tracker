import { useState } from 'react';
import { Plus } from 'lucide-react';
import { useTracker } from '../data/repository';
import { todayIST } from '../engine/dates';

export function InterviewBankPage() {
  const { db, effectivePlan, upsertLog } = useTracker();
  const today = todayIST();

  const [tab, setTab] = useState<'star' | 'resume' | 'core' | 'design'>('star');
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

  const [coreSubject, setCoreSubject] = useState<'OS' | 'DBMS' | 'CN' | 'OOP'>('OS');
  const [coreTopic, setCoreTopic] = useState('');
  const [coreNotes, setCoreNotes] = useState('');

  const stories = Object.values(db.logs.stories || {});
  const defences = Object.values(db.logs.resumeDefence || {});
  const coreNotesList = Object.values(db.logs.coreCs || {}).sort(
    (a, b) => Number(b.createdAt) - Number(a.createdAt)
  );

  const handleAddStory = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = `star_${Date.now().toString(36)}`;
    await upsertLog('stories', id, {
      id,
      title: storyTitle.trim(),
      situation: storyS.trim(),
      task: storyT.trim(),
      action: storyA.trim(),
      result: storyR.trim(),
      updatedAt: Date.now(),
    });
    setStoryTitle('');
    setStoryS('');
    setStoryT('');
    setStoryA('');
    setStoryR('');
  };

  const handleAddDefence = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = `def_${Date.now().toString(36)}`;
    await upsertLog('resumeDefence', id, {
      id,
      project: defProj.trim(),
      what: defWhat.trim(),
      why: defWhy.trim(),
      whatBroke: defBroke.trim(),
      wouldChange: defChange.trim(),
    });
    setDefProj('');
    setDefWhat('');
    setDefWhy('');
    setDefBroke('');
    setDefChange('');
  };

  const handleAddCore = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = `cs_${Date.now().toString(36)}`;
    await upsertLog('coreCs', id, {
      id,
      date: today,
      subject: coreSubject,
      topic: coreTopic.trim(),
      answeredAloud: true,
      notes: coreNotes.trim(),
      createdAt: Date.now(),
    });
    setCoreTopic('');
    setCoreNotes('');
  };

  const toggleDesign = async (title: string, kind: 'LLD' | 'HLD', current?: string) => {
    const id = `des_${kind}_${title.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
    const next = current === 'explained' ? 'planned' : current === 'coded' ? 'explained' : 'coded';
    await upsertLog('designs', id, {
      id,
      date: today,
      kind,
      title,
      status: next,
      createdAt: Date.now(),
    });
  };

  return (
    <div className="space-y-6">
      <header className="pb-4 border-b border-[var(--rule)]">
        <h1 className="font-display text-2xl sm:text-3xl font-bold">Interview bank</h1>
        <p className="text-sm text-[var(--ink-muted)] mt-1">
          10 STAR stories, resume defence sheet, core CS notes, and system design checklist.
        </p>
      </header>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-[var(--rule)] pb-2">
        {(
          [
            ['star', `STAR stories (${stories.length}/10)`],
            ['resume', `Resume defence (${defences.length})`],
            ['core', `Core CS notes (${coreNotesList.length})`],
            ['design', 'System design checklist'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-[var(--radius-sm)] border ${
              tab === key
                ? 'border-[var(--route-blue)] bg-[var(--route-blue-bg)] text-[var(--route-blue)]'
                : 'border-[var(--rule)] bg-[var(--surface)] text-[var(--ink-muted)]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* STAR Stories */}
      {tab === 'star' && (
        <div className="space-y-4">
          <form
            onSubmit={(e) => void handleAddStory(e)}
            className="border border-[var(--rule)] bg-[var(--surface)] rounded-[var(--radius-sm)] p-4 grid sm:grid-cols-2 gap-3 text-xs"
          >
            <input
              type="text"
              required
              placeholder="Story title (e.g., CodeSprint'26 bottleneck fix)"
              value={storyTitle}
              onChange={(e) => setStoryTitle(e.target.value)}
              className="sm:col-span-2 px-2.5 py-1.5 border border-[var(--rule)] bg-[var(--paper)] rounded-[var(--radius-sm)]"
            />
            <textarea
              rows={2}
              required
              placeholder="Situation"
              value={storyS}
              onChange={(e) => setStoryS(e.target.value)}
              className="px-2.5 py-1.5 border border-[var(--rule)] bg-[var(--paper)] rounded-[var(--radius-sm)]"
            />
            <textarea
              rows={2}
              required
              placeholder="Task"
              value={storyT}
              onChange={(e) => setStoryT(e.target.value)}
              className="px-2.5 py-1.5 border border-[var(--rule)] bg-[var(--paper)] rounded-[var(--radius-sm)]"
            />
            <textarea
              rows={2}
              required
              placeholder="Action"
              value={storyA}
              onChange={(e) => setStoryA(e.target.value)}
              className="px-2.5 py-1.5 border border-[var(--rule)] bg-[var(--paper)] rounded-[var(--radius-sm)]"
            />
            <textarea
              rows={2}
              required
              placeholder="Result (with numbers)"
              value={storyR}
              onChange={(e) => setStoryR(e.target.value)}
              className="px-2.5 py-1.5 border border-[var(--rule)] bg-[var(--paper)] rounded-[var(--radius-sm)]"
            />
            <button
              type="submit"
              className="sm:col-span-2 justify-self-start inline-flex items-center gap-1 px-3 py-1.5 bg-[var(--route-blue)] text-white font-semibold rounded-[var(--radius-sm)]"
            >
              <Plus className="w-3.5 h-3.5" /> Add STAR story
            </button>
          </form>

          <div className="border border-[var(--rule)] bg-[var(--surface)] rounded-[var(--radius-sm)] divide-y divide-[var(--rule)] text-xs">
            {stories.map((s) => (
              <div key={s.id} className="p-4 space-y-1">
                <div className="font-display font-bold text-sm">{s.title}</div>
                <div><strong>S:</strong> {s.situation}</div>
                <div><strong>T:</strong> {s.task}</div>
                <div><strong>A:</strong> {s.action}</div>
                <div><strong>R:</strong> {s.result}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Resume Defence Sheet */}
      {tab === 'resume' && (
        <div className="space-y-4">
          <form
            onSubmit={(e) => void handleAddDefence(e)}
            className="border border-[var(--rule)] bg-[var(--surface)] rounded-[var(--radius-sm)] p-4 grid sm:grid-cols-2 gap-3 text-xs"
          >
            <input
              type="text"
              required
              placeholder="Project / Resume item"
              value={defProj}
              onChange={(e) => setDefProj(e.target.value)}
              className="sm:col-span-2 px-2.5 py-1.5 border border-[var(--rule)] bg-[var(--paper)] rounded-[var(--radius-sm)]"
            />
            <textarea
              rows={2}
              required
              placeholder="What did you build?"
              value={defWhat}
              onChange={(e) => setDefWhat(e.target.value)}
              className="px-2.5 py-1.5 border border-[var(--rule)] bg-[var(--paper)] rounded-[var(--radius-sm)]"
            />
            <textarea
              rows={2}
              required
              placeholder="Why this stack / architecture?"
              value={defWhy}
              onChange={(e) => setDefWhy(e.target.value)}
              className="px-2.5 py-1.5 border border-[var(--rule)] bg-[var(--paper)] rounded-[var(--radius-sm)]"
            />
            <textarea
              rows={2}
              required
              placeholder="What broke in production / testing?"
              value={defBroke}
              onChange={(e) => setDefBroke(e.target.value)}
              className="px-2.5 py-1.5 border border-[var(--rule)] bg-[var(--paper)] rounded-[var(--radius-sm)]"
            />
            <textarea
              rows={2}
              required
              placeholder="What would you change now?"
              value={defChange}
              onChange={(e) => setDefChange(e.target.value)}
              className="px-2.5 py-1.5 border border-[var(--rule)] bg-[var(--paper)] rounded-[var(--radius-sm)]"
            />
            <button
              type="submit"
              className="sm:col-span-2 justify-self-start inline-flex items-center gap-1 px-3 py-1.5 bg-[var(--route-blue)] text-white font-semibold rounded-[var(--radius-sm)]"
            >
              <Plus className="w-3.5 h-3.5" /> Save defence entry
            </button>
          </form>

          <div className="border border-[var(--rule)] bg-[var(--surface)] rounded-[var(--radius-sm)] divide-y divide-[var(--rule)] text-xs">
            {defences.map((d) => (
              <div key={d.id} className="p-4 space-y-1">
                <div className="font-display font-bold text-sm">{d.project}</div>
                <div><strong>What:</strong> {d.what}</div>
                <div><strong>Why:</strong> {d.why}</div>
                <div><strong>What broke:</strong> {d.whatBroke}</div>
                <div><strong>Would change:</strong> {d.wouldChange}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Core CS Notes */}
      {tab === 'core' && (
        <div className="space-y-4">
          <form
            onSubmit={(e) => void handleAddCore(e)}
            className="border border-[var(--rule)] bg-[var(--surface)] rounded-[var(--radius-sm)] p-4 flex flex-wrap gap-2 text-xs"
          >
            <select
              value={coreSubject}
              onChange={(e) => setCoreSubject(e.target.value as 'OS' | 'DBMS' | 'CN' | 'OOP')}
              className="px-2.5 py-1.5 border border-[var(--rule)] bg-[var(--paper)] rounded-[var(--radius-sm)]"
            >
              <option value="OS">OS</option>
              <option value="DBMS">DBMS</option>
              <option value="CN">CN</option>
              <option value="OOP">OOP</option>
            </select>
            <input
              type="text"
              required
              placeholder="Topic (e.g., Virtual memory & paging)"
              value={coreTopic}
              onChange={(e) => setCoreTopic(e.target.value)}
              className="flex-1 min-w-[180px] px-2.5 py-1.5 border border-[var(--rule)] bg-[var(--paper)] rounded-[var(--radius-sm)]"
            />
            <input
              type="text"
              placeholder="Key takeaway"
              value={coreNotes}
              onChange={(e) => setCoreNotes(e.target.value)}
              className="flex-1 min-w-[180px] px-2.5 py-1.5 border border-[var(--rule)] bg-[var(--paper)] rounded-[var(--radius-sm)]"
            />
            <button
              type="submit"
              className="px-3 py-1.5 bg-[var(--route-blue)] text-white font-semibold rounded-[var(--radius-sm)]"
            >
              Save note
            </button>
          </form>

          <div className="border border-[var(--rule)] bg-[var(--surface)] rounded-[var(--radius-sm)] divide-y divide-[var(--rule)] text-xs">
            {coreNotesList.map((n) => (
              <div key={n.id} className="px-4 py-2.5 flex justify-between gap-2">
                <div>
                  <span className="font-display font-bold mr-2">{n.subject}</span>
                  <span className="font-semibold">{n.topic}</span>
                  {n.notes && <span className="text-[var(--ink-muted)]"> — {n.notes}</span>}
                </div>
                <span className="text-[var(--ink-muted)] tabular">{n.date}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* System Design Checklist */}
      {tab === 'design' && (
        <div className="border border-[var(--rule)] bg-[var(--surface)] rounded-[var(--radius-sm)] overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[var(--rule)] bg-[var(--surface-alt)] text-[var(--ink-muted)] font-display">
                <th className="py-2.5 px-3">When</th>
                <th className="py-2.5 px-3">LLD (code it)</th>
                <th className="py-2.5 px-3">HLD (draw & explain)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--rule)]">
              {(effectivePlan?.systemDesign || []).map((sd, idx) => {
                const lldTitle = sd['LLD: code it'];
                const hldTitle = sd['HLD: draw and explain'];
                const lldId = `des_LLD_${lldTitle.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
                const hldId = `des_HLD_${hldTitle.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
                const lldStatus = db.logs.designs[lldId]?.status || 'planned';
                const hldStatus = db.logs.designs[hldId]?.status || 'planned';

                return (
                  <tr key={idx}>
                    <td className="py-2 px-3 font-display font-semibold">{sd.When}</td>
                    <td className="py-2 px-3">
                      <button
                        type="button"
                        onClick={() => void toggleDesign(lldTitle, 'LLD', lldStatus)}
                        className="text-left hover:underline"
                      >
                        <span className="mr-2 px-1.5 py-0.5 border border-[var(--rule)] rounded-[2px] text-[10px]">
                          {lldStatus}
                        </span>
                        {lldTitle}
                      </button>
                    </td>
                    <td className="py-2 px-3">
                      <button
                        type="button"
                        onClick={() => void toggleDesign(hldTitle, 'HLD', hldStatus)}
                        className="text-left hover:underline"
                      >
                        <span className="mr-2 px-1.5 py-0.5 border border-[var(--rule)] rounded-[2px] text-[10px]">
                          {hldStatus}
                        </span>
                        {hldTitle}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
