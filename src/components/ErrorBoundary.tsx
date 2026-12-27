import { Component, type ErrorInfo, type ReactNode } from 'react';
import { exportDatabaseJson, createEmptyDatabase } from '../data/backup';
import { todayIST } from '../engine/dates';
import type { UserDatabase } from '../types/logs';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, errorMessage: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected application error',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('App ErrorBoundary caught:', error, info);
  }

  handleOneClickBackup = () => {
    try {
      const memSnapshot = (
        window as unknown as { __PLACEMENT_BACKUP_SNAPSHOT__?: UserDatabase }
      ).__PLACEMENT_BACKUP_SNAPSHOT__;
      const raw = window.localStorage.getItem('placement_local_db_v1');
      const json = memSnapshot
        ? exportDatabaseJson(memSnapshot)
        : raw
          ? JSON.stringify({ version: 2, exportedAt: new Date().toISOString(), ...JSON.parse(raw) }, null, 2)
          : exportDatabaseJson(createEmptyDatabase());
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `placement-recovery-${todayIST()}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      // ignore
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-[var(--bg)] text-[var(--text)]">
        <div className="max-w-md w-full border border-[var(--border)] bg-[var(--surface)] rounded-[var(--radius)] p-6 space-y-4">
          <h1 className="text-[18px] font-semibold text-[var(--status-red)]">
            Something went wrong
          </h1>
          <p className="text-[13px] text-[var(--text-muted)]">
            {this.state.errorMessage}
          </p>
          <div className="flex flex-wrap gap-2 pt-2">
            <button
              type="button"
              onClick={this.handleOneClickBackup}
              className="px-3.5 py-2 text-[13px] font-medium bg-[var(--accent)] text-[var(--accent-fg)] rounded-[var(--radius)]"
            >
              One-click JSON backup
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-3.5 py-2 text-[13px] font-medium border border-[var(--border)] rounded-[var(--radius)]"
            >
              Reload app
            </button>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, errorMessage: '' });
              }}
              className="px-3.5 py-2 text-[13px] text-[var(--text-muted)]"
            >
              Try to recover
            </button>
          </div>
        </div>
      </div>
    );
  }
}
