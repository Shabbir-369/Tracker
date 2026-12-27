import { useEffect, useState, type ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import {
  CheckSquare,
  Code2,
  Briefcase,
  TrendingUp,
  BookOpen,
  Search,
  User as UserIcon,
  Sun,
  Moon,
  Play,
  Pause,
  Square,
  X,
  Maximize2,
  Timer,
} from 'lucide-react';
import { useTracker } from '../data/repository';
import type { LogSheetPrefill } from './LogSheet';
import { TimerFocusSheet } from './TimerFocusSheet';
import { Sheet } from '../ui/Sheet';
import { Button } from '../ui/Button';
import { useToast } from '../ui/Toast';

interface AppShellProps {
  children: ReactNode;
  onOpenLogSheet: (prefill?: LogSheetPrefill) => void;
  onOpenSearch: () => void;
}

const NAV_ITEMS = [
  { to: '/', label: 'Today', icon: CheckSquare, end: true },
  { to: '/dsa', label: 'DSA', icon: Code2, end: false },
  { to: '/applications', label: 'Applications', icon: Briefcase, end: false },
  { to: '/progress', label: 'Progress', icon: TrendingUp, end: false },
  { to: '/plan', label: 'Plan', icon: BookOpen, end: false },
];

function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  return [h, m, rem].map((v) => String(v).padStart(2, '0')).join(':');
}

