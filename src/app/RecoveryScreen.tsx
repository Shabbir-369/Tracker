import React, { useState } from 'react';
import { RESET_CONFIRMATION_PHRASE } from '../data/LocalFallbackAdapter';
import type { BackupRestorePreview } from '../data/StorageAdapter';
import { useTracker } from '../data/Repository';
import { Badge, Button, Card } from '../ui/components/Primitives';

export const RecoveryScreen: React.FC = () => {
  const {
    corruptedRecovery,
    exportRawCorruptedData,
    getPreservedRecoveryRecords,
    previewBackupRestoration,
    recoverFromBackup,
    confirmResetCorrupted
  } = useTracker();

  const [backupText, setBackupText] = useState('');
  const [restorePreview, setRestorePreview] = useState<BackupRestorePreview | null>(null);
  const [confirmReplaceChecked, setConfirmReplaceChecked] = useState(false);
  const [confirmInput, setConfirmInput] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  if (!corruptedRecovery) return null;

  const archivedCount = getPreservedRecoveryRecords().length;

  const handleDownloadRaw = () => {
    const raw = exportRawCorruptedData() ?? corruptedRecovery.rawString;
    const blob = new Blob([raw], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tracker-raw-recovery-${new Date().toISOString().slice(0, 10)}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setBackupText(text);
    setRestorePreview(null);
    setConfirmReplaceChecked(false);
  };

  const handlePreviewBackup = () => {
    setActionError(null);
    try {
      const preview = previewBackupRestoration(backupText);
      setRestorePreview(preview);
      setConfirmReplaceChecked(false);
    } catch (err) {
      setRestorePreview(null);
      setActionError(err instanceof Error ? err.message : 'Backup validation failed');
    }
  };

  const handleConfirmRestore = async () => {
    setActionError(null);
    try {
      await recoverFromBackup(backupText, confirmReplaceChecked);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Backup restoration failed');
    }
  };

  const handleReset = async () => {
    setActionError(null);
    try {
      await confirmResetCorrupted(confirmInput);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Confirmation phrase mismatch');
    }
  };

  return (
    <main className="page-content" style={{ maxWidth: 680, paddingTop: 32 }}>
      <Card>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <h1 className="page-title">Local Data Recovery Needed</h1>
          <Badge tone="danger">{corruptedRecovery.errorType}</Badge>
        </div>

        <p className="muted-text" style={{ marginTop: 8 }}>
          Tracker detected existing local storage data that failed integrity verification. Your
          original stored bytes are preserved untouched ({archivedCount} archived recovery record
          {archivedCount === 1 ? '' : 's'}) and will never be deleted by restoration.
        </p>

        <div
          className="mono"
          style={{
            padding: 12,
            background: 'var(--danger-soft)',
            color: 'var(--danger)',
            borderRadius: 'var(--radius-md)',
            fontSize: 12,
            marginBottom: 16
          }}
        >
          {corruptedRecovery.reason}
        </div>

        {actionError && (
          <div
            style={{
              padding: 10,
              background: 'var(--warning-soft)',
              color: 'var(--warning)',
              borderRadius: 'var(--radius-md)',
              fontSize: 13,
              marginBottom: 14
            }}
          >
            {actionError}
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <section>
            <h2 className="section-title" style={{ marginBottom: 6 }}>
              1. Export untouched raw local bytes
            </h2>
            <Button variant="primary" onClick={handleDownloadRaw}>
              Download raw stored data
            </Button>
          </section>

          <section style={{ paddingTop: 14, borderTop: '1px solid var(--border)' }}>
            <h2 className="section-title" style={{ marginBottom: 6 }}>
              2. Validate & preview backup JSON before restoring
            </h2>
            <input
              type="file"
              accept=".json,application/json"
              aria-label="Choose backup JSON file"
              onChange={(e) => void handleFileUpload(e)}
              style={{ marginBottom: 8 }}
            />
            <textarea
              className="input mono"
              rows={4}
              aria-label="Paste backup JSON"
              placeholder="Or paste exported backup JSON here..."
              value={backupText}
              onChange={(e) => {
                setBackupText(e.target.value);
                setRestorePreview(null);
                setConfirmReplaceChecked(false);
              }}
            />
            <div style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <Button variant="secondary" disabled={!backupText.trim()} onClick={handlePreviewBackup}>
                Verify & preview backup
              </Button>
            </div>

            {restorePreview && (
              <div
                style={{
                  marginTop: 12,
                  padding: 12,
                  border: '1px solid var(--border)',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--bg-subtle)',
                  fontSize: 13
                }}
              >
                <div style={{ fontWeight: 600, marginBottom: 4 }}>Backup Verified — Confirm Replacement</div>
                <div>
                  Incoming backup: <strong>{restorePreview.incoming.commitCount} commits</strong>,{' '}
                  <strong>{restorePreview.incoming.activeLogs} active logs</strong>, profile{' '}
                  <strong>{restorePreview.incoming.profileName || '(Default)'}</strong> (Batch{' '}
                  {restorePreview.incoming.passingYear}), lastCommitId{' '}
                  <span className="mono">{restorePreview.incoming.lastCommitId}</span>
                </div>
                <div className="muted-text" style={{ marginTop: 4 }}>
                  Will replace: {restorePreview.replacingDescription}. Original corrupted bytes remain
                  preserved in recovery archive.
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10 }}>
                  <input
                    type="checkbox"
                    checked={confirmReplaceChecked}
                    onChange={(e) => setConfirmReplaceChecked(e.target.checked)}
                  />
                  <span>I understand and confirm restoring this verified backup</span>
                </label>
                <div style={{ marginTop: 8 }}>
                  <Button
                    variant="primary"
                    disabled={!confirmReplaceChecked}
                    onClick={() => void handleConfirmRestore()}
                  >
                    Confirm & restore verified backup
                  </Button>
                </div>
              </div>
            )}
          </section>

          <section style={{ paddingTop: 14, borderTop: '1px solid var(--border)' }}>
            <h2 className="section-title" style={{ marginBottom: 6 }}>
              3. Destructive reset (last resort)
            </h2>
            <p className="muted-text" style={{ marginTop: 0 }}>
              Type <strong className="mono">{RESET_CONFIRMATION_PHRASE}</strong> to archive corrupted
              bytes into recovery storage and initialize a fresh account:
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <input
                className="input mono"
                style={{ flex: '1 1 220px' }}
                aria-label="Reset confirmation phrase"
                placeholder={RESET_CONFIRMATION_PHRASE}
                value={confirmInput}
                onChange={(e) => setConfirmInput(e.target.value)}
              />
              <Button
                variant="secondary"
                disabled={confirmInput.trim() !== RESET_CONFIRMATION_PHRASE}
                onClick={() => void handleReset()}
              >
                Reset local storage
              </Button>
            </div>
          </section>
        </div>
      </Card>
    </main>
  );
};
