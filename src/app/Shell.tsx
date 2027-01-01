import React, { useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  BookOpen,
  Briefcase,
  CalendarCheck2,
  Code2,
  LineChart,
  MoreHorizontal,
  Moon,
  Settings,
  Sun
} from 'lucide-react';
import { useTracker } from '../data/Repository';
import { Badge, BottomSheet, Button } from '../ui/components/Primitives';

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
  const { account, saveStatus, pendingMutations, adapterMode, setTheme } = useTracker();
  const [moreOpen, setMoreOpen] = useState(false);

  const currentTheme = account?.profile.theme ?? 'light';
  const currentTitle = ROUTE_TITLES[location.pathname] ?? 'Tracker';
  const isMoreActive = location.pathname === '/plan' || location.pathname === '/settings';

  const effectiveSaveStatus = pendingMutations > 0 ? 'saving' : saveStatus;

  const statusTone =
    effectiveSaveStatus === 'failed'
      ? 'danger'
      : effectiveSaveStatus === 'saving'
        ? 'warning'
        : effectiveSaveStatus === 'saved'
          ? 'positive'
          : 'neutral';

  const statusLabel =
    effectiveSaveStatus === 'saving'
      ? 'Saving...'
      : effectiveSaveStatus === 'saved'
        ? 'Saved'
        : effectiveSaveStatus === 'failed'
          ? 'Save failed'
          : adapterMode === 'local'
            ? 'Local mode'
            : 'Ready';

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
            Batch {account?.profile.passingYear ?? 2028} · Local storage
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
    </div>
  );
};
