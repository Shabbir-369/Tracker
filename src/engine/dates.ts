const IST_OFFSET_MS = 330 * 60 * 1000; // Asia/Kolkata is UTC+5:30 year-round (no DST)
const MS_PER_DAY = 86_400_000;

/**
 * Converts an epoch timestamp (ms) to YYYY-MM-DD in Asia/Kolkata.
 */
export function toISTDateKey(ms: number): string {
  const d = new Date(ms + IST_OFFSET_MS);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Returns the current date string (YYYY-MM-DD) in Asia/Kolkata.
 */
export function todayIST(nowMs: number = Date.now()): string {
  return toISTDateKey(nowMs);
}

/**
 * Parses a YYYY-MM-DD date string into UTC midnight ms representing that IST calendar day.
 */
export function parseISTDateToUtcMs(dateKey: string): number {
  const parts = dateKey.split('-').map(Number);
  const y = parts[0] ?? 2027;
  const m = parts[1] ?? 1;
  const d = parts[2] ?? 1;
  return Date.UTC(y, m - 1, d);
}

/**
 * Adds `days` calendar days to a YYYY-MM-DD date string.
 */
export function addDaysIST(dateKey: string, days: number): string {
  const ms = parseISTDateToUtcMs(dateKey) + days * MS_PER_DAY;
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Returns day-of-week for a YYYY-MM-DD date: 0 = Sunday, 1 = Monday, ..., 6 = Saturday.
 */
export function dayOfWeekIST(dateKey: string): number {
  return new Date(parseISTDateToUtcMs(dateKey)).getUTCDay();
}

export function isSundayIST(dateKey: string): boolean {
  return dayOfWeekIST(dateKey) === 0;
}

export function isWeekendIST(dateKey: string): boolean {
  const dow = dayOfWeekIST(dateKey);
  return dow === 0 || dow === 6;
}

/**
 * Signed difference in calendar days: b - a.
 */
export function daysBetweenIST(a: string, b: string): number {
  return Math.round((parseISTDateToUtcMs(b) - parseISTDateToUtcMs(a)) / MS_PER_DAY);
}

/**
 * Returns 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun'.
 */
export function weekdayKeyIST(
  dateKey: string
): 'sun' | 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' {
  const keys = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;
  return keys[dayOfWeekIST(dateKey)] ?? 'mon';
}

export function daysInMonthIST(year: number, month1Based: number): number {
  return new Date(Date.UTC(year, month1Based, 0)).getUTCDate();
}

export function formatISTDisplay(dateKey: string): string {
  const ms = parseISTDateToUtcMs(dateKey);
  return new Date(ms).toLocaleDateString('en-IN', {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}
