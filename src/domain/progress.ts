import { PLAN } from '../plan';
import {
  ROADMAP_END,
  ROADMAP_START,
  addDays,
  computeMilestoneState,
  computeWeekSummary,
  diffDays,
  formatDayMonth,
  getDailyPlan,
  getWeekInfo,
  isSolvedStatus,
  isSunday,
  listDatesInRange,
  type WeekAreaSummary
} from './calculations';
import type {
  ApplicationRecord,
  DaySummary,
  PlanItemEdit,
  Profile,
  ProgressRecord,
  TaskArea,
  TaskRecord
} from './types';

const MONTH_ENDS = [
  '2027-01-31',
  '2027-02-28',
  '2027-03-31',
  '2027-04-30',
  '2027-05-31',
  '2027-06-30',
  '2027-07-31',
  '2027-08-31'
];

export interface AreaGapRow {
  area: TaskArea;
  label: string;
  targetByToday: number;
  done: number;
  gap: number; // done - targetByToday (negative = behind, positive = ahead)
}

export interface DsaChartPoint {
  date: string;
  originalTarget: number;
  editedTarget: number;
  actual: number | null;
}

export interface HeatmapCell {
  date: string;
  minutes: number;
  level: 0 | 1 | 2 | 3 | 4;
  col: number;
  row: number; // 0 = Sun .. 6 = Sat
}

export interface WeeklyHoursPoint {
  weekNumber: number;
  label: string;
  hours: number;
}

export interface DatedMetric {
  date: string;
  value: number;
}

export interface MilestoneRow {
  id: string;
  monthLabel: string;
  endDate: string;
  originalTarget: number;
  effectiveTarget: number;
  isEdited: boolean;
  milestoneText: string;
  sqlTarget: string;
  aptTarget: string;
  mocksTarget: string;
  appsTarget: string;
  reached: boolean;
}

export interface ForecastResult {
  available: boolean;
  activeDays: number;
  pacePerDay: number;
  target: number;
  remaining: number;
  projectedDate: string | null;
  withinPlan: boolean;
  message: string;
}

export interface SundayReviewData {
  weekNumber: number;
  weekStart: string;
  weekEnd: string;
  reviewKey: string;
  minutesThisWeek: number;
  activeDaysThisWeek: number;
  dsaSolvedThisWeek: number;
  areas: WeekAreaSummary[];
}

export interface ProgressReport {
  statusSentence: string;
  areaGaps: AreaGapRow[];
  chartSeries: DsaChartPoint[];
  hasEditedTarget: boolean;
  heatmap: HeatmapCell[];
  weeklyHours: WeeklyHoursPoint[];
  aptitudeAccuracy: DatedMetric[];
  mockScores: DatedMetric[];
  fillerWords: DatedMetric[];
  milestones: MilestoneRow[];
  forecast: ForecastResult;
  sundayReview: SundayReviewData;
}

function parseLeadingInt(text: string): number {
  const m = /(\d+)/.exec(text);
  return m ? Number(m[1]) : 0;
}

function countActiveStudyDays(days: Record<string, DaySummary>): number {
  return Object.values(days).filter((d) => d.completedCount > 0 || d.minutes > 0).length;
}

function countSolvedThroughDate(progress: Record<string, ProgressRecord>, dateInclusive: string): number {
  let n = 0;
  for (const p of PLAN.dsa.newProblems) {
    const rec = progress[p.id];
    if (!rec || !isSolvedStatus(rec.status)) continue;
    if (rec.firstSolvedDate && rec.firstSolvedDate <= dateInclusive) {
      n += 1;
    } else if (!rec.firstSolvedDate && rec.lastDate && rec.lastDate <= dateInclusive) {
      n += 1;
    }
  }
  return n;
}

/**
 * Forecast rule (BUILD_PROMPT.md §6):
 * - Only available after >= 7 active study days of data.
 * - Never displays a projected date outside 2027-01-01..2027-08-31.
 */
