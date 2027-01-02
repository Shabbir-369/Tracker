import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Check, MoreHorizontal, Pencil, Plus } from 'lucide-react';
import { PLAN, type PlanDocumentBlock, type PlanTableCell, type PlanRun } from '../plan';
import { useStore } from '../data/store';
import { addDays, getDevVideosForWeek, getDailyPlan, isSolvedStatus, listDatesInRange } from '../domain/calculations';
import { findUnifiedProblemById, type UnifiedProblem } from '../domain/dsa';
import { ProblemSheet } from '../components/ProblemSheet';
import type { TaskArea } from '../domain/types';

type PlanGroup = 'overview' | 'schedule' | 'dsa' | 'career' | 'links' | 'document';

const GROUPS: { id: PlanGroup; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'schedule', label: 'Schedule' },
  { id: 'dsa', label: 'DSA lists' },
  { id: 'career', label: 'Career' },
  { id: 'links', label: 'Links' },
  { id: 'document', label: 'Document' }
];

// All 25 canonical headings mapped cleanly with zero missing and zero duplicates.
const GROUP_SECTIONS: Record<Exclude<PlanGroup, 'document'>, readonly string[]> = {
  overview: ['h-1-01', 'h-2-02', 'h-2-03', 'h-2-04', 'h-2-05', 'h-2-15'],
  schedule: ['h-2-06', 'h-2-07', 'h-2-08', 'h-2-09', 'h-2-10', 'h-2-12', 'h-2-13'],
  dsa: ['h-2-19', 'h-2-20', 'h-2-21', 'h-2-22'],
  career: ['h-2-11', 'h-2-14', 'h-2-16', 'h-3-17', 'h-3-18', 'h-2-23'],
  links: ['h-2-24', 'h-2-25']
};

// Only discrete single-item tables keep a direct checkbox. Composite day/week rows derive their state from children!
const DISCRETE_TRACKABLE_TABLES = new Set(['interviewSkills']);
const DSA_COMPOSITE_TABLES = new Set(['january', 'february', 'marchAndApril', 'mayToAugust']);

const STAR_STORIES = Array.from({ length: 10 }, (_, i) => ({
  id: `star-story-${String(i + 1).padStart(2, '0')}`,
  label: `STAR story ${i + 1}`
}));

const RunsText: React.FC<{ runs?: PlanRun[]; fallback: string }> = ({ runs, fallback }) => {
  if (!runs || runs.length === 0) return <>{fallback}</>;
  return (
    <>
      {runs.map((r, idx) =>
        r.url ? (
          <a
            key={`${r.url}-${idx}`}
            href={r.url}
            target="_blank"
            rel="noreferrer"
            className="underline break-words"
            style={{ color: 'var(--accent)' }}
          >
            {r.text}
          </a>
        ) : (
          <React.Fragment key={idx}>{r.text}</React.Fragment>
        )
      )}
    </>
  );
};

interface EditingRowState {
  id: string;
  originalSummary: string;
  isMonthlyTarget: boolean;
  title: string;
  target: string;
  date: string;
  note: string;
}

