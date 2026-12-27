import { useState, type ChangeEvent } from 'react';
import { Upload, Download, CheckCircle2, AlertCircle } from 'lucide-react';
import { useTracker } from '../data/repository';
import { exportDatabaseJson } from '../data/backup';
import { todayIST } from '../engine/dates';

export function SettingsPage() {
  const {
    mode,
    user,
    connected,
    pendingQueueCount,
    db,
    effectivePlan,
    signInWithGoogle,
    signOutUser,
    importPlanSeed,
    restoreBackup,
    updateSettings,
  } = useTracker();

  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [devPlaylist, setDevPlaylist] = useState(db.settings.links.devPlaylist);
  const [dsaSheet, setDsaSheet] = useState(db.settings.links.dsaSheet);
  const [hintTarget, setHintTarget] = useState(
    String(db.settings.thresholds.hintFreeTargetPct)
  );
  const [followUpDays, setFollowUpDays] = useState(
    String(db.settings.thresholds.followUpDays)
  );

  const handleImportSeed = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      await importPlanSeed(text);
      setStatusMsg({ ok: true, text: 'plan-seed.json imported and merged with curriculum.' });
    } catch (err) {
      setStatusMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'Failed to import plan-seed.json',
      });
    }
    e.target.value = '';
  };

  const handleExport = () => {
    const json = exportDatabaseJson(db);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `placement-backup-${todayIST()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRestore = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      await restoreBackup(text);
      setStatusMsg({ ok: true, text: 'Full backup restored.' });
    } catch (err) {
      setStatusMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'Failed to restore backup',
      });
    }
    e.target.value = '';
  };

  const handleSavePrefs = async () => {
    await updateSettings({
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
    });
    setStatusMsg({ ok: true, text: 'Settings saved.' });
  };

  return (
    <div className="space-y-6">
      <header className="pb-4 border-b border-[var(--rule)]">
        <h1 className="font-display text-2xl sm:text-3xl font-bold">Settings</h1>
        <p className="text-sm text-[var(--ink-muted)] mt-1">
          Import plan seed, export/restore backups, thresholds, links, and account.
        </p>
      </header>

      {statusMsg && (
        <div
          className={`flex items-center gap-2 px-4 py-2.5 text-sm border rounded-[var(--radius-sm)] ${
            statusMsg.ok
              ? 'border-[var(--on-time)] bg-[var(--on-time-bg)] text-[var(--on-time)]'
              : 'border-[var(--late)] bg-[var(--late-bg)] text-[var(--late)]'
          }`}
        >
          {statusMsg.ok ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{statusMsg.text}</span>
        </div>
      )}

      {/* Plan Seed Import */}
      <section className="border border-[var(--rule)] bg-[var(--surface)] rounded-[var(--radius-sm)] p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold">Plan seed (plan-seed.json)</h2>
            <p className="text-xs text-[var(--ink-muted)] mt-0.5">
              {effectivePlan
                ? `Loaded: ${effectivePlan.title} (${effectivePlan.weeks.length} weeks)`
                : 'Not imported yet. Upload plan-seed.json from your workspace.'}
            </p>
          </div>
          <label className="inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold bg-[var(--route-blue)] text-white rounded-[var(--radius-sm)] cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            <span>{effectivePlan ? 'Re-import plan-seed.json' : 'Import plan-seed.json'}</span>
            <input
              type="file"
              accept="application/json,.json"
              onChange={(e) => void handleImportSeed(e)}
              className="hidden"
            />
          </label>
        </div>
      </section>

      {/* Full Backup Export / Restore */}
      <section className="border border-[var(--rule)] bg-[var(--surface)] rounded-[var(--radius-sm)] p-5 space-y-3">
        <h2 className="font-display text-base font-bold">Backup & restore</h2>
        <p className="text-xs text-[var(--ink-muted)]">
          Full JSON export includes curriculum, sessions, plan base + changes, daily logs, and
          all interview/application logs.
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold border border-[var(--rule)] bg-[var(--paper)] rounded-[var(--radius-sm)] hover:bg-[var(--surface-alt)]"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export full JSON</span>
          </button>
          <label className="inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold border border-[var(--rule)] bg-[var(--paper)] rounded-[var(--radius-sm)] cursor-pointer hover:bg-[var(--surface-alt)]">
            <Upload className="w-3.5 h-3.5" />
            <span>Restore JSON backup</span>
            <input
              type="file"
              accept="application/json,.json"
              onChange={(e) => void handleRestore(e)}
              className="hidden"
            />
          </label>
        </div>
      </section>

      {/* Thresholds & Links */}
      <section className="border border-[var(--rule)] bg-[var(--surface)] rounded-[var(--radius-sm)] p-5 space-y-4">
        <h2 className="font-display text-base font-bold">Thresholds & links</h2>
        <div className="grid sm:grid-cols-2 gap-4 text-sm">
          <label className="space-y-1 block">
            <span className="text-xs text-[var(--ink-muted)]">Hint-free DSA target (%)</span>
            <input
              type="number"
              value={hintTarget}
              onChange={(e) => setHintTarget(e.target.value)}
              className="w-full px-3 py-1.5 border border-[var(--rule)] bg-[var(--paper)] rounded-[var(--radius-sm)] tabular"
            />
          </label>
          <label className="space-y-1 block">
            <span className="text-xs text-[var(--ink-muted)]">Application follow-up alert (days)</span>
            <input
              type="number"
              value={followUpDays}
              onChange={(e) => setFollowUpDays(e.target.value)}
              className="w-full px-3 py-1.5 border border-[var(--rule)] bg-[var(--paper)] rounded-[var(--radius-sm)] tabular"
            />
          </label>
          <label className="space-y-1 block sm:col-span-2">
            <span className="text-xs text-[var(--ink-muted)]">Development playlist URL</span>
            <input
              type="url"
              value={devPlaylist}
              onChange={(e) => setDevPlaylist(e.target.value)}
              className="w-full px-3 py-1.5 border border-[var(--rule)] bg-[var(--paper)] rounded-[var(--radius-sm)]"
            />
          </label>
          <label className="space-y-1 block sm:col-span-2">
            <span className="text-xs text-[var(--ink-muted)]">DSA sheet URL</span>
            <input
              type="url"
              value={dsaSheet}
              onChange={(e) => setDsaSheet(e.target.value)}
              className="w-full px-3 py-1.5 border border-[var(--rule)] bg-[var(--paper)] rounded-[var(--radius-sm)]"
            />
          </label>
        </div>
        <button
          type="button"
          onClick={() => void handleSavePrefs()}
          className="px-3 py-2 text-xs font-semibold bg-[var(--ink)] text-[var(--paper)] rounded-[var(--radius-sm)]"
        >
          Save preferences
        </button>
      </section>

      {/* Account & Sync */}
      <section className="border border-[var(--rule)] bg-[var(--surface)] rounded-[var(--radius-sm)] p-5 space-y-2 text-sm">
        <h2 className="font-display text-base font-bold">Account & sync</h2>
        <p className="text-xs text-[var(--ink-muted)]">
          Backend mode: <strong>{mode}</strong> · Connection:{' '}
          <strong>{connected ? 'Connected' : 'Offline'}</strong> · Queued offline writes:{' '}
          <strong className="tabular">{pendingQueueCount}</strong>
        </p>
        {mode === 'firebase' ? (
          user ? (
            <div className="flex items-center justify-between pt-2">
              <span className="text-xs">
                Signed in as <strong>{user.email}</strong>
              </span>
              <button
                type="button"
                onClick={() => void signOutUser()}
                className="px-3 py-1.5 text-xs border border-[var(--rule)] rounded-[var(--radius-sm)]"
              >
                Sign out
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void signInWithGoogle()}
              className="px-3 py-2 text-xs font-semibold bg-[var(--route-blue)] text-white rounded-[var(--radius-sm)]"
            >
              Sign in with Google
            </button>
          )
        ) : (
          <p className="text-xs text-[var(--ink-muted)]">
            Running on local browser storage until Firebase is connected in Milestone 7.
          </p>
        )}
      </section>
    </div>
  );
}