export function AppShell({ children, onOpenLogSheet, onOpenSearch }: AppShellProps) {
  const {
    mode,
    user,
    authLoading,
    connected,
    pendingQueueCount,
    saveState,
    lastSaveError,
    db,
    displayName,
    passingYear,
    signInWithGoogle,
    startTimer,
    toggleTimerPause,
    discardTimer,
  } = useTracker();
  const { showToast } = useToast();

  const [focusOpen, setFocusOpen] = useState(false);
  const [over3hOpen, setOver3hOpen] = useState(false);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof window === 'undefined') return 'light';
    return window.localStorage.getItem('placement_theme') === 'dark' ? 'dark' : 'light';
  });
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    window.localStorage.setItem('placement_theme', theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', theme === 'dark' ? '#09090B' : '#FAFAFA');
    }
  }, [theme]);

  useEffect(() => {
    if (!db.activeTimer || db.activeTimer.isPaused) return;
    const id = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [db.activeTimer]);

  const timerSeconds = (() => {
    const t = db.activeTimer;
    if (!t) return 0;
    let total = Number(t.elapsedBeforeRun || 0);
    if (!t.isPaused && t.runningSince) {
      total += Math.floor((nowTick - Number(t.runningSince)) / 1000);
    }
    return Math.max(0, total);
  })();

  const openStopLogSheet = (minutesOverride?: number) => {
    const t = db.activeTimer;
    if (!t) return;
    const mins = minutesOverride ?? Math.max(1, Math.round(timerSeconds / 60));
    onOpenLogSheet({
      kind: t.type === 'study' ? 'study' : 'dsa',
      date: t.date,
      taskId: t.taskId,
      problemId: t.problemId,
      problemName: t.problemName || undefined,
      url: t.link,
      topicId: t.topicId,
      subtopicId: t.subtopicId,
      label: t.label,
      notes: t.notes,
      durationMinutes: mins,
      fromTimer: true,
    });
  };

  const handleStopTimer = () => {
    if (!db.activeTimer) return;
    if (timerSeconds > 10800) {
      setOver3hOpen(true);
      return;
    }
    openStopLogSheet();
  };

  const handleHeaderStartTimer = async () => {
    if (db.activeTimer) {
      setFocusOpen(true);
      return;
    }
    try {
      await startTimer({
        type: 'study',
        topicId: 'general',
        subtopicId: 'general',
        label: 'Focus session',
        estimateMinutes: 25,
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Timer already running', {
        tone: 'error',
      });
    }
  };

  const toggleTheme = () => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-[var(--bg)] text-[var(--text)]">
      {/* Desktop Narrow Sidebar */}
      <aside className="hidden md:flex md:w-56 md:shrink-0 md:flex-col md:sticky md:top-0 md:h-screen border-r border-[var(--border)] bg-[var(--surface)]">
        <div className="px-4 py-4 border-b border-[var(--border)] flex items-center justify-between">
          <div className="min-w-0">
            <div className="text-[15px] font-semibold tracking-tight truncate">
              {displayName || 'Placement 2027'}
            </div>
            <div className="text-[13px] text-[var(--text-muted)] tabular">
              Class of {passingYear}
            </div>
          </div>
          <button
            type="button"
            onClick={toggleTheme}
            className="p-1.5 rounded-[var(--radius)] text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-subtle)]"
            aria-label={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
          >
            {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
          </button>
        </div>

        <nav className="flex-1 p-2 space-y-1 overflow-y-auto" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 px-3 py-2 text-[15px] rounded-[var(--radius)] transition-colors ${
                    isActive
                      ? 'bg-[var(--accent-subtle)] text-[var(--accent)] font-medium'
                      : 'text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-subtle)]'
                  }`
                }
              >
                <Icon className="w-4 h-4 shrink-0" strokeWidth={1.8} />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[var(--border)] space-y-2">
          {!db.activeTimer && (
            <button
              type="button"
              onClick={() => void handleHeaderStartTimer()}
              className="w-full flex items-center justify-center gap-2 px-3 py-1.5 text-[13px] font-medium bg-[var(--accent)] text-[var(--accent-fg)] rounded-[var(--radius)] hover:opacity-90"
            >
              <Timer className="w-3.5 h-3.5" />
              <span>Start timer</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenSearch}
            className="w-full flex items-center justify-between px-3 py-1.5 text-[13px] text-[var(--text-muted)] bg-[var(--surface-subtle)] border border-[var(--border)] rounded-[var(--radius)] hover:text-[var(--text)]"
          >
            <span className="flex items-center gap-2">
              <Search className="w-3.5 h-3.5" />
              <span>Search</span>
            </span>
            <kbd className="font-mono text-[13px]">/</kbd>
          </button>

          <div
            data-testid="save-status"
            title={lastSaveError || undefined}
            className="flex items-center justify-between px-3 py-1.5 text-[12px] rounded-[var(--radius)] bg-[var(--surface-subtle)] border border-[var(--border)]"
          >
            <span className="flex items-center gap-2 min-w-0">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  saveState === 'failed'
                    ? 'bg-[var(--status-red)]'
                    : saveState === 'waiting' || saveState === 'saving' || pendingQueueCount > 0
                      ? 'bg-[var(--status-amber)]'
                      : 'bg-[var(--status-green)]'
                }`}
              />
              <span className="truncate text-[var(--text-muted)]">
                {saveState === 'saving'
                  ? 'Saving…'
                  : saveState === 'waiting' || pendingQueueCount > 0
                    ? `Waiting (${pendingQueueCount} queued)`
                    : saveState === 'failed'
                      ? 'Save failed'
                      : saveState === 'saved'
                        ? 'Saved'
                        : mode === 'local'
                          ? 'Saved locally'
                          : connected
                            ? 'Synced'
                            : 'Offline'}
              </span>
            </span>
          </div>

          <NavLink
            to="/settings"
            className={({ isActive }) =>
              `flex items-center justify-between px-3 py-2 text-[13px] rounded-[var(--radius)] border ${
                isActive
                  ? 'border-[var(--accent)] bg-[var(--accent-subtle)] text-[var(--accent)]'
                  : 'border-[var(--border)] text-[var(--text)] hover:bg-[var(--surface-subtle)]'
              }`
            }
          >
            <span className="flex items-center gap-2 min-w-0">
              <UserIcon className="w-4 h-4 shrink-0" />
              <span className="truncate">
                {mode === 'local'
                  ? 'Local mode'
                  : user
                    ? user.displayName || user.email
                    : 'Sign in'}
              </span>
            </span>
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                mode === 'local' || connected
                  ? 'bg-[var(--status-green)]'
                  : 'bg-[var(--status-red)]'
              }`}
              title={
                mode === 'local'
                  ? 'Local mode (not synced)'
                  : connected
                    ? 'Connected to Firebase'
                    : `Offline (${pendingQueueCount} queued)`
              }
            />
          </NavLink>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col pb-20 md:pb-8">
        {/* Mobile Top Bar */}
        <header className="md:hidden sticky top-0 z-30 flex items-center justify-between px-4 py-3 bg-[var(--surface)] border-b border-[var(--border)]">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[15px] font-semibold truncate">
              {displayName || 'Placement 2027'}
            </span>
            <span
              data-testid="save-status-mobile"
              title={lastSaveError || undefined}
              className={`text-[11px] px-1.5 py-0.5 rounded-[var(--radius)] border shrink-0 ${
                saveState === 'failed'
                  ? 'border-[var(--status-red)] text-[var(--status-red)]'
                  : saveState === 'waiting' || saveState === 'saving' || pendingQueueCount > 0
                    ? 'border-[var(--status-amber)] text-[var(--status-amber)]'
                    : 'border-[var(--border)] text-[var(--text-muted)]'
              }`}
            >
              {saveState === 'saving'
                ? 'Saving…'
                : saveState === 'waiting' || pendingQueueCount > 0
                  ? `Waiting (${pendingQueueCount})`
                  : saveState === 'failed'
                    ? 'Failed'
                    : saveState === 'saved'
                      ? 'Saved'
                      : mode === 'local'
                        ? 'Local'
                        : connected
                          ? 'Synced'
                          : 'Offline'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {!db.activeTimer && (
              <button
                type="button"
                onClick={() => void handleHeaderStartTimer()}
                className="px-2.5 py-1 text-[13px] font-medium bg-[var(--accent)] text-[var(--accent-fg)] rounded-[var(--radius)] inline-flex items-center gap-1"
              >
                <Timer className="w-3.5 h-3.5" /> Start
              </button>
            )}
            <button
              type="button"
              onClick={onOpenSearch}
              className="p-2 rounded-[var(--radius)] text-[var(--text-muted)]"
              aria-label="Search"
            >
              <Search className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              className="p-2 rounded-[var(--radius)] text-[var(--text-muted)]"
              aria-label="Toggle theme"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>
            <NavLink
              to="/settings"
              className="p-2 rounded-[var(--radius)] text-[var(--text-muted)]"
              aria-label="Settings and profile"
            >
              <UserIcon className="w-4 h-4" />
            </NavLink>
          </div>
        </header>

        {/* Persistent Header Timer (visible on every screen when active) */}
        {db.activeTimer && (
          <div className="sticky top-[49px] md:top-0 z-20 bg-[var(--surface)] border-b border-[var(--border)] px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  db.activeTimer.isPaused
                    ? 'bg-[var(--text-muted)]'
                    : 'bg-[var(--status-green)]'
                }`}
              />
              <span className="text-[13px] font-medium truncate">
                {db.activeTimer.problemName || db.activeTimer.label || 'Study session'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-[15px] font-semibold tabular">
                {formatClock(timerSeconds)}
              </span>
              {db.activeTimer.estimateMinutes && (
                <span className="text-[13px] text-[var(--text-muted)] tabular hidden sm:inline">
                  / {db.activeTimer.estimateMinutes}m
                </span>
              )}
              <button
                type="button"
                onClick={() => setFocusOpen(true)}
                className="px-2 py-1 text-[13px] border border-[var(--border)] rounded-[var(--radius)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1"
                title="Focus view"
              >
                <Maximize2 className="w-3.5 h-3.5" /> Focus
              </button>
              <button
                type="button"
                onClick={() => void toggleTimerPause()}
                className="px-2 py-1 text-[13px] border border-[var(--border)] rounded-[var(--radius)] hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1"
              >
                {db.activeTimer.isPaused ? (
                  <>
                    <Play className="w-3.5 h-3.5" /> Resume
                  </>
                ) : (
                  <>
                    <Pause className="w-3.5 h-3.5" /> Pause
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleStopTimer}
                className="px-2.5 py-1 text-[13px] font-medium bg-[var(--accent)] text-[var(--accent-fg)] rounded-[var(--radius)] inline-flex items-center gap-1"
              >
                <Square className="w-3.5 h-3.5" /> Stop
              </button>
              <button
                type="button"
                onClick={() => setConfirmDiscardOpen(true)}
                className="p-1 text-[var(--text-muted)] hover:text-[var(--status-red)]"
                aria-label="Discard timer"
                title="Discard timer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Firebase Sign-in Prompt if configured and signed out */}
        {mode === 'firebase' && !authLoading && !user && (
          <div className="bg-[var(--surface)] border-b border-[var(--border)] px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[13px]">
            <span>Sign in with Google to sync your real Firebase data.</span>
            <button
              type="button"
              onClick={() => void signInWithGoogle()}
              className="px-3 py-1 bg-[var(--accent)] text-[var(--accent-fg)] font-medium rounded-[var(--radius)]"
            >
              Continue with Google
            </button>
          </div>
        )}

        <main className="flex-1 px-4 py-6 sm:px-8 sm:py-8 w-full max-w-4xl mx-auto">
          {mode === 'firebase' && authLoading ? (
            <div className="py-12 text-center text-[13px] text-[var(--text-muted)]">
              Checking account…
            </div>
          ) : (
            children
          )}
        </main>
      </div>

      {/* Mobile Bottom Tabs */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-[var(--surface)] border-t border-[var(--border)] grid grid-cols-5"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex flex-col items-center justify-center py-2 min-h-[52px] text-[13px] ${
                  isActive ? 'text-[var(--accent)] font-medium' : 'text-[var(--text-muted)]'
                }`
              }
            >
              <Icon className="w-4 h-4 mb-0.5" strokeWidth={1.8} />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <TimerFocusSheet
        open={focusOpen}
        elapsedSeconds={timerSeconds}
        onClose={() => setFocusOpen(false)}
        onStop={handleStopTimer}
        onRequestDiscard={() => setConfirmDiscardOpen(true)}
      />

      <Sheet
        open={confirmDiscardOpen}
        onClose={() => setConfirmDiscardOpen(false)}
        title="Discard running timer?"
        subtitle={
          db.activeTimer
            ? `${db.activeTimer.problemName || db.activeTimer.label || 'Study session'} · ${formatClock(timerSeconds)}`
            : undefined
        }
      >
        <div className="space-y-4">
          <p className="text-[13px] text-[var(--text-muted)]">
            This will stop and delete the running timer and any unsaved session notes.
          </p>
          <div className="flex justify-end gap-2">
            <Button size="sm" onClick={() => setConfirmDiscardOpen(false)}>
              Keep running
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={() => {
                void discardTimer();
                setConfirmDiscardOpen(false);
              }}
            >
              Discard timer
            </Button>
          </div>
        </div>
      </Sheet>

      <Sheet
        open={over3hOpen}
        onClose={() => setOver3hOpen(false)}
        title="Timer ran over 3 hours"
        subtitle={`Elapsed time is ${formatClock(timerSeconds)}. Confirm before saving.`}
      >
        <div className="space-y-4">
          <p className="text-[13px] text-[var(--text-muted)]">
            Did you study for the full duration, or did you leave the timer running?
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              size="sm"
              onClick={() => {
                setOver3hOpen(false);
                openStopLogSheet(180);
              }}
            >
              Cap at 3h (180m)
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setOver3hOpen(false);
                openStopLogSheet();
              }}
            >
              Save full {Math.round(timerSeconds / 60)}m
            </Button>
          </div>
        </div>
      </Sheet>
    </div>
  );
}
