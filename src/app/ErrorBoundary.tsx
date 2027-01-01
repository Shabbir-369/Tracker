import React from 'react';
import { Button, Card } from '../ui/components/Primitives';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

function downloadLocalEmergencyBackup(): void {
  const dump: Record<string, unknown> = {};
  for (let i = 0; i < window.localStorage.length; i++) {
    const key = window.localStorage.key(i);
    if (key && key.startsWith('tracker_2027_')) {
      const val = window.localStorage.getItem(key);
      if (val) {
        try {
          dump[key] = JSON.parse(val);
        } catch {
          dump[key] = val;
        }
      }
    }
  }
  const blob = new Blob([JSON.stringify(dump, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `tracker-emergency-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  override state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message || 'Unexpected application error' };
  }

  override render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <main className="page-content" style={{ maxWidth: 560, paddingTop: 48 }}>
        <Card>
          <h1 className="page-title">Something went wrong</h1>
          <p className="muted-text" style={{ marginTop: 8 }}>
            Tracker encountered an unexpected error. Your local data has not been discarded.
          </p>
          <p
            className="mono"
            style={{
              marginTop: 12,
              padding: 12,
              background: 'var(--bg-subtle)',
              borderRadius: 'var(--radius-md)',
              fontSize: 12
            }}
          >
            {this.state.message}
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 16 }}>
            <Button variant="primary" onClick={() => window.location.reload()}>
              Reload application
            </Button>
            <Button variant="secondary" onClick={downloadLocalEmergencyBackup}>
              Download local backup (.json)
            </Button>
          </div>
        </Card>
      </main>
    );
  }
}