export function computeForecast(
  today: string,
  days: Record<string, DaySummary>,
  progress: Record<string, ProgressRecord>,
  edits: Record<string, PlanItemEdit>
): ForecastResult {
  const activeDays = countActiveStudyDays(days);
  const augRow = PLAN.tables.monthlyTargets.rows[7];
  const target = (augRow && typeof edits[augRow.id]?.target === 'number' ? edits[augRow.id]!.target! : 450);
  const clampedToday = today < ROADMAP_START ? ROADMAP_START : today > ROADMAP_END ? ROADMAP_END : today;
  const solved = countSolvedThroughDate(progress, clampedToday);
  const remaining = Math.max(0, target - solved);

  if (activeDays < 7) {
    return {
      available: false,
      activeDays,
      pacePerDay: 0,
      target,
      remaining,
      projectedDate: null,
      withinPlan: false,
      message: `Need at least 7 days of logged data to forecast (${activeDays} of 7 so far).`
    };
  }

  const elapsedDays = Math.max(7, diffDays(clampedToday, ROADMAP_START) + 1);
  const pacePerDay = Math.round((solved / elapsedDays) * 10) / 10;

  if (remaining === 0) {
    return {
      available: true,
      activeDays,
      pacePerDay,
      target,
      remaining: 0,
      projectedDate: clampedToday,
      withinPlan: true,
      message: `Target of ${target} new problems already reached.`
    };
  }

  if (solved === 0) {
    return {
      available: true,
      activeDays,
      pacePerDay: 0,
      target,
      remaining,
      projectedDate: null,
      withinPlan: false,
      message: `No new problems solved yet; solve at least one to project a finish date within the plan.`
    };
  }

  const daysNeeded = Math.ceil(remaining / (solved / elapsedDays));
  const projected = addDays(clampedToday, daysNeeded);
  if (projected > ROADMAP_END) {
    return {
      available: true,
      activeDays,
      pacePerDay,
      target,
      remaining,
      projectedDate: null,
      withinPlan: false,
      message: `At ${pacePerDay} a day, ${target} will not finish by 31 Aug.`
    };
  }

  return {
    available: true,
    activeDays,
    pacePerDay,
    target,
    remaining,
    projectedDate: projected,
    withinPlan: true,
    message: `At ${pacePerDay} a day, projected to reach ${target} by ${formatDayMonth(projected)}.`
  };
}

/**
 * Daily cumulative DSA series (original target, edited target, actual solved).
 * Actual stops at `today` so future days never display flat fabricated progress.
 */
export function buildDsaChartSeries(
  today: string,
  profile: Profile,
  edits: Record<string, PlanItemEdit>,
  progress: Record<string, ProgressRecord>
): DsaChartPoint[] {
  const allDates = listDatesInRange(ROADMAP_START, ROADMAP_END);
  const monthRows = PLAN.tables.monthlyTargets.rows;

  // Build original cumulative counts across Jan..Aug from the canonical unedited daily plan
  const origCumByDate = new Map<string, number>();
  let origRunning = 0;
  for (const d of allDates) {
    if (d < '2027-08-01') {
      origRunning += getDailyPlan(d, profile, {}).newProblems.length;
    }
    origCumByDate.set(d, origRunning);
  }

  // Build edited cumulative target smoothly reflecting any monthlyTargets edits (e.g. month-01: 74 -> 80)
  const editedCumByDate = new Map<string, number>();
  let prevEndTarget = 0;
  for (let m = 0; m < 8; m++) {
    const startDate = `2027-${String(m + 1).padStart(2, '0')}-01`;
    const endDate = MONTH_ENDS[m]!;
    const row = monthRows[m]!;
    const origEnd = parseLeadingInt(row.cells[1]?.text ?? '450');
    const effEnd = typeof edits[row.id]?.target === 'number' ? edits[row.id]!.target! : origEnd;
    const isMonthEdited = effEnd !== origEnd;
    const mDates = listDatesInRange(startDate, endDate);
    const totalDays = mDates.length;

    if (!isMonthEdited && prevEndTarget === (m === 0 ? 0 : parseLeadingInt(monthRows[m - 1]!.cells[1]?.text ?? '0'))) {
      for (const d of mDates) {
        editedCumByDate.set(d, origCumByDate.get(d) ?? prevEndTarget);
      }
      prevEndTarget = origEnd;
    } else if (m === 7) {
      for (const d of mDates) {
        editedCumByDate.set(d, effEnd);
      }
      prevEndTarget = effEnd;
    } else {
      mDates.forEach((d, idx) => {
        const frac = (idx + 1) / totalDays;
        editedCumByDate.set(d, Math.round(prevEndTarget + (effEnd - prevEndTarget) * frac));
      });
      prevEndTarget = effEnd;
    }
  }

  // Precompute solved dates histogram in O(N)
  const solvedOnDate = new Map<string, number>();
  for (const p of PLAN.dsa.newProblems) {
    const rec = progress[p.id];
    if (!rec || !isSolvedStatus(rec.status)) continue;
    const d = rec.firstSolvedDate ?? rec.lastDate;
    if (!d) continue;
    const key = d < ROADMAP_START ? ROADMAP_START : d;
    solvedOnDate.set(key, (solvedOnDate.get(key) ?? 0) + 1);
  }

  let actualRunning = 0;
  return allDates.map((d) => {
    const actual = d <= today ? (actualRunning += solvedOnDate.get(d) ?? 0) : null;
    return {
      date: d,
      originalTarget: origCumByDate.get(d) ?? 0,
      editedTarget: editedCumByDate.get(d) ?? origCumByDate.get(d) ?? 0,
      actual
    };
  });
}

