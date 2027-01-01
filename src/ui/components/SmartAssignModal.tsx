import React, { useEffect, useMemo, useState } from 'react';
import { useTracker } from '../../data/Repository';
import { CANONICAL_PLAN } from '../../plan';
import {
  proposeSmartAssign,
  type ProposedTaskItem,
  type SmartAssignProposal
} from '../../domain/scheduler/smartAssign';
import { CATEGORY_META, formatDurationCompact } from '../../domain/categoryMeta';
import { getWeekBounds, getCanonicalWeekForDate } from '../../domain/date/istDate';
import { Badge, BottomSheet, Button } from './Primitives';
import { useToast } from './Toast';

export interface SmartAssignModalProps {
  open: boolean;
  onClose: () => void;
  selectedDate: string;
}

export const SmartAssignModal: React.FC<SmartAssignModalProps> = ({
  open,
  onClose,
  selectedDate
}) => {
  const {
    account,
    todayIst,
    twoDayPauseAcceptedUntil,
    applySmartAssign
  } = useTracker();
  const { showToast } = useToast();

  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [dateOverrides, setDateOverrides] = useState<Record<string, string>>({});
  const [applying, setApplying] = useState(false);

  const weekWin = useMemo(() => getCanonicalWeekForDate(selectedDate), [selectedDate]);
  const weekStartDate = weekWin ? getWeekBounds(weekWin.weekNumber).startDate : selectedDate;

  const proposal = useMemo<SmartAssignProposal | null>(() => {
    if (!open || !account) return null;
    return proposeSmartAssign({
      canonicalPlan: CANONICAL_PLAN,
      state: account,
      todayIst: selectedDate > todayIst ? selectedDate : todayIst,
      weekStartDate,
      acceptTwoDayPauseRecommendation: Boolean(
        twoDayPauseAcceptedUntil && twoDayPauseAcceptedUntil >= todayIst
      )
    });
  }, [open, account, selectedDate, todayIst, weekStartDate, twoDayPauseAcceptedUntil]);

  const flatItems = useMemo(() => {
    if (!proposal) return [] as { key: string; date: string; item: ProposedTaskItem }[];
    const rows: { key: string; date: string; item: ProposedTaskItem }[] = [];
    for (const [d, items] of Object.entries(proposal.proposedByDate).sort(([a], [b]) =>
      a.localeCompare(b)
    )) {
      for (const item of items) {
        rows.push({ key: `${d}::${item.id}`, date: d, item });
      }
    }
    return rows;
  }, [proposal]);

  useEffect(() => {
    if (!open || !proposal) return;
    setSelectedKeys(new Set(flatItems.map((r) => r.key)));
    setDateOverrides({});
  }, [open, proposal, flatItems]);

  if (!open || !proposal) return null;

  const openDates = Object.keys(proposal.capacityByDate).sort();

  const toggleKey = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleApply = async () => {
    const chosen = flatItems
      .filter((r) => selectedKeys.has(r.key))
      .map((r) => ({
        date: dateOverrides[r.key] ?? r.date,
        item: r.item
      }));
    if (chosen.length === 0) {
      onClose();
      return;
    }
    setApplying(true);
    try {
      await applySmartAssign(proposal, chosen);
      showToast({
        message: `Applied ${chosen.length} Smart Assign task${chosen.length === 1 ? '' : 's'}`,
        tone: 'positive'
      });
      onClose();
    } finally {
      setApplying(false);
    }
  };

  return (
    <BottomSheet open wide onClose={onClose} title="Smart Assign — Preview & Approve">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="muted-text" style={{ fontSize: 12 }}>
          Period: <span className="tabular">{proposal.periodStartDate}</span> to{' '}
          <span className="tabular">{proposal.endDate}</span>
          {proposal.weekNumber ? ` · Week ${proposal.weekNumber}` : ''}
          {!proposal.isCanonicalWeeklyTablePeriod && ' (Generated from Monthly Target)'}
        </div>

        {proposal.warnings.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {proposal.warnings.map((w, idx) => (
              <div key={idx} className="banner-box" data-tone="warning">
                {w}
              </div>
            ))}
          </div>
        )}

        {/* Day capacity summary */}
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Mode</th>
                <th>Budget</th>
                <th>Locked</th>
                <th>Retained</th>
                <th>Proposed</th>
                <th>Open</th>
              </tr>
            </thead>
            <tbody>
              {openDates.map((d) => {
                const cap = proposal.capacityByDate[d]!;
                return (
                  <tr key={d} style={{ whiteSpace: 'nowrap' }}>
                    <td className="tabular">{d}</td>
                    <td>
                      <Badge
                        tone={
                          cap.mode === 'blocked'
                            ? 'danger'
                            : cap.mode === 'normal'
                              ? 'neutral'
                              : 'accent'
                        }
                      >
                        {cap.mode}
                      </Badge>
                    </td>
                    <td className="tabular">{formatDurationCompact(cap.baseBudgetMin)}</td>
                    <td className="tabular">{formatDurationCompact(cap.lockedUsedMin)}</td>
                    <td className="tabular">{formatDurationCompact(cap.retainedUnlockedMin)}</td>
                    <td className="tabular">{formatDurationCompact(cap.proposedMin)}</td>
                    <td className="tabular" style={{ color: cap.availableMin < 0 ? 'var(--danger)' : undefined }}>
                      {cap.availableMin < 0
                        ? `-${formatDurationCompact(Math.abs(cap.availableMin))}`
                        : formatDurationCompact(cap.availableMin)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Proposed task list with per-item checkbox and day override */}
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <strong style={{ fontSize: 13 }}>
              Proposed Tasks ({selectedKeys.size} / {flatItems.length} selected)
            </strong>
            <div style={{ display: 'flex', gap: 6 }}>
              <Button
                variant="ghost"
                style={{ minHeight: 28, fontSize: 12 }}
                onClick={() => setSelectedKeys(new Set(flatItems.map((r) => r.key)))}
              >
                Select all
              </Button>
              <Button
                variant="ghost"
                style={{ minHeight: 28, fontSize: 12 }}
                onClick={() => setSelectedKeys(new Set())}
              >
                Clear
              </Button>
            </div>
          </div>

          {flatItems.length === 0 ? (
            <div className="muted-text" style={{ fontSize: 13 }}>
              Nothing new needs scheduling for this week — existing tasks/logs cover available targets.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {flatItems.map((row) => {
                const checked = selectedKeys.has(row.key);
                const chosenDate = dateOverrides[row.key] ?? row.date;
                return (
                  <div
                    key={row.key}
                    style={{
                      border: '1px solid var(--border)',
                      borderRadius: 'var(--radius-md)',
                      padding: 8,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', flex: '1 1 200px' }}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleKey(row.key)}
                        />
                        <div>
                          <div style={{ fontWeight: 500, fontSize: 13 }}>{row.item.title}</div>
                          <div className="muted-text" style={{ fontSize: 11 }}>
                            {CATEGORY_META[row.item.category].shortLabel} · {row.item.targetUnits} unit(s) ·{' '}
                            {formatDurationCompact(row.item.estimatedMin)} · {row.item.priority}
                            {row.item.allocationOrigin === 'generated_from_monthly' &&
                              ' · Generated from monthly'}
                          </div>
                        </div>
                      </label>
                      <select
                        className="input tabular"
                        style={{ width: 'auto', minHeight: 30, fontSize: 12, padding: '2px 8px' }}
                        aria-label={`Assign date for ${row.item.title}`}
                        value={chosenDate}
                        onChange={(e) =>
                          setDateOverrides((prev) => ({ ...prev, [row.key]: e.target.value }))
                        }
                      >
                        {openDates.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="muted-text" style={{ fontSize: 11, paddingLeft: 22 }}>
                      Why: {row.item.rationale}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Unplaced remainder */}
        {proposal.unplacedRemainder.length > 0 && (
          <div className="banner-box" data-tone="warning">
            <strong style={{ display: 'block', marginBottom: 4 }}>
              Unplaced Remainder ({proposal.unplacedRemainder.length})
            </strong>
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12 }}>
              {proposal.unplacedRemainder.map((u, idx) => (
                <li key={idx} style={{ marginBottom: 3 }}>
                  <strong>{u.title}</strong> ({u.units} unit(s), {formatDurationCompact(u.minutes)}) —{' '}
                  {u.reason}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Existing unlocked actions */}
        {proposal.existingUnlockedActions.length > 0 && (
          <div className="muted-text" style={{ fontSize: 12 }}>
            <strong>Existing unlocked tasks:</strong>{' '}
            {proposal.existingUnlockedActions
              .map((a) => `${a.title} (${a.action}${a.targetDate ? ` → ${a.targetDate}` : ''})`)
              .join('; ')}
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, paddingTop: 4 }}>
          <Button variant="secondary" onClick={onClose}>
            Cancel (No changes)
          </Button>
          <Button
            variant="primary"
            disabled={applying || selectedKeys.size === 0}
            onClick={() => void handleApply()}
          >
            {applying ? 'Applying...' : `Approve & Apply (${selectedKeys.size})`}
          </Button>
        </div>
      </div>
    </BottomSheet>
  );
};
