import type { DsaProblemRef, PlanSeed } from '../types/plan';
import type { DailyLog, LogsCollection } from '../types/logs';
import type {
  CurriculumProblem,
  CurriculumTree,
  ProblemStatus,
  SessionRecord,
  StatusSemantic,
} from '../types/tracker';
import { addDaysIST, daysBetweenIST, isSundayIST, toISTDateKey } from './dates';

export const PLACEMENT_PLAN_TOPIC_ID = 'placement_plan';
export const PLACEMENT_PLAN_SUBTOPIC_ID = 'placement_plan_extra';
export const PLACEMENT_PLAN_SOURCE = 'placement-plan';

/**
 * Extracts a normalized LeetCode problem slug from a URL or raw slug/title string.
 */
export function extractSlug(urlOrSlug: string | undefined | null): string {
  if (!urlOrSlug) return '';
  const raw = urlOrSlug.trim().toLowerCase();
  const match = raw.match(/leetcode\.com\/problems\/([^/?#]+)/);
  if (match && match[1]) {
    return match[1].replace(/\/+$/, '');
  }
  // Normalize plain names like "1. Two Sum" or "Two Sum" into "two-sum"
  return raw
    .replace(/^\d+\.\s*/, '')
    .replace(/^\/+|\/+$/g, '')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Resolves a status label to its semantic role using `settings/statusSemantics`.
 */
export function getStatusSemantic(
  status: ProblemStatus | string | null | undefined,
  semantics: Record<string, StatusSemantic>
): StatusSemantic {
  if (!status) return 'neutral';
  return semantics[status] ?? 'neutral';
}

/**
 * Both `solved` and `solved_hint` semantics count toward solved totals.
 */
export function isCountedSolved(
  status: ProblemStatus | string | null | undefined,
  semantics: Record<string, StatusSemantic>
): boolean {
  const sem = getStatusSemantic(status, semantics);
  return sem === 'solved' || sem === 'solved_hint';
}

export function isHintFreeSolved(
  status: ProblemStatus | string | null | undefined,
  semantics: Record<string, StatusSemantic>
): boolean {
  return getStatusSemantic(status, semantics) === 'solved';
}

export function isFailureStatus(
  status: ProblemStatus | string | null | undefined,
  semantics: Record<string, StatusSemantic>
): boolean {
  const sem = getStatusSemantic(status, semantics);
  return sem === 'attempted' || sem === 'revisit';
}

export interface IndexedCurriculumProblem {
  topicId: string;
  topicName: string;
  subtopicId: string;
  subtopicName: string;
  problemId: string;
  problem: CurriculumProblem;
  slug: string;
}

/**
 * Builds a slug -> problem index across the curriculum.
 */
export function indexCurriculumBySlug(
  curriculum: CurriculumTree
): Map<string, IndexedCurriculumProblem> {
  const map = new Map<string, IndexedCurriculumProblem>();
  for (const [topicId, topic] of Object.entries(curriculum || {})) {
    for (const [subtopicId, sub] of Object.entries(topic.subtopics || {})) {
      for (const [problemId, problem] of Object.entries(sub.problems || {})) {
        const slug = extractSlug(problem.link) || extractSlug(problem.name);
        if (slug && !map.has(slug)) {
          map.set(slug, {
            topicId,
            topicName: topic.name,
            subtopicId,
            subtopicName: sub.name,
            problemId,
            problem,
            slug,
          });
        }
      }
    }
  }
  return map;
}

/**
 * Collects all unique problems from plan-seed.json (excluding resolveOnly August list).
 */
export function collectPlanProblems(plan: PlanSeed): DsaProblemRef[] {
  const seen = new Set<string>();
  const out: DsaProblemRef[] = [];
  const push = (p: DsaProblemRef) => {
    const slug = extractSlug(p.slug || p.url);
    if (!slug || seen.has(slug)) return;
    seen.add(slug);
    out.push({ ...p, slug });
  };

  for (const d of plan.dsaDaily || []) {
    for (const p of d.problems || []) push(p);
  }
  for (const w of plan.dsaWeekly || []) {
    for (const p of w.problems || []) push(p);
  }
  for (const m of plan.dsaMonthly || []) {
    if (m.resolveOnly) continue;
    for (const p of m.problems || []) push(p);
  }
  return out;
}

/**
 * Ensures any plan problem missing from the A2Z curriculum is placed under
 * a custom topic "Placement Plan" (source: 'placement-plan') that survives A2Z sync.
 */
export function buildMissingPlacementPlanAdditions(
  curriculum: CurriculumTree,
  plan: PlanSeed,
  defaultStatus: string = 'Not Touched',
  nowMs: number = Date.now()
): CurriculumTree | null {
  const bySlug = indexCurriculumBySlug(curriculum);
  const planProblems = collectPlanProblems(plan);
  const missing = planProblems.filter((p) => !bySlug.has(p.slug));
  if (missing.length === 0) return null;

  const existingTopic = curriculum[PLACEMENT_PLAN_TOPIC_ID];
  const existingSub = existingTopic?.subtopics?.[PLACEMENT_PLAN_SUBTOPIC_ID];
  const existingProblems: Record<string, CurriculumProblem> = {
    ...(existingSub?.problems || {}),
  };

  let nextOrder = Object.keys(existingProblems).length + 1;
  let added = 0;

  for (const ref of missing) {
    const pid = `pp_${ref.slug.replace(/[^a-z0-9_-]/g, '_')}`;
    if (existingProblems[pid]) continue;
    const prettyName = ref.slug
      .split('-')
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');
    existingProblems[pid] = {
      name: `${ref.number}. ${prettyName}`,
      difficulty: 'Medium',
      link: ref.url,
      tags: ['placement-plan'],
      notes: '',
      order: nextOrder++,
      source: PLACEMENT_PLAN_SOURCE,
      latestStatus: defaultStatus,
      createdAt: nowMs,
      updatedAt: nowMs,
    };
    added++;
  }

  if (added === 0) return null;

  return {
    ...curriculum,
    [PLACEMENT_PLAN_TOPIC_ID]: {
      name: existingTopic?.name || 'Placement Plan',
      order: existingTopic?.order ?? Object.keys(curriculum).length + 1,
      source: PLACEMENT_PLAN_SOURCE,
      createdAt: existingTopic?.createdAt ?? nowMs,
      updatedAt: nowMs,
      subtopics: {
        ...(existingTopic?.subtopics || {}),
        [PLACEMENT_PLAN_SUBTOPIC_ID]: {
          name: existingSub?.name || 'Plan Additions',
          order: existingSub?.order ?? 1,
          source: PLACEMENT_PLAN_SOURCE,
          problems: existingProblems,
          createdAt: existingSub?.createdAt ?? nowMs,
          updatedAt: nowMs,
        },
      },
    },
  };
}

export interface DuplicateGroup {
  slug: string;
  canonical: IndexedCurriculumProblem;
  duplicates: IndexedCurriculumProblem[];
  affectedSessionCount: number;
}

/**
 * Finds duplicate problems in the curriculum (e.g., caused by the earlier timer slug bug)
 * that share the same normalized slug.
 */
export function findDuplicateProblems(
  curriculum: CurriculumTree,
  sessions: Record<string, SessionRecord>
): DuplicateGroup[] {
  const groups = new Map<string, IndexedCurriculumProblem[]>();

  for (const [topicId, topic] of Object.entries(curriculum || {})) {
    for (const [subtopicId, sub] of Object.entries(topic.subtopics || {})) {
      for (const [problemId, problem] of Object.entries(sub.problems || {})) {
        const slug = extractSlug(problem.link) || extractSlug(problem.name);
        if (!slug) continue;
        const list = groups.get(slug) ?? [];
        list.push({
          topicId,
          topicName: topic.name,
          subtopicId,
          subtopicName: sub.name,
          problemId,
          problem,
          slug,
        });
        groups.set(slug, list);
      }
    }
  }

  const sessionCountByPid = new Map<string, number>();
  for (const s of Object.values(sessions || {})) {
    if (s && !s.deletedAt && s.problemId) {
      sessionCountByPid.set(
        s.problemId,
        (sessionCountByPid.get(s.problemId) ?? 0) + 1
      );
    }
  }

  const out: DuplicateGroup[] = [];
  for (const [slug, items] of groups) {
    if (items.length < 2) continue;
    // Prefer official A2Z problem, then non-pp_ id, then most sessions
    items.sort((a, b) => {
      const aOfficial = a.problem.source === 'tuf-a2z' ? 0 : 1;
      const bOfficial = b.problem.source === 'tuf-a2z' ? 0 : 1;
      if (aOfficial !== bOfficial) return aOfficial - bOfficial;
      const aPp = a.problemId.startsWith('pp_') ? 1 : 0;
      const bPp = b.problemId.startsWith('pp_') ? 1 : 0;
      if (aPp !== bPp) return aPp - bPp;
      return (
        (sessionCountByPid.get(b.problemId) ?? 0) -
        (sessionCountByPid.get(a.problemId) ?? 0)
      );
    });
    const canonical = items[0]!;
    const duplicates = items.slice(1);
    const affectedSessionCount = duplicates.reduce(
      (sum, d) => sum + (sessionCountByPid.get(d.problemId) ?? 0),
      0
    );
    out.push({ slug, canonical, duplicates, affectedSessionCount });
  }

  return out;
}

/**
 * Merges duplicate problems into their canonical entries without losing any sessions.
 */
export function buildMergedCurriculumAndSessions(
  curriculum: CurriculumTree,
  sessions: Record<string, SessionRecord>,
  groups: DuplicateGroup[],
  semantics: Record<string, StatusSemantic>,
  defaultStatus: string = 'Not Touched'
): { curriculum: CurriculumTree; sessions: Record<string, SessionRecord> } {
  const nextCurr: CurriculumTree = JSON.parse(JSON.stringify(curriculum)) as CurriculumTree;
  const nextSessions: Record<string, SessionRecord> = JSON.parse(
    JSON.stringify(sessions)
  ) as Record<string, SessionRecord>;

  const remap = new Map<string, IndexedCurriculumProblem>();
  for (const g of groups) {
    for (const dup of g.duplicates) {
      remap.set(dup.problemId, g.canonical);
      const probs = nextCurr[dup.topicId]?.subtopics?.[dup.subtopicId]?.problems;
      if (probs) {
        delete probs[dup.problemId];
      }
    }
  }

  for (const [sid, s] of Object.entries(nextSessions)) {
    if (s.problemId && remap.has(s.problemId)) {
      const target = remap.get(s.problemId)!;
      nextSessions[sid] = {
        ...s,
        problemId: target.problemId,
        topicId: target.topicId,
        subtopicId: target.subtopicId,
        topicName: target.topicName,
        subtopicName: target.subtopicName,
        problemName: target.problem.name,
        updatedAt: Date.now(),
      };
    }
  }

  // Recompute latestStatus for affected canonical problems
  const summaries = summarizeProblemSessions(nextSessions, semantics);
  for (const g of groups) {
    const summary = summaries.get(g.canonical.problemId);
    const prob =
      nextCurr[g.canonical.topicId]?.subtopics?.[g.canonical.subtopicId]?.problems?.[
        g.canonical.problemId
      ];
    if (prob) {
      prob.latestStatus = summary?.latestStatus ?? defaultStatus;
    }
  }

  return { curriculum: nextCurr, sessions: nextSessions };
}

export interface ProblemAttemptSummary {
  problemId: string;
  firstSolvedDate: string | null;
  latestDate: string;
  latestStatus: ProblemStatus;
  solveCount: number;
  hasHintFreeSolve: boolean;
  isResolve: boolean;
  needsRevisit: boolean;
}

/**
 * Summarizes active (non-deleted) problem sessions up to `upToDate` (optional YYYY-MM-DD IST).
 * Once solved (`firstSolvedDate !== null`), a problem stays solved; `needsRevisit` is a separate flag.
 * A re-solve is an attempt on a later IST day than the first solved day and never counts as new.
 */
export function summarizeProblemSessions(
  sessions: Record<string, SessionRecord>,
  semantics: Record<string, StatusSemantic>,
  upToDate?: string
): Map<string, ProblemAttemptSummary> {
  const byProblem = new Map<string, SessionRecord[]>();

  for (const s of Object.values(sessions || {})) {
    if (!s || s.deletedAt || s.type !== 'problem' || !s.problemId) continue;
    if (upToDate && toISTDateKey(Number(s.startedAt)) > upToDate) continue;
    const list = byProblem.get(s.problemId) ?? [];
    list.push(s);
    byProblem.set(s.problemId, list);
  }

  const result = new Map<string, ProblemAttemptSummary>();

  for (const [problemId, list] of byProblem) {
    list.sort((a, b) => Number(a.startedAt) - Number(b.startedAt));
    let firstSolvedDate: string | null = null;
    let latestDate = toISTDateKey(Number(list[0]!.startedAt));
    let latestStatus: ProblemStatus = list[0]!.status || '';
    let hasHintFreeSolve = false;
    const distinctSolveDays = new Set<string>();

    for (const s of list) {
      const d = toISTDateKey(Number(s.startedAt));
      latestDate = d;
      latestStatus = s.status || latestStatus;
      if (isCountedSolved(s.status, semantics)) {
        if (!firstSolvedDate) firstSolvedDate = d;
        distinctSolveDays.add(d);
        if (isHintFreeSolved(s.status, semantics)) hasHintFreeSolve = true;
      }
    }

    result.set(problemId, {
      problemId,
      firstSolvedDate,
      latestDate,
      latestStatus,
      solveCount: distinctSolveDays.size,
      hasHintFreeSolve,
      isResolve: distinctSolveDays.size > 1,
      needsRevisit: getStatusSemantic(latestStatus, semantics) === 'revisit',
    });
  }

  return result;
}

/**
 * Counts unique new problems solved (semantics: `solved` or `solved_hint`) up to `upToDate`.
 * Once solved, it stays solved; re-solving on a later day never raises this count.
 */
export function countUniqueNewProblemsSolved(
  sessions: Record<string, SessionRecord>,
  semantics: Record<string, StatusSemantic>,
  upToDate?: string
): number {
  const summaries = summarizeProblemSessions(sessions, semantics, upToDate);
  let count = 0;
  for (const summary of summaries.values()) {
    if (summary.firstSolvedDate !== null) {
      count++;
    }
  }
  return count;
}

export interface UnifiedProblemStatusEntry {
  problemId: string;
  isSolved: boolean;
  needsRevisit: boolean;
  effectiveStatus: string;
}

export interface UnifiedProblemStatusOverview {
  totalProblems: number;
  solvedCount: number;
  hintFreeCount: number;
  revisitCount: number;
  statusCounts: Record<string, number>;
  byProblemId: Map<string, UnifiedProblemStatusEntry>;
}

/**
 * Single source of truth used by DSA, Today, Progress, and Status Mix.
 * Includes problems with no curriculum entry and keeps solved problems solved even if marked Revisit.
 */
export function computeProblemStatusOverview(
  curriculum: CurriculumTree,
  sessions: Record<string, SessionRecord>,
  semantics: Record<string, StatusSemantic>,
  statuses: string[],
  upToDate?: string
): UnifiedProblemStatusOverview {
  const summaries = summarizeProblemSessions(sessions, semantics, upToDate);
  const defaultStatus = statuses[0] || 'Not Touched';
  const solvedLabel =
    statuses.find((st) => getStatusSemantic(st, semantics) === 'solved') || 'Solved';
  const solvedHintLabel =
    statuses.find((st) => getStatusSemantic(st, semantics) === 'solved_hint') || solvedLabel;

  const statusCounts: Record<string, number> = {};
  const byProblemId = new Map<string, UnifiedProblemStatusEntry>();
  const seen = new Set<string>();

  const record = (problemId: string, fallbackStatus?: string) => {
    if (seen.has(problemId)) return;
    seen.add(problemId);
    const sum = summaries.get(problemId);
    const isSolved = sum ? sum.firstSolvedDate !== null : false;
    const needsRevisit = sum
      ? sum.needsRevisit
      : getStatusSemantic(fallbackStatus, semantics) === 'revisit';

    const effectiveStatus = isSolved
      ? sum!.hasHintFreeSolve
        ? solvedLabel
        : solvedHintLabel
      : sum?.latestStatus || fallbackStatus || defaultStatus;

    byProblemId.set(problemId, { problemId, isSolved, needsRevisit, effectiveStatus });
    statusCounts[effectiveStatus] = (statusCounts[effectiveStatus] || 0) + 1;
  };

  for (const t of Object.values(curriculum || {})) {
    for (const s of Object.values(t.subtopics || {})) {
      for (const [pid, p] of Object.entries(s.problems || {})) {
        record(pid, p.latestStatus);
      }
    }
  }
  for (const pid of summaries.keys()) {
    record(pid);
  }

  let solvedCount = 0;
  let hintFreeCount = 0;
  let revisitCount = 0;
  for (const entry of byProblemId.values()) {
    if (entry.isSolved) solvedCount++;
    if (entry.needsRevisit) revisitCount++;
  }
  for (const sum of summaries.values()) {
    if (sum.firstSolvedDate !== null && sum.hasHintFreeSolve) hintFreeCount++;
  }

  return {
    totalProblems: byProblemId.size,
    solvedCount,
    hintFreeCount,
    revisitCount,
    statusCounts,
    byProblemId,
  };
}

/**
 * Counts how many new problems vs re-solves were solved on a specific IST date.
 */
export function countDsaActivityOnDate(
  dateKey: string,
  sessions: Record<string, SessionRecord>,
  semantics: Record<string, StatusSemantic>
): { newSolvedCount: number; resolveCount: number } {
  const summaries = summarizeProblemSessions(sessions, semantics);
  const newSolved = new Set<string>();
  const resolved = new Set<string>();

  for (const s of Object.values(sessions || {})) {
    if (!s || s.deletedAt || s.type !== 'problem' || !s.problemId) continue;
    if (!isCountedSolved(s.status, semantics)) continue;
    const d = toISTDateKey(Number(s.startedAt));
    if (d !== dateKey) continue;

    const sum = summaries.get(s.problemId);
    if (sum && sum.firstSolvedDate === dateKey) {
      newSolved.add(s.problemId);
    } else if (sum && sum.firstSolvedDate && sum.firstSolvedDate < dateKey) {
      resolved.add(s.problemId);
    }
  }

  return { newSolvedCount: newSolved.size, resolveCount: resolved.size };
}

/**
 * Computes share of solved problems solved without hint (target >= 60%).
 */
export function computeHintFreeShare(
  sessions: Record<string, SessionRecord>,
  semantics: Record<string, StatusSemantic>,
  upToDate?: string
): { solvedTotal: number; solvedWithoutHint: number; sharePct: number } {
  const summaries = summarizeProblemSessions(sessions, semantics, upToDate);
  let solvedTotal = 0;
  let solvedWithoutHint = 0;

  for (const summary of summaries.values()) {
    if (summary.firstSolvedDate !== null) {
      solvedTotal++;
      if (summary.hasHintFreeSolve) {
        solvedWithoutHint++;
      }
    }
  }

  const sharePct =
    solvedTotal === 0 ? 100 : Math.round((solvedWithoutHint / solvedTotal) * 100);
  return { solvedTotal, solvedWithoutHint, sharePct };
}

export interface LoggedActivitySummary {
  totalSeconds: number;
  minutesByDate: Record<string, number>;
  activeDates: string[];
}

/**
 * Collects logged time and active IST dates across every log category
 * (`sessions`, `development`, `coreCs`, `sql`, `aptitude`, `prs`, `mocks`, `recording`, `applications`, `reviews`).
 */
export function collectLoggedActivity(
  sessions: Record<string, SessionRecord>,
  logs?: Partial<LogsCollection>,
  dailyLogs?: Record<string, DailyLog>,
  upToDate?: string
): LoggedActivitySummary {
  let totalSeconds = 0;
  const secondsByDate: Record<string, number> = {};
  const activeSet = new Set<string>();

  const addEntry = (dateKey: string | undefined, secs: number) => {
    if (!dateKey || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return;
    if (upToDate && dateKey > upToDate) return;
    activeSet.add(dateKey);
    if (secs > 0) {
      totalSeconds += secs;
      secondsByDate[dateKey] = (secondsByDate[dateKey] || 0) + secs;
    }
  };

  for (const s of Object.values(sessions || {})) {
    if (!s || s.deletedAt || !s.startedAt) continue;
    addEntry(toISTDateKey(Number(s.startedAt)), Math.max(0, Number(s.durationSeconds || 0)));
  }

  for (const d of Object.values(logs?.development || {})) {
    addEntry(d?.date, Math.max(0, Number(d?.minutes || 0)) * 60);
  }
  for (const a of Object.values(logs?.aptitude || {})) {
    addEntry(a?.date, Math.max(0, Number(a?.minutes || 0)) * 60);
  }
  for (const c of Object.values(logs?.coreCs || {})) {
    addEntry(c?.date, Math.max(0, Number(c?.minutes ?? 30)) * 60);
  }
  for (const q of Object.values(logs?.sql || {})) {
    addEntry(q?.date, Math.max(0, Number(q?.minutes ?? 25)) * 60);
  }
  for (const p of Object.values(logs?.prs || {})) {
    addEntry(p?.date, Math.max(0, Number(p?.minutes ?? 30)) * 60);
  }
  for (const m of Object.values(logs?.mocks || {})) {
    addEntry(m?.date, Math.max(0, Number(m?.minutes ?? 60)) * 60);
  }
  for (const app of Object.values(logs?.applications || {})) {
    if (app && app.stage !== 'to_apply' && app.appliedDate) {
      addEntry(app.appliedDate, 0);
    }
  }
  for (const rev of Object.values(logs?.reviews || {})) {
    if (rev?.date) addEntry(rev.date, 0);
  }

  for (const [dateKey, day] of Object.entries(dailyLogs || {})) {
    if (day?.recording?.done) {
      addEntry(dateKey, Math.max(0, Number(day.recording.minutes ?? 10)) * 60);
    }
  }

  const minutesByDate: Record<string, number> = {};
  for (const [d, s] of Object.entries(secondsByDate)) {
    minutesByDate[d] = Math.round(s / 60);
  }

  return {
    totalSeconds,
    minutesByDate,
    activeDates: [...activeSet].sort(),
  };
}

/**
 * Computes current and longest study streaks in Asia/Kolkata across every log kind.
 * Taking Sunday off never breaks a streak.
 */
export function computeStudyStreak(
  sessions: Record<string, SessionRecord>,
  todayKey: string,
  logs?: Partial<LogsCollection>,
  dailyLogs?: Record<string, DailyLog>
): { current: number; longest: number } {
  const { activeDates: days } = collectLoggedActivity(sessions, logs, dailyLogs, todayKey);
  if (days.length === 0) return { current: 0, longest: 0 };

  const set = new Set(days);
  const isAdjacentOrSundayOff = (prev: string, curr: string) => {
    const gap = daysBetweenIST(prev, curr);
    return gap === 1 || (gap === 2 && isSundayIST(addDaysIST(prev, 1)));
  };

  let longest = 0;
  let run = 0;
  for (let i = 0; i < days.length; i++) {
    if (i === 0 || isAdjacentOrSundayOff(days[i - 1]!, days[i]!)) {
      run++;
    } else {
      run = 1;
    }
    if (run > longest) longest = run;
  }

  const yesterday = addDaysIST(todayKey, -1);
  const twoDaysAgo = addDaysIST(todayKey, -2);
  const anchor = set.has(todayKey)
    ? todayKey
    : set.has(yesterday)
      ? yesterday
      : isSundayIST(yesterday) && set.has(twoDaysAgo)
        ? twoDaysAgo
        : null;

  let current = 0;
  if (anchor) {
    let d: string | null = anchor;
    while (d && set.has(d)) {
      current++;
      const p1 = addDaysIST(d, -1);
      const p2 = addDaysIST(d, -2);
      if (set.has(p1)) {
        d = p1;
      } else if (isSundayIST(p1) && set.has(p2)) {
        d = p2;
      } else {
        d = null;
      }
    }
  }

  return { current, longest };
}

export interface DueResolveItem {
  problemId: string;
  reason: string;
  dueDate: string;
  priority: number;
}

const RESOLVE_INTERVALS = [3, 7, 21] as const;

/**
 * Counts problems eligible for re-solve on `dateKey` (any non-deleted problem
 * with at least one session strictly before `dateKey`).
 */
export function countEligibleResolvesBeforeDate(
  dateKey: string,
  sessions: Record<string, SessionRecord>
): number {
  const prior = new Set<string>();
  for (const s of Object.values(sessions || {})) {
    if (!s || s.deletedAt || s.type !== 'problem' || !s.problemId) continue;
    if (toISTDateKey(Number(s.startedAt)) < dateKey) {
      prior.add(s.problemId);
    }
  }
  return prior.size;
}

/**
 * Counts Sunday re-solve attempts and successes on `checkDate` (strictly for
 * problems that already existed in sessions before `checkDate`).
 */
export function countSundayResolveAttempts(
  checkDate: string,
  sessions: Record<string, SessionRecord>,
  semantics: Record<string, StatusSemantic>
): { attemptedCount: number; succeededCount: number } {
  const priorIds = new Set<string>();
  for (const s of Object.values(sessions || {})) {
    if (!s || s.deletedAt || s.type !== 'problem' || !s.problemId) continue;
    if (toISTDateKey(Number(s.startedAt)) < checkDate) {
      priorIds.add(s.problemId);
    }
  }
  const attempted = new Set<string>();
  const succeeded = new Set<string>();
  for (const s of Object.values(sessions || {})) {
    if (!s || s.deletedAt || s.type !== 'problem' || !s.problemId) continue;
    if (toISTDateKey(Number(s.startedAt)) !== checkDate) continue;
    if (!priorIds.has(s.problemId)) continue;
    attempted.add(s.problemId);
    if (isCountedSolved(s.status, semantics)) {
      succeeded.add(s.problemId);
    }
  }
  return { attemptedCount: attempted.size, succeededCount: succeeded.size };
}

/**
 * Computes problems due for spaced re-solve on `dateKey` (IST):
 * - Failed (semantics: `attempted` or `revisit`): due next day (+1)
 * - Solved: spaced at +3, +7, and +21 days from first solve
 */
export function getDueResolves(
  dateKey: string,
  sessions: Record<string, SessionRecord>,
  semantics: Record<string, StatusSemantic>
): DueResolveItem[] {
  const summaries = summarizeProblemSessions(sessions, semantics, dateKey);
  const due: DueResolveItem[] = [];

  for (const summary of summaries.values()) {
    if (isFailureStatus(summary.latestStatus, semantics)) {
      const nextDay = addDaysIST(summary.latestDate, 1);
      if (daysBetweenIST(nextDay, dateKey) >= 0) {
        due.push({
          problemId: summary.problemId,
          reason: `Missed/revisit on ${summary.latestDate}`,
          dueDate: nextDay,
          priority: 1,
        });
      }
      continue;
    }

    if (summary.firstSolvedDate) {
      for (const interval of RESOLVE_INTERVALS) {
        const target = addDaysIST(summary.firstSolvedDate, interval);
        if (
          daysBetweenIST(target, dateKey) >= 0 &&
          daysBetweenIST(summary.latestDate, target) > 0
        ) {
          due.push({
            problemId: summary.problemId,
            reason: `${interval}-day spaced re-solve`,
            dueDate: target,
            priority: 2 + interval / 100,
          });
          break;
        }
      }
    }
  }

  due.sort((a, b) => a.priority - b.priority || a.dueDate.localeCompare(b.dueDate));
  return due;
}
