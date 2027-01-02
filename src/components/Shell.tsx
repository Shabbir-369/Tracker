import React, { useEffect, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  CalendarCheck,
  Code2,
  Briefcase,
  BarChart3,
  BookOpen,
  Search,
  UserCircle,
  Pause,
  Play,
  Square,
  X,
  WifiOff,
  Check,
  Clock,
  AlertCircle
} from 'lucide-react';
import { useStore } from '../data/store';
import { LogSheet } from './LogSheet';
import { SearchModal } from './SearchModal';

const NAV_ITEMS = [
  { to: '/today', label: 'Today', icon: CalendarCheck },
  { to: '/dsa', label: 'DSA', icon: Code2 },
  { to: '/applications', label: 'Applications', icon: Briefcase },
  { to: '/progress', label: 'Progress', icon: BarChart3 },
  { to: '/plan', label: 'Plan', icon: BookOpen }
] as const;

function formatElapsed(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

const TimerBar: React.FC = () => {
  const { data, pauseTimer, resumeTimer, discardTimer, openLogSheet, today } = useStore();
  const timer = data.timer;
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (!timer || !timer.running || timer.paused) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [timer]);

  if (!timer || !timer.running) return null;

  const elapsedMs = timer.accumulatedMs + (!timer.paused && timer.startedAt ? Math.max(0, now - timer.startedAt) : 0);
  const elapsedMinutes = Math.max(1, Math.round(elapsedMs / 60000));

  const handleStop = () => {
    openLogSheet({
      sourceId: timer.sourceId,
      taskId: timer.taskId,
      date: timer.date ?? today,
      title: timer.title,
      area: timer.area,
      minutes: elapsedMinutes,
      status: timer.area === 'dsa' || timer.area === 'resolve' ? 'solved' : 'done',
      fromTimer: true
    });
  };

  return (
    <div
      className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-b"
      style={{ background: 'var(--accent-soft)', borderColor: 'var(--border)' }}
      role="region"
      aria-label="Running timer"
    >
      <div className="flex items-center gap-2 min-w-0 flex-1">
        <Clock size={16} style={{ color: 'var(--accent)', flexShrink: 0 }} />
        <span className="t-15 font-medium truncate" style={{ color: 'var(--text)' }}>
          {timer.title}
        </span>
        <span className="t-13 font-semibold shrink-0" style={{ color: 'var(--accent)' }}>
          {formatElapsed(elapsedMs)}
          {timer.estimateMinutes ? ` / ${timer.estimateMinutes}m` : ''}
        </span>
        {timer.paused && (
          <span className="t-13 font-medium shrink-0" style={{ color: 'var(--warn)' }}>
            Paused
          </span>
        )}
      </div>
      <div className="flex items-center gap-1">
        {timer.paused ? (
          <button
            type="button"
            onClick={() => void resumeTimer()}
            className="tap-target px-3 rounded-[10px] inline-flex items-center gap-1 t-13 font-medium cursor-pointer"
            style={{ background: 'var(--surface)', color: 'var(--text)', border: '1px solid var(--border)' }}
          >
            <Play size={14} /> Resume
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void pauseTimer()}
            className="tap-target px-3 rounded-[10px] inline-flex items-center gap-1 t-13 font-medium cursor-pointer"
            style={{ background: 'var(--surface)', color: 'var(--text)', border: '1px solid var(--border)' }}
          >
            <Pause size={14} /> Pause
          </button>
        )}
        <button
          type="button"
          onClick={handleStop}
          className="tap-target px-3 rounded-[10px] inline-flex items-center gap-1 t-13 font-medium cursor-pointer"
          style={{ background: 'var(--accent)', color: 'var(--accent-text)', border: 'none' }}
        >
          <Square size={14} /> Stop
        </button>
        <button
          type="button"
          onClick={() => void discardTimer()}
          className="tap-target inline-flex items-center justify-center rounded-[10px] cursor-pointer"
          aria-label="Discard timer"
          style={{ background: 'transparent', color: 'var(--text-secondary)', border: 'none' }}
        >
          <X size={16} />
        </button>
      </div>
    </div>
  );
};

