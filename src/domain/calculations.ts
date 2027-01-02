import { PLAN } from '../plan';
import type { PlanDsaProblem, PlanRecordingTopic } from '../plan';
import type {
  ApplicationRecord,
  DaySummary,
  PlanItemEdit,
  Profile,
  ProgressRecord,
  ProgressStatus,
  TaskArea,
  TaskRecord
} from './types';

/** Single source of truth for whether an application follow-up is due. */
export function isFollowUpDue(app: ApplicationRecord, today: string): boolean {
  if (app.stage !== 'Applied') return false;
  if (app.followedUpDate) return false;
  if (!app.followUpDate) return false;
  return app.followUpDate <= today;
}

export const ROADMAP_START = '2027-01-01';
export const ROADMAP_END = '2027-08-31';

const MINOR_TITLE_WORDS = new Set([
  'a', 'an', 'and', 'as', 'at', 'by', 'for', 'from', 'in', 'into', 'of', 'on', 'or', 'the', 'to', 'with'
]);

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Format YYYY-MM-DD as "6 Jan" everywhere in the app. */
export function formatDayMonth(iso: string | undefined): string {
  if (!iso) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  const day = Number(m[3]);
  const monthIdx = Number(m[2]) - 1;
  return `${day} ${SHORT_MONTHS[monthIdx] ?? m[2]}`;
}

/** Single shared formatter for DSA problem titles across all screens. */
export function formatProblemTitle(problem: Pick<PlanDsaProblem, 'number' | 'title'>): string {
  const words = problem.title.trim().split(/\s+/).filter(Boolean);
  const formatted = words
    .map((word, idx) => {
      const prev = idx > 0 ? words[idx - 1]! : '';
      const afterPunct = /[:\-–]$/.test(prev);
      if (idx > 0 && !afterPunct && MINOR_TITLE_WORDS.has(word.toLowerCase())) {
        return word.toLowerCase();
      }
      return word;
    })
    .join(' ');
  return `LC ${problem.number}: ${formatted}`;
}

const istFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
});

/** Current YYYY-MM-DD in Asia/Kolkata. */
export function todayIst(nowMs = Date.now()): string {
  return istFormatter.format(new Date(nowMs));
}

function parseDateUtcNoon(date: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) throw new Error(`Invalid date "${date}"`);
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0));
}

