import React, { useEffect, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  BookOpen,
  Briefcase,
  CalendarCheck2,
  Code2,
  LineChart,
  MoreHorizontal,
  Moon,
  Pause,
  Play,
  Plus,
  Search,
  Settings,
  Square,
  Sun,
  Timer,
  Trash2
} from 'lucide-react';
import { useTracker } from '../data/Repository';
import { computeTimerElapsedMs } from '../domain/timer/timerMachine';
import { formatClockMs } from '../domain/categoryMeta';
import { Badge, BottomSheet, Button } from '../ui/components/Primitives';
import { QuickLogSheet } from '../ui/components/QuickLogSheet';
import { FocusTimerModal } from '../ui/components/FocusTimerModal';
import { GlobalSearchModal } from '../ui/components/GlobalSearchModal';

const ALL_DESTINATIONS = [
  { to: '/today', label: 'Today', icon: CalendarCheck2 },
  { to: '/dsa', label: 'DSA', icon: Code2 },
  { to: '/applications', label: 'Applications', icon: Briefcase },
  { to: '/progress', label: 'Progress', icon: LineChart },
  { to: '/plan', label: 'Plan', icon: BookOpen },
  { to: '/settings', label: 'Settings', icon: Settings }
] as const;

const MOBILE_PRIMARY = ALL_DESTINATIONS.slice(0, 4);

const ROUTE_TITLES: Record<string, string> = {
  '/today': 'Today',
  '/dsa': 'DSA',
  '/applications': 'Applications',
  '/progress': 'Progress',
  '/plan': 'Plan 2027',
  '/settings': 'Settings'
};

