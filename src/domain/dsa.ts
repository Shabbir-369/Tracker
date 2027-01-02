import { A2Z_CATALOGUE, PLAN } from '../plan';
import type { PlanDsaProblem } from '../plan';
import { addDays, diffDays, formatProblemTitle, getWeekInfo, isSolvedStatus } from './calculations';
import type { AttemptRecord, CustomItem, PlanItemEdit, ProgressRecord, ProgressStatus } from './types';

export interface UnifiedProblem {
  id: string;
  number: number | null;
  title: string;
  displayTitle: string;
  topic: string;
  url?: string;
  youtubeUrl?: string;
  difficulty?: string;
  month?: string;
  isoDate?: string;
  weekNumber?: number;
  source: 'plan' | 'custom' | 'striver';
}

export function extractLeetCodeSlug(url: string | undefined): string | null {
  if (!url) return null;
  const m = /leetcode\.com\/problems\/([^/?#]+)/i.exec(url);
  return m?.[1] ? m[1].toLowerCase() : null;
}

const PLAN_BY_ID = new Map<string, PlanDsaProblem>(PLAN.dsa.newProblems.map((p) => [p.id, p]));
const PLAN_BY_SLUG = new Map<string, PlanDsaProblem>();
for (const p of PLAN.dsa.newProblems) {
  const s = extractLeetCodeSlug(p.url);
  if (s && !PLAN_BY_SLUG.has(s)) PLAN_BY_SLUG.set(s, p);
}

export function toUnifiedPlanProblem(p: PlanDsaProblem): UnifiedProblem {
  const weekNumber = p.isoDate ? getWeekInfo(p.isoDate).weekNumber : undefined;
  return {
    id: p.id,
    number: p.number,
    title: p.title,
    displayTitle: formatProblemTitle(p),
    topic: p.topic,
    url: p.url,
    month: p.month,
    isoDate: p.isoDate ?? undefined,
    weekNumber,
    source: 'plan'
  };
}

export function getCanonicalProblems(): UnifiedProblem[] {
  return PLAN.dsa.newProblems.map(toUnifiedPlanProblem);
}

export function getCustomProblems(custom: Record<string, CustomItem>): UnifiedProblem[] {
  return Object.values(custom)
    .filter((c) => c.area === 'dsa')
    .sort((a, b) => a.createdAt - b.createdAt)
    .map((c) => {
      const numMatch = /leetcode\.com\/problems/i.test(c.url ?? '') ? /^LC\s*(\d+)/i.exec(c.title) : /^LC\s*(\d+)/i.exec(c.title);
      const number = numMatch ? Number(numMatch[1]) : null;
      return {
        id: c.id,
        number,
        title: c.title,
        displayTitle: number ? formatProblemTitle({ number, title: c.title.replace(/^LC\s*\d+:\s*/i, '') }) : c.title,
        topic: c.note?.trim() || 'Custom',
        url: c.url,
        source: 'custom' as const
      };
    });
}

export interface A2zEntry {
  id: number;
  problem_name: string;
  topic: string;
  difficulty: string;
  leetcode_url: string;
  youtube_url: string;
}

/**
 * Bundled A2Z catalogue (474 entries). Links matching a canonical roadmap LeetCode slug
 * reuse the canonical problem ID so one progress record serves every view.
 */
export function getStriverCatalogueProblems(): UnifiedProblem[] {
  const raw = A2Z_CATALOGUE as readonly A2zEntry[];
  return raw.map((entry) => {
    const slug = extractLeetCodeSlug(entry.leetcode_url);
    const match = slug ? PLAN_BY_SLUG.get(slug) : undefined;
    if (match) {
      return {
        ...toUnifiedPlanProblem(match),
        topic: entry.topic,
        difficulty: entry.difficulty,
        youtubeUrl: entry.youtube_url || undefined,
        source: 'striver' as const
      };
    }
    return {
      id: `a2z-${entry.id}`,
      number: null,
      title: entry.problem_name,
      displayTitle: entry.problem_name,
      topic: entry.topic,
      url: entry.leetcode_url || undefined,
      youtubeUrl: entry.youtube_url || undefined,
      difficulty: entry.difficulty,
      source: 'striver' as const
    };
  });
}

export function findUnifiedProblemById(
  id: string,
  custom: Record<string, CustomItem>
): UnifiedProblem | null {
  const planP = PLAN_BY_ID.get(id);
  if (planP) return toUnifiedPlanProblem(planP);
  const cust = custom[id];
  if (cust) {
    return getCustomProblems({ [id]: cust })[0] ?? null;
  }
  const striver = getStriverCatalogueProblems().find((p) => p.id === id);
  return striver ?? null;
}

export interface RevisionItem {
  problem: UnifiedProblem;
  dueDate: string;
  intervalDays: number;
  reason: 'failure' | '3d' | '7d' | '21d';
  overdueDays: number;
  lastDate: string;
}

/**
 * Revise queue: solved problems due after 3, 7, and 21 days; sooner (1 day) after failure/attempted.
 */
export function getDueRevisions(
  progress: Record<string, ProgressRecord>,
  custom: Record<string, CustomItem>,
  today: string
): RevisionItem[] {
  const out: RevisionItem[] = [];
  for (const [id, rec] of Object.entries(progress)) {
    if (!rec) continue;
    // Never-solved attempted problems stay in Up next as "Retry", never in Revise.
    const everSolved = Boolean(rec.firstSolvedDate) || isSolvedStatus(rec.status);
    if (!everSolved) continue;
    const isFailedResolve = rec.status === 'attempted';

    const prob = findUnifiedProblemById(id, custom);
    if (!prob) continue;

    let intervalDays = 3;
    let reason: RevisionItem['reason'] = '3d';
    let baseDate = rec.lastDate ?? rec.firstSolvedDate ?? today;

    if (isFailedResolve) {
      intervalDays = 1;
      reason = 'failure';
      baseDate = rec.lastDate ?? today;
    } else {
      const resolveDates = (rec.reSolveDates ?? []).filter(
        (d) => !rec.firstSolvedDate || d > rec.firstSolvedDate
      ).sort();
      if (resolveDates.length >= 2) {
        intervalDays = 21;
        reason = '21d';
        baseDate = resolveDates[resolveDates.length - 1]!;
      } else if (resolveDates.length === 1) {
        intervalDays = 7;
        reason = '7d';
        baseDate = resolveDates[0]!;
      } else {
        intervalDays = 3;
        reason = '3d';
        baseDate = rec.firstSolvedDate ?? rec.lastDate ?? today;
      }
    }

    const dueDate = addDays(baseDate, intervalDays);
    if (dueDate <= today) {
      out.push({
        problem: prob,
        dueDate,
        intervalDays,
        reason,
        overdueDays: Math.max(0, diffDays(today, dueDate)),
        lastDate: baseDate
      });
    }
  }
  // Failed re-solves first, then oldest due date first.
  return out.sort((a, b) => {
    const aFail = a.reason === 'failure' ? 0 : 1;
    const bFail = b.reason === 'failure' ? 0 : 1;
    if (aFail !== bFail) return aFail - bFail;
    return a.dueDate.localeCompare(b.dueDate) || a.problem.displayTitle.localeCompare(b.problem.displayTitle);
  });
}

export interface RoadmapTopicGroup {
  topic: string;
  problems: UnifiedProblem[];
  solved: number;
}

export interface RoadmapBucketGroup {
  key: string;
  label: string;
  topics: RoadmapTopicGroup[];
  solved: number;
  total: number;
}

export interface RoadmapMonthGroup {
  month: string;
  monthRowId: string;
  label: string;
  buckets: RoadmapBucketGroup[];
  solved: number;
  total: number;
  originalTotal: number;
}

const MONTH_LABELS: Record<string, string> = {
  '2027-01': 'January 2027',
  '2027-02': 'February 2027',
  '2027-03': 'March 2027',
  '2027-04': 'April 2027',
  '2027-05': 'May 2027',
  '2027-06': 'June 2027',
  '2027-07': 'July 2027'
};

export function buildRoadmapGroups(
  progress: Record<string, ProgressRecord>,
  edits: Record<string, PlanItemEdit> = {}
): RoadmapMonthGroup[] {
  const monthOrder = ['2027-01', '2027-02', '2027-03', '2027-04', '2027-05', '2027-06', '2027-07'];
  const monthMap = new Map<string, Map<string, { label: string; topicMap: Map<string, UnifiedProblem[]> }>>();

  for (const p of PLAN.dsa.newProblems) {
    const m = p.month || '2027-01';
    if (!monthMap.has(m)) monthMap.set(m, new Map());
    const bMap = monthMap.get(m)!;
    const bKey = p.scheduleId;
    if (!bMap.has(bKey)) {
      bMap.set(bKey, { label: p.scheduleLabel || p.isoDate || bKey, topicMap: new Map() });
    }
    const tMap = bMap.get(bKey)!.topicMap;
    if (!tMap.has(p.topic)) tMap.set(p.topic, []);
    tMap.get(p.topic)!.push(toUnifiedPlanProblem(p));
  }

  const out: RoadmapMonthGroup[] = [];
  for (let idx = 0; idx < monthOrder.length; idx++) {
    const m = monthOrder[idx]!;
    const monthRowId = `month-${String(idx + 1).padStart(2, '0')}`;
    const bMap = monthMap.get(m);
    if (!bMap) continue;
    const buckets: RoadmapBucketGroup[] = [];
    let mSolved = 0;
    let mOriginalTotal = 0;
    for (const [bKey, entry] of bMap.entries()) {
      const topics: RoadmapTopicGroup[] = [];
      let bSolved = 0;
      let bTotal = 0;
      for (const [topic, problems] of entry.topicMap.entries()) {
        const solved = problems.filter((pr) => isSolvedStatus(progress[pr.id]?.status)).length;
        topics.push({ topic, problems, solved });
        bSolved += solved;
        bTotal += problems.length;
      }
      buckets.push({ key: bKey, label: entry.label, topics, solved: bSolved, total: bTotal });
      mSolved += bSolved;
      mOriginalTotal += bTotal;
    }
    const editedTarget = edits[monthRowId]?.target;
    out.push({
      month: m,
      monthRowId,
      label: MONTH_LABELS[m] ?? m,
      buckets,
      solved: mSolved,
      originalTotal: mOriginalTotal,
      total: typeof editedTarget === 'number' ? editedTarget : mOriginalTotal
    });
  }
  return out;
}

export interface HistoryEntry {
  sourceId: string;
  attemptId: string;
  problemTitle: string;
  topic: string;
  date: string;
  status: ProgressStatus;
  minutes: number;
  note?: string;
  mistake?: string;
  isResolve?: boolean;
  legacy?: boolean;
}

export function buildHistoryList(
  progress: Record<string, ProgressRecord>,
  custom: Record<string, CustomItem>
): HistoryEntry[] {
  const out: HistoryEntry[] = [];
  for (const [sourceId, rec] of Object.entries(progress)) {
    if (!rec) continue;
    const prob = findUnifiedProblemById(sourceId, custom);
    if (!prob && !sourceId.startsWith('lc-') && !sourceId.startsWith('a2z-')) continue;
    const title = prob?.displayTitle ?? sourceId;
    const topic = prob?.topic ?? 'DSA';

    if (rec.attemptLog && rec.attemptLog.length > 0) {
      for (const a of rec.attemptLog) {
        out.push({
          sourceId,
          attemptId: a.id,
          problemTitle: title,
          topic,
          date: a.date,
          status: a.status,
          minutes: a.minutes,
          note: a.note,
          mistake: a.mistake,
          isResolve: a.isResolve
        });
      }
    } else if (rec.attempts > 0 || rec.lastDate || rec.firstSolvedDate) {
      out.push({
        sourceId,
        attemptId: `legacy-${sourceId}`,
        problemTitle: title,
        topic,
        date: rec.lastDate ?? rec.firstSolvedDate ?? '',
        status: rec.status,
        minutes: rec.minutes,
        note: rec.note,
        mistake: rec.mistake,
        legacy: true
      });
    }
  }
  return out.sort((a, b) => b.date.localeCompare(a.date) || b.attemptId.localeCompare(a.attemptId));
}

export function recomputeProgressFromAttempts(
  attemptLog: AttemptRecord[],
  existingNote?: string,
  existingMistake?: string
): ProgressRecord | null {
  if (attemptLog.length === 0) return null;
  const sorted = [...attemptLog].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  const solvedDates = sorted.filter((a) => isSolvedStatus(a.status)).map((a) => a.date);
  const firstSolvedDate = solvedDates[0];
  const reSolveDates = firstSolvedDate
    ? [...new Set(solvedDates.filter((d) => d > firstSolvedDate))]
    : [];
  const last = sorted[sorted.length - 1]!;
  const totalMinutes = sorted.reduce((s, a) => s + Math.max(0, a.minutes), 0);
  const note = [...sorted].reverse().find((a) => a.note)?.note ?? existingNote;
  const mistake = [...sorted].reverse().find((a) => a.mistake)?.mistake ?? existingMistake;

  return {
    status: last.status,
    ...(firstSolvedDate ? { firstSolvedDate } : {}),
    lastDate: last.date,
    attempts: sorted.length,
    minutes: totalMinutes,
    ...(note ? { note } : {}),
    ...(mistake ? { mistake } : {}),
    ...(reSolveDates.length > 0 ? { reSolveDates } : {}),
    attemptLog: sorted,
    updatedAt: Date.now()
  };
}

export function statusLabel(status: ProgressStatus | undefined): string {
  switch (status) {
    case 'solved':
      return 'Solved';
    case 'solved_help':
      return 'Solved with help';
    case 'attempted':
      return 'Attempted';
    case 'done':
      return 'Done';
    case 'skipped':
      return 'Skipped';
    default:
      return 'Not started';
  }
}
