import React, { useEffect, useMemo, useState } from 'react';
import { useTracker } from '../data/Repository';
import {
  computeCommitReadableDiffs,
  formatDiffValue,
  reconstructStateAtCommit
} from '../domain/history/historyEngine';
import { validateBackupJson } from '../domain/validation/schemas';
import { Badge, BottomSheet, Button, Card } from '../ui/components/Primitives';
import { useToast } from '../ui/components/Toast';

export const SettingsPage: React.FC = () => {
  const {
    account,
    loading,
    saveStatus,
    pendingMutations,
    adapterMode,
    updateProfile,
    setTheme,
    exportBackup,
    importBackupIntoHistory,
    restoreFromCommit,
    applyJsonEdit
  } = useTracker();
  const { showToast } = useToast();

  const [name, setName] = useState('');
  const [passingYear, setPassingYear] = useState('2028');
  const [institution, setInstitution] = useState('');
  const [course, setCourse] = useState('');
  const [offerTarget, setOfferTarget] = useState('');
  const [weekdayMinutes, setWeekdayMinutes] = useState('220');
  const [weekendMinutes, setWeekendMinutes] = useState('495');
  const [internshipMode, setInternshipMode] = useState(false);

  // History inspector state
  const [selectedCommitId, setSelectedCommitId] = useState<string | null>(null);
  const [showFullState, setShowFullState] = useState(false);
  const [confirmRestoreId, setConfirmRestoreId] = useState<string | null>(null);

  // Backup import state
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [importConfirmed, setImportConfirmed] = useState(false);

  // Guarded Advanced JSON Editor state (always locked by default; auto-relocks after apply!)
  const [jsonUnlocked, setJsonUnlocked] = useState(false);
  const [unlockPhrase, setUnlockPhrase] = useState('');
  const [backupDownloadedForEdit, setBackupDownloadedForEdit] = useState(false);
  const [jsonDraft, setJsonDraft] = useState('');
  const [jsonError, setJsonError] = useState<string | null>(null);

  useEffect(() => {
    if (!account) return;
    setName(account.profile.name);
    setPassingYear(String(account.profile.passingYear));
    setInstitution(account.profile.institution);
    setCourse(account.profile.course);
    setOfferTarget(account.profile.offerTarget);
    setWeekdayMinutes(String(account.profile.weekdayMinutes));
    setWeekendMinutes(String(account.profile.weekendMinutes));
    setInternshipMode(account.profile.internshipMode);
  }, [account]);

  const commits = useMemo(
    () => (account ? Object.values(account.commits).sort((a, b) => b.seq - a.seq) : []),
    [account?.commits]
  );

  const selectedCommit = selectedCommitId ? account?.commits[selectedCommitId] ?? null : null;
  const selectedDiffs = useMemo(
    () => (selectedCommit ? computeCommitReadableDiffs(selectedCommit) : []),
    [selectedCommit]
  );
  const reconstructedFullState = useMemo(() => {
    if (!account || !selectedCommitId || !showFullState) return null;
    try {
      return reconstructStateAtCommit(account, selectedCommitId, { reconcileProjections: true });
    } catch {
      return null;
    }
  }, [account, selectedCommitId, showFullState]);

  const importPreview = useMemo(() => {
    if (!importText.trim()) return null;
    return validateBackupJson(importText);
  }, [importText]);

  if (loading || !account) {
    return (
      <Card>
        <p className="muted-text" style={{ margin: 0 }}>
          Loading account settings...
        </p>
      </Card>
    );
  }

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedYear = Number(passingYear);
    const safeYear =
      Number.isInteger(parsedYear) && parsedYear >= 2020 && parsedYear <= 2035 ? parsedYear : 2028;

    await updateProfile({
      name: name.trim(),
      passingYear: safeYear,
      institution: institution.trim(),
      course: course.trim(),
      offerTarget: offerTarget.trim(),
      weekdayMinutes: Math.max(0, Math.min(1440, Number(weekdayMinutes) || 0)),
      weekendMinutes: Math.max(0, Math.min(1440, Number(weekendMinutes) || 0)),
      internshipMode
    });
    showToast({ message: 'Profile saved', tone: 'positive' });
  };

  const handleDownloadBackup = async (): Promise<string> => {
    const json = await exportBackup();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tracker-backup-seq-${account.meta.commitCount}.json`;
    a.click();
    URL.revokeObjectURL(url);
    return json;
  };

  const handleImportSubmit = async () => {
    setImportError(null);
    try {
      await importBackupIntoHistory(importText, importConfirmed);
      setImportText('');
      setImportConfirmed(false);
      showToast({ message: 'Imported backup cleanly as new history commit', tone: 'positive' });
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Backup import failed');
    }
  };

  const handleUnlockJsonEditor = async () => {
    setJsonError(null);
    if (unlockPhrase.trim() !== 'UNLOCK HISTORY EDITOR') {
      setJsonError('Type "UNLOCK HISTORY EDITOR" exactly to proceed.');
      return;
    }
    if (!backupDownloadedForEdit) {
      await handleDownloadBackup();
      setBackupDownloadedForEdit(true);
    }
    const mutable = {
      profile: account.profile,
      planOverrides: account.planOverrides,
      daily: account.daily,
      logsByMonth: account.logsByMonth,
      dsaProblems: account.dsaProblems,
      applications: account.applications,
      timer: account.timer
    };
    setJsonDraft(JSON.stringify(mutable, null, 2));
    setJsonUnlocked(true);
  };

  const handleApplyJsonEdit = async () => {
    setJsonError(null);
    try {
      await applyJsonEdit(jsonDraft, unlockPhrase, backupDownloadedForEdit);
      // Immediately re-lock afterwards!
      setJsonUnlocked(false);
      setUnlockPhrase('');
      setBackupDownloadedForEdit(false);
      setJsonDraft('');
      showToast({ message: 'Applied JSON edit & re-locked editor', tone: 'positive' });
    } catch (err) {
      setJsonError(err instanceof Error ? err.message : 'Failed to apply JSON edit');
    }
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Settings</h1>
          <p className="page-subtitle">
            Profile preferences, theme, backups, diff-first commit history, and guarded JSON editor.
          </p>
        </div>
        <Badge tone="neutral">
          {adapterMode === 'local' ? 'Local Adapter Active' : 'Firebase Connected'}
        </Badge>
      </div>

      <div className="grid-2">
        <Card>
          <h2 className="section-title" style={{ marginBottom: 12 }}>
            Profile &amp; Routine Defaults
          </h2>
          <form
            onSubmit={(e) => void handleSaveProfile(e)}
            style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
          >
            <label className="field">
              <span className="field-label">Your name</span>
              <input
                className="input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Enter display name"
              />
            </label>

            <div className="grid-2" style={{ gap: 10 }}>
              <label className="field">
                <span className="field-label">Passing year (Roadmap remains Jan–Aug 2027)</span>
                <input
                  className="input tabular"
                  type="number"
                  min={2020}
                  max={2035}
                  value={passingYear}
                  onChange={(e) => setPassingYear(e.target.value)}
                />
              </label>

              <label className="field">
                <span className="field-label">Target offer (optional, e.g. X LPA)</span>
                <input
                  className="input"
                  value={offerTarget}
                  onChange={(e) => setOfferTarget(e.target.value)}
                  placeholder="Optional custom goal"
                />
              </label>
            </div>

            <div className="grid-2" style={{ gap: 10 }}>
              <label className="field">
                <span className="field-label">Institution</span>
                <input
                  className="input"
                  value={institution}
                  onChange={(e) => setInstitution(e.target.value)}
                  placeholder="e.g. Medicaps University"
                />
              </label>
              <label className="field">
                <span className="field-label">Course</span>
                <input
                  className="input"
                  value={course}
                  onChange={(e) => setCourse(e.target.value)}
                  placeholder="e.g. B.Tech IT"
                />
              </label>
            </div>

            <div className="grid-2" style={{ gap: 10 }}>
              <label className="field">
                <span className="field-label">Weekday capacity (minutes)</span>
                <input
                  className="input tabular"
                  type="number"
                  min={0}
                  max={1440}
                  value={weekdayMinutes}
                  onChange={(e) => setWeekdayMinutes(e.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">Weekend day capacity (minutes)</span>
                <input
                  className="input tabular"
                  type="number"
                  min={0}
                  max={1440}
                  value={weekendMinutes}
                  onChange={(e) => setWeekendMinutes(e.target.value)}
                />
              </label>
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={internshipMode}
                onChange={(e) => setInternshipMode(e.target.checked)}
              />
              <span>Internship mode (15h/wk: 60m weekday / 300m weekend from Jun–Aug)</span>
            </label>

            <div style={{ display: 'flex', alignItems: 'center', gap: 10, paddingTop: 4 }}>
              <Button
                type="submit"
                variant="primary"
                disabled={pendingMutations > 0 || saveStatus === 'saving'}
              >
                {pendingMutations > 0 ? 'Saving...' : 'Save profile'}
              </Button>
              {pendingMutations === 0 && saveStatus === 'saved' && (
                <Badge tone="positive">Saved</Badge>
              )}
              {saveStatus === 'failed' && <Badge tone="danger">Save failed</Badge>}
            </div>
          </form>
        </Card>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <Card>
            <h2 className="section-title" style={{ marginBottom: 10 }}>
              Appearance &amp; Data Status
            </h2>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
              <Button
                variant={account.profile.theme === 'light' ? 'primary' : 'secondary'}
                onClick={() => void setTheme('light')}
              >
                Light theme
              </Button>
              <Button
                variant={account.profile.theme === 'dark' ? 'primary' : 'secondary'}
                onClick={() => void setTheme('dark')}
              >
                Dark theme
              </Button>
              <Button variant="secondary" onClick={() => void handleDownloadBackup()}>
                Export JSON backup
              </Button>
            </div>
            <div className="muted-text mono" style={{ fontSize: 12, marginBottom: 8 }}>
              schemaVersion: {account.meta.schemaVersion} · commitCount: {account.meta.commitCount}
              <br />
              lastCommitId: {account.meta.lastCommitId}
            </div>
            <div className="banner-box" data-tone="neutral" style={{ fontSize: 12 }}>
              <strong>Storage mode:</strong>{' '}
              {adapterMode === 'local'
                ? 'Local browser storage (isolated from legacy tracker-83156). To connect a new Firebase project later, follow docs/FIREBASE_SETUP.md and deploy database.rules.json.'
                : 'Connected to Firebase Realtime Database.'}
            </div>
          </Card>

          <Card>
            <h2 className="section-title" style={{ marginBottom: 8 }}>
              Import Validated Backup
            </h2>
            <textarea
              className="input mono"
              rows={3}
              style={{ fontSize: 12 }}
              placeholder="Paste exported Tracker backup JSON to preview & import..."
              value={importText}
              onChange={(e) => {
                setImportText(e.target.value);
                setImportConfirmed(false);
                setImportError(null);
              }}
            />
            {importPreview && (
              <div style={{ marginTop: 8 }}>
                {importPreview.ok ? (
                  <div className="banner-box" data-tone="positive" style={{ fontSize: 12 }}>
                    Valid backup: {importPreview.summary.commitCount} commits,{' '}
                    {importPreview.summary.activeLogs} active logs, passingYear{' '}
                    {importPreview.summary.passingYear}.
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6 }}>
                      <input
                        type="checkbox"
                        checked={importConfirmed}
                        onChange={(e) => setImportConfirmed(e.target.checked)}
                      />
                      <span>Confirm importing into current history as a new commit</span>
                    </label>
                    <Button
                      variant="primary"
                      style={{ marginTop: 8, minHeight: 30, fontSize: 12 }}
                      disabled={!importConfirmed}
                      onClick={() => void handleImportSubmit()}
                    >
                      Apply Import
                    </Button>
                  </div>
                ) : (
                  <div className="banner-box" data-tone="danger" style={{ fontSize: 12 }}>
                    Invalid backup: {importPreview.error}
                  </div>
                )}
              </div>
            )}
            {importError && (
              <div className="banner-box" data-tone="danger" style={{ marginTop: 8, fontSize: 12 }}>
                {importError}
              </div>
            )}
          </Card>
        </div>
      </div>

      {/* Diff-First Immutable History Inspector */}
      <Card>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
          <h2 className="section-title">Commit History ({commits.length}) — Diff Preview &amp; Restore</h2>
          <span className="muted-text" style={{ fontSize: 12 }}>
            Append-only history. Restoring adds a new commit so forward history is never erased.
          </span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {commits.map((c) => {
            const isSelected = selectedCommitId === c.id;
            return (
              <div
                key={c.id}
                style={{
                  padding: 10,
                  border: `1px solid ${isSelected ? 'var(--accent)' : 'var(--border)'}`,
                  borderRadius: 'var(--radius-md)',
                  fontSize: 13
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <div>
                    <strong>
                      #{c.seq} · {c.summary}
                    </strong>
                    <div className="muted-text mono" style={{ fontSize: 11, marginTop: 2 }}>
                      {new Date(c.timestampMs).toLocaleString()} · {c.deviceId} · {c.id}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <Badge tone="neutral">{c.actionType}</Badge>
                    <Button
                      variant="secondary"
                      style={{ minHeight: 28, padding: '0 8px', fontSize: 12 }}
                      onClick={() => {
                        setSelectedCommitId(isSelected ? null : c.id);
                        setShowFullState(false);
                      }}
                    >
                      {isSelected ? 'Hide diff' : 'Preview diff'}
                    </Button>
                    {c.seq < account.meta.commitCount && (
                      <Button
                        variant="ghost"
                        style={{ minHeight: 28, padding: '0 8px', fontSize: 12 }}
                        onClick={() => setConfirmRestoreId(c.id)}
                      >
                        Restore
                      </Button>
                    )}
                  </div>
                </div>

                {isSelected && (
                  <div style={{ marginTop: 10, borderTop: '1px solid var(--border)', paddingTop: 10 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                      <strong style={{ fontSize: 12 }}>
                        Changes made ({selectedDiffs.length} field{selectedDiffs.length === 1 ? '' : 's'})
                      </strong>
                      <Button
                        variant="ghost"
                        style={{ minHeight: 26, fontSize: 12 }}
                        onClick={() => setShowFullState((prev) => !prev)}
                      >
                        {showFullState ? 'Hide full state' : 'Show full state'}
                      </Button>
                    </div>

                    {selectedDiffs.length === 0 ? (
                      <p className="muted-text" style={{ margin: 0, fontSize: 12 }}>
                        No leaf-level field differences recorded.
                      </p>
                    ) : (
                      <div style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)' }}>
                        <div className="diff-row" style={{ fontWeight: 600, background: 'var(--bg-subtle)' }}>
                          <span>Field</span>
                          <span>Before</span>
                          <span>After</span>
                        </div>
                        {selectedDiffs.map((row, idx) => (
                          <div key={`${row.path}-${idx}`} className="diff-row mono">
                            <span>{row.path}</span>
                            <span style={{ color: 'var(--danger)' }}>{formatDiffValue(row.before)}</span>
                            <span style={{ color: 'var(--positive)' }}>{formatDiffValue(row.after)}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {showFullState && reconstructedFullState && (
                      <pre
                        className="mono"
                        style={{
                          marginTop: 10,
                          padding: 10,
                          background: 'var(--bg-subtle)',
                          borderRadius: 'var(--radius-md)',
                          fontSize: 11,
                          overflowX: 'auto',
                          maxHeight: 280
                        }}
                      >
                        {JSON.stringify(reconstructedFullState, null, 2)}
                      </pre>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Card>

      {/* Guarded Advanced JSON Editor */}
      <Card>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, flexWrap: 'wrap', gap: 8 }}>
          <h2 className="section-title">Advanced JSON Editor (Locked)</h2>
          <Badge tone={jsonUnlocked ? 'warning' : 'neutral'}>
            {jsonUnlocked ? 'Unlocked — auto re-locks after apply' : 'Locked'}
          </Badge>
        </div>

        {!jsonUnlocked ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <p className="muted-text" style={{ margin: 0, fontSize: 12 }}>
              Edits mutable data only (commits/ and snapshots/ stay append-only). Type{' '}
              <span className="mono">UNLOCK HISTORY EDITOR</span> to save an automatic backup and
              unlock editing.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <input
                className="input mono"
                style={{ flex: '1 1 240px', maxWidth: 320 }}
                aria-label="Unlock confirmation phrase"
                placeholder="UNLOCK HISTORY EDITOR"
                value={unlockPhrase}
                onChange={(e) => setUnlockPhrase(e.target.value)}
              />
              <Button variant="secondary" onClick={() => void handleUnlockJsonEditor()}>
                Backup &amp; Unlock
              </Button>
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <textarea
              className="input mono"
              rows={12}
              style={{ fontSize: 12 }}
              value={jsonDraft}
              onChange={(e) => setJsonDraft(e.target.value)}
            />
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <Button variant="primary" onClick={() => void handleApplyJsonEdit()}>
                Validate, Apply &amp; Re-lock
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  setJsonUnlocked(false);
                  setUnlockPhrase('');
                  setBackupDownloadedForEdit(false);
                  setJsonDraft('');
                }}
              >
                Cancel &amp; Lock
              </Button>
            </div>
          </div>
        )}
        {jsonError && (
          <div className="banner-box" data-tone="danger" style={{ marginTop: 8, fontSize: 12 }}>
            {jsonError}
          </div>
        )}
      </Card>

      {/* Restore Confirmation Sheet */}
      <BottomSheet
        open={Boolean(confirmRestoreId)}
        onClose={() => setConfirmRestoreId(null)}
        title="Restore Previous State"
      >
        <p style={{ margin: 0, fontSize: 13 }}>
          Restore mutable data (tasks, logs, DSA metadata, applications, profile, overrides, timer)
          to match commit <span className="mono">{confirmRestoreId}</span>? A new{' '}
          <strong>restore</strong> commit will be appended so you can always move forward again.
        </p>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <Button variant="secondary" onClick={() => setConfirmRestoreId(null)}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={() => {
              const target = confirmRestoreId!;
              setConfirmRestoreId(null);
              void restoreFromCommit(target).then(() =>
                showToast({ message: `Restored to ${target} (new commit appended)`, tone: 'positive' })
              );
            }}
          >
            Confirm Restore
          </Button>
        </div>
      </BottomSheet>
    </>
  );
};
