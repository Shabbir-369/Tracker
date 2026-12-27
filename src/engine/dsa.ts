import type { DsaProblemRef, PlanSeed } from '../types/plan';
import type {
  CurriculumProblem,
  CurriculumTree,
  ProblemStatus,
  SessionRecord,
} from '../types/tracker';
import { addDaysIST, daysBetweenIST, toISTDateKey } from './dates';

export const PLACEMENT_PLAN_TOPIC_ID = 'placement_plan';
export const PLACEMENT_PLAN_SUBTOPIC_ID = 'placement_plan_extra';
export const PLACEMENT_PLAN_SOURCE = 'placement-plan';

/**
 * Extracts a normalized LeetCode problem slug from a URL or raw slug string.
 */
export function extractSlug(urlOrSlug: string | undefined | null): string {
  if (!urlOrSlug) return '';
  const raw = urlOrSlug.trim().toLowerCase();
  const match = raw.match(/leetcode\.com\/problems\/([^/?#]+)/);
  if (match && match[1]) {
    return match[1].replace(/\/+$/, '');
  }
  return raw.replace(/^\/+|\/+$/g, '');
}

/**
 * Both "Solved" and "Solved with Hint" count toward solved totals.
 */
export function isCountedSolved(status: ProblemStatus | string | null | undefined): boolean {
  return status === 'Solved' || status === 'Solved with Hint';
}

export function isFailureStatus(status: ProblemStatus | string | null | undefined): boolean {
  return status === 'Attempted' || status === 'Revisit Later';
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
 * Never creates duplicates. Returns null if no additions are needed.
 */
export function buildMissingPlacementPlanAdditions(
  curriculum: CurriculumTree,
  plan: PlanSeed,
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
      latestStatus: 'Not Touched',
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

export interface ProblemAttemptSummary {
  problemId: string;
  firstSolvedDate: string | null;
  latestDate: string;
  latestStatus: ProblemStatus;
  solveCount: number;
  hasHintFreeSolve: boolean;
  isResolve: boolean;
}

/**
 * Summarizes active (non-deleted) problem sessions.
 * A re-solve is an attempt on a later IST day than the first solved day and
 * NEVER counts as a new problem.
 */
export function summarizeProblemSessions(
  sessions: Record<string, SessionRecord>
): Map<string, ProblemAttemptSummary> {
  const byProblem = new Map<string, SessionRecord[]>();

  for (const s of Object.values(sessions || {})) {
    if (!s || s.deletedAt || s.type !== 'problem' || !s.problemId) continue;
    const list = byProblem.get(s.problemId) ?? [];
    list.push(s);
    byProblem.set(s.problemId, list);
  }

  const result = new Map<string, ProblemAttemptSummary>();

  for (const [problemId, list] of byProblem) {
    list.sort((a, b) => Number(a.startedAt) - Number(b.startedAt));
    let firstSolvedDate: string | null = null;
    let latestDate = toISTDateKey(Number(list[0]!.startedAt));
    let latestStatus: ProblemStatus = list[0]!.status || 'Not Touched';
    let hasHintFreeSolve = false;
    const distinctSolveDays = new Set<string>();

    for (const s of list) {
      const d = toISTDateKey(Number(s.startedAt));
      latestDate = d;
      latestStatus = s.status || latestStatus;
      if (isCountedSolved(s.status)) {
        if (!firstSolvedDate) firstSolvedDate = d;
        distinctSolveDays.add(d);
        if (s.status === 'Solved') hasHintFreeSolve = true;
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
    });
  }

  return result;
}

/**
 * Counts unique new problems solved (Solved or Solved with Hint).
 * Re-solving a problem on a later day never raises this count.
 */
export function countUniqueNewProblemsSolved(
  sessions: Record<string, SessionRecord>
): number {
  const summaries = summarizeProblemSessions(sessions);
  let count = 0;
  for (const summary of summaries.values()) {
    if (summary.firstSolvedDate !== null) {
      count++;
    }
  }
  return count;
}

/**
 * Computes share of solved problems solved without hint (target >= 60%).
 */
export function computeHintFreeShare(
  sessions: Record<string, SessionRecord>
): { solvedTotal: number; solvedWithoutHint: number; sharePct: number } {
  const summaries = summarizeProblemSessions(sessions);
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

export interface DueResolveItem {
  problemId: string;
  reason: string;
  dueDate: string;
  priority: number; // lower = more urgent
}

const RESOLVE_INTERVALS = [3, 7, 21] as const;

/**
 * Computes problems due for spaced re-solve on `dateKey` (IST):
 * - Failed (Attempted / Revisit Later): due next day (+1)
 * - Solved: spaced at +3, +7, and +21 days from first solve, if not already re-solved on/after dueDate
 */
export function getDueResolves(
  dateKey: string,
  sessions: Record<string, SessionRecord>
): DueResolveItem[] {
  const summaries = summarizeProblemSessions(sessions);
  const due: DueResolveItem[] = [];

  for (const summary of summaries.values()) {
    if (isFailureStatus(summary.latestStatus)) {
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
