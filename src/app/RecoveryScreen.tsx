import React, { useState } from 'react';
import { RESET_CONFIRMATION_PHRASE } from '../data/LocalFallbackAdapter';
import { useTracker } from '../data/Repository';
import { Badge, Button, Card } from '../ui/components/Primitives';

export const RecoveryScreen: React.FC = () => {
  const {
    corruptedRecovery,
    exportRawCorruptedData,
    recoverFromBackup,
    confirmResetCorrupted
  } = useTracker();

  const [backupText, setBackupText] = useState('');
  const [confirmInput, setConfirmInput] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  if (!corruptedRecovery) return null;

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
  };

  const handleRestore = async () => {
    setActionError(null);
    try {
      await recoverFromBackup(backupText);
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
          original stored bytes have been preserved untouched and were not overwritten.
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
              2. Restore from a verified backup JSON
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
              onChange={(e) => setBackupText(e.target.value)}
            />
            <div style={{ marginTop: 8 }}>
              <Button variant="secondary" disabled={!backupText.trim()} onClick={() => void handleRestore()}>
                Verify & restore backup
              </Button>
            </div>
          </section>

          <section style={{ paddingTop: 14, borderTop: '1px solid var(--border)' }}>
            <h2 className="section-title" style={{ marginBottom: 6 }}>
              3. Destructive reset (last resort)
            </h2>
            <p className="muted-text" style={{ marginTop: 0 }}>
              Type <strong className="mono">{RESET_CONFIRMATION_PHRASE}</strong> to discard the
              corrupted local record and initialize a fresh account:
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