function minuteLevel(minutes: number): 0 | 1 | 2 | 3 | 4 {
  if (minutes <= 0) return 0;
  if (minutes <= 45) return 1;
  if (minutes <= 120) return 2;
  if (minutes <= 240) return 3;
  return 4;
}

export function buildHeatmapCells(days: Record<string, DaySummary>): HeatmapCell[] {
  const startDow = new Date(`${ROADMAP_START}T12:00:00Z`).getUTCDay(); // 5 = Fri
  const allDates = listDatesInRange(ROADMAP_START, ROADMAP_END);
  return allDates.map((date, idx) => {
    const offset = startDow + idx;
    const minutes = days[date]?.minutes ?? 0;
    return {
      date,
      minutes,
      level: minuteLevel(minutes),
      col: Math.floor(offset / 7),
      row: offset % 7
    };
  });
}

export function buildWeeklyHours(today: string, days: Record<string, DaySummary>): WeeklyHoursPoint[] {
  const currentWeek = getWeekInfo(today).weekNumber;
  const maxWeek = Math.min(35, Math.max(8, currentWeek));
  const out: WeeklyHoursPoint[] = [];
  for (let w = 1; w <= maxWeek; w++) {
    const start = w === 1 ? '2027-01-01' : addDays('2027-01-11', (w - 2) * 7);
    const endRaw = w === 1 ? '2027-01-10' : addDays(start, 6);
    const end = endRaw > ROADMAP_END ? ROADMAP_END : endRaw;
    if (start > ROADMAP_END) break;
    const mins = listDatesInRange(start, end).reduce((s, d) => s + (days[d]?.minutes ?? 0), 0);
    out.push({ weekNumber: w, label: `W${w}`, hours: Math.round((mins / 60) * 10) / 10 });
  }
  return out;
}

export function buildSundayReview(
  today: string,
  profile: Profile,
  edits: Record<string, PlanItemEdit>,
  progress: Record<string, ProgressRecord>,
  tasks: Record<string, Record<string, TaskRecord>>,
  days: Record<string, DaySummary>
): SundayReviewData {
  const summary = computeWeekSummary(today, profile, edits, progress, tasks);
  const wkDates = listDatesInRange(summary.week.start, summary.week.end);
  const minutesThisWeek = wkDates.reduce((s, d) => s + (days[d]?.minutes ?? 0), 0);
  const activeDaysThisWeek = wkDates.filter((d) => (days[d]?.completedCount ?? 0) > 0 || (days[d]?.minutes ?? 0) > 0).length;
  const dsaArea = summary.areas.find((a) => a.area === 'dsa');
  return {
    weekNumber: summary.week.weekNumber,
    weekStart: summary.week.start,
    weekEnd: summary.week.end,
    reviewKey: `review-week-${String(summary.week.weekNumber).padStart(2, '0')}`,
    minutesThisWeek,
    activeDaysThisWeek,
    dsaSolvedThisWeek: dsaArea?.done ?? 0,
    areas: summary.areas
  };
}

