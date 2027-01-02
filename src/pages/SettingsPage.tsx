import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Download, Lock, LogOut, RotateCcw, Unlock, Upload } from 'lucide-react';
import { useStore, type EditableJsonSection } from '../data/store';
import { formatDayMonth } from '../domain/calculations';
import { formatEventSummary, formatRestoreDescription } from '../domain/history';
import { DEFAULT_ESTIMATES, type Estimates, type EventRecord } from '../domain/types';

type SettingsTab = 'general' | 'history' | 'json';

const ESTIMATE_FIELDS: { key: keyof Estimates; label: string }[] = [
  { key: 'newProblem', label: 'New problem' },
  { key: 'resolve', label: 'Re-solve' },
  { key: 'devVideo', label: 'Development video' },
  { key: 'coreCs', label: 'Core CS item' },
  { key: 'aptitudeLearn', label: 'Aptitude learning' },
  { key: 'aptitudeQuestions40', label: '40 aptitude questions' },
  { key: 'sql', label: 'SQL problem' },
  { key: 'recording', label: 'Recording' },
  { key: 'applications', label: 'Applications' },
  { key: 'mock', label: 'Mock interview' },
  { key: 'starStory', label: 'STAR story' },
  { key: 'design', label: 'System design' }
];

const JSON_SECTIONS: { key: EditableJsonSection; label: string }[] = [
  { key: 'profile', label: 'profile' },
  { key: 'edits', label: 'edits' },
  { key: 'custom', label: 'custom' },
  { key: 'tasks', label: 'tasks' },
  { key: 'progress', label: 'progress' },
  { key: 'days', label: 'days' },
  { key: 'applications', label: 'applications' },
  { key: 'timer', label: 'timer' },
  { key: 'events', label: 'events (History)' }
];

function formatCompactValue(v: unknown): string {
  if (v === null || v === undefined) return 'none';
  if (typeof v === 'string') return v.length > 60 ? `"${v.slice(0, 57)}..."` : `"${v}"`;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  const s = JSON.stringify(v).replace(/":/g, '": ').replace(/,/g, ', ');
  return s.length > 90 ? `${s.slice(0, 87)}...` : s;
}

function formatEventTime(ms: number): string {
  if (!ms) return '';
  const d = new Date(ms);
  const datePart = new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    timeZone: 'Asia/Kolkata'
  }).format(d);
  const timePart = new Intl.DateTimeFormat('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata'
  }).format(d);
  return `${datePart}, ${timePart}`;
}