const SaveBadge: React.FC = () => {
  const { saveStatus, saveError } = useStore();
  if (saveStatus === 'waiting') {
    return (
      <span className="inline-flex items-center gap-1 t-13 font-medium" style={{ color: 'var(--warn)' }}>
        <Clock size={14} /> Waiting
      </span>
    );
  }
  if (saveStatus === 'failed') {
    return (
      <span
        className="inline-flex items-center gap-1 t-13 font-medium"
        style={{ color: 'var(--danger)' }}
        title={saveError ?? 'Save failed'}
      >
        <AlertCircle size={14} /> Failed
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 t-13 font-medium" style={{ color: 'var(--text-secondary)' }}>
      <Check size={14} style={{ color: 'var(--ok)' }} /> Saved
    </span>
  );
};

export const Shell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    user,
    authLoading,
    dataLoading,
    loadError,
    data,
    isEmulator,
    isPreview,
    signInWithGoogle,
    reload,
    setSearchOpen
  } = useStore();
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setSearchOpen]);

  const currentLabel =
    location.pathname.startsWith('/settings')
      ? 'Settings'
      : NAV_ITEMS.find((i) => location.pathname.startsWith(i.to))?.label ?? 'Tracker';

  if (authLoading && !isPreview) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4" style={{ background: 'var(--bg)' }}>
        <p className="t-15" style={{ color: 'var(--text-secondary)' }}>
          Loading...
        </p>
      </div>
    );
  }

  if (!user && !isPreview) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4" style={{ background: 'var(--bg)' }}>
        <div className="surface-card w-full max-w-sm p-6 flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h1 className="t-24 font-semibold" style={{ color: 'var(--text)' }}>
              Tracker
            </h1>
            <p className="t-15" style={{ color: 'var(--text-secondary)' }}>
              Your 2027 placement plan, ready when you sign in.
            </p>
          </div>
          {isEmulator && (
            <p
              className="t-13 px-3 py-2 rounded-[10px]"
              style={{ background: 'var(--surface-muted)', color: 'var(--text-secondary)' }}
            >
              Connected to local Firebase emulator.
            </p>
          )}
          <button
            type="button"
            onClick={() => void signInWithGoogle()}
            className="tap-target w-full rounded-[10px] font-medium cursor-pointer"
            style={{ background: 'var(--accent)', color: 'var(--accent-text)', border: 'none' }}
          >
            Continue with Google
          </button>
        </div>
      </div>
    );
  }

  const displayName = data.profile.name || user?.displayName || 'Account';

  return (
    <div className="min-h-screen flex flex-col md:flex-row" style={{ background: 'var(--bg)' }}>
      {/* Desktop sidebar (232px) */}
      <aside
        className="hidden md:flex md:flex-col md:w-[232px] md:shrink-0 md:sticky md:top-0 md:h-screen border-r"
        style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
        aria-label="Main navigation"
      >
        <div className="px-4 py-4 flex items-center justify-between border-b" style={{ borderColor: 'var(--border)' }}>
          <span className="t-18 font-semibold" style={{ color: 'var(--text)' }}>
            Tracker
          </span>
          <SaveBadge />
        </div>

        <nav className="flex-1 p-2 flex flex-col gap-1">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className="tap-target px-3 rounded-[10px] flex items-center gap-3 t-15 font-medium no-underline"
              style={({ isActive }) => ({
                background: isActive ? 'var(--accent-soft)' : 'transparent',
                color: isActive ? 'var(--accent)' : 'var(--text-secondary)'
              })}
            >
              <Icon size={18} />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="p-2 border-t flex flex-col gap-1" style={{ borderColor: 'var(--border)' }}>
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="tap-target w-full px-3 rounded-[10px] flex items-center justify-between t-15 cursor-pointer"
            style={{ background: 'var(--surface-muted)', color: 'var(--text-secondary)', border: 'none' }}
          >
            <span className="inline-flex items-center gap-2">
              <Search size={16} /> Search
            </span>
            <span className="t-13">Ctrl+K</span>
          </button>

          <button
            type="button"
            onClick={() => navigate('/settings')}
            className="tap-target w-full px-3 rounded-[10px] flex items-center gap-2 t-15 font-medium cursor-pointer text-left"
            style={{
              background: location.pathname.startsWith('/settings') ? 'var(--accent-soft)' : 'transparent',
              color: location.pathname.startsWith('/settings') ? 'var(--accent)' : 'var(--text)',
              border: 'none'
            }}
          >
            <UserCircle size={18} className="shrink-0" />
            <span className="truncate">{displayName}</span>
          </button>
        </div>
      </aside>

      {/* Main area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Mobile header */}
        <header
          className="md:hidden sticky top-0 z-20 px-4 py-1 flex items-center justify-between border-b"
          style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="t-18 font-semibold truncate" style={{ color: 'var(--text)' }}>
              {currentLabel}
            </span>
            <SaveBadge />
          </div>
          <div className="flex items-center">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="tap-target inline-flex items-center justify-center rounded-[10px] cursor-pointer"
              aria-label="Search"
              style={{ background: 'transparent', color: 'var(--text)', border: 'none' }}
            >
              <Search size={20} />
            </button>
            <button
              type="button"
              onClick={() => navigate('/settings')}
              className="tap-target inline-flex items-center justify-center rounded-[10px] cursor-pointer"
              aria-label="Settings"
              style={{
                background: 'transparent',
                color: location.pathname.startsWith('/settings') ? 'var(--accent)' : 'var(--text)',
                border: 'none'
              }}
            >
              <UserCircle size={22} />
            </button>
          </div>
        </header>

        {!online && (
          <div
            className="px-4 py-2 flex items-center gap-2 t-13 border-b"
            style={{ background: 'var(--warn-soft)', color: 'var(--warn)', borderColor: 'var(--border)' }}
            role="status"
          >
            <WifiOff size={14} />
            Offline — saves are queued and sync once when back online.
          </div>
        )}

        <TimerBar />

        <main className="flex-1 w-full mx-auto px-4 py-4 pb-24 md:py-6 md:pb-8 max-w-[760px]">
          {dataLoading ? (
            <div className="py-12 text-center t-15" style={{ color: 'var(--text-secondary)' }}>
              Loading your plan...
            </div>
          ) : loadError ? (
            <div className="surface-card p-6 flex flex-col gap-3">
              <p className="t-18 font-semibold" style={{ color: 'var(--text)' }}>
                Could not load data
              </p>
              <p className="t-15" style={{ color: 'var(--text-secondary)' }}>
                {loadError}
              </p>
              <button
                type="button"
                onClick={() => void reload()}
                className="tap-target px-4 rounded-[10px] font-medium self-start cursor-pointer"
                style={{ background: 'var(--accent)', color: 'var(--accent-text)', border: 'none' }}
              >
                Try again
              </button>
            </div>
          ) : (
            children
          )}
        </main>
      </div>

      {/* Mobile 5-tab bottom navigation */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-20 grid grid-cols-5 border-t"
        style={{
          background: 'var(--surface)',
          borderColor: 'var(--border)',
          paddingBottom: 'env(safe-area-inset-bottom)'
        }}
        aria-label="Primary tabs"
      >
        {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            className="tap-target py-2 flex flex-col items-center justify-center gap-0.5 no-underline"
            style={({ isActive }) => ({
              color: isActive ? 'var(--accent)' : 'var(--text-secondary)',
              fontWeight: isActive ? 600 : 500
            })}
          >
            <Icon size={20} />
            <span className="t-13 leading-none">{label === 'Applications' ? 'Apps' : label}</span>
          </NavLink>
        ))}
      </nav>

      <LogSheet />
      <SearchModal />
    </div>
  );
};
