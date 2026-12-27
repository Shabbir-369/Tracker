import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Upload, Download, Trash2, History, Lock, RotateCcw } from 'lucide-react';
import { useTracker } from '../data/repository';
import {
  exportSessionsCsv,
  formatPlanTitle,
  lastBackupDaysAgo,
  runDataAudit,
  type DataAuditReport,
} from '../data/backup';
import { reconstructStateAtCommit, stripSnapshotsForEditor } from '../data/commits';
import { todayIST } from '../engine/dates';
import type { StatusSemantic } from '../types/tracker';
import type { CommitEntry } from '../types/logs';
import { Button } from '../ui/Button';
import { Input, Select, Textarea } from '../ui/Input';
import { Sheet } from '../ui/Sheet';
import { useToast } from '../ui/Toast';

function collectLeafDiffs(
  beforeVal: unknown,
  afterVal: unknown,
  prefix: string,
  out: { path: string; before: unknown; after: unknown }[]
): void {
  if (JSON.stringify(beforeVal ?? null) === JSON.stringify(afterVal ?? null)) {
    return;
  }
  const isObj = (v: unknown): v is Record<string, unknown> =>
    !!v && typeof v === 'object' && !Array.isArray(v);
  if (isObj(beforeVal) && isObj(afterVal)) {
    const keys = new Set([...Object.keys(beforeVal), ...Object.keys(afterVal)]);
    for (const k of keys) {
      collectLeafDiffs(beforeVal[k], afterVal[k], `${prefix}.${k}`, out);
    }
    return;
  }
  out.push({ path: prefix, before: beforeVal ?? null, after: afterVal ?? null });
}

