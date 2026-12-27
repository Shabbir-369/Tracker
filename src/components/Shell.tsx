import { useEffect, useState, type ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import {
  TrainTrack,
  Map as MapIcon,
  TrendingUp,
  BookOpen,
  Briefcase,
  FileText,
  CalendarCheck,
  Settings,
  Code2,
  Sun,
  Moon,
  Menu,
  X,
} from 'lucide-react';

interface ShellProps {
  children: ReactNode;
  onOpenQuickLog?: () => void;
}

const NAV_ITEMS = [
  { to: '/', label: 'Today', icon: TrainTrack, end: true },
  { to: '/journey', label: 'Journey', icon: MapIcon },
  { to: '/progress', label: 'Progress', icon: TrendingUp },
  { to: '/plan', label: 'Plan', icon: BookOpen },
  { to: '/applications', label: 'Applications', icon: Briefcase },
  { to: '/interview-bank', label: 'Interview bank', icon: FileText },
  { to: '/sunday-review', label: 'Sunday review', icon: CalendarCheck },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export function Shell({ children, onOpenQuickLog }: ShellProps) {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof window === 'undefined') return 'light';
    return window.localStorage.getItem('placement_theme') === 'dark' ? 'dark' : 'light';
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    window.localStorage.setItem('placement_theme', theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', theme === 'dark' ? '#0B111A' : '#F4F6F8');
    }
  }, [theme]);

  const toggleTheme = () => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-[var(--paper)] text-[var(--ink)]">
      {/* Desktop Left Rail */}
      <aside className="hidden md:flex md:w-60 md:shrink-0 md:flex-col md:sticky md:top-0 md:h-screen border-r border-[var(--rule)] bg-[var(--surface)]">
        <div className="px-5 py-4 border-b border-[var(--rule)] flex items-center justify-between">
          <div>
            <div className="font-display font-bold text-lg tracking-tight leading-none">
              Placement 2027
            </div>
            <div className="text-xs text-[var(--ink-muted)] mt-1 tabular">
              Jan 1 – Aug 31, 2027
            </div>
          </div>
          <span
            className="inline-block w-2.5 h-2.5 rounded-full bg-[var(--station-yellow)] border border-[var(--ink)]"
            title="Station marker"
          />
        </div>

        <nav className="flex-1 py-3 px-3 space-y-0.5 overflow-y-auto" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 px-3 py-2 text-sm rounded-[var(--radius-sm)] transition-colors ${
                    isActive
                      ? 'bg-[var(--route-blue-bg)] text-[var(--route-blue)] font-semibold border-l-2 border-[var(--route-blue)]'
                      : 'text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-alt)]'
                  }`
                }
              >
                <Icon className="w-4 h-4 shrink-0" strokeWidth={1.8} />
                <span>{item.label}</span>
              </NavLink>
            );
          })}

          <div className="pt-3 mt-3 border-t border-[var(--rule)]">
            <a
              href="/dsa/"
              className="flex items-center justify-between px-3 py-2 text-sm rounded-[var(--radius-sm)] text-[var(--ink)] hover:bg-[var(--surface-alt)] border border-[var(--rule)]"
            >
              <span className="flex items-center gap-2.5 font-medium">
                <Code2 className="w-4 h-4 shrink-0 text-[var(--route-blue)]" strokeWidth={1.8} />
                <span>DSA Tracker</span>
              </span>
              <span className="text-xs text-[var(--ink-muted)] font-mono">/dsa/</span>
            </a>
          </div>
        </nav>

        <div className="p-3 border-t border-[var(--rule)] space-y-2">
          {onOpenQuickLog && (
            <button
              type="button"
              onClick={onOpenQuickLog}
              className="w-full flex items-center justify-between px-3 py-1.5 text-xs rounded-[var(--radius-sm)] border border-[var(--rule)] bg-[var(--paper)] text-[var(--ink-muted)] hover:text-[var(--ink)] hover:border-[var(--rule-strong)]"
            >
              <span>Quick log</span>
              <kbd className="font-mono text-[11px]">Ctrl+K</kbd>
            </button>
          )}
          <div className="flex items-center justify-between px-1">
            <span className="text-xs text-[var(--ink-muted)] flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[var(--on-time)]" />
              Local mode
            </span>
            <button
              type="button"
              onClick={toggleTheme}
              className="p-1.5 rounded-[var(--radius-sm)] border border-[var(--rule)] text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-alt)]"
              aria-label={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
              title={theme === 'light' ? 'Dark theme' : 'Light theme'}
            >
              {theme === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Header */}
      <header className="md:hidden sticky top-0 z-30 flex items-center justify-between px-4 py-3 bg-[var(--surface)] border-b border-[var(--rule)]">
        <div className="flex items-center gap-2">
          <span className="inline-block w-2.5 h-2.5 rounded-full bg-[var(--station-yellow)] border border-[var(--ink)]" />
          <span className="font-display font-bold text-base">Placement 2027</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            className="p-1.5 rounded-[var(--radius-sm)] border border-[var(--rule)] text-[var(--ink-muted)]"
            aria-label={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
          >
            {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="p-1.5 rounded-[var(--radius-sm)] border border-[var(--rule)] text-[var(--ink)]"
            aria-label="Toggle navigation menu"
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden bg-[var(--surface)] border-b border-[var(--rule)] px-3 py-2 space-y-0.5 z-20">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setMobileMenuOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 px-3 py-2 text-sm rounded-[var(--radius-sm)] ${
                    isActive
                      ? 'bg-[var(--route-blue-bg)] text-[var(--route-blue)] font-semibold'
                      : 'text-[var(--ink-muted)]'
                  }`
                }
              >
                <Icon className="w-4 h-4 shrink-0" strokeWidth={1.8} />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
          <a
            href="/dsa/"
            className="flex items-center justify-between px-3 py-2 text-sm rounded-[var(--radius-sm)] text-[var(--ink)] border-t border-[var(--rule)] mt-1 pt-2.5"
          >
            <span className="flex items-center gap-2.5 font-medium">
              <Code2 className="w-4 h-4 text-[var(--route-blue)]" strokeWidth={1.8} />
              <span>DSA Tracker</span>
            </span>
            <span className="text-xs text-[var(--ink-muted)] font-mono">/dsa/</span>
          </a>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 min-w-0 px-4 py-5 sm:px-8 sm:py-7 max-w-5xl w-full">
        {children}
      </main>
    </div>
  );
}