export function addDays(date: string, delta: number): string {
  const d = parseDateUtcNoon(date);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

export function diffDays(later: string, earlier: string): number {
  return Math.round((parseDateUtcNoon(later).getTime() - parseDateUtcNoon(earlier).getTime()) / 86_400_000);
}

/** 0 = Sunday, 1 = Monday, ..., 6 = Saturday */
export function getDayOfWeek(date: string): number {
  return parseDateUtcNoon(date).getUTCDay();
}

export function isWeekend(date: string): boolean {
  const dow = getDayOfWeek(date);
  return dow === 0 || dow === 6;
}

export function isSunday(date: string): boolean {
  return getDayOfWeek(date) === 0;
}

export function listDatesInRange(start: string, end: string): string[] {
  const out: string[] = [];
  let cur = start;
  while (cur <= end) {
    out.push(cur);
    cur = addDays(cur, 1);
  }
  return out;
}

export function clampToRoadmap(date: string): string {
  if (date < ROADMAP_START) return ROADMAP_START;
  if (date > ROADMAP_END) return ROADMAP_END;
  return date;
}

export interface WeekInfo {
  weekNumber: number;
  start: string;
  end: string;
  inPlanTable: boolean;
}

/**
 * Weeks 1..17 match Plan, 2027.docx exactly (Week 1 = Jan 1..10, Week 17 ends May 2).
 * After May 2, weeks run Monday to Sunday.
 */
export function getWeekInfo(date: string): WeekInfo {
  if (date <= '2027-01-10') {
    return { weekNumber: 1, start: '2027-01-01', end: '2027-01-10', inPlanTable: true };
  }
  const daysSinceJan11 = diffDays(date, '2027-01-11');
  if (daysSinceJan11 < 0) {
    return { weekNumber: 1, start: '2027-01-01', end: '2027-01-10', inPlanTable: true };
  }
  const weekNumber = Math.floor(daysSinceJan11 / 7) + 2;
  const start = addDays('2027-01-11', (weekNumber - 2) * 7);
  const rawEnd = addDays(start, 6);
  const end = rawEnd > ROADMAP_END && start <= ROADMAP_END ? ROADMAP_END : rawEnd;
  return {
    weekNumber,
    start,
    end,
    inPlanTable: weekNumber >= 1 && weekNumber <= 17
  };
}

export type DayMode = 'normal' | 'fest' | 'mst' | 'may';

export function getDayMode(date: string): DayMode {
  if (date >= '2027-02-04' && date <= '2027-02-06') return 'fest';
  if (date >= '2027-03-01' && date <= '2027-03-07') return 'mst';
  if (date >= '2027-04-11' && date <= '2027-04-18') return 'mst';
  if (date >= '2027-05-01' && date <= '2027-05-31') return 'may';
  return 'normal';
}

export function getAvailableMinutes(date: string, profile: Profile): number {
  const isJuneToAug = date >= '2027-06-01' && date <= '2027-08-31';
  const wknd = isWeekend(date);
  const base = isJuneToAug
    ? wknd
      ? profile.juneAugWeekendMinutes
      : profile.juneAugWeekdayMinutes
    : wknd
      ? profile.weekendMinutes
      : profile.weekdayMinutes;
  return getDayMode(date) === 'fest' ? Math.round(base / 2) : base;
}

/** Single definition: solved means Solved or Solved with help, at least once. */
export function isSolvedStatus(status: ProgressStatus | undefined): boolean {
  return status === 'solved' || status === 'solved_help';
}

/** Single definition: re-solve is success on a later day; never counts as new. */
export function isResolvedLater(record: ProgressRecord | undefined, checkDate?: string): boolean {
  if (!record?.firstSolvedDate) return false;
  if (checkDate) {
    return (record.reSolveDates ?? []).some((d) => d === checkDate && d > record.firstSolvedDate!);
  }
  return (record.reSolveDates ?? []).some((d) => d > record.firstSolvedDate!);
}

export function countSolvedNewProblems(
  progress: Record<string, ProgressRecord>,
  beforeDateExclusive?: string
): number {
  let count = 0;
  for (const p of PLAN.dsa.newProblems) {
    const rec = progress[p.id];
    if (!rec || !isSolvedStatus(rec.status)) continue;
    if (beforeDateExclusive && rec.firstSolvedDate && rec.firstSolvedDate >= beforeDateExclusive) {
      continue;
    }
    count += 1;
  }
  return count;
}

export function countSolvedBeforeDate(
  progress: Record<string, ProgressRecord>,
  dateExclusive: string
): number {
  return countSolvedNewProblems(progress, dateExclusive);
}

export interface SystemDesignItem {
  id: string;
  when: string;
  lld: string;
  hld: string;
}

/**
 * Days 1–7 = week 1, 8–14 = week 2, 15–21 = week 3, rest = week 4.
 */
export function getSystemDesignForDate(date: string): SystemDesignItem[] {
  const mo = Number(date.slice(5, 7));
  const day = Number(date.slice(8, 10));
  const monthNames = ['', 'jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug'];
  const mName = monthNames[mo];
  if (!mName) return [];
  const wkOfMonth = day <= 7 ? 1 : day <= 14 ? 2 : day <= 21 ? 3 : 4;

  const out: SystemDesignItem[] = [];
  for (const row of PLAN.tables.systemDesign.rows) {
    const when = row.cells[0]?.text ?? '';
    const lower = when.toLowerCase();
    if (!lower.startsWith(mName)) continue;

    const rangeMatch = /weeks?\s*(\d+)\s*[–-]\s*(\d+)/.exec(lower);
    const singleMatch = /week\s*(\d+)/.exec(lower);
    const matches = rangeMatch
      ? wkOfMonth >= Number(rangeMatch[1]) && wkOfMonth <= Number(rangeMatch[2])
      : singleMatch
        ? wkOfMonth === Number(singleMatch[1])
        : false;
    if (matches) {
      out.push({
        id: row.id,
        when,
        lld: row.cells[1]?.text ?? '',
        hld: row.cells[2]?.text ?? ''
      });
    }
  }
  return out;
}

/** Spread an ordered array evenly across eligible dates, returning slice for targetDate. */
function spreadSlice<T>(items: readonly T[], eligibleDates: readonly string[], targetDate: string): T[] {
  if (items.length === 0 || eligibleDates.length === 0) return [];
  const idx = eligibleDates.indexOf(targetDate);
  if (idx === -1) return [];
  const total = items.length;
  const days = eligibleDates.length;
  const start = Math.floor((idx * total) / days);
  const end = Math.floor(((idx + 1) * total) / days);
  return items.slice(start, end);
}

function getMarAprProblemsForDate(date: string): PlanDsaProblem[] {
  for (let i = 0; i < PLAN.tables.marchAndApril.rows.length; i++) {
    const row = PLAN.tables.marchAndApril.rows[i]!;
    const weekStart = addDays('2027-03-01', i * 7);
    const rawWeekEnd = addDays(weekStart, 6);
    // Keep Week 17's Mar–Apr row (Apr 26..May 2) inside April so May 1 starts May cleanly without dropping problems
    const weekEnd = row.id === 'marapr-09' ? '2027-04-30' : rawWeekEnd;
    if (date >= weekStart && date <= weekEnd) {
      const weekProblems = PLAN.dsa.newProblems.filter((p) => p.scheduleId === row.id);
      const days = listDatesInRange(weekStart, weekEnd);
      // MST-1 (Mar 1-7): 1 DSA problem a day across the first 5 days (5 problems)
      if (row.id === 'marapr-01') {
        const dayIdx = days.indexOf(date);
        const prob = weekProblems[dayIdx];
        return prob ? [prob] : [];
      }
      // Apr 12 (MST-2): 5 problems across Mon..Fri of Apr 12..18
      if (row.id === 'marapr-07') {
        const dayIdx = days.indexOf(date);
        const prob = weekProblems[dayIdx];
        return prob ? [prob] : [];
      }
      return spreadSlice(weekProblems, days, date);
    }
  }
  return [];
}

function getMayJulProblemsForDate(date: string): PlanDsaProblem[] {
  const ym = date.slice(0, 7);
  if (ym === '2027-05') {
    const probs = PLAN.dsa.newProblems.filter((p) => p.month === '2027-05'); // 20 new
    // May: 5 new problems a week across May 1..31
    const mayStart = '2027-05-01';
    const dayOffset = diffDays(date, mayStart);
    const wkIdx = Math.floor(dayOffset / 7);
    const weekProbs = probs.slice(wkIdx * 5, (wkIdx + 1) * 5);
    const wkStart = addDays(mayStart, wkIdx * 7);
    const wkEndRaw = addDays(wkStart, 6);
    const wkEnd = wkEndRaw > '2027-05-31' ? '2027-05-31' : wkEndRaw;
    return spreadSlice(weekProbs, listDatesInRange(wkStart, wkEnd), date);
  }
  if (ym === '2027-06' || ym === '2027-07') {
    const probs = PLAN.dsa.newProblems.filter((p) => p.month === ym);
    const end = ym === '2027-06' ? '2027-06-30' : '2027-07-31';
    return spreadSlice(probs, listDatesInRange(`${ym}-01`, end), date);
  }
  return [];
}

function getAugustResolvesForDate(date: string): PlanDsaProblem[] {
  if (!date.startsWith('2027-08')) return [];
  const day = Number(date.slice(8, 10));
  const start = (day - 1) * 2;
  return PLAN.dsa.augustResolves.slice(start, start + 2);
}

function getRecordingForDate(date: string): PlanRecordingTopic | null {
  if (date < ROADMAP_START || date > '2027-05-02') return null;
  const wk = getWeekInfo(date);
  if (wk.weekNumber < 1 || wk.weekNumber > 17) return null;
  const weekIdx = wk.weekNumber - 1;
  const dayOffset = diffDays(date, wk.start);
  return (
    PLAN.recordingTopics.find((t) => t.weekIndex === weekIdx && t.dayOffset === dayOffset) ?? null
  );
}

function parseDevRange(devText: string): number[] {
  const m = /(\d+)\s*[–-]\s*(\d+)/.exec(devText);
  if (!m) return [];
  const start = Number(m[1]);
  const end = Number(m[2]);
  const out: number[] = [];
  for (let i = start; i <= end; i++) out.push(i);
  return out;
}

export interface ShortItemPlan {
  area: TaskArea;
  title: string;
  minutes: number;
  sourceId?: string;
}

export interface DailyPlanInfo {
  date: string;
  week: WeekInfo;
  mode: DayMode;
  availableMinutes: number;
  newProblems: PlanDsaProblem[];
  reSolves: PlanDsaProblem[];
  devVideos: { id: string; title: string }[];
  recording: PlanRecordingTopic | null;
  shortItems: ShortItemPlan[];
  weeklyExtras: { id: string; area: TaskArea; title: string; minutes: number }[];
}

export function getDailyPlan(
  date: string,
  profile: Profile,
  edits: Record<string, PlanItemEdit>
): DailyPlanInfo {
  const week = getWeekInfo(date);
  const mode = getDayMode(date);
  const availableMinutes = getAvailableMinutes(date, profile);
  const dow = getDayOfWeek(date);

  let newProblems: PlanDsaProblem[] = [];
  let reSolves: PlanDsaProblem[] = [];

  if (date >= '2027-01-01' && date <= '2027-01-31') {
    newProblems = PLAN.dsa.newProblems.filter((p) => p.isoDate === date);
  } else if (date >= '2027-02-01' && date <= '2027-02-28') {
    newProblems = PLAN.dsa.newProblems.filter((p) => p.isoDate === date);
  } else if (date >= '2027-03-01' && date <= '2027-04-30') {
    newProblems = getMarAprProblemsForDate(date);
  } else if (date >= '2027-05-01' && date <= '2027-07-31') {
    newProblems = getMayJulProblemsForDate(date);
  } else if (date >= '2027-08-01' && date <= '2027-08-31') {
    reSolves = getAugustResolvesForDate(date);
  }

  newProblems = newProblems.filter((p) => !edits[p.id]?.hidden);

  // Development videos (no new dev in May or MST)
  let devVideos: { id: string; title: string }[] = [];
  if (mode !== 'may' && mode !== 'mst' && week.inPlanTable) {
    const wkRow = PLAN.tables.weekByWeek.rows[week.weekNumber - 1];
    const devText = wkRow?.cells[4]?.text ?? '';
    const lectures = parseDevRange(devText);
    const labelPart = devText.includes(':') ? devText.split(':').slice(1).join(':').trim() : devText;
    const wkDates = listDatesInRange(week.start, week.end);
    const todaysLectures = spreadSlice(lectures, wkDates, date);
    devVideos = todaysLectures.map((n) => ({
      id: `dev-lec-${n}`,
      title: `Dev video ${n}${labelPart ? `: ${labelPart}` : ''}`
    }));
  }

  const recording = getRecordingForDate(date);

  // Short items: weekday (Core CS Mon/Wed, Aptitude Tue/Thu, Apps Fri); weekend = 3 routine rows
  const shortItems: ShortItemPlan[] = [];
  const wkRow = week.inPlanTable ? PLAN.tables.weekByWeek.rows[week.weekNumber - 1] : undefined;
  const sqlAptRow = week.inPlanTable ? PLAN.tables.sqlAndAptitude.rows[week.weekNumber - 1] : undefined;
  const coreTopic = wkRow?.cells[5]?.text ?? 'Core CS revision';
  const aptTopic = sqlAptRow?.cells[2]?.text ?? 'Aptitude practice';

  if (isWeekend(date)) {
    shortItems.push(
      { area: 'coreCs', title: `Core CS / design: ${coreTopic}`, minutes: 75, sourceId: wkRow?.id },
      { area: 'aptitude', title: `Aptitude: ${aptTopic}`, minutes: 45, sourceId: sqlAptRow?.id },
      { area: 'applications', title: 'Applications, mocks & tracker', minutes: 45 }
    );
  } else if (dow === 1 || dow === 3) {
    shortItems.push({ area: 'coreCs', title: `Core CS: ${coreTopic}`, minutes: profile.estimates.coreCs, sourceId: wkRow?.id });
  } else if (dow === 2 || dow === 4) {
    shortItems.push({ area: 'aptitude', title: `Aptitude: ${aptTopic}`, minutes: profile.estimates.aptitudeLearn, sourceId: sqlAptRow?.id });
  } else if (dow === 5) {
    shortItems.push({ area: 'applications', title: 'Applications sprint', minutes: profile.estimates.applications });
  }

  // Weekly extras from the plan
  const weeklyExtras: DailyPlanInfo['weeklyExtras'] = [];
  if (week.weekNumber >= 5 && isSunday(date)) {
    weeklyExtras.push({ id: `contest-w${week.weekNumber}`, area: 'contest', title: 'LeetCode weekly / biweekly contest', minutes: 90 });
  }
  if (week.weekNumber >= 3 && week.weekNumber <= 12 && dow === 6) {
    weeklyExtras.push({
      id: `star-w${week.weekNumber}`,
      area: 'star',
      title: `STAR story ${week.weekNumber - 2} of 10`,
      minutes: profile.estimates.starStory
    });
  }
  if (week.weekNumber >= 6 && week.weekNumber % 2 === 0 && dow === 0) {
    weeklyExtras.push({ id: `mock-w${week.weekNumber}`, area: 'mock', title: 'Mock interview', minutes: profile.estimates.mock });
  }
  if (date >= '2027-04-01' && isSunday(date)) {
    weeklyExtras.push({ id: `paper-w${week.weekNumber}`, area: 'paperCoding', title: 'Paper coding practice', minutes: 30 });
  }
  if (date >= '2027-03-01' && dow === 6) {
    weeklyExtras.push({ id: `mc-w${week.weekNumber}`, area: 'machineCoding', title: 'Machine coding drill', minutes: 45 });
    weeklyExtras.push({ id: `dbg-w${week.weekNumber}`, area: 'debugging', title: 'Debugging practice', minutes: 30 });
  }
  for (const sd of getSystemDesignForDate(date)) {
    if (dow === 0 || dow === 6) {
      weeklyExtras.push({
        id: `sd-${sd.id}`,
        area: 'systemDesign',
        title: `System design: ${sd.lld}${sd.hld !== 'None' ? ` / ${sd.hld}` : ''}`,
        minutes: profile.estimates.design
      });
    }
  }

  return {
    date,
    week,
    mode,
    availableMinutes,
    newProblems,
    reSolves,
    devVideos,
    recording,
    shortItems,
    weeklyExtras
  };
}

export interface MilestoneInfo {
  monthIndex: number;
  label: string;
  endDate: string;
  target: number;
  solvedTotal: number;
  solvedBeforeToday: number;
  dueByYesterday: number;
  behind: number;
  daysBehind: number;
  remaining: number;
  daysLeftIncludingToday: number;
  todayPlannedCount: number;
  dailyNumber: number;
  nextMilestoneLabel: string;
  nextMilestoneEndDate: string;
  expectedPctByToday: number;
}

export const MONTH_ENDS = [
  '2027-01-31',
  '2027-02-28',
  '2027-03-31',
  '2027-04-30',
  '2027-05-31',
  '2027-06-30',
  '2027-07-31',
  '2027-08-31'
];

export interface MonthlyTargetInfo {
  id: string;
  monthIndex: number; // 1..8
  monthLabel: string;
  startDate: string;
  endDate: string;
  originalTarget: number;
  effectiveTarget: number;
  isEdited: boolean;
  milestoneText: string;
  sqlTarget: string;
  aptTarget: string;
  mocksTarget: string;
  appsTarget: string;
}

export interface TargetCurvePoint {
  date: string;
  originalCumulative: number;
  editedCumulative: number;
}

export interface TargetCurve {
  months: MonthlyTargetInfo[];
  points: TargetCurvePoint[];
  byDate: Map<string, TargetCurvePoint>;
  hasEditedTarget: boolean;
}

function parseMonthTarget(text: string): number {
  const m = /(\d+)/.exec(text);
  return m ? Number(m[1]) : 450;
}

/** Single definition for daily number across the entire app. */
export function computeDailyNumber(
  dueByYesterday: number,
  solvedBeforeToday: number,
  milestoneTarget: number,
  daysLeftIncludingToday: number,
  todayPlannedCount: number
): number {
  const behind = dueByYesterday - solvedBeforeToday;
  if (behind <= 0) return todayPlannedCount;
  const catchUp = Math.ceil(Math.max(0, milestoneTarget - solvedBeforeToday) / Math.max(1, daysLeftIncludingToday));
  return Math.max(todayPlannedCount, catchUp);
}

/** Count canonical new DSA problems planned on a single date (fast path for milestone loops). */
function countNewProblemsOnDate(date: string, edits: Record<string, PlanItemEdit>): number {
  let probs: PlanDsaProblem[] = [];
  if (date >= '2027-01-01' && date <= '2027-02-28') {
    probs = PLAN.dsa.newProblems.filter((p) => p.isoDate === date);
  } else if (date >= '2027-03-01' && date <= '2027-04-30') {
    probs = getMarAprProblemsForDate(date);
  } else if (date >= '2027-05-01' && date <= '2027-07-31') {
    probs = getMayJulProblemsForDate(date);
  }
  return probs.filter((p) => !edits[p.id]?.hidden).length;
}

/**
 * SINGLE source of truth for original + edited DSA targets across Today,
 * Progress headline, By area table, Milestones table, and DSA line chart.
 */
export function getTargetCurve(
  _profile: Profile,
  edits: Record<string, PlanItemEdit> = {}
): TargetCurve {
  const monthRows = PLAN.tables.monthlyTargets.rows;
  const months: MonthlyTargetInfo[] = monthRows.map((row, idx) => {
    const orig = parseMonthTarget(row.cells[1]?.text ?? '450');
    const eff = typeof edits[row.id]?.target === 'number' ? edits[row.id]!.target! : orig;
    return {
      id: row.id,
      monthIndex: idx + 1,
      monthLabel: row.cells[0]?.text ?? '',
      startDate: `2027-${String(idx + 1).padStart(2, '0')}-01`,
      endDate: MONTH_ENDS[idx] ?? ROADMAP_END,
      originalTarget: orig,
      effectiveTarget: eff,
      isEdited: eff !== orig,
      milestoneText: row.cells[6]?.text ?? '',
      sqlTarget: row.cells[2]?.text ?? '0',
      aptTarget: row.cells[3]?.text ?? '0',
      mocksTarget: row.cells[4]?.text ?? '0',
      appsTarget: row.cells[5]?.text ?? '0'
    };
  });

  const points: TargetCurvePoint[] = [];
  const byDate = new Map<string, TargetCurvePoint>();
  let origRunning = 0;
  let prevOrigEnd = 0;
  let prevEffEnd = 0;

  for (const m of months) {
    const mDates = listDatesInRange(m.startDate, m.endDate);
    const dailyOrigCounts = mDates.map((d) => (d < '2027-08-01' ? countNewProblemsOnDate(d, {}) : 0));
    const monthOrigSum = dailyOrigCounts.reduce((a, b) => a + b, 0);
    const effDelta = m.effectiveTarget - prevEffEnd;
    let inMonthOrig = 0;

    mDates.forEach((d, idx) => {
      inMonthOrig += dailyOrigCounts[idx]!;
      origRunning += dailyOrigCounts[idx]!;
      let editedCum: number;
      if (m.monthIndex === 8) {
        editedCum = m.effectiveTarget;
      } else if (!m.isEdited && prevEffEnd === prevOrigEnd) {
        editedCum = origRunning;
      } else if (monthOrigSum > 0) {
        editedCum = Math.round(prevEffEnd + (effDelta * inMonthOrig) / monthOrigSum);
      } else {
        editedCum = Math.round(prevEffEnd + (effDelta * (idx + 1)) / Math.max(1, mDates.length));
      }
      const pt: TargetCurvePoint = {
        date: d,
        originalCumulative: origRunning,
        editedCumulative: editedCum
      };
      points.push(pt);
      byDate.set(d, pt);
    });

    prevOrigEnd = m.originalTarget;
    prevEffEnd = m.effectiveTarget;
  }

  return {
    months,
    points,
    byDate,
    hasEditedTarget: months.some((m) => m.isEdited)
  };
}

function computeDueAndDaysBehind(
  yesterday: string,
  solvedBeforeToday: number,
  curve: TargetCurve
): { dueByYesterday: number; daysBehind: number } {
  if (yesterday < ROADMAP_START) return { dueByYesterday: 0, daysBehind: 0 };
  const clampedY = yesterday > ROADMAP_END ? ROADMAP_END : yesterday;
  const dueByYesterday = curve.byDate.get(clampedY)?.editedCumulative ?? 0;
  if (dueByYesterday <= solvedBeforeToday) return { dueByYesterday, daysBehind: 0 };

  let lastOnTrackDate = '';
  for (const pt of curve.points) {
    if (pt.date > clampedY) break;
    if (pt.editedCumulative <= solvedBeforeToday) {
      lastOnTrackDate = pt.date;
    }
  }
  const daysBehind = lastOnTrackDate
    ? diffDays(clampedY, lastOnTrackDate)
    : diffDays(clampedY, ROADMAP_START) + 1;
  return { dueByYesterday, daysBehind };
}

export function computeMilestoneState(
  date: string,
  progress: Record<string, ProgressRecord>,
  profile: Profile = {
    name: '',
    passingYear: 2028,
    theme: 'light',
    weekdayMinutes: 220,
    weekendMinutes: 505,
    juneAugWeekdayMinutes: 60,
    juneAugWeekendMinutes: 300,
    estimates: {
      newProblem: 30,
      resolve: 12,
      devVideo: 20,
      coreCs: 30,
      aptitudeLearn: 45,
      aptitudeQuestions40: 80,
      sql: 20,
      recording: 10,
      applications: 30,
      mock: 60,
      starStory: 30,
      design: 60
    },
    updatedAt: 0
  },
  edits: Record<string, PlanItemEdit> = {}
): MilestoneInfo {
  const clamped = clampToRoadmap(date);
  const monthIdx = Math.min(8, Math.max(1, Number(clamped.slice(5, 7))));
  const curve = getTargetCurve(profile, edits);
  const mInfo = curve.months[monthIdx - 1]!;
  const target = mInfo.effectiveTarget;
  const endDate = mInfo.endDate;

  const solvedBeforeToday = countSolvedBeforeDate(progress, clamped);
  const solvedTotal = countSolvedNewProblems(progress);
  const yesterday = addDays(clamped, -1);
  const { dueByYesterday, daysBehind } = computeDueAndDaysBehind(yesterday, solvedBeforeToday, curve);
  const behind = Math.max(0, dueByYesterday - solvedBeforeToday);
  const remaining = Math.max(0, target - solvedTotal);
  const daysLeftIncludingToday = Math.max(1, diffDays(endDate, clamped) + 1);
  const todayPlannedCount = getDailyPlan(clamped, profile, edits).newProblems.length;
  const dailyNumber = computeDailyNumber(
    dueByYesterday,
    solvedBeforeToday,
    target,
    daysLeftIncludingToday,
    todayPlannedCount
  );

  const nextInfo = curve.months[Math.min(7, monthIdx)]!;
  const expectedPctByToday = target > 0 ? Math.min(100, Math.round((dueByYesterday / target) * 100)) : 0;

  return {
    monthIndex: monthIdx,
    label: mInfo.milestoneText || `Month ${monthIdx}`,
    endDate,
    target,
    solvedTotal,
    solvedBeforeToday,
    dueByYesterday,
    behind,
    daysBehind,
    remaining,
    daysLeftIncludingToday,
    todayPlannedCount,
    dailyNumber,
    nextMilestoneLabel: nextInfo.milestoneText,
    nextMilestoneEndDate: nextInfo.endDate,
    expectedPctByToday
  };
}

/** Streak: consecutive days with >= 1 completed task. A free Sunday does not break it. */
export function computeStreak(date: string, days: Record<string, DaySummary>): number {
  let cursor = date;
  const todayDone = (days[cursor]?.completedCount ?? 0) > 0;
  if (!todayDone) {
    cursor = addDays(cursor, -1);
  }
  let streak = 0;
  for (let i = 0; i < 400; i++) {
    const done = (days[cursor]?.completedCount ?? 0) > 0;
    if (done) {
      streak += 1;
      cursor = addDays(cursor, -1);
      continue;
    }
    if (isSunday(cursor)) {
      cursor = addDays(cursor, -1);
      continue;
    }
    break;
  }
  return streak;
}

export function countMissedDaysBefore(date: string, days: Record<string, DaySummary>): number {
  if (Object.keys(days).length === 0) return 0;
  let missed = 0;
  let cursor = addDays(date, -1);
  while (cursor >= ROADMAP_START && missed < 30) {
    if ((days[cursor]?.completedCount ?? 0) > 0) break;
    missed += 1;
    cursor = addDays(cursor, -1);
  }
  return missed;
}

export interface WeekAreaSummary {
  area: TaskArea;
  label: string;
  target: number;
  done: number;
  left: number;
  isTodayArea: boolean;
}

export function getDevVideosForWeek(weekNumber: number): { id: string; title: string }[] {
  if (weekNumber < 1 || weekNumber > PLAN.tables.weekByWeek.rows.length) return [];
  const wkRow = PLAN.tables.weekByWeek.rows[weekNumber - 1];
  const devText = wkRow?.cells[4]?.text ?? '';
  const lectures = parseDevRange(devText);
  const labelPart = devText.includes(':') ? devText.split(':').slice(1).join(':').trim() : devText;
  return lectures.map((n) => ({
    id: `dev-lec-${n}`,
    title: `Dev video ${n}${labelPart ? `: ${labelPart}` : ''}`
  }));
}

/** Single source of truth for which areas belong to Today based on the weekly routine table and mode. */
export function isAreaTodayByRoutine(area: TaskArea, date: string): boolean {
  const mode = getDayMode(date);
  const dow = getDayOfWeek(date);
  const wknd = dow === 0 || dow === 6;
  const isAug = date >= '2027-08-01';
  switch (area) {
    case 'dsa':
      return !isAug;
    case 'resolve':
      return true;
    case 'development':
      return mode !== 'may' && mode !== 'mst' && !isAug;
    case 'recording':
      return date >= ROADMAP_START && date <= '2027-05-02';
    case 'coreCs':
      return dow === 1 || dow === 3 || wknd;
    case 'aptitude':
      return dow === 2 || dow === 4 || wknd;
    case 'applications':
      return dow === 5 || wknd;
    default:
      return false;
  }
}

export function computeWeekResolveTarget(wkDates: readonly string[]): number {
  return wkDates.reduce((sum, d) => {
    if (d >= '2027-08-01') return sum + 2;
    return sum + (isSunday(d) ? 5 : 1);
  }, 0);
}

export interface WeekAreaTargets {
  weekNumber: number;
  start: string;
  end: string;
  dsa: number;
  resolve: number;
  development: number;
  recording: number;
  coreCs: number;
  aptitude: number;
  sql: number;
  applications: number;
  isResumeWeek: boolean;
}

function getCoreCsRowForWeek(weekNumber: number) {
  for (const row of PLAN.tables.coreCs.rows) {
    const wkText = (row.cells[0]?.text ?? '').trim();
    const range = /^(\d+)\s*[–-]\s*(\d+)$/.exec(wkText);
    if (range) {
      if (weekNumber >= Number(range[1]) && weekNumber <= Number(range[2])) return row;
    } else if (/^\d+$/.test(wkText) && Number(wkText) === weekNumber) {
      return row;
    }
  }
  return undefined;
}

function weekHasCoreCsItem(weekNumber: number): boolean {
  return Boolean(getCoreCsRowForWeek(weekNumber));
}

/**
 * SINGLE source of truth for weekly area targets and units across both
 * Today ("This week") and Progress ("By area").
 * Units: DSA problems, re-solves, dev videos, recordings, Core CS items,
 * aptitude questions, SQL questions, applications (excluding Week 1 Resume).
 */
export function getWeekAreaTargets(
  weekNumber: number,
  profile: Profile,
  edits: Record<string, PlanItemEdit>
): WeekAreaTargets {
  const start = weekNumber === 1 ? '2027-01-01' : addDays('2027-01-11', (weekNumber - 2) * 7);
  const rawEnd = weekNumber === 1 ? '2027-01-10' : addDays(start, 6);
  const end = rawEnd > ROADMAP_END && start <= ROADMAP_END ? ROADMAP_END : rawEnd;
  const wkDates = listDatesInRange(start, end);
  const inPlanTable = weekNumber >= 1 && weekNumber <= 17;

  let dsa = 0;
  let recording = 0;
  let hasDevDay = false;
  for (const d of wkDates) {
    const dp = getDailyPlan(d, profile, edits);
    dsa += dp.newProblems.length;
    if (dp.recording) recording += 1;
    if (isAreaTodayByRoutine('development', d) && inPlanTable) hasDevDay = true;
  }
  const development = hasDevDay ? getDevVideosForWeek(weekNumber).length : 0;
  const resolve = computeWeekResolveTarget(wkDates);

  const sqlAptRow = inPlanTable ? PLAN.tables.sqlAndAptitude.rows[weekNumber - 1] : undefined;
  const prevSqlRow = inPlanTable && weekNumber > 1 ? PLAN.tables.sqlAndAptitude.rows[weekNumber - 2] : undefined;
  const sql = Math.max(0, Number(sqlAptRow?.cells[1]?.text ?? 0) - Number(prevSqlRow?.cells[1]?.text ?? 0));
  const aptitude = Number(sqlAptRow?.cells[3]?.text ?? 0);
  const coreCs = weekHasCoreCsItem(weekNumber) ? 1 : 0;

  const wkRow = inPlanTable ? PLAN.tables.weekByWeek.rows[weekNumber - 1] : undefined;
  const appText = (wkRow?.cells[6]?.text ?? '').trim();
  const isResumeWeek = appText.toLowerCase() === 'resume';
  const applications = isResumeWeek ? 1 : /^\d+$/.test(appText) ? Number(appText) : 0;

  return {
    weekNumber,
    start,
    end,
    dsa,
    resolve,
    development,
    recording,
    coreCs,
    aptitude,
    sql,
    applications,
    isResumeWeek
  };
}

export function computeWeekSummary(
  date: string,
  profile: Profile,
  edits: Record<string, PlanItemEdit>,
  progress: Record<string, ProgressRecord>,
  tasks: Record<string, Record<string, TaskRecord>>
): { week: WeekInfo; areas: WeekAreaSummary[] } {
  const week = getWeekInfo(date);
  const wkDates = listDatesInRange(week.start, week.end);
  const targets = getWeekAreaTargets(week.weekNumber, profile, edits);
  const weekDevVideos = targets.development > 0 ? getDevVideosForWeek(week.weekNumber) : [];

  // Done counts derived strictly from tasks/progress in this week (custom tasks excluded!)
  const doneByArea = new Map<TaskArea, number>();
  for (const d of wkDates) {
    for (const t of Object.values(tasks[d] ?? {})) {
      if (t.state === 'done' && t.area !== 'custom') {
        doneByArea.set(t.area, (doneByArea.get(t.area) ?? 0) + 1);
      }
    }
  }
  if (targets.isResumeWeek && progress['week-01-resume']?.status === 'done') {
    doneByArea.set('applications', Math.max(doneByArea.get('applications') ?? 0, 1));
  }
  // Include DSA progress solved this week
  let dsaDoneFromProgress = 0;
  for (const p of PLAN.dsa.newProblems) {
    const rec = progress[p.id];
    if (rec && isSolvedStatus(rec.status) && rec.firstSolvedDate && rec.firstSolvedDate >= week.start && rec.firstSolvedDate <= week.end) {
      dsaDoneFromProgress += 1;
    }
  }
  doneByArea.set('dsa', Math.max(doneByArea.get('dsa') ?? 0, dsaDoneFromProgress));

  // Include development videos marked done in progress
  const devDoneFromProgress = weekDevVideos.filter(
    (v) => progress[v.id]?.status === 'done' || isSolvedStatus(progress[v.id]?.status)
  ).length;
  doneByArea.set('development', Math.max(doneByArea.get('development') ?? 0, devDoneFromProgress));

  // Include Core CS item marked done in progress
  const coreRow = PLAN.tables.coreCs.rows[week.weekNumber - 1];
  if (coreRow && progress[coreRow.id]?.status === 'done') {
    doneByArea.set('coreCs', Math.max(doneByArea.get('coreCs') ?? 0, 1));
  }

  const rawAreas: WeekAreaSummary[] = [
    { area: 'dsa', label: 'DSA new', target: targets.dsa, done: doneByArea.get('dsa') ?? 0, left: Math.max(0, targets.dsa - (doneByArea.get('dsa') ?? 0)), isTodayArea: isAreaTodayByRoutine('dsa', date) },
    { area: 'resolve', label: 'Re-solves', target: targets.resolve, done: doneByArea.get('resolve') ?? 0, left: Math.max(0, targets.resolve - (doneByArea.get('resolve') ?? 0)), isTodayArea: isAreaTodayByRoutine('resolve', date) },
    { area: 'development', label: 'Development', target: targets.development, done: doneByArea.get('development') ?? 0, left: Math.max(0, targets.development - (doneByArea.get('development') ?? 0)), isTodayArea: isAreaTodayByRoutine('development', date) },
    { area: 'recording', label: 'Recording', target: targets.recording, done: doneByArea.get('recording') ?? 0, left: Math.max(0, targets.recording - (doneByArea.get('recording') ?? 0)), isTodayArea: isAreaTodayByRoutine('recording', date) },
    { area: 'coreCs', label: 'Core CS', target: targets.coreCs, done: doneByArea.get('coreCs') ?? 0, left: Math.max(0, targets.coreCs - (doneByArea.get('coreCs') ?? 0)), isTodayArea: isAreaTodayByRoutine('coreCs', date) },
    { area: 'aptitude', label: 'Aptitude', target: targets.aptitude, done: doneByArea.get('aptitude') ?? 0, left: Math.max(0, targets.aptitude - (doneByArea.get('aptitude') ?? 0)), isTodayArea: isAreaTodayByRoutine('aptitude', date) },
    { area: 'sql', label: 'SQL', target: targets.sql, done: doneByArea.get('sql') ?? 0, left: Math.max(0, targets.sql - (doneByArea.get('sql') ?? 0)), isTodayArea: isAreaTodayByRoutine('sql', date) },
    { area: 'applications', label: targets.isResumeWeek ? 'Resume' : 'Applications', target: targets.applications, done: doneByArea.get('applications') ?? 0, left: Math.max(0, targets.applications - (doneByArea.get('applications') ?? 0)), isTodayArea: isAreaTodayByRoutine('applications', date) }
  ];
  const areas = rawAreas.filter((a) => a.target > 0 || a.done > 0);

  // Today's areas first
  areas.sort((a, b) => Number(b.isTodayArea) - Number(a.isTodayArea));
  return { week, areas };
}

export interface PlannedCandidate {
  sourceId?: string;
  title: string;
  area: TaskArea;
  minutes: number;
  url?: string;
}

export interface DevBehindInfo {
  unfinishedTotal: number;
  overdueFromEarlierWeeks: number;
  scheduledToday: number;
  stillBehindAfterToday: number;
}

export interface AreaBehindInfo {
  overdueFromEarlierWeeks: number;
}

export interface DayPlanPreview {
  date: string;
  mode: DayMode;
  availableMinutes: number;
  usedMinutes: number;
  isSmallDay: boolean;
  items: PlannedCandidate[];
  overflow: PlannedCandidate[];
  devBehind: DevBehindInfo | null;
  coreCsBehind: AreaBehindInfo | null;
  aptitudeBehind: AreaBehindInfo | null;
  notice: string | null;
}

/**
 * Plan my day preview generator. Never mutates saved tasks directly.
 * Exact fill order per BUILD_PROMPT.md Section 6:
 * 1. 1 re-solve (5 on Sunday)
 * 2. new problems (using dailyNumber)
 * 3. development
 * 4. recording
 * 5. short item
 * 6. weekly extras
 * Stops at available time and reports overflow cleanly.
 */
export function buildDayPlan(
  date: string,
  profile: Profile,
  edits: Record<string, PlanItemEdit>,
  progress: Record<string, ProgressRecord>,
  _tasks: Record<string, Record<string, TaskRecord>>,
  options: { smallDay?: boolean } = {}
): DayPlanPreview {
  const dp = getDailyPlan(date, profile, edits);
  const milestone = computeMilestoneState(date, progress, profile, edits);
  const smallDay = Boolean(options.smallDay);

  const candidates: PlannedCandidate[] = [];

  // 1. Re-solve (1 normally, 5 on Sunday, 1 on small day) — schedule NONE when nothing is solved yet!
  if (dp.reSolves.length > 0 && !smallDay) {
    for (const p of dp.reSolves) {
      candidates.push({
        sourceId: p.id,
        title: `Re-solve ${formatProblemTitle(p)}`,
        area: 'resolve',
        minutes: profile.estimates.resolve,
        url: p.url
      });
    }
  } else if (milestone.solvedBeforeToday > 0) {
    const resolveCount = smallDay ? 1 : isSunday(date) ? 5 : 1;
    candidates.push({
      sourceId: `resolve-${date}`,
      title: resolveCount === 1 ? 'Re-solve 1 old problem' : `Re-solve ${resolveCount} old problems`,
      area: 'resolve',
      minutes: resolveCount * profile.estimates.resolve
    });
  }

  // 2. New problems: always pick the FIRST unfinished canonical problems in order, never skipping by date.
  const firstUnsolved = PLAN.dsa.newProblems.filter(
    (p) => !isSolvedStatus(progress[p.id]?.status) && !edits[p.id]?.hidden
  );
  const desiredNewCount = smallDay ? 1 : date >= '2027-08-01' ? 0 : Math.max(dp.newProblems.filter((p) => !isSolvedStatus(progress[p.id]?.status)).length, milestone.dailyNumber);
  const chosenNew = desiredNewCount > 0 ? firstUnsolved.slice(0, desiredNewCount) : [];
  if (chosenNew.length > 0) {
    for (const p of chosenNew) {
      candidates.push({
        sourceId: p.id,
        title: formatProblemTitle(p),
        area: 'dsa',
        minutes: profile.estimates.newProblem,
        url: p.url
      });
    }
  } else if (date < '2027-08-01' && desiredNewCount > 0) {
    candidates.push({
      sourceId: `dsa-slot-${date}`,
      title: '1 new DSA problem',
      area: 'dsa',
      minutes: profile.estimates.newProblem
    });
  }

  // 3. Development: unfinished videos from earlier weeks come first.
  // Quota covers overdue + this week, capped to the routine's time for Development (60m weekday, 120m weekend; half on fest).
  let devBehind: DevBehindInfo | null = null;
  if (!smallDay && dp.mode !== 'may' && dp.mode !== 'mst' && dp.week.inPlanTable && date < '2027-08-01') {
    const earlierUnfinished: { id: string; title: string }[] = [];
    const thisWeekUnfinished: { id: string; title: string }[] = [];
    for (let w = 1; w <= dp.week.weekNumber; w++) {
      const vids = getDevVideosForWeek(w);
      for (const v of vids) {
        const done = progress[v.id]?.status === 'done' || isSolvedStatus(progress[v.id]?.status);
        if (!done) {
          if (w < dp.week.weekNumber) earlierUnfinished.push(v);
          else thisWeekUnfinished.push(v);
        }
      }
    }
    const allUnfinished = [...earlierUnfinished, ...thisWeekUnfinished];
    const remainingDates = listDatesInRange(date, dp.week.end);
    const eligibleDevDaysLeft = remainingDates.filter((d) => isAreaTodayByRoutine('development', d)).length;
    const baseRoutineDevMin = isWeekend(date) ? 120 : 60;
    const devRoutineMin = dp.mode === 'fest' ? Math.round(baseRoutineDevMin / 2) : baseRoutineDevMin;
    const maxByRoutine = Math.max(0, Math.floor(devRoutineMin / Math.max(1, profile.estimates.devVideo)));
    const rawQuota = eligibleDevDaysLeft > 0 ? Math.ceil(allUnfinished.length / eligibleDevDaysLeft) : allUnfinished.length;
    const take = Math.min(rawQuota, maxByRoutine, allUnfinished.length);

    for (const v of allUnfinished.slice(0, take)) {
      candidates.push({
        sourceId: v.id,
        title: v.title,
        area: 'development',
        minutes: profile.estimates.devVideo
      });
    }
    devBehind = {
      unfinishedTotal: allUnfinished.length,
      overdueFromEarlierWeeks: earlierUnfinished.length,
      scheduledToday: take,
      // "Behind" counts ONLY earlier weeks, never what is still due this week.
      stillBehindAfterToday: Math.max(0, earlierUnfinished.length - take)
    };
  }

  // Week 1 "Resume" task (non-numeric Apply column in weekByWeek row 1)
  if (!smallDay && dp.week.weekNumber === 1 && progress['week-01-resume']?.status !== 'done') {
    candidates.push({
      sourceId: 'week-01-resume',
      title: 'Resume',
      area: 'applications',
      minutes: profile.estimates.applications
    });
  }

  // 4. Recording (always included even on small day)
  if (dp.recording) {
    candidates.push({
      sourceId: dp.recording.id,
      title: `Recording: ${dp.recording.text}`,
      area: 'recording',
      minutes: profile.estimates.recording
    });
  }

  // 5 & 6. Short items + weekly extras (skipped on small day)
  // Unfinished Core CS and Aptitude from earlier weeks come first, just like videos.
  let coreCsBehind: AreaBehindInfo | null = null;
  let aptitudeBehind: AreaBehindInfo | null = null;
  if (!smallDay) {
    for (const s of dp.shortItems) {
      if (s.area === 'coreCs' && dp.week.inPlanTable) {
        const earlier: { sourceId: string; title: string }[] = [];
        const current: { sourceId: string; title: string }[] = [];
        for (let w = 1; w <= dp.week.weekNumber; w++) {
          const coreRow = getCoreCsRowForWeek(w);
          const wkRow = PLAN.tables.weekByWeek.rows[w - 1];
          if (!coreRow || !wkRow) continue;
          const done =
            progress[coreRow.id]?.status === 'done' ||
            isSolvedStatus(progress[coreRow.id]?.status) ||
            progress[wkRow.id]?.status === 'done';
          if (!done) {
            const topic = wkRow.cells[5]?.text ?? coreRow.cells[1]?.text ?? 'Core CS revision';
            const prefix = isWeekend(date) ? 'Core CS / design' : 'Core CS';
            const entry = { sourceId: coreRow.id, title: `${prefix}: ${topic}` };
            if (w < dp.week.weekNumber) earlier.push(entry);
            else current.push(entry);
          }
        }
        coreCsBehind = { overdueFromEarlierWeeks: earlier.length };
        const chosen = earlier[0] ?? current[0];
        if (chosen) {
          candidates.push({
            sourceId: chosen.sourceId,
            title: chosen.title,
            area: 'coreCs',
            minutes: s.minutes
          });
        } else {
          candidates.push({
            sourceId: s.sourceId,
            title: s.title,
            area: s.area,
            minutes: s.minutes
          });
        }
      } else if (s.area === 'aptitude' && dp.week.inPlanTable) {
        const earlier: { sourceId: string; title: string }[] = [];
        const current: { sourceId: string; title: string }[] = [];
        for (let w = 1; w <= dp.week.weekNumber; w++) {
          const sqlAptRow = PLAN.tables.sqlAndAptitude.rows[w - 1];
          if (!sqlAptRow) continue;
          const done =
            progress[sqlAptRow.id]?.status === 'done' ||
            isSolvedStatus(progress[sqlAptRow.id]?.status);
          if (!done) {
            const topic = sqlAptRow.cells[2]?.text ?? 'Aptitude practice';
            const entry = { sourceId: sqlAptRow.id, title: `Aptitude: ${topic}` };
            if (w < dp.week.weekNumber) earlier.push(entry);
            else current.push(entry);
          }
        }
        aptitudeBehind = { overdueFromEarlierWeeks: earlier.length };
        const chosen = earlier[0] ?? current[0];
        if (chosen) {
          candidates.push({
            sourceId: chosen.sourceId,
            title: chosen.title,
            area: 'aptitude',
            minutes: s.minutes
          });
        } else {
          candidates.push({
            sourceId: s.sourceId,
            title: s.title,
            area: s.area,
            minutes: s.minutes
          });
        }
      } else {
        candidates.push({
          sourceId: s.sourceId,
          title: s.title,
          area: s.area,
          minutes: s.minutes
        });
      }
    }
    for (const ex of dp.weeklyExtras) {
      candidates.push({
        sourceId: ex.id,
        title: ex.title,
        area: ex.area,
        minutes: ex.minutes
      });
    }
  }

  const items: PlannedCandidate[] = [];
  const overflow: PlannedCandidate[] = [];
  let usedMinutes = 0;

  for (const c of candidates) {
    if (usedMinutes + c.minutes <= dp.availableMinutes) {
      items.push(c);
      usedMinutes += c.minutes;
    } else {
      overflow.push(c);
    }
  }

  const notice =
    dp.mode === 'fest'
      ? 'Moonstone fest — half available time today.'
      : dp.mode === 'mst'
        ? 'MST exam day — 1 DSA problem and the recording.'
        : dp.mode === 'may'
          ? 'May end-sems — 5 new problems a week, no new development.'
          : smallDay
            ? 'Small restart day: 1 re-solve, 1 new problem, and recording.'
            : null;

  return {
    date,
    mode: dp.mode,
    availableMinutes: dp.availableMinutes,
    usedMinutes,
    isSmallDay: smallDay,
    items,
    overflow,
    devBehind,
    coreCsBehind,
    aptitudeBehind,
    notice
  };
}