export function SettingsPage() {
  const {
    mode,
    user,
    connected,
    pendingQueueCount,
    migratedCount,
    db,
    historyCommits,
    historyLoaded,
    hasMoreHistory,
    historyLoading,
    loadHistoryPage,
    displayName,
    passingYear,
    effectivePlan,
    duplicateGroups,
    signInWithGoogle,
    signOutUser,
    importPlanSeed,
    exportFullBackupJson,
    restoreBackup,
    restoreToCommit,
    mergeDuplicateProblems,
    rebuildAllStatuses,
    applyCurriculumJson,
    setHistoryJsonUnlock,
    applyCommitsJson,
    renameStatus,
    addStatus,
    deleteStatus,
    updateSettings,
  } = useTracker();
  const { showToast } = useToast();

  const [profileName, setProfileName] = useState(db.settings.profile?.name || '');
  const [profileYear, setProfileYear] = useState(String(passingYear));
  const [devPlaylist, setDevPlaylist] = useState(db.settings.links.devPlaylist);
  const [dsaSheet, setDsaSheet] = useState(db.settings.links.dsaSheet);
  const [hintTarget, setHintTarget] = useState(
    String(db.settings.thresholds.hintFreeTargetPct)
  );
  const [followUpDays, setFollowUpDays] = useState(
    String(db.settings.thresholds.followUpDays)
  );
  const [newStatus, setNewStatus] = useState('');
  const [newSemantic, setNewSemantic] = useState<StatusSemantic>('solved');
  const [jsonText, setJsonText] = useState('');
  const [jsonTarget, setJsonTarget] = useState<'curriculum' | 'commits'>('curriculum');
  const [showJsonEditor, setShowJsonEditor] = useState(false);
  const [jsonUnlocked, setJsonUnlocked] = useState(false);
  const [unlockPhrase, setUnlockPhrase] = useState('');
  const unlockedRef = useRef(false);
  unlockedRef.current = jsonUnlocked;

  useEffect(() => {
    setProfileName(db.settings.profile?.name || '');
    setProfileYear(String(passingYear));
    setDevPlaylist(db.settings.links.devPlaylist || '');
    setDsaSheet(db.settings.links.dsaSheet || '');
    setHintTarget(String(db.settings.thresholds.hintFreeTargetPct ?? 60));
    setFollowUpDays(String(db.settings.thresholds.followUpDays ?? 5));
  }, [db.settings, passingYear]);

  useEffect(() => {
    if (!jsonUnlocked) return;
    const timer = window.setTimeout(() => {
      void setHistoryJsonUnlock(false);
      setJsonUnlocked(false);
      setShowJsonEditor(false);
      showToast('JSON editor locked after 10 minutes');
    }, 600_000);
    return () => window.clearTimeout(timer);
  }, [jsonUnlocked, setHistoryJsonUnlock, showToast]);

  useEffect(() => {
    return () => {
      if (unlockedRef.current) {
        void setHistoryJsonUnlock(false);
      }
    };
  }, [setHistoryJsonUnlock]);
  const [auditReport, setAuditReport] = useState<DataAuditReport | null>(null);
  const [previewCommitId, setPreviewCommitId] = useState<string | null>(null);
  const [previewFullState, setPreviewFullState] = useState(false);
  const [confirmRestoreCommit, setConfirmRestoreCommit] = useState<CommitEntry | null>(null);
  const [showHistory, setShowHistory] = useState(false);

  const activeCommitsMap = useMemo(
    () => (Object.keys(historyCommits).length > 0 ? historyCommits : db.commits || {}),
    [historyCommits, db.commits]
  );

  const commitsList = useMemo(
    () => Object.values(activeCommitsMap).sort((a, b) => b.seq - a.seq),
    [activeCommitsMap]
  );

  const previewCommit = useMemo(
    () => (previewCommitId ? activeCommitsMap[previewCommitId] || null : null),
    [activeCommitsMap, previewCommitId]
  );

  const previewState = useMemo(
    () =>
      previewCommitId && previewFullState
        ? reconstructStateAtCommit(activeCommitsMap, previewCommitId, {
            planBase: db.plan.base,
            curriculum: db.curriculum,
          })
        : null,
    [activeCommitsMap, previewCommitId, previewFullState, db.plan.base, db.curriculum]
  );

  const handleImportSeed = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      await importPlanSeed(text);
      showToast('plan-seed.json imported', { tone: 'success' });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Import failed', { tone: 'error' });
    }
    e.target.value = '';
  };

  const handleExportJson = async () => {
    try {
      const json = await exportFullBackupJson();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `placement-backup-${todayIST()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Full JSON backup downloaded', { tone: 'success' });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Export failed', { tone: 'error' });
    }
  };

  const handleExportCsv = () => {
    const blob = new Blob([exportSessionsCsv(db.sessions)], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dsa-sessions-${todayIST()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRestore = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      await restoreBackup(text);
      showToast('Backup restored', { tone: 'success' });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Restore failed', { tone: 'error' });
    }
    e.target.value = '';
  };

  const handleMergeDuplicates = async () => {
    const count = await mergeDuplicateProblems();
    showToast(`Merged ${count} duplicate problem group(s)`, { tone: 'success' });
  };

  const handleUnlockJson = async () => {
    if (unlockPhrase.trim() !== 'UNLOCK') {
      showToast('Type UNLOCK to enable the JSON editor', { tone: 'error' });
      return;
    }
    try {
      await handleExportJson();
      await setHistoryJsonUnlock(true);
      setJsonUnlocked(true);
      setUnlockPhrase('');
      showToast('Backup downloaded · JSON editor unlocked', { tone: 'success' });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unlock failed', { tone: 'error' });
    }
  };

  const handleApplyJson = async () => {
    try {
      const parsed = JSON.parse(jsonText);
      if (jsonTarget === 'commits') {
        await applyCommitsJson(parsed);
        showToast('Commit history JSON updated and locked', { tone: 'success' });
      } else {
        await applyCurriculumJson(parsed);
        showToast('Curriculum JSON updated and locked', { tone: 'success' });
      }
      setShowJsonEditor(false);
      setJsonUnlocked(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Invalid JSON', { tone: 'error' });
    }
  };

  return (
    <div className="space-y-6 max-w-2xl">
      <header className="pb-4 border-b border-[var(--border)]">
        <h1 className="text-[24px] font-semibold tracking-tight">Settings</h1>
        <p className="text-[13px] text-[var(--text-muted)]">
          Account, plan import, backups, statuses, and data tools.
        </p>
      </header>

      {/* Profile */}
      <section className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius)] p-4 space-y-3">
        <h2 className="text-[15px] font-semibold">Profile</h2>
        <div className="grid sm:grid-cols-2 gap-3">
          <label className="space-y-1 block">
            <span className="text-[13px] text-[var(--text-muted)]">Name</span>
            <Input
              placeholder={user?.displayName || 'Your name'}
              value={profileName}
              onChange={(e) => setProfileName(e.target.value)}
            />
          </label>
          <label className="space-y-1 block">
            <span className="text-[13px] text-[var(--text-muted)]">Passing year</span>
            <Input
              type="number"
              min={2024}
              max={2035}
              value={profileYear}
              onChange={(e) => setProfileYear(e.target.value)}
            />
          </label>
        </div>
        <Button
          size="sm"
          onClick={() =>
            void updateSettings({
              profile: {
                name: profileName.trim(),
                passingYear: Number(profileYear) || 2028,
              },
            }).then(() => showToast('Profile saved', { tone: 'success' }))
          }
        >
          Save profile
        </Button>
      </section>

      {/* Account & Mode Status */}
      <section className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius)] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[15px] font-semibold">
              {mode === 'firebase' ? 'Real Firebase (tracker-83156)' : 'Local browser mode'}
            </h2>
            <p className="text-[13px] text-[var(--text-muted)]">
              {mode === 'firebase'
                ? connected
                  ? `Connected · ${pendingQueueCount} queued offline`
                  : `Offline · ${pendingQueueCount} queued locally`
                : 'Data is saved in browser localStorage.'}
              {migratedCount > 0 && ` · Migrated ${migratedCount} local item(s) to Firebase.`}
            </p>
          </div>
          {mode === 'firebase' &&
            (user ? (
              <div className="flex items-center gap-3">
                <span className="text-[13px] text-[var(--text-muted)]">{user.email}</span>
                <Button size="sm" onClick={() => void signOutUser()}>
                  Sign out
                </Button>
              </div>
            ) : (
              <Button variant="primary" size="sm" onClick={() => void signInWithGoogle()}>
                Sign in with Google
              </Button>
            ))}
        </div>
      </section>

      {/* Duplicate Problem Finder & Merger */}
      <section className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius)] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[15px] font-semibold">Duplicate problem check</h2>
            <p className="text-[13px] text-[var(--text-muted)]">
              {duplicateGroups.length === 0
                ? 'No duplicate problems found in curriculum.'
                : `${duplicateGroups.length} duplicate group(s) found. Merge keeps all sessions.`}
            </p>
          </div>
          {duplicateGroups.length > 0 && (
            <Button variant="primary" size="sm" onClick={() => void handleMergeDuplicates()}>
              Merge duplicates
            </Button>
          )}
        </div>
        {duplicateGroups.length > 0 && (
          <div className="border-t border-[var(--border)] pt-2 divide-y divide-[var(--border)] text-[13px]">
            {duplicateGroups.map((g) => (
              <div key={g.slug} className="py-1.5 flex justify-between gap-2">
                <span>
                  Keep <strong>{g.canonical.problem.name}</strong> ({g.canonical.topicName}) ← merge{' '}
                  {g.duplicates.map((d) => d.problem.name).join(', ')}
                </span>
                <span className="text-[var(--text-muted)] tabular">
                  {g.affectedSessionCount} session(s)
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Plan Seed & Backups */}
      <section className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius)] p-4 space-y-3">
        <h2 className="text-[15px] font-semibold">Plan & backups</h2>
        <p className="text-[13px] text-[var(--text-muted)]">
          {effectivePlan
            ? `Loaded: ${formatPlanTitle(effectivePlan.title, displayName)} (${effectivePlan.weeks.length} weeks)`
            : 'No plan loaded. Import plan-seed.json.'}
        </p>
        {(() => {
          const daysAgo = lastBackupDaysAgo(todayIST(), db.meta?.lastBackupAt);
          return (
            <p className="text-[13px] text-[var(--text-muted)] tabular">
              Last backup:{' '}
              {daysAgo === null
                ? 'Never'
                : `${daysAgo} day${daysAgo === 1 ? '' : 's'} ago`}
            </p>
          );
        })()}
        <div className="flex flex-wrap gap-2">
          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[13px] font-medium bg-[var(--accent)] text-[var(--accent-fg)] rounded-[var(--radius)] cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            <span>Import plan-seed.json</span>
            <input
              type="file"
              accept="application/json,.json"
              onChange={(e) => void handleImportSeed(e)}
              className="hidden"
            />
          </label>
          <Button size="sm" onClick={() => void handleExportJson()}>
            <Download className="w-3.5 h-3.5" /> Export JSON
          </Button>
          <Button size="sm" onClick={handleExportCsv}>
            <Download className="w-3.5 h-3.5" /> Export CSV
          </Button>
          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[13px] font-medium border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius)] cursor-pointer hover:bg-[var(--surface-subtle)]">
            <Upload className="w-3.5 h-3.5" />
            <span>Restore JSON</span>
            <input
              type="file"
              accept="application/json,.json"
              onChange={(e) => void handleRestore(e)}
              className="hidden"
            />
          </label>
        </div>
      </section>

      {/* Status Workflow */}
      <section className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius)] p-4 space-y-3">
        <h2 className="text-[15px] font-semibold">Status workflow</h2>
        <div className="divide-y divide-[var(--border)]">
          {db.settings.statuses.map((st, idx) => (
            <div key={st} className="py-2 flex items-center justify-between gap-2 text-[13px]">
              <Input
                defaultValue={st}
                onBlur={(e) => {
                  if (e.target.value.trim() !== st) {
                    void renameStatus(idx, e.target.value).catch((err) =>
                      showToast(err instanceof Error ? err.message : 'Rename failed', {
                        tone: 'error',
                      })
                    );
                  }
                }}
              />
              <span className="text-[var(--text-muted)] w-24 shrink-0 text-right">
                {db.settings.statusSemantics[st] || 'neutral'}
              </span>
              <Button
                size="sm"
                variant="ghost"
                disabled={idx === 0}
                onClick={() =>
                  void deleteStatus(idx).catch((err) =>
                    showToast(err instanceof Error ? err.message : 'Cannot delete', {
                      tone: 'error',
                    })
                  )
                }
                title="Delete status"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </Button>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-2 pt-2">
          <div className="flex-1 min-w-[160px]">
            <Input
              placeholder="New status label..."
              value={newStatus}
              onChange={(e) => setNewStatus(e.target.value)}
            />
          </div>
          <div className="w-36">
            <Select
              value={newSemantic}
              onChange={(e) => setNewSemantic(e.target.value as StatusSemantic)}
            >
              <option value="solved">Solved</option>
              <option value="solved_hint">Solved w/ Hint</option>
              <option value="attempted">Attempted</option>
              <option value="revisit">Revisit</option>
              <option value="neutral">Neutral</option>
            </Select>
          </div>
          <Button
            size="sm"
            onClick={() => {
              if (!newStatus.trim()) return;
              void addStatus(newStatus, newSemantic).then(() => setNewStatus(''));
            }}
          >
            Add
          </Button>
        </div>
      </section>

      {/* Data Tools & Curriculum JSON */}
      <section className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius)] p-4 space-y-3">
        <h2 className="text-[15px] font-semibold">Data tools</h2>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            onClick={() =>
              void rebuildAllStatuses().then(() =>
                showToast('Latest statuses rebuilt', { tone: 'success' })
              )
            }
          >
            Rebuild statuses
          </Button>
          <Button size="sm" onClick={() => setAuditReport(runDataAudit(db))}>
            Run data audit
          </Button>
          <Button
            size="sm"
            onClick={() => {
              setJsonTarget('curriculum');
              setJsonText(JSON.stringify(db.curriculum || {}, null, 2));
              if (showJsonEditor && jsonUnlocked) {
                void setHistoryJsonUnlock(false);
                setJsonUnlocked(false);
              }
              setShowJsonEditor((v) => !v);
            }}
          >
            {showJsonEditor ? 'Close JSON editor' : 'Curriculum JSON editor'}
          </Button>
        </div>

        {auditReport && (
          <div className="p-3 bg-[var(--surface-subtle)] border border-[var(--border)] rounded-[var(--radius)] text-[13px] grid grid-cols-2 sm:grid-cols-4 gap-2 tabular">
            <div>Topics: <strong>{auditReport.topics}</strong></div>
            <div>Problems: <strong>{auditReport.problems}</strong></div>
            <div>Active: <strong>{auditReport.activeSessions}</strong></div>
            <div>Trashed: <strong>{auditReport.trashedSessions}</strong></div>
            <div>Orphans: <strong>{auditReport.orphanSessions}</strong></div>
            <div>Invalid: <strong>{auditReport.invalidSessions}</strong></div>
            <div>Malformed: <strong>{auditReport.malformedNodes}</strong></div>
          </div>
        )}

        {showJsonEditor && (
          <div className="space-y-3 pt-2 border-t border-[var(--border)]">
            {!jsonUnlocked ? (
              <div className="flex flex-wrap items-center gap-2">
                <Lock className="w-4 h-4 text-[var(--text-muted)]" />
                <span className="text-[13px] text-[var(--text-muted)]">
                  Type <strong>UNLOCK</strong> to edit raw JSON (downloads a backup first):
                </span>
                <div className="w-36">
                  <Input
                    placeholder="UNLOCK"
                    value={unlockPhrase}
                    onChange={(e) => setUnlockPhrase(e.target.value)}
                  />
                </div>
                <Button size="sm" variant="primary" onClick={() => void handleUnlockJson()}>
                  Unlock
                </Button>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant={jsonTarget === 'curriculum' ? 'primary' : 'secondary'}
                    onClick={() => {
                      setJsonTarget('curriculum');
                      setJsonText(JSON.stringify(db.curriculum || {}, null, 2));
                    }}
                  >
                    Curriculum
                  </Button>
                  <Button
                    size="sm"
                    variant={jsonTarget === 'commits' ? 'primary' : 'secondary'}
                    onClick={() => {
                      setJsonTarget('commits');
                      if (!historyLoaded) {
                        void loadHistoryPage(30, true).then((loaded) =>
                          setJsonText(JSON.stringify(stripSnapshotsForEditor(loaded), null, 2))
                        );
                      } else {
                        setJsonText(
                          JSON.stringify(stripSnapshotsForEditor(activeCommitsMap), null, 2)
                        );
                      }
                    }}
                  >
                    History (commits)
                  </Button>
                </div>
                <Textarea
                  rows={10}
                  className="font-mono"
                  value={jsonText}
                  onChange={(e) => setJsonText(e.target.value)}
                />
                <div className="flex gap-2">
                  <Button size="sm" variant="primary" onClick={() => void handleApplyJson()}>
                    Apply & lock
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      void setHistoryJsonUnlock(false);
                      setShowJsonEditor(false);
                      setJsonUnlocked(false);
                    }}
                  >
                    Cancel
                  </Button>
                </div>
              </>
            )}
          </div>
        )}
      </section>

      {/* Immutable Commit History */}
      <section className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius)] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-[var(--accent)]" />
            <h2 className="text-[15px] font-semibold">
              History ({db.meta?.lastCommitSeq ?? commitsList.length} commit
              {(db.meta?.lastCommitSeq ?? commitsList.length) === 1 ? '' : 's'})
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[13px] text-[var(--text-muted)]">
              Append-only · enforced by database rules
            </span>
            <Button
              size="sm"
              onClick={() => {
                const next = !showHistory;
                setShowHistory(next);
                if (next && !historyLoaded) {
                  void loadHistoryPage(30, true);
                }
              }}
            >
              {showHistory ? 'Hide history' : 'Open history'}
            </Button>
          </div>
        </div>

        {showHistory && (
          <>
            {historyLoading && commitsList.length === 0 ? (
              <p className="text-[13px] text-[var(--text-muted)]">Loading history…</p>
            ) : commitsList.length === 0 ? (
              <p className="text-[13px] text-[var(--text-muted)]">
                No commits recorded yet. Every change creates an immutable entry here.
              </p>
            ) : (
              <div className="space-y-3">
                <div className="divide-y divide-[var(--border)] max-h-80 overflow-y-auto text-[13px]">
                  {commitsList.map((c) => {
                    return (
                      <div
                        key={c.id}
                        className="py-2.5 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="font-medium truncate">
                            <span className="text-[var(--text-muted)] tabular mr-1.5">#{c.seq}</span>
                            {c.message}
                          </div>
                          <div className="text-[var(--text-muted)] tabular">
                            {new Date(c.time).toLocaleString()} · {c.device}
                            {(c.diffs?.length || Object.keys(c.after || {}).length) > 0 &&
                              ` · ${c.diffs?.length || Object.keys(c.after || {}).length} path(s)`}
                            {c.snapshot && ' · snapshot'}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setPreviewFullState(false);
                              setPreviewCommitId(c.id);
                            }}
                          >
                            Preview
                          </Button>
                          <Button
                            size="sm"
                            onClick={() => setConfirmRestoreCommit(c)}
                          >
                            <RotateCcw className="w-3.5 h-3.5" /> Restore
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
                {hasMoreHistory && (
                  <Button
                    size="sm"
                    disabled={historyLoading}
                    onClick={() => void loadHistoryPage(30, false)}
                  >
                    {historyLoading ? 'Loading…' : 'Load older (30)'}
                  </Button>
                )}
              </div>
            )}
          </>
        )}
      </section>

      <Sheet
        open={!!previewCommitId}
        onClose={() => {
          setPreviewCommitId(null);
          setPreviewFullState(false);
        }}
        title={previewCommit ? `Commit #${previewCommit.seq}: ${previewCommit.message}` : 'Commit diff'}
        subtitle={
          previewCommit
            ? `${new Date(previewCommit.time).toLocaleString()} · ${previewCommit.device}`
            : undefined
        }
        wide
      >
        {previewCommit && (
          <div className="space-y-4 text-[13px]">
            <div className="flex items-center justify-between">
              <span className="text-[var(--text-muted)]">
                {previewFullState
                  ? 'Full reconstructed state at this commit'
                  : `Changes made (${previewCommit.diffs?.length ?? Object.keys(previewCommit.after || {}).length} path(s))`}
              </span>
              <Button
                size="sm"
                onClick={() => setPreviewFullState((v) => !v)}
              >
                {previewFullState ? 'Show diff only' : 'Show full state'}
              </Button>
            </div>

            {!previewFullState ? (
              (() => {
                const diffs: { path: string; before: unknown; after: unknown }[] = [];
                if (Array.isArray(previewCommit.diffs)) {
                  for (const item of previewCommit.diffs) {
                    collectLeafDiffs(item.before, item.after, item.path, diffs);
                  }
                } else {
                  for (const pathKey of Object.keys(previewCommit.after || {})) {
                    collectLeafDiffs(
                      previewCommit.before?.[pathKey],
                      previewCommit.after?.[pathKey],
                      pathKey,
                      diffs
                    );
                  }
                }
                if (diffs.length === 0) {
                  return (
                    <p className="text-[var(--text-muted)]">
                      No field differences in this commit.
                    </p>
                  );
                }
                return (
                  <div className="border border-[var(--border)] rounded-[var(--radius)] divide-y divide-[var(--border)] max-h-80 overflow-auto">
                    {diffs.map((d) => (
                      <div key={d.path} className="p-3 space-y-1.5">
                        <div className="font-mono text-[12px] font-semibold text-[var(--accent)]">
                          {d.path}
                        </div>
                        <div className="grid sm:grid-cols-2 gap-2 text-[12px] font-mono">
                          <div className="p-2 bg-[var(--status-red-bg)] rounded-[var(--radius)] overflow-auto max-h-36">
                            <div className="text-[var(--status-red)] font-semibold mb-1">Before</div>
                            <pre className="whitespace-pre-wrap">
                              {JSON.stringify(d.before, null, 2)}
                            </pre>
                          </div>
                          <div className="p-2 bg-[var(--status-green-bg)] rounded-[var(--radius)] overflow-auto max-h-36">
                            <div className="text-[var(--status-green)] font-semibold mb-1">After</div>
                            <pre className="whitespace-pre-wrap">
                              {JSON.stringify(d.after, null, 2)}
                            </pre>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })()
            ) : previewState ? (
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-2 p-3 bg-[var(--surface-subtle)] rounded-[var(--radius)] tabular">
                  <div>
                    Sessions:{' '}
                    <strong>{Object.keys((previewState.sessions as Record<string, unknown>) || {}).length}</strong>
                  </div>
                  <div>
                    Topics:{' '}
                    <strong>{Object.keys((previewState.curriculum as Record<string, unknown>) || {}).length}</strong>
                  </div>
                  <div>
                    Daily logs:{' '}
                    <strong>{Object.keys((previewState.daily as Record<string, unknown>) || {}).length}</strong>
                  </div>
                </div>
                <pre className="p-3 bg-[var(--bg)] border border-[var(--border)] rounded-[var(--radius)] max-h-80 overflow-auto text-[12px] font-mono">
                  {JSON.stringify(previewState, null, 2)}
                </pre>
              </div>
            ) : (
              <p className="text-[var(--text-muted)]">
                No baseline snapshot available before this commit.
              </p>
            )}
          </div>
        )}
      </Sheet>

      {/* Thresholds & Links */}
      <section className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius)] p-4 space-y-3">
        <h2 className="text-[15px] font-semibold">Thresholds & links</h2>
        <div className="grid sm:grid-cols-2 gap-3">
          <label className="space-y-1 block">
            <span className="text-[13px] text-[var(--text-muted)]">Hint-free target (%)</span>
            <Input
              type="number"
              min={0}
              max={100}
              value={hintTarget}
              onChange={(e) => setHintTarget(e.target.value)}
            />
          </label>
          <label className="space-y-1 block">
            <span className="text-[13px] text-[var(--text-muted)]">Follow-up alert (days)</span>
            <Input
              type="number"
              min={0}
              value={followUpDays}
              onChange={(e) => setFollowUpDays(e.target.value)}
            />
          </label>
          <label className="space-y-1 block sm:col-span-2">
            <span className="text-[13px] text-[var(--text-muted)]">Development playlist</span>
            <Input
              type="url"
              value={devPlaylist}
              onChange={(e) => setDevPlaylist(e.target.value)}
            />
          </label>
          <label className="space-y-1 block sm:col-span-2">
            <span className="text-[13px] text-[var(--text-muted)]">DSA sheet URL</span>
            <Input
              type="url"
              value={dsaSheet}
              onChange={(e) => setDsaSheet(e.target.value)}
            />
          </label>
        </div>
        <Button
          size="sm"
          onClick={() => {
            const parsedHint = hintTarget.trim() === '' ? 60 : Number(hintTarget);
            const parsedFollowUp = followUpDays.trim() === '' ? 5 : Number(followUpDays);
            void updateSettings({
              thresholds: {
                ...db.settings.thresholds,
                hintFreeTargetPct: Number.isFinite(parsedHint)
                  ? Math.max(0, Math.min(100, parsedHint))
                  : 60,
                followUpDays: Number.isFinite(parsedFollowUp)
                  ? Math.max(0, parsedFollowUp)
                  : 5,
              },
              links: {
                ...db.settings.links,
                devPlaylist: devPlaylist.trim(),
                dsaSheet: dsaSheet.trim(),
              },
            }).then(() => showToast('Preferences saved', { tone: 'success' }));
          }}
        >
          Save preferences
        </Button>
      </section>

      <Sheet
        open={!!confirmRestoreCommit}
        onClose={() => setConfirmRestoreCommit(null)}
        title={
          confirmRestoreCommit
            ? `Restore to Commit #${confirmRestoreCommit.seq}?`
            : 'Restore history'
        }
        subtitle={
          confirmRestoreCommit
            ? `${confirmRestoreCommit.message} · ${new Date(confirmRestoreCommit.time).toLocaleString()}`
            : undefined
        }
      >
        {confirmRestoreCommit && (
          <div className="space-y-4">
            <p className="text-[13px] text-[var(--text-muted)]">
              This will restore your data to commit #{confirmRestoreCommit.seq} and append a new
              commit so you can still undo forward later.
            </p>
            <div className="flex justify-end gap-2">
              <Button size="sm" onClick={() => setConfirmRestoreCommit(null)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  const target = confirmRestoreCommit;
                  setConfirmRestoreCommit(null);
                  void restoreToCommit(target.id)
                    .then(() =>
                      showToast(`Restored to #${target.seq} (added new commit)`, {
                        tone: 'success',
                      })
                    )
                    .catch((err) =>
                      showToast(
                        err instanceof Error ? err.message : 'Restore failed',
                        { tone: 'error' }
                      )
                    );
                }}
              >
                Confirm restore
              </Button>
            </div>
          </div>
        )}
      </Sheet>
    </div>
  );
}