export const PlanPage: React.FC = () => {
  const { data, today, logProgress, removeAttempt, updatePlanEdit, resetPlanEdit, addCustomPlanItem } =
    useStore();
  const [searchParams, setSearchParams] = useSearchParams();

  const rawGroup = searchParams.get('group') as PlanGroup | null;
  const group: PlanGroup = rawGroup && GROUPS.some((g) => g.id === rawGroup) ? rawGroup : 'overview';

  const [query, setQuery] = useState('');
  const [editMode, setEditMode] = useState(searchParams.get('edit') === '1');
  const [openMenuRowId, setOpenMenuRowId] = useState<string | null>(null);
  const [editingRow, setEditingRow] = useState<EditingRowState | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newArea, setNewArea] = useState<TaskArea>('custom');
  const [newNote, setNewNote] = useState('');
  const [openProblem, setOpenProblem] = useState<UnifiedProblem | null>(null);

  const setGroup = (next: PlanGroup) => {
    const params = new URLSearchParams(searchParams);
    params.set('group', next);
    setSearchParams(params, { replace: true });
    setOpenMenuRowId(null);
  };

  const blocks = useMemo(() => {
    const all = PLAN.documentBlocks;
    const q = query.trim().toLowerCase();
    if (q) {
      return all.filter((b) => {
        if (b.kind === 'table') {
          if (b.headers.some((h) => h.toLowerCase().includes(q))) return true;
          return b.rows.some((r) => r.cells.some((c) => c.text.toLowerCase().includes(q)));
        }
        return b.text.toLowerCase().includes(q);
      });
    }
    if (group === 'document') return all;
    const allowed = new Set(GROUP_SECTIONS[group]);
    return all.filter((b) => allowed.has(b.sectionId));
  }, [group, query]);

  const customPlanItems = useMemo(
    () => Object.values(data.custom).filter((c) => c.id.startsWith('custom-plan-')),
    [data.custom]
  );

  const toggleItemDone = async (itemId: string, area: TaskArea) => {
    const rec = data.progress[itemId];
    const doneNow = rec?.status === 'done' || isSolvedStatus(rec?.status);
    if (doneNow) {
      const attId = rec?.attemptLog?.[0]?.id ?? `legacy-${itemId}`;
      await removeAttempt(itemId, attId);
    } else {
      await logProgress({
        sourceId: itemId,
        date: today,
        area,
        status: area === 'dsa' ? 'solved' : 'done',
        minutes: 0
      });
    }
  };

  const getRowChildren = (tableKey: string, rowId: string) => {
    if (DSA_COMPOSITE_TABLES.has(tableKey)) {
      const probs =
        rowId === 'mayaug-04'
          ? PLAN.dsa.augustResolves
          : PLAN.dsa.newProblems.filter((p) => p.scheduleId === rowId);
      const solved = probs.filter((p) => isSolvedStatus(data.progress[p.id]?.status)).length;
      return { probs, solved, total: probs.length };
    }
    return null;
  };

  const getWeekDerivedLabel = (weekIdxZero: number): string => {
    const wkNum = weekIdxZero + 1;
    const wkStart = wkNum === 1 ? '2027-01-01' : addDays('2027-01-11', (wkNum - 2) * 7);
    const wkEnd = wkNum === 1 ? '2027-01-10' : addDays(wkStart, 6);
    const wkDates = listDatesInRange(wkStart, wkEnd);
    let dsaTarget = 0;
    for (const d of wkDates) dsaTarget += getDailyPlan(d, data.profile, data.edits).newProblems.length;
    const dsaSolved = PLAN.dsa.newProblems.filter(
      (p) => isSolvedStatus(data.progress[p.id]?.status) && p.isoDate && p.isoDate >= wkStart && p.isoDate <= wkEnd
    ).length;

    const vids = getDevVideosForWeek(wkNum);
    const vidsDone = vids.filter((v) => data.progress[v.id]?.status === 'done' || isSolvedStatus(data.progress[v.id]?.status)).length;
    const recs = PLAN.recordingTopics.filter((t) => t.weekIndex === weekIdxZero);
    const recsDone = recs.filter((t) => data.progress[t.id]?.status === 'done').length;

    const coreRow = PLAN.tables.coreCs.rows.find((r) => {
      const txt = r.cells[0]?.text ?? '';
      return txt === String(wkNum) || (wkNum >= 16 && txt.includes('16'));
    });
    const coreDone = coreRow && data.progress[coreRow.id]?.status === 'done' ? 1 : 0;

    const parts: string[] = [];
    if (dsaTarget > 0) parts.push(`DSA ${dsaSolved}/${dsaTarget}`);
    if (vids.length > 0) parts.push(`Dev ${vidsDone}/${vids.length}`);
    if (recs.length > 0) parts.push(`Rec ${recsDone}/${recs.length}`);
    if (coreRow) parts.push(`Core CS ${coreDone}/1`);
    return parts.join(' · ');
  };

  const getRecordingWeekBadge = (weekIdxZero: number): string => {
    const recs = PLAN.recordingTopics.filter((t) => t.weekIndex === weekIdxZero);
    const done = recs.filter((t) => data.progress[t.id]?.status === 'done').length;
    return `${done} / ${recs.length}`;
  };

  const renderCell = (cell: PlanTableCell, cellIndex: number, isMonthlyTarget: boolean, rowId: string) => {
    const edit = data.edits[rowId];
    if (isMonthlyTarget && cellIndex === 1 && edit?.target !== undefined) {
      return (
        <span className="font-semibold" style={{ color: 'var(--accent)' }}>
          {`${edit.target} (original: ${cell.text})`}
        </span>
      );
    }
    if (cellIndex === 0 && edit?.title) {
      return (
        <span className="font-semibold" style={{ color: 'var(--accent)' }}>
          {`${edit.title} (original: ${cell.text})`}
        </span>
      );
    }
    return <RunsText runs={cell.runs} fallback={cell.text} />;
  };

  const renderRowMenu = (
    rowId: string,
    originalSummary: string,
    isMonthlyTarget: boolean,
    hidden: boolean,
    changed: boolean,
    edit: (typeof data.edits)[string] | undefined,
    menuKey: string
  ) => {
    const isOpen = openMenuRowId === menuKey;
    return (
      <div className="relative inline-block">
        <button
          type="button"
          aria-label={`Row actions for ${rowId}`}
          onClick={() => setOpenMenuRowId(isOpen ? null : menuKey)}
          className="tap-target inline-flex items-center justify-center rounded-[10px] cursor-pointer"
          style={{
            background: 'var(--surface)',
            color: 'var(--text-secondary)',
            border: '1px solid var(--border)'
          }}
        >
          <MoreHorizontal size={16} />
        </button>
        {isOpen && (
          <div
            role="menu"
            className="surface-card absolute right-0 top-12 z-30 w-44 py-1 flex flex-col"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpenMenuRowId(null);
                setEditingRow({
                  id: rowId,
                  originalSummary,
                  isMonthlyTarget,
                  title: edit?.title ?? '',
                  target: edit?.target !== undefined ? String(edit.target) : '',
                  date: edit?.date ?? '',
                  note: edit?.note ?? ''
                });
              }}
              className="tap-target px-3 text-left t-15 cursor-pointer"
              style={{ background: 'transparent', color: 'var(--text)', border: 'none' }}
            >
              Edit
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpenMenuRowId(null);
                void updatePlanEdit(rowId, { hidden: !hidden });
              }}
              className="tap-target px-3 text-left t-15 cursor-pointer"
              style={{ background: 'transparent', color: 'var(--text)', border: 'none' }}
            >
              {hidden ? 'Show' : 'Hide'}
            </button>
            {changed && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenMenuRowId(null);
                  void resetPlanEdit(rowId);
                }}
                className="tap-target px-3 text-left t-15 cursor-pointer"
                style={{ background: 'transparent', color: 'var(--danger)', border: 'none' }}
              >
                Reset to original
              </button>
            )}
          </div>
        )}
      </div>
    );
  };

  const renderTableBlock = (block: PlanDocumentBlock & { kind: 'table' }) => {
    const discreteTrackable = DISCRETE_TRACKABLE_TABLES.has(block.key);
    const isCompositeDsa = DSA_COMPOSITE_TABLES.has(block.key);
    const isWeekTable = block.key === 'weekByWeek';
    const isRecordingTable = block.key === 'recording';
    const isMonthlyTarget = block.key === 'monthlyTargets';
    const visibleRows = block.rows.filter((r) => editMode || !data.edits[r.id]?.hidden);
    const q = query.trim().toLowerCase();
    const filteredRows = q
      ? visibleRows.filter(
          (r) =>
            r.cells.some((c) => c.text.toLowerCase().includes(q)) ||
            block.headers.some((h) => h.toLowerCase().includes(q))
        )
      : visibleRows;

    const areaForTable: TaskArea =
      block.key === 'coreCs' ? 'coreCs' : block.key === 'systemDesign' ? 'systemDesign' : 'custom';

    return (
      <div key={block.id} id={block.id} data-table-key={block.key} className="surface-card overflow-visible">
        {/* Desktop table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full border-collapse text-left t-13">
            <thead>
              <tr style={{ background: 'var(--surface-muted)', borderBottom: '1px solid var(--border)' }}>
                {discreteTrackable && <th className="px-3 py-2 w-10" aria-label="Done" />}
                {block.headers.map((h, i) => (
                  <th key={i} className="px-3 py-2 font-semibold" style={{ color: 'var(--text)' }}>
                    {h}
                  </th>
                ))}
                {(isCompositeDsa || isWeekTable || isRecordingTable) && (
                  <th className="px-3 py-2 font-semibold" style={{ color: 'var(--text)' }}>
                    Progress
                  </th>
                )}
                {editMode && <th className="px-3 py-2 w-12" aria-label="Actions" />}
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: 'var(--border)' }}>
              {filteredRows.map((row, rowIdx) => {
                const edit = data.edits[row.id];
                const prog = data.progress[row.id];
                const isDone = prog?.status === 'done' || isSolvedStatus(prog?.status);
                const hidden = Boolean(edit?.hidden);
                const changed = Boolean(
                  edit && (edit.hidden || edit.title || edit.target !== undefined || edit.date || edit.note)
                );
                const childInfo = getRowChildren(block.key, row.id);

                return (
                  <tr
                    key={row.id}
                    style={{
                      borderColor: 'var(--border)',
                      opacity: hidden ? 0.55 : 1,
                      background: changed ? 'var(--accent-soft)' : 'transparent'
                    }}
                  >
                    {discreteTrackable && (
                      <td className="px-2 py-1.5 align-top">
                        <button
                          type="button"
                          onClick={() => void toggleItemDone(row.id, areaForTable)}
                          aria-label={`Toggle ${row.cells[0]?.text ?? row.id}`}
                          className="tap-target inline-flex items-center justify-center rounded-[8px] cursor-pointer"
                          style={{ background: 'transparent', border: 'none' }}
                        >
                          <span
                            className="w-5 h-5 rounded-[6px] border flex items-center justify-center"
                            style={{
                              background: isDone ? 'var(--ok)' : 'transparent',
                              borderColor: isDone ? 'var(--ok)' : 'var(--border)',
                              color: '#FFFFFF'
                            }}
                          >
                            {isDone && <Check size={13} />}
                          </span>
                        </button>
                      </td>
                    )}
                    {row.cells.map((cell, ci) => (
                      <td key={ci} className="px-3 py-2 align-top break-words" style={{ color: 'var(--text)' }}>
                        {renderCell(cell, ci, isMonthlyTarget, row.id)}
                        {ci === 0 && changed && (
                          <span
                            className="ml-2 t-13 px-1.5 py-0.5 rounded-[6px] font-medium"
                            style={{ background: 'var(--surface)', color: 'var(--accent)' }}
                          >
                            Changed
                          </span>
                        )}
                      </td>
                    ))}
                    {isCompositeDsa && childInfo && (
                      <td className="px-3 py-2 align-top whitespace-nowrap">
                        <span className="t-13 font-medium" style={{ color: childInfo.solved === childInfo.total && childInfo.total > 0 ? 'var(--ok)' : 'var(--text-secondary)' }}>
                          {childInfo.solved} / {childInfo.total}
                        </span>
                      </td>
                    )}
                    {isWeekTable && (
                      <td className="px-3 py-2 align-top whitespace-nowrap t-13" style={{ color: 'var(--text-secondary)' }}>
                        {getWeekDerivedLabel(rowIdx)}
                      </td>
                    )}
                    {isRecordingTable && (
                      <td className="px-3 py-2 align-top whitespace-nowrap t-13" style={{ color: 'var(--text-secondary)' }}>
                        {getRecordingWeekBadge(rowIdx)}
                      </td>
                    )}
                    {editMode && (
                      <td className="px-2 py-1.5 align-top">
                        {renderRowMenu(
                          row.id,
                          row.cells.map((c) => c.text).join(' · '),
                          isMonthlyTarget,
                          hidden,
                          changed,
                          edit,
                          `d-${row.id}`
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Phone stacked rows (no sideways scroll) */}
        <div className="md:hidden divide-y" style={{ borderColor: 'var(--border)' }}>
          {filteredRows.map((row, rowIdx) => {
            const edit = data.edits[row.id];
            const prog = data.progress[row.id];
            const isDone = prog?.status === 'done' || isSolvedStatus(prog?.status);
            const hidden = Boolean(edit?.hidden);
            const changed = Boolean(
              edit && (edit.hidden || edit.title || edit.target !== undefined || edit.date || edit.note)
            );
            const childInfo = getRowChildren(block.key, row.id);

            return (
              <div
                key={row.id}
                className="p-3 flex flex-col gap-1.5"
                style={{
                  borderColor: 'var(--border)',
                  opacity: hidden ? 0.55 : 1,
                  background: changed ? 'var(--accent-soft)' : 'transparent'
                }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-1 min-w-0 flex-1">
                    {discreteTrackable && (
                      <button
                        type="button"
                        onClick={() => void toggleItemDone(row.id, areaForTable)}
                        aria-label={`Toggle ${row.cells[0]?.text ?? row.id}`}
                        className="tap-target -ml-2 -mt-2 inline-flex items-center justify-center rounded-[8px] shrink-0 cursor-pointer"
                        style={{ background: 'transparent', border: 'none' }}
                      >
                        <span
                          className="w-5 h-5 rounded-[6px] border flex items-center justify-center"
                          style={{
                            background: isDone ? 'var(--ok)' : 'transparent',
                            borderColor: isDone ? 'var(--ok)' : 'var(--border)',
                            color: '#FFFFFF'
                          }}
                        >
                          {isDone && <Check size={13} />}
                        </span>
                      </button>
                    )}
                    <div className="min-w-0 flex-1 flex flex-col gap-1">
                      {row.cells.map((cell, ci) => (
                        <div key={ci} className="t-13 leading-snug break-words">
                          <span className="font-medium" style={{ color: 'var(--text-secondary)' }}>
                            {block.headers[ci]}:{' '}
                          </span>
                          <span style={{ color: 'var(--text)' }}>
                            {renderCell(cell, ci, isMonthlyTarget, row.id)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    {isCompositeDsa && childInfo && (
                      <span
                        className="t-13 px-2 py-0.5 rounded-[6px] font-medium"
                        style={{
                          background:
                            childInfo.solved === childInfo.total && childInfo.total > 0
                              ? 'var(--ok-soft)'
                              : 'var(--surface-muted)',
                          color:
                            childInfo.solved === childInfo.total && childInfo.total > 0
                              ? 'var(--ok)'
                              : 'var(--text-secondary)'
                        }}
                      >
                        {childInfo.solved} / {childInfo.total}
                      </span>
                    )}
                    {isRecordingTable && (
                      <span className="t-13 px-2 py-0.5 rounded-[6px]" style={{ background: 'var(--surface-muted)', color: 'var(--text-secondary)' }}>
                        {getRecordingWeekBadge(rowIdx)}
                      </span>
                    )}
                    {editMode &&
                      renderRowMenu(
                        row.id,
                        row.cells.map((c) => c.text).join(' · '),
                        isMonthlyTarget,
                        hidden,
                        changed,
                        edit,
                        `m-${row.id}`
                      )}
                  </div>
                </div>

                {isWeekTable && (
                  <p className="t-13" style={{ color: 'var(--text-secondary)' }}>
                    {getWeekDerivedLabel(rowIdx)}
                  </p>
                )}

                {/* Per-problem buttons open the same ProblemSheet as DSA — never change status in one tap */}
                {isCompositeDsa && childInfo && childInfo.probs.length > 0 && childInfo.probs.length <= 10 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {childInfo.probs.map((p) => {
                      const solved = isSolvedStatus(data.progress[p.id]?.status);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setOpenProblem(findUnifiedProblemById(p.id, data.custom))}
                          aria-label={`Open LC ${p.number}`}
                          className="tap-target px-2.5 rounded-[8px] inline-flex items-center gap-1 t-13 font-medium cursor-pointer"
                          style={{
                            background: solved ? 'var(--ok-soft)' : 'var(--surface-muted)',
                            color: solved ? 'var(--ok)' : 'var(--text)',
                            border: `1px solid ${solved ? 'var(--ok)' : 'var(--border)'}`
                          }}
                        >
                          {solved && <Check size={13} />} LC {p.number}
                        </button>
                      );
                    })}
                  </div>
                )}

                {changed && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    <span
                      className="t-13 px-2 py-0.5 rounded-[6px] font-medium"
                      style={{ background: 'var(--surface)', color: 'var(--accent)' }}
                    >
                      Changed
                    </span>
                    {edit?.date && (
                      <span className="t-13" style={{ color: 'var(--text-secondary)' }}>
                        Date: {edit.date}
                      </span>
                    )}
                    {edit?.hidden && (
                      <span className="t-13" style={{ color: 'var(--text-secondary)' }}>
                        Hidden
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const renderBlock = (block: PlanDocumentBlock) => {
    if (block.kind === 'heading') {
      const Tag = block.level === 1 ? 'h2' : block.level === 2 ? 'h2' : 'h3';
      return (
        <Tag
          key={block.id}
          id={block.sectionId}
          className={
            block.level === 1
              ? 't-24 font-semibold pt-1 scroll-mt-16'
              : block.level === 2
                ? 't-18 font-semibold pt-3 scroll-mt-16'
                : 't-15 font-semibold pt-2 scroll-mt-16'
          }
          style={{ color: 'var(--text)' }}
        >
          <RunsText runs={block.runs} fallback={block.text} />
        </Tag>
      );
    }
    if (block.kind === 'paragraph') {
      return (
        <p key={block.id} className="t-15 leading-relaxed break-words" style={{ color: 'var(--text)' }}>
          <RunsText runs={block.runs} fallback={block.text} />
        </p>
      );
    }
    if (block.kind === 'bullet') {
      return (
        <div key={block.id} className="flex gap-2 pl-2 t-15 leading-relaxed break-words" style={{ color: 'var(--text)' }}>
          <span aria-hidden="true" style={{ color: 'var(--text-secondary)' }}>
            •
          </span>
          <span className="min-w-0 flex-1">
            <RunsText runs={block.runs} fallback={block.text} />
          </span>
        </div>
      );
    }
    if (block.kind === 'table') return renderTableBlock(block);
    return null;
  };

  const showCareerNotes = (group === 'career' || group === 'document') && !query.trim();

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="t-24 font-semibold" style={{ color: 'var(--text)' }}>
          Plan
        </h1>
        <div className="flex items-center gap-2">
          {editMode && (
            <button
              type="button"
              onClick={() => setAddOpen(true)}
              className="tap-target px-3 rounded-[10px] inline-flex items-center gap-1 t-13 font-medium cursor-pointer"
              style={{ background: 'var(--surface)', color: 'var(--text)', border: '1px solid var(--border)' }}
            >
              <Plus size={15} /> Add
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setEditMode((v) => !v);
              setOpenMenuRowId(null);
            }}
            className="tap-target px-3 rounded-[10px] inline-flex items-center gap-1 t-13 font-medium cursor-pointer"
            style={{
              background: editMode ? 'var(--accent)' : 'var(--surface)',
              color: editMode ? 'var(--accent-text)' : 'var(--text)',
              border: editMode ? 'none' : '1px solid var(--border)'
            }}
          >
            <Pencil size={14} /> {editMode ? 'Done editing' : 'Edit'}
          </button>
        </div>
      </div>

      {/* Grouped navigation in 2 rows of 3 — zero cut-off on 390px */}
      <div className="grid grid-cols-3 gap-1.5" role="tablist" aria-label="Plan sections">
        {GROUPS.map((g) => {
          const active = group === g.id && !query.trim();
          return (
            <button
              key={g.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setQuery('');
                setGroup(g.id);
              }}
              className="tap-target px-2 rounded-[10px] t-13 font-medium cursor-pointer text-center"
              style={{
                background: active ? 'var(--accent-soft)' : 'var(--surface)',
                color: active ? 'var(--accent)' : 'var(--text-secondary)',
                border: `1px solid ${active ? 'var(--accent)' : 'var(--border)'}`
              }}
            >
              {g.label}
            </button>
          );
        })}
      </div>

      <input
        type="text"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search the plan"
        className="tap-target w-full px-3 rounded-[10px]"
        style={{ background: 'var(--surface)', color: 'var(--text)', border: '1px solid var(--border)' }}
      />

      {editMode && (
        <p className="t-13 px-3 py-2 rounded-[10px]" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
          Edit mode is on. Edited targets update Today and DSA, with the original value shown beside them.
        </p>
      )}

      {customPlanItems.length > 0 && (
        <section className="surface-card p-3 flex flex-col gap-2">
          <h2 className="t-15 font-semibold" style={{ color: 'var(--text)' }}>
            Added items
          </h2>
          {customPlanItems.map((c) => (
            <div key={c.id} className="flex flex-col gap-0.5">
              <span className="t-15" style={{ color: 'var(--text)' }}>
                {c.title}
              </span>
              {c.note && (
                <span className="t-13" style={{ color: 'var(--text-secondary)' }}>
                  {c.note}
                </span>
              )}
            </div>
          ))}
        </section>
      )}

      <div className="flex flex-col gap-3">
        {blocks.length === 0 ? (
          <p className="surface-card p-4 t-15" style={{ color: 'var(--text-secondary)' }}>
            No matching plan entries.
          </p>
        ) : (
          blocks.map(renderBlock)
        )}
      </div>

      {/* Note fields for the 10 STAR stories and resume defence sheet */}
      {showCareerNotes && (
        <section className="surface-card p-4 flex flex-col gap-3" aria-label="STAR stories and resume defence notes">
          <h2 className="t-18 font-semibold" style={{ color: 'var(--text)' }}>
            STAR stories and resume defence notes
          </h2>
          <div className="flex flex-col gap-1">
            <label htmlFor="resume-defence-note" className="t-13 font-medium" style={{ color: 'var(--text-secondary)' }}>
              Resume defence sheet
            </label>
            <textarea
              id="resume-defence-note"
              rows={3}
              defaultValue={data.edits['resume-defence']?.note ?? ''}
              onBlur={(e) => {
                const val = e.target.value;
                if (val !== (data.edits['resume-defence']?.note ?? '')) {
                  void updatePlanEdit('resume-defence', { note: val });
                }
              }}
              placeholder="Key defence points for every line on your resume"
              className="px-3 py-2 rounded-[10px] resize-y"
              style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
            />
          </div>
          <div className="flex flex-col gap-2">
            {STAR_STORIES.map((st) => (
              <div key={st.id} className="flex flex-col gap-1">
                <label htmlFor={st.id} className="t-13 font-medium" style={{ color: 'var(--text-secondary)' }}>
                  {st.label}
                </label>
                <input
                  id={st.id}
                  type="text"
                  defaultValue={data.edits[st.id]?.note ?? ''}
                  onBlur={(e) => {
                    const val = e.target.value;
                    if (val !== (data.edits[st.id]?.note ?? '')) {
                      void updatePlanEdit(st.id, { note: val });
                    }
                  }}
                  placeholder="Situation, task, action, result"
                  className="tap-target px-3 rounded-[10px]"
                  style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
                />
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Edit row modal */}
      {editingRow && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(15,20,30,0.45)' }}
          onClick={() => setEditingRow(null)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const parsedTarget = editingRow.target.trim() ? Number(editingRow.target) : undefined;
              void updatePlanEdit(editingRow.id, {
                ...(editingRow.title.trim() ? { title: editingRow.title.trim() } : {}),
                ...(parsedTarget !== undefined && Number.isFinite(parsedTarget) ? { target: parsedTarget } : {}),
                ...(editingRow.date.trim() ? { date: editingRow.date.trim() } : {}),
                ...(editingRow.note.trim() ? { note: editingRow.note.trim() } : {})
              }).then(() => setEditingRow(null));
            }}
            onClick={(e) => e.stopPropagation()}
            className="surface-card w-full max-w-sm p-4 flex flex-col gap-3"
          >
            <h2 className="t-18 font-semibold" style={{ color: 'var(--text)' }}>
              Edit plan item
            </h2>
            <p className="t-13 break-words" style={{ color: 'var(--text-secondary)' }}>
              Original: {editingRow.originalSummary}
            </p>
            {editingRow.isMonthlyTarget && (
              <div className="flex flex-col gap-1">
                <label htmlFor="edit-target" className="t-13 font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Target
                </label>
                <input
                  id="edit-target"
                  type="number"
                  min={0}
                  max={2000}
                  value={editingRow.target}
                  onChange={(e) => setEditingRow({ ...editingRow, target: e.target.value })}
                  className="tap-target px-3 rounded-[10px]"
                  style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
                />
              </div>
            )}
            <div className="flex flex-col gap-1">
              <label htmlFor="edit-title" className="t-13 font-medium" style={{ color: 'var(--text-secondary)' }}>
                Custom label (optional)
              </label>
              <input
                id="edit-title"
                type="text"
                value={editingRow.title}
                onChange={(e) => setEditingRow({ ...editingRow, title: e.target.value })}
                className="tap-target px-3 rounded-[10px]"
                style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="edit-date" className="t-13 font-medium" style={{ color: 'var(--text-secondary)' }}>
                Date override (optional)
              </label>
              <input
                id="edit-date"
                type="date"
                value={editingRow.date}
                onChange={(e) => setEditingRow({ ...editingRow, date: e.target.value })}
                className="tap-target px-3 rounded-[10px]"
                style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingRow(null)}
                className="tap-target px-4 rounded-[10px] cursor-pointer"
                style={{ background: 'var(--surface-muted)', color: 'var(--text)', border: 'none' }}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="tap-target px-4 rounded-[10px] font-medium cursor-pointer"
                style={{ background: 'var(--accent)', color: 'var(--accent-text)', border: 'none' }}
              >
                Save change
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add custom plan item modal */}
      {addOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(15,20,30,0.45)' }}
          onClick={() => setAddOpen(false)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newTitle.trim()) return;
              void addCustomPlanItem({ title: newTitle, area: newArea, note: newNote }).then(() => {
                setNewTitle('');
                setNewNote('');
                setAddOpen(false);
              });
            }}
            onClick={(e) => e.stopPropagation()}
            className="surface-card w-full max-w-sm p-4 flex flex-col gap-3"
          >
            <h2 className="t-18 font-semibold" style={{ color: 'var(--text)' }}>
              Add plan item
            </h2>
            <input
              type="text"
              required
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Item title"
              className="tap-target px-3 rounded-[10px]"
              style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
            />
            <select
              value={newArea}
              onChange={(e) => setNewArea(e.target.value as TaskArea)}
              className="tap-target px-3 rounded-[10px]"
              style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
            >
              <option value="custom">General</option>
              <option value="dsa">DSA</option>
              <option value="development">Development</option>
              <option value="coreCs">Core CS</option>
              <option value="applications">Applications</option>
            </select>
            <input
              type="text"
              value={newNote}
              onChange={(e) => setNewNote(e.target.value)}
              placeholder="Note (optional)"
              className="tap-target px-3 rounded-[10px]"
              style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="tap-target px-4 rounded-[10px] cursor-pointer"
                style={{ background: 'var(--surface-muted)', color: 'var(--text)', border: 'none' }}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="tap-target px-4 rounded-[10px] font-medium cursor-pointer"
                style={{ background: 'var(--accent)', color: 'var(--accent-text)', border: 'none' }}
              >
                Add
              </button>
            </div>
          </form>
        </div>
      )}
      <ProblemSheet problem={openProblem} onClose={() => setOpenProblem(null)} />
    </div>
  );
};