export function buildProgressReport(
  today: string,
  profile: Profile,
  edits: Record<string, PlanItemEdit>,
  progress: Record<string, ProgressRecord>,
  tasks: Record<string, Record<string, TaskRecord>>,
  days: Record<string, DaySummary>,
  applications: Record<string, ApplicationRecord>
): ProgressReport {
  const milestone = computeMilestoneState(today, progress, profile, edits);

  const statusSentence =
    milestone.behind > 0
      ? `${milestone.behind} DSA ${milestone.behind === 1 ? 'problem' : 'problems'} behind (${milestone.daysBehind} ${milestone.daysBehind === 1 ? 'day' : 'days'}). ${milestone.dailyNumber} a day to catch up to ${milestone.target} by ${formatDayMonth(milestone.endDate)}.`
      : milestone.solvedTotal >= milestone.target
        ? `Milestone reached: ${milestone.solvedTotal} of ${milestone.target} DSA problems solved.`
        : `On track: ${milestone.solvedTotal} of ${milestone.target} DSA problems solved. ${milestone.dailyNumber} a day keeps you on pace.`;

  const clampedToday = today < ROADMAP_START ? ROADMAP_START : today > ROADMAP_END ? ROADMAP_END : today;
  const yesterday = addDays(clampedToday, -1);
  const pastDates = yesterday >= ROADMAP_START ? listDatesInRange(ROADMAP_START, yesterday) : [];
  const currentWeek = getWeekInfo(clampedToday).weekNumber;

  let resolveTarget = 0;
  let devTarget = 0;
  let recTarget = 0;
  let coreTarget = 0;
  let aptTarget = 0;

  for (const d of pastDates) {
    resolveTarget += d >= '2027-08-01' ? 2 : isSunday(d) ? 5 : 1;
    const dp = getDailyPlan(d, profile, edits);
    devTarget += dp.devVideos.length;
    if (dp.recording) recTarget += 1;
    for (const s of dp.shortItems) {
      if (s.area === 'coreCs') coreTarget += 1;
      if (s.area === 'aptitude') aptTarget += 1;
    }
  }

  let sqlTarget = 0;
  let appsTarget = 0;
  for (let w = 1; w < currentWeek && w <= 17; w++) {
    const sqlRow = PLAN.tables.sqlAndAptitude.rows[w - 1];
    if (sqlRow) sqlTarget = Math.max(sqlTarget, Number(sqlRow.cells[1]?.text ?? 0));
    const wkRow = PLAN.tables.weekByWeek.rows[w - 1];
    const applyTxt = (wkRow?.cells[6]?.text ?? '').trim();
    if (/^\d+$/.test(applyTxt)) appsTarget += Number(applyTxt);
  }

  // Count completed work per area without double counting
  let resolveDatesCount = 0;
  let devDoneProg = 0;
  let recDoneProg = 0;
  const coreDoneIds = new Set<string>();
  for (const [id, rec] of Object.entries(progress)) {
    if (rec.firstSolvedDate && rec.reSolveDates) {
      resolveDatesCount += rec.reSolveDates.filter((d) => d > rec.firstSolvedDate! && d <= clampedToday).length;
    }
    if (id.startsWith('dev-lec-') && (rec.status === 'done' || isSolvedStatus(rec.status))) {
      devDoneProg += 1;
    }
    if (id.startsWith('rec-') && rec.status === 'done') {
      recDoneProg += 1;
    }
    if (id.startsWith('corecs-') && rec.status === 'done') {
      coreDoneIds.add(id);
    }
  }

  let resolveDoneTasks = 0;
  let devDoneTasks = 0;
  let recDoneTasks = 0;
  let coreDoneTasks = 0;
  let aptDoneTasks = 0;
  let sqlDoneTasks = 0;
  for (const [d, map] of Object.entries(tasks)) {
    if (d > clampedToday) continue;
    for (const t of Object.values(map)) {
      if (t.state !== 'done' || t.area === 'custom') continue;
      if (t.area === 'resolve') resolveDoneTasks += 1;
      else if (t.area === 'development') devDoneTasks += 1;
      else if (t.area === 'recording') recDoneTasks += 1;
      else if (t.area === 'coreCs' && (!t.sourceId || !coreDoneIds.has(t.sourceId))) coreDoneTasks += 1;
      else if (t.area === 'aptitude') aptDoneTasks += 1;
      else if (t.area === 'sql') sqlDoneTasks += 1;
    }
  }

  const sentAppsCount = Object.values(applications).filter((a) => a.stage !== 'To apply').length;

  const areaGaps: AreaGapRow[] = [
    {
      area: 'dsa',
      label: 'DSA new',
      targetByToday: milestone.dueByYesterday,
      done: milestone.solvedTotal,
      gap: milestone.solvedTotal - milestone.dueByYesterday
    },
    {
      area: 'resolve',
      label: 'Re-solves',
      targetByToday: resolveTarget,
      done: Math.max(resolveDatesCount, resolveDoneTasks),
      gap: Math.max(resolveDatesCount, resolveDoneTasks) - resolveTarget
    },
    {
      area: 'development',
      label: 'Development',
      targetByToday: devTarget,
      done: Math.max(devDoneProg, devDoneTasks),
      gap: Math.max(devDoneProg, devDoneTasks) - devTarget
    },
    {
      area: 'recording',
      label: 'Recording',
      targetByToday: recTarget,
      done: Math.max(recDoneProg, recDoneTasks),
      gap: Math.max(recDoneProg, recDoneTasks) - recTarget
    },
    {
      area: 'coreCs',
      label: 'Core CS',
      targetByToday: coreTarget,
      done: coreDoneIds.size + coreDoneTasks,
      gap: coreDoneIds.size + coreDoneTasks - coreTarget
    },
    {
      area: 'aptitude',
      label: 'Aptitude',
      targetByToday: aptTarget,
      done: aptDoneTasks,
      gap: aptDoneTasks - aptTarget
    },
    {
      area: 'sql',
      label: 'SQL',
      targetByToday: sqlTarget,
      done: sqlDoneTasks,
      gap: sqlDoneTasks - sqlTarget
    },
    {
      area: 'applications',
      label: 'Applications',
      targetByToday: appsTarget,
      done: sentAppsCount,
      gap: sentAppsCount - appsTarget
    }
  ];

  const chartSeries = buildDsaChartSeries(clampedToday, profile, edits, progress);
  const hasEditedTarget = chartSeries.some((p) => p.editedTarget !== p.originalTarget);
  const heatmap = buildHeatmapCells(days);
  const weeklyHours = buildWeeklyHours(clampedToday, days);

  const sortedDayEntries = Object.entries(days).sort(([a], [b]) => a.localeCompare(b));
  const aptitudeAccuracy = sortedDayEntries
    .filter(([, d]) => typeof d.aptitudeAccuracy === 'number')
    .map(([date, d]) => ({ date, value: d.aptitudeAccuracy! }));
  const mockScores = sortedDayEntries
    .filter(([, d]) => typeof d.mockScore === 'number')
    .map(([date, d]) => ({ date, value: d.mockScore! }));
  const fillerWords = sortedDayEntries
    .filter(([, d]) => typeof d.fillerWpm === 'number')
    .map(([date, d]) => ({ date, value: d.fillerWpm! }));

  const milestones: MilestoneRow[] = PLAN.tables.monthlyTargets.rows.map((row, idx) => {
    const orig = parseLeadingInt(row.cells[1]?.text ?? '450');
    const eff = typeof edits[row.id]?.target === 'number' ? edits[row.id]!.target! : orig;
    return {
      id: row.id,
      monthLabel: row.cells[0]?.text ?? '',
      endDate: MONTH_ENDS[idx] ?? ROADMAP_END,
      originalTarget: orig,
      effectiveTarget: eff,
      isEdited: eff !== orig,
      milestoneText: row.cells[6]?.text ?? '',
      sqlTarget: row.cells[2]?.text ?? '0',
      aptTarget: row.cells[3]?.text ?? '0',
      mocksTarget: row.cells[4]?.text ?? '0',
      appsTarget: row.cells[5]?.text ?? '0',
      reached: milestone.solvedTotal >= eff
    };
  });

  const forecast = computeForecast(clampedToday, days, progress, edits);
  const sundayReview = buildSundayReview(clampedToday, profile, edits, progress, tasks, days);

  return {
    statusSentence,
    areaGaps,
    chartSeries,
    hasEditedTarget,
    heatmap,
    weeklyHours,
    aptitudeAccuracy,
    mockScores,
    fillerWords,
    milestones,
    forecast,
    sundayReview
  };
}