export const SettingsPage: React.FC = () => {
  const {
    user,
    data,
    updateProfile,
    signOut,
    recordBackupAt,
    restoreBackupJson,
    loadEventsPage,
    restoreToEvent,
    unlockHistoryFor10Min,
    saveRawJson
  } = useStore();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab') as SettingsTab | null;
  const tab: SettingsTab = rawTab === 'history' || rawTab === 'json' ? rawTab : 'general';

  const setTab = (next: SettingsTab) => {
    const params = new URLSearchParams(searchParams);
    params.set('tab', next);
    setSearchParams(params, { replace: true });
  };

  // --- General form state ---
  const [name, setName] = useState(data.profile.name);
  const [passingYear, setPassingYear] = useState(data.profile.passingYear);
  const [theme, setTheme] = useState(data.profile.theme);
  const [weekdayMinutes, setWeekdayMinutes] = useState(data.profile.weekdayMinutes);
  const [weekendMinutes, setWeekendMinutes] = useState(data.profile.weekendMinutes);
  const [juneAugWeekdayMinutes, setJuneAugWeekdayMinutes] = useState(data.profile.juneAugWeekdayMinutes);
  const [juneAugWeekendMinutes, setJuneAugWeekendMinutes] = useState(data.profile.juneAugWeekendMinutes);
  const [estimates, setEstimates] = useState<Estimates>({ ...DEFAULT_ESTIMATES, ...data.profile.estimates });
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [backupMsg, setBackupMsg] = useState<{ text: string; isError: boolean } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setName(data.profile.name);
    setPassingYear(data.profile.passingYear);
    setTheme(data.profile.theme);
    setWeekdayMinutes(data.profile.weekdayMinutes);
    setWeekendMinutes(data.profile.weekendMinutes);
    setJuneAugWeekdayMinutes(data.profile.juneAugWeekdayMinutes);
    setJuneAugWeekendMinutes(data.profile.juneAugWeekendMinutes);
    setEstimates({ ...DEFAULT_ESTIMATES, ...data.profile.estimates });
  }, [data.profile]);

  const handleSaveGeneral = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateProfile({
      name: name.trim(),
      passingYear: Math.min(2035, Math.max(2020, Math.round(Number(passingYear) || 2028))),
      theme,
      weekdayMinutes: Math.max(0, Math.min(1440, Math.round(Number(weekdayMinutes) || 0))),
      weekendMinutes: Math.max(0, Math.min(1440, Math.round(Number(weekendMinutes) || 0))),
      juneAugWeekdayMinutes: Math.max(0, Math.min(1440, Math.round(Number(juneAugWeekdayMinutes) || 0))),
      juneAugWeekendMinutes: Math.max(0, Math.min(1440, Math.round(Number(juneAugWeekendMinutes) || 0))),
      estimates
    });
    setSavedNotice('Settings saved');
    window.setTimeout(() => setSavedNotice(null), 2000);
  };

  const handleExportBackup = async () => {
    const payload = {
      version: 2,
      exportedAt: new Date().toISOString(),
      data: {
        profile: data.profile,
        edits: data.edits,
        custom: data.custom,
        tasks: data.tasks,
        progress: data.progress,
        days: data.days,
        applications: data.applications,
        timer: data.timer
      }
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tracker-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    await recordBackupAt();
    setBackupMsg({ text: 'Backup exported.', isError: false });
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      await restoreBackupJson(text);
      setBackupMsg({ text: 'Backup restored.', isError: false });
    } catch (err) {
      setBackupMsg({ text: err instanceof Error ? err.message : 'Restore failed.', isError: true });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const lastBackupLabel = useMemo(() => {
    const ts = data.meta.lastBackupAt;
    if (!ts) return 'Never';
    const d = new Date(ts);
    const iso = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(d);
    const timePart = formatEventTime(ts).split(', ')[1] ?? '';
    return timePart ? `${formatDayMonth(iso)}, ${timePart}` : formatDayMonth(iso);
  }, [data.meta.lastBackupAt]);

  // --- History tab state (lazy 30 at a time, never cached in localStorage) ---
  const [events, setEvents] = useState<EventRecord[]>([]);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [eventsHasMore, setEventsHasMore] = useState(false);
  const [historyMsg, setHistoryMsg] = useState<string | null>(null);
  const [expandedEventIds, setExpandedEventIds] = useState<Set<string>>(new Set());
  const [confirmRestoreEvent, setConfirmRestoreEvent] = useState<EventRecord | null>(null);

  const loadFirstEvents = useCallback(async () => {
    setEventsLoading(true);
    try {
      const page = await loadEventsPage(30);
      setEvents(page);
      setEventsHasMore(page.length === 30);
    } finally {
      setEventsLoading(false);
    }
  }, [loadEventsPage]);

  useEffect(() => {
    if (tab === 'history') {
      void loadFirstEvents();
    }
  }, [tab, loadFirstEvents]);

  const handleLoadMoreEvents = async () => {
    const last = events[events.length - 1];
    if (!last) return;
    setEventsLoading(true);
    try {
      const page = await loadEventsPage(30, last.time);
      setEvents((prev) => [...prev, ...page]);
      setEventsHasMore(page.length === 30);
    } finally {
      setEventsLoading(false);
    }
  };

  const toggleEventDetails = (id: string) => {
    setExpandedEventIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleConfirmRestore = async () => {
    if (!confirmRestoreEvent) return;
    const ev = confirmRestoreEvent;
    setConfirmRestoreEvent(null);
    try {
      const label = formatEventSummary(ev);
      await restoreToEvent(ev);
      setHistoryMsg(`Restored ${label}. A new history entry was added.`);
      await loadFirstEvents();
    } catch (err) {
      setHistoryMsg(err instanceof Error ? err.message : 'Could not restore this change.');
    }
  };

  // --- JSON editor tab state ---
  const initialSectionParam = searchParams.get('section') as EditableJsonSection | null;
  const [section, setSection] = useState<EditableJsonSection>(
    initialSectionParam && JSON_SECTIONS.some((s) => s.key === initialSectionParam) ? initialSectionParam : 'profile'
  );
  const [jsonText, setJsonText] = useState('');
  const [jsonStatus, setJsonStatus] = useState<{ text: string; isError: boolean } | null>(null);
  const [unlockText, setUnlockText] = useState('');
  const [nowMs, setNowMs] = useState(Date.now());

  const unlockedUntil = (data.meta.historyUnlockAt ?? 0) + 600_000;
  const isHistoryUnlocked = unlockedUntil > nowMs;
  const unlockMinsLeft = Math.max(0, Math.ceil((unlockedUntil - nowMs) / 60_000));

  useEffect(() => {
    if (!isHistoryUnlocked) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 15_000);
    return () => window.clearInterval(id);
  }, [isHistoryUnlocked]);

  useEffect(() => {
    setJsonStatus(null);
  }, [tab, section]);

  useEffect(() => {
    if (tab !== 'json') return;
    if (section === 'events') {
      if (isHistoryUnlocked) {
        void loadEventsPage(100).then((list) => {
          const map: Record<string, EventRecord> = {};
          list.forEach((ev) => {
            map[ev.id] = ev;
          });
          setJsonText(JSON.stringify(map, null, 2));
        });
      } else {
        setJsonText('');
      }
      return;
    }
    setJsonText(JSON.stringify(data[section], null, 2));
  }, [tab, section, isHistoryUnlocked, data, loadEventsPage]);

  const handleUnlock = async () => {
    if (unlockText !== 'UNLOCK') return;
    await unlockHistoryFor10Min();
    setNowMs(Date.now());
    setUnlockText('');
    setJsonStatus({ text: 'History unlocked for 10 minutes.', isError: false });
  };

  const handleSaveJson = async () => {
    try {
      await saveRawJson(section, jsonText, isHistoryUnlocked);
      setJsonStatus({ text: `Saved ${section}.`, isError: false });
    } catch (err) {
      setJsonStatus({ text: err instanceof Error ? err.message : 'Invalid JSON.', isError: true });
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="t-24 font-semibold" style={{ color: 'var(--text)' }}>
          Settings
        </h1>
      </div>

      {/* 3 clean tabs fitting 1 row on 390px */}
      <div className="grid grid-cols-3 gap-1.5" role="tablist" aria-label="Settings sections">
        {([
          { id: 'general', label: 'General' },
          { id: 'history', label: 'History' },
          { id: 'json', label: 'JSON editor' }
        ] as const).map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(t.id)}
              className="tap-target px-2 rounded-[10px] t-13 font-medium cursor-pointer text-center"
              style={{
                background: active ? 'var(--accent-soft)' : 'var(--surface)',
                color: active ? 'var(--accent)' : 'var(--text-secondary)',
                border: `1px solid ${active ? 'var(--accent)' : 'var(--border)'}`
              }}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* 1. General */}
      {tab === 'general' && (
        <div className="flex flex-col gap-4">
          <form onSubmit={handleSaveGeneral} className="flex flex-col gap-4">
            <section className="surface-card p-4 flex flex-col gap-3">
              <h2 className="t-15 font-semibold" style={{ color: 'var(--text)' }}>
                Profile
              </h2>
              <div className="flex flex-col gap-1">
                <label htmlFor="set-name" className="t-13 font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Name
                </label>
                <input
                  id="set-name"
                  type="text"
                  value={name}
                  placeholder={user?.displayName || 'Your name'}
                  onChange={(e) => setName(e.target.value)}
                  className="tap-target px-3 rounded-[10px]"
                  style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label htmlFor="set-year" className="t-13 font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Passing year
                  </label>
                  <input
                    id="set-year"
                    type="number"
                    min={2020}
                    max={2035}
                    value={passingYear}
                    onChange={(e) => setPassingYear(Number(e.target.value))}
                    className="tap-target px-3 rounded-[10px]"
                    style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="set-theme" className="t-13 font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Theme
                  </label>
                  <select
                    id="set-theme"
                    value={theme}
                    onChange={(e) => setTheme(e.target.value === 'dark' ? 'dark' : 'light')}
                    className="tap-target px-3 rounded-[10px]"
                    style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
                  >
                    <option value="light">Light</option>
                    <option value="dark">Dark</option>
                  </select>
                </div>
              </div>
            </section>

            <section className="surface-card p-4 flex flex-col gap-3">
              <h2 className="t-15 font-semibold" style={{ color: 'var(--text)' }}>
                Daily available time (minutes)
              </h2>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label htmlFor="set-wk" className="t-13 font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Weekday
                  </label>
                  <input
                    id="set-wk"
                    type="number"
                    min={0}
                    max={1440}
                    value={weekdayMinutes}
                    onChange={(e) => setWeekdayMinutes(Number(e.target.value))}
                    className="tap-target px-3 rounded-[10px]"
                    style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="set-wknd" className="t-13 font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Weekend
                  </label>
                  <input
                    id="set-wknd"
                    type="number"
                    min={0}
                    max={1440}
                    value={weekendMinutes}
                    onChange={(e) => setWeekendMinutes(Number(e.target.value))}
                    className="tap-target px-3 rounded-[10px]"
                    style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="set-jawk" className="t-13 font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Jun–Aug weekday
                  </label>
                  <input
                    id="set-jawk"
                    type="number"
                    min={0}
                    max={1440}
                    value={juneAugWeekdayMinutes}
                    onChange={(e) => setJuneAugWeekdayMinutes(Number(e.target.value))}
                    className="tap-target px-3 rounded-[10px]"
                    style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="set-jawknd" className="t-13 font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Jun–Aug weekend
                  </label>
                  <input
                    id="set-jawknd"
                    type="number"
                    min={0}
                    max={1440}
                    value={juneAugWeekendMinutes}
                    onChange={(e) => setJuneAugWeekendMinutes(Number(e.target.value))}
                    className="tap-target px-3 rounded-[10px]"
                    style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
                  />
                </div>
              </div>
            </section>

            <section className="surface-card p-4 flex flex-col gap-3">
              <h2 className="t-15 font-semibold" style={{ color: 'var(--text)' }}>
                Time estimates (minutes)
              </h2>
              <div className="grid grid-cols-2 gap-3">
                {ESTIMATE_FIELDS.map(({ key, label }) => (
                  <div key={key} className="flex flex-col gap-1">
                    <label htmlFor={`est-${key}`} className="t-13 font-medium" style={{ color: 'var(--text-secondary)' }}>
                      {label}
                    </label>
                    <input
                      id={`est-${key}`}
                      type="number"
                      min={1}
                      max={480}
                      value={estimates[key]}
                      onChange={(e) =>
                        setEstimates({ ...estimates, [key]: Math.max(1, Math.min(480, Number(e.target.value) || 1)) })
                      }
                      className="tap-target px-3 rounded-[10px]"
                      style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
                    />
                  </div>
                ))}
              </div>
            </section>

            <div className="flex items-center justify-end gap-3">
              {savedNotice && (
                <span className="t-13 font-medium" style={{ color: 'var(--ok)' }}>
                  {savedNotice}
                </span>
              )}
              <button
                type="submit"
                className="tap-target px-4 rounded-[10px] font-medium cursor-pointer"
                style={{ background: 'var(--accent)', color: 'var(--accent-text)', border: 'none' }}
              >
                Save settings
              </button>
            </div>
          </form>

          {/* Backup & restore */}
          <section className="surface-card p-4 flex flex-col gap-3">
            <div>
              <h2 className="t-15 font-semibold" style={{ color: 'var(--text)' }}>
                Backup and restore
              </h2>
              <p className="t-13" style={{ color: 'var(--text-secondary)' }}>
                Last backup: {lastBackupLabel}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handleExportBackup()}
                className="tap-target px-4 rounded-[10px] inline-flex items-center gap-2 t-13 font-medium cursor-pointer"
                style={{ background: 'var(--surface-muted)', color: 'var(--text)', border: '1px solid var(--border)' }}
              >
                <Download size={16} /> Export backup
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="tap-target px-4 rounded-[10px] inline-flex items-center gap-2 t-13 font-medium cursor-pointer"
                style={{ background: 'var(--surface-muted)', color: 'var(--text)', border: '1px solid var(--border)' }}
              >
                <Upload size={16} /> Restore backup
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={(e) => void handleRestoreFile(e)}
                className="hidden"
                aria-label="Restore backup file"
              />
            </div>
            {backupMsg && (
              <p
                className="t-13"
                style={{ color: backupMsg.isError ? 'var(--danger)' : 'var(--ok)' }}
              >
                {backupMsg.text}
              </p>
            )}
          </section>

          {/* Sign out */}
          <section className="surface-card p-4 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="t-15 font-medium truncate" style={{ color: 'var(--text)' }}>
                {data.profile.name || user?.displayName || 'Account'}
              </p>
              <p className="t-13 truncate" style={{ color: 'var(--text-secondary)' }}>
                {user?.email || 'Preview mode'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void signOut()}
              className="tap-target px-4 rounded-[10px] inline-flex items-center gap-1.5 t-13 font-medium cursor-pointer shrink-0"
              style={{ background: 'var(--surface-muted)', color: 'var(--text)', border: '1px solid var(--border)' }}
            >
              <LogOut size={15} /> Sign out
            </button>
          </section>
        </div>
      )}

      {/* 2. History */}
      {tab === 'history' && (
        <section className="flex flex-col gap-3" aria-label="Change history">
          <p className="t-13" style={{ color: 'var(--text-secondary)' }}>
            Loaded 30 changes at a time. Restoring creates a new entry so you can always go forward again.
          </p>
          {historyMsg && (
            <p className="t-13 px-3 py-2 rounded-[10px]" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
              {historyMsg}
            </p>
          )}
          {eventsLoading && events.length === 0 ? (
            <div className="surface-card p-6 text-center t-15" style={{ color: 'var(--text-secondary)' }}>
              Loading history...
            </div>
          ) : events.length === 0 ? (
            <div className="surface-card p-6 text-center t-15" style={{ color: 'var(--text-secondary)' }}>
              No changes recorded yet.
            </div>
          ) : (
            <div className="surface-card divide-y" style={{ borderColor: 'var(--border)' }}>
              {events.map((ev) => {
                const detailsOpen = expandedEventIds.has(ev.id);
                return (
                  <div key={ev.id} className="p-3 flex flex-col gap-2" style={{ borderColor: 'var(--border)' }}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="t-15 font-medium break-words" style={{ color: 'var(--text)' }}>
                          {formatEventSummary(ev)}
                        </p>
                        <p className="t-13" style={{ color: 'var(--text-secondary)' }}>
                          {formatEventTime(ev.time)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setConfirmRestoreEvent(ev)}
                        className="tap-target px-3 rounded-[10px] inline-flex items-center gap-1 t-13 font-medium cursor-pointer shrink-0"
                        style={{ background: 'var(--surface-muted)', color: 'var(--text)', border: '1px solid var(--border)' }}
                      >
                        <RotateCcw size={14} /> Restore
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleEventDetails(ev.id)}
                      className="self-start t-13 font-medium cursor-pointer px-0 py-0.5"
                      style={{ background: 'transparent', color: 'var(--accent)', border: 'none' }}
                    >
                      {detailsOpen ? 'Hide details' : 'Details'}
                    </button>
                    {detailsOpen && (
                      <div className="t-13 px-2.5 py-2 rounded-[8px] break-words font-mono flex flex-col gap-1" style={{ background: 'var(--bg)', color: 'var(--text-secondary)' }}>
                        <span>Path: {ev.path} ({ev.source})</span>
                        <span>
                          <span>{formatCompactValue(ev.oldValue)}</span>
                          <span className="mx-1.5">→</span>
                          <span style={{ color: 'var(--text)' }}>{formatCompactValue(ev.newValue)}</span>
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          {eventsHasMore && (
            <button
              type="button"
              disabled={eventsLoading}
              onClick={() => void handleLoadMoreEvents()}
              className="tap-target px-4 rounded-[10px] t-13 font-medium self-center cursor-pointer"
              style={{ background: 'var(--surface)', color: 'var(--text)', border: '1px solid var(--border)' }}
            >
              {eventsLoading ? 'Loading...' : 'Load more'}
            </button>
          )}
        </section>
      )}

      {/* 3. JSON editor */}
      {tab === 'json' && (
        <section className="flex flex-col gap-3" aria-label="JSON editor">
          <div className="flex flex-col gap-1">
            <label htmlFor="json-section" className="t-13 font-medium" style={{ color: 'var(--text-secondary)' }}>
              Section
            </label>
            <select
              id="json-section"
              value={section}
              onChange={(e) => setSection(e.target.value as EditableJsonSection)}
              className="tap-target px-3 rounded-[10px]"
              style={{ background: 'var(--surface)', color: 'var(--text)', border: '1px solid var(--border)' }}
            >
              {JSON_SECTIONS.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>

          {section === 'events' && !isHistoryUnlocked ? (
            <div className="surface-card p-4 flex flex-col gap-3">
              <div className="flex items-center gap-2" style={{ color: 'var(--warn)' }}>
                <Lock size={18} />
                <h2 className="t-15 font-semibold">History is locked</h2>
              </div>
              <p className="t-13" style={{ color: 'var(--text-secondary)' }}>
                Change history is append-only under database rules. Type UNLOCK below to open editing for 10 minutes.
              </p>
              <div className="flex flex-col gap-1">
                <label htmlFor="unlock-input" className="t-13 font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Confirmation
                </label>
                <input
                  id="unlock-input"
                  type="text"
                  value={unlockText}
                  onChange={(e) => setUnlockText(e.target.value)}
                  placeholder="Type UNLOCK"
                  className="tap-target px-3 rounded-[10px]"
                  style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
                />
              </div>
              <button
                type="button"
                disabled={unlockText !== 'UNLOCK'}
                onClick={() => void handleUnlock()}
                className="tap-target px-4 rounded-[10px] inline-flex items-center justify-center gap-1.5 font-medium cursor-pointer disabled:opacity-50"
                style={{ background: 'var(--danger)', color: '#FFFFFF', border: 'none' }}
              >
                <Unlock size={16} /> Unlock history for 10 minutes
              </button>
            </div>
          ) : (
            <div className="surface-card p-3 flex flex-col gap-3">
              {section === 'events' && isHistoryUnlocked && (
                <p className="t-13 font-medium" style={{ color: 'var(--warn)' }}>
                  History unlocked ({unlockMinsLeft} min remaining).
                </p>
              )}
              <textarea
                aria-label={`${section} JSON`}
                rows={14}
                spellCheck={false}
                value={jsonText}
                onChange={(e) => setJsonText(e.target.value)}
                className="w-full p-3 rounded-[10px] font-mono t-13 resize-y"
                style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)' }}
              />
              {jsonStatus && (
                <p className="t-13" style={{ color: jsonStatus.isError ? 'var(--danger)' : 'var(--ok)' }}>
                  {jsonStatus.text}
                </p>
              )}
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => void handleSaveJson()}
                  className="tap-target px-4 rounded-[10px] font-medium cursor-pointer"
                  style={{ background: 'var(--accent)', color: 'var(--accent-text)', border: 'none' }}
                >
                  Save JSON
                </button>
              </div>
            </div>
          )}
        </section>
      )}
      {/* Restore confirmation modal */}
      {confirmRestoreEvent && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(15,20,30,0.45)' }}
          role="dialog"
          aria-modal="true"
          aria-label="Confirm restore"
          onClick={() => setConfirmRestoreEvent(null)}
        >
          <div
            className="surface-card w-full max-w-sm p-4 flex flex-col gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="t-18 font-semibold" style={{ color: 'var(--text)' }}>
              Confirm restore
            </h2>
            <p className="t-15" style={{ color: 'var(--text)' }}>
              {formatRestoreDescription(confirmRestoreEvent)}
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmRestoreEvent(null)}
                className="tap-target px-4 rounded-[10px] cursor-pointer"
                style={{ background: 'var(--surface-muted)', color: 'var(--text)', border: 'none' }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmRestore()}
                className="tap-target px-4 rounded-[10px] font-medium cursor-pointer"
                style={{ background: 'var(--accent)', color: 'var(--accent-text)', border: 'none' }}
              >
                Confirm restore
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};