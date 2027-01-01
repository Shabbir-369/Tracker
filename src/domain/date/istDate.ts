import type { CalendarOverrides, WorkLog } from '../models';

export const ROADMAP_START = '2027-01-01';
export const ROADMAP_END = '2027-08-31';

const istDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
});

/** Convert an epoch timestamp (ms) into canonical YYYY-MM-DD in Asia/Kolkata. */
export function toIstDateString(epochMs: number): string {
  return istDateFormatter.format(new Date(epochMs));
}

export function todayIst(nowMs = Date.now()): string {
  return toIstDateString(nowMs);
}

/** Check that YYYY-MM-DD represents a real Gregorian calendar date (rejects Feb 29 2027, Apr 31, month 13, etc.). */
export function isValidIstDateString(dateStr: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, mo - 1, d, 12, 0, 0));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === mo - 1 &&
    dt.getUTCDate() === d
  );
}

function parseIsoUtcNoon(dateStr: string): Date {
  if (!isValidIstDateString(dateStr)) {
    throw new Error(`Invalid IST calendar date: "${dateStr}"`);
  }
  const y = Number(dateStr.slice(0, 4));
  const mo = Number(dateStr.slice(5, 7)) - 1;
  const d = Number(dateStr.slice(8, 10));
  return new Date(Date.UTC(y, mo, d, 12, 0, 0));
}

export function addDaysIst(dateStr: string, deltaDays: number): string {
  const dt = parseIsoUtcNoon(dateStr);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

export function diffDaysIst(laterDateStr: string, earlierDateStr: string): number {
  const a = parseIsoUtcNoon(laterDateStr).getTime();
  const b = parseIsoUtcNoon(earlierDateStr).getTime();
  return Math.round((a - b) / 86_400_000);
}

export function compareIstDates(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/** 0 = Sunday, 1 = Monday, ..., 6 = Saturday */
export function getIstDayOfWeek(dateStr: string): number {
  return parseIsoUtcNoon(dateStr).getUTCDay();
}

export function isSundayIst(dateStr: string): boolean {
  return getIstDayOfWeek(dateStr) === 0;
}

export function isWeekendIst(dateStr: string): boolean {
  const dow = getIstDayOfWeek(dateStr);
  return dow === 0 || dow === 6;
}

export function getYearMonth(dateStr: string): string {
  return dateStr.slice(0, 7);
}

export type RoadmapPhase = 'before_roadmap' | 'in_roadmap' | 'post_roadmap';

export function classifyRoadmapPhase(dateStr: string): RoadmapPhase {
  if (dateStr < ROADMAP_START) return 'before_roadmap';
  if (dateStr > ROADMAP_END) return 'post_roadmap';
  return 'in_roadmap';
}

export interface WeekWindow {
  weekNumber: number;
  startDate: string;
  endDate: string;
  isCanonicalWeeklyTablePeriod: boolean;
}

/**
 * Resolve exact week window matching Plan, 2027.docx:
 * - Week 1 spans Fri Jan 1 .. Sun Jan 10 (10 days)
 * - Weeks 2..17 span Mon..Sun from Jan 11 through May 2
 * - May 3 .. Aug 31 use Mon..Sun week indices (18..35) labelled as post-Week-17
 */
export function getWeekBounds(weekNumber: number): WeekWindow {
  if (weekNumber === 1) {
    return {
      weekNumber: 1,
      startDate: '2027-01-01',
      endDate: '2027-01-10',
      isCanonicalWeeklyTablePeriod: true
    };
  }
  const startDate = addDaysIst('2027-01-11', (weekNumber - 2) * 7);
  const endDate = addDaysIst(startDate, 6);
  return {
    weekNumber,
    startDate,
    endDate: endDate > ROADMAP_END && weekNumber <= 35 ? ROADMAP_END : endDate,
    isCanonicalWeeklyTablePeriod: weekNumber >= 1 && weekNumber <= 17
  };
}

export function getCanonicalWeekForDate(dateStr: string): WeekWindow | null {
  if (dateStr < ROADMAP_START || dateStr > ROADMAP_END) return null;
  if (dateStr <= '2027-01-10') {
    return getWeekBounds(1);
  }
  const daysSinceWk2 = diffDaysIst(dateStr, '2027-01-11');
  const weekNumber = Math.floor(daysSinceWk2 / 7) + 2;
  return getWeekBounds(weekNumber);
}

export function getMonthBounds(yearMonth: string): { startDate: string; endDate: string } {
  const m = /^(\d{4})-(\d{2})$/.exec(yearMonth);
  if (!m) throw new Error(`Invalid yearMonth "${yearMonth}"`);
  const year = Number(m[1]);
  const month = Number(m[2]); // 1..12
  const lastDay = new Date(Date.UTC(year, month, 0, 12, 0, 0)).getUTCDate();
  return {
    startDate: `${yearMonth}-01`,
    endDate: `${yearMonth}-${String(lastDay).padStart(2, '0')}`
  };
}

export function getDaysInRangeIst(startDate: string, endDate: string): string[] {
  const result: string[] = [];
  let cursor = startDate;
  while (cursor <= endDate) {
    result.push(cursor);
    cursor = addDaysIst(cursor, 1);
  }
  return result;
}

export type CalendarDayMode =
  | 'blocked'
  | 'moonstone_fest'
  | 'mst1'
  | 'mst2'
  | 'may_end_sem'
  | 'normal';

/**
 * Determine active college calendar mode for a 2027 IST date.
 * Preserves the exact DOCX separation between MST-1/MST-2 (daily 1 DSA)
 * and May End-sems (5 DSA/week, 0 new Dev, user-configurable May range).
 */
export function getDayCalendarMode(
  dateStr: string,
  calendarOverrides: CalendarOverrides,
  blockedDates: Record<string, { reason: string; blockedAtMs: number }> = {}
): CalendarDayMode {
  if (blockedDates[dateStr]) return 'blocked';
  if (dateStr >= '2027-02-04' && dateStr <= '2027-02-06') return 'moonstone_fest';
  if (dateStr >= '2027-03-01' && dateStr <= '2027-03-07') return 'mst1';
  if (dateStr >= '2027-04-11' && dateStr <= '2027-04-18') return 'mst2';

  const mayStart = calendarOverrides.mayEndSemStart ?? '2027-05-01';
  const mayEnd = calendarOverrides.mayEndSemEnd ?? '2027-05-31';
  if (dateStr >= mayStart && dateStr <= mayEnd) return 'may_end_sem';

  return 'normal';
}

/**
 * Count consecutive days immediately before `referenceDate` (going backward down to
 * ROADMAP_START) that have zero active WorkLogs. Does not count referenceDate itself
 * as missed yet.
 */
export function countConsecutiveMissedDays(
  referenceDate: string,
  activeLogs: readonly WorkLog[]
): number {
  if (referenceDate <= ROADMAP_START) return 0;

  const activeDateSet = new Set(activeLogs.filter((l) => l.status === 'active').map((l) => l.date));
  let missed = 0;
  let cursor = addDaysIst(referenceDate, -1);

  while (cursor >= ROADMAP_START) {
    if (activeDateSet.has(cursor)) {
      break;
    }
    missed += 1;
    cursor = addDaysIst(cursor, -1);
  }
  return missed;
}
