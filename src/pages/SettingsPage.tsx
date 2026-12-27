import { useState, type ChangeEvent } from 'react';
import { Upload, Download, Trash2 } from 'lucide-react';
import { useTracker } from '../data/repository';
import {
  exportDatabaseJson,
  exportSessionsCsv,
  formatPlanTitle,
  runDataAudit,
  type DataAuditReport,
} from '../data/backup';
import { todayIST } from '../engine/dates';
import type { StatusSemantic } from '../types/tracker';
import { Button } from '../ui/Button';
import { Input, Select, Textarea } from '../ui/Input';
import { useToast } from '../ui/Toast';

export function SettingsPage() {
  const {
    mode,
    user,
    connected,
    pendingQueueCount,
    migratedCount,
    db,
    displayName,
    passingYear,
    effectivePlan,
    duplicateGroups,
    signInWithGoogle,
    signOutUser,
    importPlanSeed,
    restoreBackup,
    mergeDuplicateProblems,
    rebuildAllStatuses,
    applyCurriculumJson,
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
  const [showJsonEditor, setShowJsonEditor] = useState(false);
  const [auditReport, setAuditReport] = useState<DataAuditReport | null>(null);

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

  const handleExportJson = () => {
    const blob = new Blob([exportDatabaseJson(db, displayName)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `placement-backup-${todayIST()}.json`;
    a.click();
    URL.revokeObjectURL(url);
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

  const handleApplyJson = async () => {
    try {
      const parsed = JSON.parse(jsonText);
      await applyCurriculumJson(parsed);
      setShowJsonEditor(false);
      showToast('Curriculum JSON updated', { tone: 'success' });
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
            <span className="text-[13px] text-[var(--text-muted)]">
              Name (falls back to Google account name if empty)
            </span>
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
          <Button size="sm" onClick={handleExportJson}>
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
              setJsonText(JSON.stringify(db.curriculum || {}, null, 2));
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
          <div className="space-y-2 pt-2">
            <Textarea
              rows={10}
              className="font-mono"
              value={jsonText}
              onChange={(e) => setJsonText(e.target.value)}
            />
            <Button size="sm" variant="primary" onClick={() => void handleApplyJson()}>
              Apply curriculum JSON
            </Button>
          </div>
        )}
      </section>

      {/* Thresholds & Links */}
      <section className="border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius)] p-4 space-y-3">
        <h2 className="text-[15px] font-semibold">Thresholds & links</h2>
        <div className="grid sm:grid-cols-2 gap-3">
          <label className="space-y-1 block">
            <span className="text-[13px] text-[var(--text-muted)]">Hint-free target (%)</span>
            <Input
              type="number"
              value={hintTarget}
              onChange={(e) => setHintTarget(e.target.value)}
            />
          </label>
          <label className="space-y-1 block">
            <span className="text-[13px] text-[var(--text-muted)]">Follow-up alert (days)</span>
            <Input
              type="number"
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
          onClick={() =>
            void updateSettings({
              thresholds: {
                ...db.settings.thresholds,
                hintFreeTargetPct: Number(hintTarget) || 60,
                followUpDays: Number(followUpDays) || 5,
              },
              links: {
                ...db.settings.links,
                devPlaylist: devPlaylist.trim(),
                dsaSheet: dsaSheet.trim(),
              },
            }).then(() => showToast('Preferences saved', { tone: 'success' }))
          }
        >
          Save preferences
        </Button>
      </section>
    </div>
  );
}