export const Shell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const {
    account,
    saveStatus,
    pendingMutations,
    adapterMode,
    isOnline,
    setTheme,
    openQuickLog,
    setSearchOpen,
    setFocusTimerOpen,
    startTimer,
    pauseTimer,
    resumeTimer,
    discardTimer,
    claimStopTimer
  } = useTracker();

  const [moreOpen, setMoreOpen] = useState(false);
  const [tickNowMs, setTickNowMs] = useState(Date.now());

  const timer = account?.timer;
  const isTimerActive = Boolean(timer && timer.state !== 'idle');

  useEffect(() => {
    if (!timer || timer.state !== 'running') return;
    setTickNowMs(Date.now());
    const id = window.setInterval(() => setTickNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [timer?.state, timer?.activeTimerId]);

  // Global keyboard shortcuts: Ctrl+K / Cmd+K -> QuickLog; '/' -> Global search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        Boolean(target?.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        openQuickLog({});
        return;
      }

      if (!isEditable && !e.ctrlKey && !e.metaKey && !e.altKey && e.key === '/') {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openQuickLog, setSearchOpen]);

  const currentTheme = account?.profile.theme ?? 'light';
  const currentTitle = ROUTE_TITLES[location.pathname] ?? 'Tracker';
  const isMoreActive = location.pathname === '/plan' || location.pathname === '/settings';

  const effectiveSaveStatus = pendingMutations > 0 ? 'saving' : saveStatus;

  const statusTone =
    effectiveSaveStatus === 'failed'
      ? 'danger'
      : effectiveSaveStatus === 'saving' || effectiveSaveStatus === 'queued_offline' || !isOnline
        ? 'warning'
        : effectiveSaveStatus === 'saved'
          ? 'positive'
          : 'neutral';

  const statusLabel =
    effectiveSaveStatus === 'saving'
      ? 'Saving...'
      : effectiveSaveStatus === 'queued_offline' || !isOnline
        ? 'Offline'
        : effectiveSaveStatus === 'saved'
          ? 'Saved'
          : effectiveSaveStatus === 'failed'
            ? 'Save failed'
            : adapterMode === 'local'
              ? 'Local mode'
              : 'Ready';

  const elapsedMs = timer ? computeTimerElapsedMs(timer, tickNowMs) : 0;

  const handleHeaderStop = async () => {
    if (!timer || timer.state === 'idle') return;
    if (timer.state === 'stopping' && timer.stopRequestId) {
      openQuickLog({
        kind: timer.category ?? 'dsa_new',
        durationMin: Math.max(1, Math.round((timer.frozenElapsedMs ?? elapsedMs) / 60_000)),
        units: 1,
        problemId: timer.activeProblemId ?? undefined,
        taskId: timer.activeTaskId ?? undefined,
        notes: timer.notes ?? undefined,
        label: timer.label || 'Timer session',
        stopRequestId: timer.stopRequestId,
        isFromTimerStop: true,
        frozenElapsedMs: timer.frozenElapsedMs ?? elapsedMs
      });
      return;
    }
    const stopRequestId = await claimStopTimer();
    openQuickLog({
      kind: timer.category ?? 'dsa_new',
      durationMin: Math.max(1, Math.round(elapsedMs / 60_000)),
      units: 1,
      problemId: timer.activeProblemId ?? undefined,
      taskId: timer.activeTaskId ?? undefined,
      notes: timer.notes ?? undefined,
      label: timer.label || 'Timer session',
      stopRequestId,
      isFromTimerStop: true,
      frozenElapsedMs: elapsedMs
    });
  };

  return (
    <div className="app-shell">
      {/* Desktop Left Navigation Rail (Exact 6 Destinations) */}
      <aside className="desktop-rail">
        <div className="rail-brand">
          <span className="rail-brand-title">Tracker</span>
          <Badge tone="neutral">2027</Badge>
        </div>

        <nav className="rail-nav" aria-label="Primary navigation">
          {ALL_DESTINATIONS.map((item) => {
            const Icon = item.icon;
            const active = location.pathname === item.to;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className="rail-nav-link"
                data-active={active ? 'true' : 'false'}
              >
                <Icon size={17} strokeWidth={1.9} />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div style={{ marginTop: 'auto', paddingTop: 12, borderTop: '1px solid var(--border)' }}>
          <div className="muted-text" style={{ fontSize: 12, padding: '0 4px 8px' }}>
            Batch {account?.profile.passingYear ?? 2028} ·{' '}
            {adapterMode === 'local' ? 'Local storage' : 'Firebase'}
          </div>
          <Button
            variant="secondary"
            style={{ width: '100%' }}
            onClick={() => void setTheme(currentTheme === 'light' ? 'dark' : 'light')}
          >
            {currentTheme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
            <span>{currentTheme === 'light' ? 'Dark theme' : 'Light theme'}</span>
          </Button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="shell-main">
        <header className="top-bar">
          <div className="top-bar-title">
            <span>{currentTitle}</span>
          </div>
          <div className="top-bar-actions">
            {!isTimerActive && (
              <Button
                variant="ghost"
                iconOnly
                title="Start focus timer"
                aria-label="Start timer"
                onClick={() =>
                  void startTimer({
                    category: 'dsa_new',
                    label: 'Focus Session',
                    targetMinutes: 30
                  })
                }
              >
                <Timer size={16} />
              </Button>
            )}
            <Button
              variant="ghost"
              iconOnly
              title="Search (/)"
              aria-label="Open global search"
              onClick={() => setSearchOpen(true)}
            >
              <Search size={16} />
            </Button>
            <Button
              variant="secondary"
              style={{ minHeight: 32, padding: '0 10px', fontSize: 12 }}
              aria-label="Open quick log"
              onClick={() => openQuickLog({})}
            >
              <Plus size={14} />
              <span>Log</span>
            </Button>
            <Badge tone={statusTone}>{statusLabel}</Badge>
            <Button
              variant="ghost"
              iconOnly
              aria-label={currentTheme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
              onClick={() => void setTheme(currentTheme === 'light' ? 'dark' : 'light')}
            >
              {currentTheme === 'light' ? <Moon size={17} /> : <Sun size={17} />}
            </Button>
          </div>
        </header>

        {/* Persistent Active Timer Bar (visible on every screen while running/paused/stopping) */}
        {isTimerActive && timer && (
          <div className="timer-strip" role="region" aria-label="Active study timer">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: '1 1 160px' }}>
              <button
                type="button"
                className="timer-focus-link"
                onClick={() => setFocusTimerOpen(true)}
              >
                <span className="mono" style={{ fontWeight: 700 }}>
                  {formatClockMs(elapsedMs)}
                </span>
                <span className="timer-label-truncate">{timer.label || 'Active session'}</span>
              </button>
              {timer.syncState === 'provisional_offline' && (
                <Badge tone="warning">Provisional (Offline)</Badge>
              )}
              {timer.state === 'stopping' && (
                <Badge tone="warning">Finish save</Badge>
              )}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
              {timer.state === 'running' && (
                <Button
                  variant="ghost"
                  iconOnly
                  style={{ minHeight: 30, minWidth: 30 }}
                  aria-label="Pause timer"
                  onClick={() => void pauseTimer()}
                >
                  <Pause size={14} />
                </Button>
              )}
              {timer.state === 'paused' && (
                <Button
                  variant="ghost"
                  iconOnly
                  style={{ minHeight: 30, minWidth: 30 }}
                  aria-label="Resume timer"
                  onClick={() => void resumeTimer()}
                >
                  <Play size={14} />
                </Button>
              )}
              <Button
                variant="primary"
                style={{ minHeight: 30, padding: '0 10px', fontSize: 12 }}
                aria-label="Stop and log timer"
                onClick={() => void handleHeaderStop()}
              >
                <Square size={12} />
                <span>Stop</span>
              </Button>
              {timer.state !== 'stopping' && (
                <Button
                  variant="ghost"
                  iconOnly
                  style={{ minHeight: 30, minWidth: 30 }}
                  aria-label="Discard timer"
                  onClick={() => void discardTimer()}
                >
                  <Trash2 size={14} />
                </Button>
              )}
            </div>
          </div>
        )}

        <main className="page-content">{children}</main>
      </div>

      {/* Mobile Bottom Navigation (Locked 5 Destinations: Today, DSA, Apps, Progress, More) */}
      <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
        {MOBILE_PRIMARY.map((item) => {
          const Icon = item.icon;
          const active = location.pathname === item.to;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              className="mobile-nav-item"
              data-active={active ? 'true' : 'false'}
            >
              <Icon size={18} strokeWidth={1.9} />
              <span>{item.label === 'Applications' ? 'Apps' : item.label}</span>
            </NavLink>
          );
        })}

        <button
          type="button"
          className="mobile-nav-item"
          data-active={isMoreActive ? 'true' : 'false'}
          aria-expanded={moreOpen}
          aria-haspopup="dialog"
          onClick={() => setMoreOpen(true)}
        >
          <MoreHorizontal size={18} strokeWidth={1.9} />
          <span>More</span>
        </button>
      </nav>

      {/* More Sheet exposing Plan & Settings on mobile */}
      <BottomSheet open={moreOpen} onClose={() => setMoreOpen(false)} title="More">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <Button
            variant={location.pathname === '/plan' ? 'primary' : 'secondary'}
            style={{ justifyContent: 'flex-start', minHeight: 44 }}
            onClick={() => {
              setMoreOpen(false);
              navigate('/plan');
            }}
          >
            <BookOpen size={17} />
            <span>Plan (Jan–Aug 2027 Roadmap)</span>
          </Button>
          <Button
            variant={location.pathname === '/settings' ? 'primary' : 'secondary'}
            style={{ justifyContent: 'flex-start', minHeight: 44 }}
            onClick={() => {
              setMoreOpen(false);
              navigate('/settings');
            }}
          >
            <Settings size={17} />
            <span>Settings, Profile & Backup</span>
          </Button>
        </div>
        <div
          className="muted-text"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingTop: 8,
            borderTop: '1px solid var(--border)'
          }}
        >
          <span>Mode: {adapterMode === 'local' ? 'Local (No Firebase)' : 'Firebase'}</span>
          <span>Batch {account?.profile.passingYear ?? 2028}</span>
        </div>
      </BottomSheet>

      {/* Global Overlays */}
      <QuickLogSheet />
      <FocusTimerModal />
      <GlobalSearchModal />
    </div>
  );
};
