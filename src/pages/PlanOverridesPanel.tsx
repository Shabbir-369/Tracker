import React, { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { useTracker } from '../data/Repository';
import { CANONICAL_PLAN } from '../plan';
import { Badge, BottomSheet, Button, Card } from '../ui/components/Primitives';
import { useToast } from '../ui/components/Toast';

export const PlanOverridesPanel: React.FC = () => {
  const {
    account,
    updatePlanOverrides,
    restoreDefaultPlanOverrides
  } = useTracker();
  const { showToast } = useToast();

  const [newBlockDate, setNewBlockDate] = useState('');
  const [newBlockReason, setNewBlockReason] = useState('');
  const [mayStart, setMayStart] = useState(
    account?.planOverrides.calendarOverrides.mayEndSemStart ?? '2027-05-01'
  );
  const [mayEnd, setMayEnd] = useState(
    account?.planOverrides.calendarOverrides.mayEndSemEnd ?? '2027-05-20'
  );
  const [moonstonePct, setMoonstonePct] = useState(
    String(account?.planOverrides.calendarOverrides.moonstoneCapacityPct ?? 50)
  );
  const [sundayPct, setSundayPct] = useState(
    String(account?.planOverrides.calendarOverrides.sundayMaxCapacityPct ?? 65)
  );
  const [mstCap, setMstCap] = useState(
    String(account?.planOverrides.calendarOverrides.mstDailyCapMin ?? 60)
  );
  const [restartPct, setRestartPct] = useState(
    String(account?.planOverrides.calendarOverrides.restartDay1Pct ?? 60)
  );

  // Thresholds
  const [onTrackPct, setOnTrackPct] = useState(
    String(account?.planOverrides.statusThresholds.onTrackMinPct ?? 90)
  );
  const [slightlyPct, setSlightlyPct] = useState(
    String(account?.planOverrides.statusThresholds.slightlyBehindMinPct ?? 75)
  );
  const [reviewPct, setReviewPct] = useState(
    String(account?.planOverrides.statusThresholds.twoWeekReviewPct ?? 80)
  );
  const [guardMin, setGuardMin] = useState(
    String(account?.planOverrides.statusThresholds.longTimerGuardMin ?? 180)
  );

  // Quick weekly override editor
  const [wkSelect, setWkSelect] = useState('wk_1');
  const [wkDsa, setWkDsa] = useState('');
  const [wkSql, setWkSql] = useState('');
  const [wkApt, setWkApt] = useState('');

  // Quick monthly override editor
  const [moSelect, setMoSelect] = useState('2027-01');
  const [moDsa, setMoDsa] = useState('');
  const [moNote, setMoNote] = useState('');

  const [restorePreviewOpen, setRestorePreviewOpen] = useState(false);

  if (!account) return null;

  const ov = account.planOverrides;
  const blockedEntries = Object.entries(ov.blockedDates).sort(([a], [b]) => a.localeCompare(b));
  const weeklyOverrideEntries = Object.entries(ov.weeklyOverrides);
  const monthlyOverrideEntries = Object.entries(ov.monthlyOverrides);

  const saveCalendarAndHeuristics = async (e: React.FormEvent) => {
    e.preventDefault();
    await updatePlanOverrides(
      {
        calendarOverrides: {
          ...(mayStart ? { mayEndSemStart: mayStart } : {}),
          ...(mayEnd ? { mayEndSemEnd: mayEnd } : {}),
          moonstoneCapacityPct: Math.max(10, Math.min(100, Number(moonstonePct) || 50)),
          sundayMaxCapacityPct: Math.max(10, Math.min(100, Number(sundayPct) || 65)),
          mstDailyCapMin: Math.max(15, Math.min(360, Number(mstCap) || 60)),
          restartDay1Pct: Math.max(20, Math.min(100, Number(restartPct) || 60))
        },
        statusThresholds: {
          ...ov.statusThresholds,
          onTrackMinPct: Math.max(50, Math.min(100, Number(onTrackPct) || 90)),
          slightlyBehindMinPct: Math.max(20, Math.min(95, Number(slightlyPct) || 75)),
          twoWeekReviewPct: Math.max(20, Math.min(100, Number(reviewPct) || 80)),
          longTimerGuardMin: Math.max(30, Math.min(720, Number(guardMin) || 180))
        }
      },
      'Update calendar & configurable thresholds'
    );
    showToast({ message: 'Saved personal plan parameters', tone: 'positive' });
  };

  const addBlockedDate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBlockDate || !newBlockReason.trim()) return;
    await updatePlanOverrides(
      {
        blockedDates: {
          ...ov.blockedDates,
          [newBlockDate]: {
            reason: newBlockReason.trim(),
            blockedAtMs: Date.now()
          }
        }
      },
      `Block date ${newBlockDate}`
    );
    setNewBlockDate('');
    setNewBlockReason('');
    showToast({ message: `Marked ${newBlockDate} as busy`, tone: 'neutral' });
  };

  const removeBlockedDate = async (d: string) => {
    const next = { ...ov.blockedDates };
    delete next[d];
    await updatePlanOverrides({ blockedDates: next }, `Unblock date ${d}`);
  };

  const saveWeeklyOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    const patch: Record<string, unknown> = { updatedAtMs: Date.now() };
    if (wkDsa.trim() !== '') patch.dsaTarget = Math.max(0, Math.min(200, Number(wkDsa) || 0));
    if (wkSql.trim() !== '') patch.sqlTarget = Math.max(0, Math.min(50, Number(wkSql) || 0));
    if (wkApt.trim() !== '') patch.aptTarget = Math.max(0, Math.min(200, Number(wkApt) || 0));
    await updatePlanOverrides(
      {
        weeklyOverrides: {
          ...ov.weeklyOverrides,
          [wkSelect]: patch
        }
      },
      `Override targets for ${wkSelect}`
    );
    setWkDsa('');
    setWkSql('');
    setWkApt('');
    showToast({ message: `Saved override for ${wkSelect}`, tone: 'positive' });
  };

  const saveMonthlyOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    const patch: Record<string, unknown> = { updatedAtMs: Date.now() };
    if (moDsa.trim() !== '') patch.dsaTarget = Math.max(0, Math.min(600, Number(moDsa) || 0));
    if (moNote.trim() !== '') patch.milestoneNote = moNote.trim();
    await updatePlanOverrides(
      {
        monthlyOverrides: {
          ...ov.monthlyOverrides,
          [moSelect]: patch
        }
      },
      `Override monthly target ${moSelect}`
    );
    setMoDsa('');
    setMoNote('');
    showToast({ message: `Saved override for ${moSelect}`, tone: 'positive' });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <Card>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <div>
            <h2 className="section-title">Personal Overrides vs Canonical Plan</h2>
            <p className="muted-text" style={{ margin: '4px 0 0' }}>
              Changes below modify only your personal overrides — the bundled 2027 DOCX template
              and your logged work are never rewritten.
            </p>
          </div>
          <Button variant="secondary" onClick={() => setRestorePreviewOpen(true)}>
            Restore Default Plan
          </Button>
        </div>
      </Card>

      <div className="grid-2">
        <Card>
          <h2 className="section-title" style={{ marginBottom: 10 }}>
            Calendar &amp; Configurable Heuristics [C]
          </h2>
          <form onSubmit={(e) => void saveCalendarAndHeuristics(e)} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="grid-2" style={{ gap: 10 }}>
              <label className="field">
                <span className="field-label">May End-sem start (5 DSA/wk, 0 Dev)</span>
                <input className="input tabular" type="date" value={mayStart} onChange={(e) => setMayStart(e.target.value)} />
              </label>
              <label className="field">
                <span className="field-label">May End-sem end</span>
                <input className="input tabular" type="date" value={mayEnd} onChange={(e) => setMayEnd(e.target.value)} />
              </label>
            </div>
            <div className="grid-2" style={{ gap: 10 }}>
              <label className="field">
                <span className="field-label">Moonstone Fest capacity % [C]</span>
                <input className="input tabular" type="number" min={10} max={100} value={moonstonePct} onChange={(e) => setMoonstonePct(e.target.value)} />
              </label>
              <label className="field">
                <span className="field-label">Sunday ceiling % [C]</span>
                <input className="input tabular" type="number" min={10} max={100} value={sundayPct} onChange={(e) => setSundayPct(e.target.value)} />
              </label>
            </div>
            <div className="grid-2" style={{ gap: 10 }}>
              <label className="field">
                <span className="field-label">MST-1/2 daily cap (min) [C]</span>
                <input className="input tabular" type="number" min={15} max={360} value={mstCap} onChange={(e) => setMstCap(e.target.value)} />
              </label>
              <label className="field">
                <span className="field-label">Calm Restart Day 1 % [C]</span>
                <input className="input tabular" type="number" min={20} max={100} value={restartPct} onChange={(e) => setRestartPct(e.target.value)} />
              </label>
            </div>
            <div className="grid-2" style={{ gap: 10 }}>
              <label className="field">
                <span className="field-label">On track threshold % [C]</span>
                <input className="input tabular" type="number" min={50} max={100} value={onTrackPct} onChange={(e) => setOnTrackPct(e.target.value)} />
              </label>
              <label className="field">
                <span className="field-label">Slightly behind threshold % [C]</span>
                <input className="input tabular" type="number" min={20} max={95} value={slightlyPct} onChange={(e) => setSlightlyPct(e.target.value)} />
              </label>
            </div>
            <div className="grid-2" style={{ gap: 10 }}>
              <label className="field">
                <span className="field-label">Two-week review rule % [B]</span>
                <input className="input tabular" type="number" min={20} max={100} value={reviewPct} onChange={(e) => setReviewPct(e.target.value)} />
              </label>
              <label className="field">
                <span className="field-label">Long timer guard (min) [B]</span>
                <input className="input tabular" type="number" min={30} max={720} value={guardMin} onChange={(e) => setGuardMin(e.target.value)} />
              </label>
            </div>
            <Button type="submit" variant="primary" style={{ alignSelf: 'flex-start' }}>
              Save parameters
            </Button>
          </form>
        </Card>

        <Card>
          <h2 className="section-title" style={{ marginBottom: 10 }}>
            Blocked / Busy Dates ({blockedEntries.length})
          </h2>
          <form onSubmit={(e) => void addBlockedDate(e)} style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
            <div className="grid-2" style={{ gap: 8 }}>
              <input
                required
                className="input tabular"
                type="date"
                aria-label="Busy date"
                value={newBlockDate}
                onChange={(e) => setNewBlockDate(e.target.value)}
              />
              <input
                required
                className="input"
                placeholder="Reason (e.g. Travel, Lab exam)"
                value={newBlockReason}
                onChange={(e) => setNewBlockReason(e.target.value)}
              />
            </div>
            <Button type="submit" variant="secondary" style={{ alignSelf: 'flex-start' }}>
              Mark date busy
            </Button>
          </form>

          {blockedEntries.length === 0 ? (
            <p className="muted-text" style={{ margin: 0 }}>
              No custom busy dates set.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {blockedEntries.map(([d, info]) => (
                <div
                  key={d}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '6px 8px',
                    border: '1px solid var(--border)',
                    borderRadius: 'var(--radius-sm)'
                  }}
                >
                  <div>
                    <span className="tabular" style={{ fontWeight: 600 }}>{d}</span> — {info.reason}
                  </div>
                  <Button
                    variant="ghost"
                    iconOnly
                    style={{ minHeight: 28, minWidth: 28 }}
                    aria-label={`Unblock ${d}`}
                    onClick={() => void removeBlockedDate(d)}
                  >
                    <Trash2 size={13} />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <div className="grid-2">
        <Card>
          <h2 className="section-title" style={{ marginBottom: 10 }}>
            Weekly Target Override ({weeklyOverrideEntries.length} customized)
          </h2>
          <form onSubmit={(e) => void saveWeeklyOverride(e)} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <select className="input" value={wkSelect} onChange={(e) => setWkSelect(e.target.value)}>
              {CANONICAL_PLAN.weeklyTargets.map((w) => (
                <option key={w.weekNumber} value={`wk_${w.weekNumber}`}>
                  Week {w.weekNumber} ({w.startsLabel}) — default DSA {w.dsaRunningTotal}
                </option>
              ))}
            </select>
            <div className="grid-3" style={{ gap: 8 }}>
              <input className="input tabular" type="number" placeholder="DSA total" value={wkDsa} onChange={(e) => setWkDsa(e.target.value)} />
              <input className="input tabular" type="number" placeholder="SQL total" value={wkSql} onChange={(e) => setWkSql(e.target.value)} />
              <input className="input tabular" type="number" placeholder="Aptitude Qs" value={wkApt} onChange={(e) => setWkApt(e.target.value)} />
            </div>
            <Button type="submit" variant="secondary" style={{ alignSelf: 'flex-start' }}>
              Save weekly override
            </Button>
          </form>
          {weeklyOverrideEntries.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
              {weeklyOverrideEntries.map(([wk]) => (
                <Badge key={wk} tone="accent">{wk} overridden</Badge>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <h2 className="section-title" style={{ marginBottom: 10 }}>
            Monthly Milestone Override ({monthlyOverrideEntries.length} customized)
          </h2>
          <form onSubmit={(e) => void saveMonthlyOverride(e)} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <select className="input" value={moSelect} onChange={(e) => setMoSelect(e.target.value)}>
              {CANONICAL_PLAN.monthlyTargets.map((m) => {
                const key = `2027-${String(m.monthIndex).padStart(2, '0')}`;
                return (
                  <option key={key} value={key}>
                    {m.endOfMonth} — default DSA {m.dsaTargetText}
                  </option>
                );
              })}
            </select>
            <div className="grid-2" style={{ gap: 8 }}>
              <input className="input tabular" type="number" placeholder="DSA target" value={moDsa} onChange={(e) => setMoDsa(e.target.value)} />
              <input className="input" placeholder="Custom milestone note" value={moNote} onChange={(e) => setMoNote(e.target.value)} />
            </div>
            <Button type="submit" variant="secondary" style={{ alignSelf: 'flex-start' }}>
              Save monthly override
            </Button>
          </form>
          {monthlyOverrideEntries.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
              {monthlyOverrideEntries.map(([mo]) => (
                <Badge key={mo} tone="accent">{mo} overridden</Badge>
              ))}
            </div>
          )}
        </Card>
      </div>

      <BottomSheet
        open={restorePreviewOpen}
        onClose={() => setRestorePreviewOpen(false)}
        title="Restore Default 2027 Plan"
      >
        <p style={{ margin: 0, fontSize: 13 }}>
          This resets all personal overrides back to the canonical defaults extracted from{' '}
          <strong>Plan, 2027.docx</strong>. Your logged work, DSA notes, applications, and commit
          history are preserved untouched.
        </p>
        <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12 }}>
          <li>Blocked dates to clear: {blockedEntries.length}</li>
          <li>Weekly target overrides to clear: {weeklyOverrideEntries.length}</li>
          <li>Monthly milestone overrides to clear: {monthlyOverrideEntries.length}</li>
          <li>Heuristics &amp; thresholds reset to Moonstone 50%, Sunday 65%, MST 60m, Restart 60%, Review 80%, Guard 180m</li>
        </ul>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <Button variant="secondary" onClick={() => setRestorePreviewOpen(false)}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={() => {
              void restoreDefaultPlanOverrides();
              setRestorePreviewOpen(false);
              showToast({ message: 'Restored default 2027 plan overrides', tone: 'positive' });
            }}
          >
            Confirm Restore Defaults
          </Button>
        </div>
      </BottomSheet>
    </div>
  );
};
