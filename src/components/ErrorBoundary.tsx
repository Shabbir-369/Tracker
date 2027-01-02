import React from 'react';
import type { UserData } from '../domain/types';

interface Props {
  children: React.ReactNode;
  backupData?: () => UserData | null;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown): State {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : 'Something went wrong.'
    };
  }

  handleBackup = () => {
    try {
      const payload = {
        exportedAt: new Date().toISOString(),
        data: this.props.backupData?.() ?? null,
        localQueue: Object.entries(window.localStorage)
          .filter(([k]) => k.startsWith('tracker_v2_offline_queue_'))
          .reduce<Record<string, string>>((acc, [k, v]) => {
            acc[k] = v;
            return acc;
          }, {})
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `tracker-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      // Fallback gracefully
    }
  };

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="min-h-screen flex items-center justify-center p-4" style={{ background: 'var(--bg)' }}>
        <div className="surface-card w-full max-w-md p-6 flex flex-col gap-4">
          <h1 className="t-24 font-semibold" style={{ color: 'var(--text)' }}>
            Something broke
          </h1>
          <p className="t-15" style={{ color: 'var(--text-secondary)' }}>
            Your saved data is safe. Reload the app or download a backup copy before trying again.
          </p>
          <p
            className="t-13 p-3 rounded-[10px] break-words"
            style={{ background: 'var(--danger-soft)', color: 'var(--danger)' }}
          >
            {this.state.message}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="tap-target px-4 rounded-[10px] font-medium cursor-pointer"
              style={{ background: 'var(--accent)', color: 'var(--accent-text)', border: 'none' }}
            >
              Reload
            </button>
            <button
              type="button"
              onClick={this.handleBackup}
              className="tap-target px-4 rounded-[10px] font-medium cursor-pointer"
              style={{
                background: 'var(--surface)',
                color: 'var(--text)',
                border: '1px solid var(--border)'
              }}
            >
              Download backup
            </button>
          </div>
        </div>
      </div>
    );
  }
}
