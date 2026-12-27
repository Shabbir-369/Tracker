import type { PlanSeed } from '../types/plan';
import type { LogsCollection, UserDatabase } from '../types/logs';
import type {
  CurriculumProblem,
  CurriculumTree,
  SessionRecord,
  StatusSemantic,
} from '../types/tracker';
import { summarizeProblemSessions } from '../engine/dsa';
import { daysBetweenIST, isSundayIST, toISTDateKey } from '../engine/dates';
import { computeStateDigest, stripUndefined } from './commits';

export const CURRENT_SCHEMA_VERSION = 1;
export const OFFICIAL_A2Z_URL =
  'https://raw.githubusercontent.com/septilex/a2z-tracker/main/dsa_tracker/a2z_problems_simple.json';
export const OFFICIAL_A2Z_SOURCE = 'tuf-a2z';

export function createEmptyDatabase(): UserDatabase {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    curriculum: {},
    sessions: {},
    history: {},
    activeTimer: null,
    settings: {
      profile: {
        name: '',
        passingYear: 2028,
      },
      statuses: [
        'Not Touched',
        'Attempted',
        'Solved with Hint',
        'Solved',
        'Revisit Later',
      ],
      statusSemantics: {
        'Not Touched': 'neutral',
        Attempted: 'attempted',
        'Solved with Hint': 'solved_hint',
        Solved: 'solved',
        'Revisit Later': 'revisit',
      },
      thresholds: {
        hintFreeTargetPct: 60,
        followUpDays: 5,
        adherenceFloorPct: 80,
      },
      links: {
        devPlaylist: 'https://www.youtube.com/results?search_query=code+thread+mern',
        dsaSheet:
          'https://takeuforward.org/strivers-a2z-dsa-course/strivers-a2z-dsa-course-sheet-2',
        resumeUrl: '',
        githubUrl: '',
      },
    },
    meta: {},
    plan: {
      base: null,
      changes: {},
    },
    daily: {},
    logs: {
      sql: {},
      aptitude: {},
      coreCs: {},
      development: {},
      applications: {},
      mocks: {},
      stories: {},
      designs: {},
      prs: {},
      reviews: {},
      resumeDefence: {},
    },
  };
}

export function normalizePlanSeed(raw: PlanSeed): PlanSeed {
  return {
    ...raw,
    calendar: Array.isArray(raw.calendar) ? raw.calendar : [],
    weeks: Array.isArray(raw.weeks) ? raw.weeks : [],
    monthlyTargets: Array.isArray(raw.monthlyTargets) ? raw.monthlyTargets : [],
    dsaDaily: Array.isArray(raw.dsaDaily)
      ? raw.dsaDaily.map((d) => ({ ...d, problems: Array.isArray(d.problems) ? d.problems : [] }))
      : [],
    dsaWeekly: Array.isArray(raw.dsaWeekly)
      ? raw.dsaWeekly.map((w) => ({ ...w, problems: Array.isArray(w.problems) ? w.problems : [] }))
      : [],
    dsaMonthly: Array.isArray(raw.dsaMonthly)
      ? raw.dsaMonthly.map((m) => ({ ...m, problems: Array.isArray(m.problems) ? m.problems : [] }))
      : [],
    recordingTopics: Array.isArray(raw.recordingTopics) ? raw.recordingTopics : [],
    resources: Array.isArray(raw.resources) ? raw.resources : [],
    measures: Array.isArray(raw.measures) ? raw.measures : [],
    interviewSkills: Array.isArray(raw.interviewSkills) ? raw.interviewSkills : [],
    sections: Array.isArray(raw.sections) ? raw.sections : [],
    systemDesign: Array.isArray(raw.systemDesign) ? raw.systemDesign : [],
    aptitudeLinks: Array.isArray(raw.aptitudeLinks) ? raw.aptitudeLinks : [],
  };
}

/**
 * Restores empty objects and arrays stripped by Firebase Realtime Database.
 */
export function normalizeUserDatabase(raw: unknown): UserDatabase {
  const empty = createEmptyDatabase();
  const obj = raw && typeof raw === 'object' ? (raw as Partial<UserDatabase>) : {};

  const rawSettings = obj.settings;
  const settings = {
    profile: {
      name:
        typeof rawSettings?.profile?.name === 'string'
          ? rawSettings.profile.name
          : empty.settings.profile?.name || '',
      passingYear:
        typeof rawSettings?.profile?.passingYear === 'number'
          ? rawSettings.profile.passingYear
          : empty.settings.profile?.passingYear || 2028,
    },
    statuses:
      Array.isArray(rawSettings?.statuses) && rawSettings.statuses.length > 0
        ? rawSettings.statuses
        : empty.settings.statuses,
    statusSemantics: {
      ...empty.settings.statusSemantics,
      ...(rawSettings?.statusSemantics || {}),
    },
    thresholds: {
      ...empty.settings.thresholds,
      ...(rawSettings?.thresholds || {}),
    },
    links: {
      ...empty.settings.links,
      ...(rawSettings?.links || {}),
    },
  };

  const rawCurriculum = obj.curriculum && typeof obj.curriculum === 'object' ? obj.curriculum : {};
  const curriculum: CurriculumTree = {};
  for (const [tid, t] of Object.entries(rawCurriculum)) {
    if (!t || typeof t !== 'object') continue;
    const rawSubs = t.subtopics && typeof t.subtopics === 'object' ? t.subtopics : {};
    const subtopics: CurriculumTree[string]['subtopics'] = {};
    for (const [sid, s] of Object.entries(rawSubs)) {
      if (!s || typeof s !== 'object') continue;
      const rawProbs = s.problems && typeof s.problems === 'object' ? s.problems : {};
      const problems: Record<string, CurriculumProblem> = {};
      for (const [pid, p] of Object.entries(rawProbs)) {
        if (!p || typeof p !== 'object') continue;
        problems[pid] = {
          ...p,
          tags: Array.isArray(p.tags) ? p.tags : [],
        };
      }
      subtopics[sid] = { ...s, problems };
    }
    curriculum[tid] = { ...t, subtopics };
  }

  const rawDaily = obj.daily && typeof obj.daily === 'object' ? obj.daily : {};
  const daily: UserDatabase['daily'] = {};
  for (const [dKey, dLog] of Object.entries(rawDaily)) {
    if (!dLog || typeof dLog !== 'object') continue;
    daily[dKey] = {
      ...dLog,
      date: dLog.date || dKey,
      tasks: dLog.tasks && typeof dLog.tasks === 'object' ? dLog.tasks : {},
      minutesByArea:
        dLog.minutesByArea && typeof dLog.minutesByArea === 'object' ? dLog.minutesByArea : {},
    };
  }

  const rawLogs = (obj.logs && typeof obj.logs === 'object' ? obj.logs : {}) as Partial<LogsCollection>;
  const logs = {
    sql: rawLogs.sql || {},
    aptitude: rawLogs.aptitude || {},
    coreCs: rawLogs.coreCs || {},
    development: rawLogs.development || {},
    applications: rawLogs.applications || {},
    mocks: rawLogs.mocks || {},
    stories: rawLogs.stories || {},
    designs: rawLogs.designs || {},
    prs: rawLogs.prs || {},
    reviews: rawLogs.reviews || {},
    resumeDefence: rawLogs.resumeDefence || {},
  };

  const plan = {
    base: obj.plan?.base ? normalizePlanSeed(obj.plan.base) : null,
    changes:
      obj.plan?.changes && typeof obj.plan.changes === 'object' ? obj.plan.changes : {},
  };

  return {
    schemaVersion:
      typeof obj.schemaVersion === 'number' ? obj.schemaVersion : empty.schemaVersion,
    curriculum,
    sessions: obj.sessions && typeof obj.sessions === 'object' ? obj.sessions : {},
    history: obj.history && typeof obj.history === 'object' ? obj.history : {},
    ...(obj.commits && typeof obj.commits === 'object' ? { commits: obj.commits } : {}),
    activeTimer: obj.activeTimer ?? null,
    settings,
    meta: obj.meta && typeof obj.meta === 'object' ? obj.meta : {},
    plan,
    daily,
    logs,
  };
}

export function validatePlanSeed(raw: unknown): PlanSeed {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Plan seed must be a JSON object.');
  }
  const obj = raw as Partial<PlanSeed>;
  if (!obj.start || !obj.end) {
    throw new Error('Plan seed is missing start or end date.');
  }
  if (!Array.isArray(obj.weeks) || obj.weeks.length === 0) {
    throw new Error('Plan seed is missing weeks array.');
  }
  if (
    !Array.isArray(obj.dsaDaily) ||
    !Array.isArray(obj.dsaWeekly) ||
    !Array.isArray(obj.dsaMonthly)
  ) {
    throw new Error('Plan seed is missing dsaDaily, dsaWeekly, or dsaMonthly.');
  }
  if (!obj.routineMinutes?.weekday || !obj.routineMinutes?.weekend) {
    throw new Error('Plan seed is missing routineMinutes.');
  }
  return obj as PlanSeed;
}

export function formatPlanTitle(rawTitle: string, displayName: string): string {
  const cleaned = rawTitle.replace(/^Movie[’']s\s+/i, '');
  if (!displayName.trim()) {
    return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
  }
  return `${displayName.trim()}’s ${cleaned}`;
}

export function exportDatabaseJson(db: UserDatabase, displayName = ''): string {
  const passingYear = db.settings.profile?.passingYear || 2028;
  return JSON.stringify(
    {
      version: 2,
      exportedAt: new Date().toISOString(),
      profile: {
        name: displayName || db.settings.profile?.name || '',
        passingYear,
      },
      ...db,
    },
    null,
    2
  );
}

function csvCell(v: unknown): string {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function exportSessionsCsv(sessions: Record<string, SessionRecord>): string {
  const rows: unknown[][] = [
    [
      'id',
      'startedAt',
      'durationSeconds',
      'type',
      'mode',
      'topic',
      'subtopic',
      'problem',
      'status',
      'label',
      'notes',
    ],
  ];
  const active = Object.entries(sessions || {})
    .map(([id, s]) => ({ id, ...s }))
    .filter((s) => s && !s.deletedAt)
    .sort((a, b) => Number(a.startedAt) - Number(b.startedAt));

  for (const s of active) {
    rows.push([
      s.id,
      s.startedAt,
      s.durationSeconds,
      s.type,
      s.mode,
      s.topicName || '',
      s.subtopicName || '',
      s.problemName || '',
      s.status || '',
      s.label || '',
      s.notes || '',
    ]);
  }
  return rows.map((r) => r.map(csvCell).join(',')).join('\n');
}

export function validateBackupJson(raw: unknown): Partial<UserDatabase> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Backup file must be a JSON object.');
  }
  const obj = raw as Partial<UserDatabase>;
  if (obj.plan?.base) {
    validatePlanSeed(obj.plan.base);
  }
  return obj;
}

export function shouldShowSundayBackupReminder(
  dateKey: string,
  lastBackupAt?: number | null
): boolean {
  if (!isSundayIST(dateKey)) return false;
  if (!lastBackupAt) return true;
  return daysBetweenIST(toISTDateKey(lastBackupAt), dateKey) >= 7;
}

export function lastBackupDaysAgo(
  dateKey: string,
  lastBackupAt?: number | null
): number | null {
  if (!lastBackupAt) return null;
  return Math.max(0, daysBetweenIST(toISTDateKey(lastBackupAt), dateKey));
}

export function buildFullBackupRestorePatches(
  currentDb: UserDatabase,
  parsed: Partial<UserDatabase>,
  existingCommitIds: Set<string> = new Set(),
  existingHistoryKeys: Set<string> = new Set(),
  existingPlanChangeIds: Set<string> = new Set()
): {
  nextDb: UserDatabase;
  rtdbPatches: Record<string, unknown>;
} {
  const base = createEmptyDatabase();
  const nextDb: UserDatabase = {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    curriculum: parsed.curriculum ?? {},
    sessions: parsed.sessions ?? {},
    history: { ...(currentDb.history || {}), ...(parsed.history || {}) },
    commits: { ...(currentDb.commits || {}), ...(parsed.commits || {}) },
    activeTimer: parsed.activeTimer ?? null,
    settings: { ...base.settings, ...(parsed.settings || {}) },
    meta: { ...(parsed.meta || {}) },
    plan: {
      base: parsed.plan?.base ?? null,
      changes: { ...(currentDb.plan?.changes || {}), ...(parsed.plan?.changes || {}) },
    },
    daily: parsed.daily ?? {},
    logs: { ...base.logs, ...(parsed.logs || {}) },
  };

  if (!nextDb.meta.lastCommitDigest) {
    nextDb.meta.lastCommitDigest = computeStateDigest(nextDb);
  }
  if (!nextDb.meta.lastCommitSeq && nextDb.commits) {
    const maxSeq = Object.values(nextDb.commits).reduce(
      (m, c) => Math.max(m, c?.seq || 0),
      0
    );
    if (maxSeq > 0) nextDb.meta.lastCommitSeq = maxSeq;
  }

  const rtdbPatches: Record<string, unknown> = {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    curriculum: stripUndefined(nextDb.curriculum),
    sessions: stripUndefined(nextDb.sessions),
    activeTimer: stripUndefined(nextDb.activeTimer),
    settings: stripUndefined(nextDb.settings),
    meta: stripUndefined(nextDb.meta),
    daily: stripUndefined(nextDb.daily),
    logs: stripUndefined(nextDb.logs),
    'plan/base': stripUndefined(nextDb.plan.base),
  };

  for (const [cid, ch] of Object.entries(parsed.plan?.changes || {})) {
    if (!existingPlanChangeIds.has(cid)) {
      rtdbPatches[`plan/changes/${cid}`] = stripUndefined(ch);
    }
  }
  for (const [cid, entry] of Object.entries(parsed.commits || {})) {
    if (!existingCommitIds.has(cid)) {
      rtdbPatches[`commits/${cid}`] = stripUndefined(entry);
    }
  }
  for (const [sid, revs] of Object.entries(parsed.history || {})) {
    for (const [revId, rev] of Object.entries(revs || {})) {
      if (!existingHistoryKeys.has(`${sid}/${revId}`)) {
        rtdbPatches[`history/${sid}/${revId}`] = stripUndefined(rev);
      }
    }
  }

  return { nextDb, rtdbPatches };
}

interface A2ZRow {
  id: number;
  topic: string;
  problem_name: string;
  difficulty?: string;
  leetcode_url?: string;
  youtube_url?: string;
}

export async function fetchAndBuildOfficialA2Z(
  existingCurriculum: CurriculumTree,
  defaultStatus: string = 'Not Touched',
  nowMs: number = Date.now()
): Promise<{
  curriculum: CurriculumTree;
  totalProblems: number;
  totalTopics: number;
}> {
  const res = await fetch(OFFICIAL_A2Z_URL, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`Official A2Z catalog request failed (${res.status})`);
  }
  const rows = (await res.json()) as A2ZRow[];
  if (!Array.isArray(rows) || rows.length < 450) {
    throw new Error('Official A2Z catalog returned an incomplete dataset.');
  }

  const existingBySourceId = new Map<number, { notes?: string; tags?: string[]; latestStatus?: string; createdAt?: number }>();
  for (const t of Object.values(existingCurriculum || {})) {
    for (const s of Object.values(t.subtopics || {})) {
      for (const p of Object.values(s.problems || {})) {
        if (p.sourceId != null) {
          existingBySourceId.set(Number(p.sourceId), p);
        }
      }
    }
  }

  const groups = new Map<string, A2ZRow[]>();
  for (const row of rows) {
    if (!row || !row.problem_name || !row.topic) continue;
    const tName = String(row.topic).trim();
    const list = groups.get(tName) ?? [];
    list.push(row);
    groups.set(tName, list);
  }

  const curr: CurriculumTree = {};
  let ti = 0;
  for (const [topicName, items] of groups) {
    ti++;
    const tid = `tuf_${String(ti).padStart(2, '0')}`;
    const diffBuckets: Record<'Easy' | 'Medium' | 'Hard', A2ZRow[]> = {
      Easy: [],
      Medium: [],
      Hard: [],
    };
    for (const row of items) {
      const d =
        row.difficulty === 'Medium' || row.difficulty === 'Hard'
          ? row.difficulty
          : 'Easy';
      diffBuckets[d].push(row);
    }

    const subtopics: CurriculumTree[string]['subtopics'] = {};
    let si = 0;
    for (const d of ['Easy', 'Medium', 'Hard'] as const) {
      const bucket = diffBuckets[d];
      if (bucket.length === 0) continue;
      si++;
      const sid = `${tid}_${d.toLowerCase()}`;
      const problems: Record<string, CurriculumProblem> = {};
      bucket.forEach((row, pi) => {
        const pid = `a2z_${String(row.id).padStart(3, '0')}`;
        const prev = existingBySourceId.get(Number(row.id));
        problems[pid] = {
          name: String(row.problem_name).trim(),
          difficulty: d,
          link: String(row.leetcode_url || ''),
          youtubeUrl: String(row.youtube_url || ''),
          tags: Array.isArray(prev?.tags) ? prev.tags : [],
          notes: prev?.notes || '',
          order: pi + 1,
          officialOrder: Number(row.id),
          source: OFFICIAL_A2Z_SOURCE,
          sourceId: Number(row.id),
          latestStatus: prev?.latestStatus || defaultStatus,
          createdAt: prev?.createdAt || nowMs,
          updatedAt: nowMs,
        };
      });
      subtopics[sid] = {
        name: d,
        order: si,
        source: OFFICIAL_A2Z_SOURCE,
        problems,
        createdAt: nowMs,
        updatedAt: nowMs,
      };
    }

    curr[tid] = {
      name: topicName,
      order: ti,
      source: OFFICIAL_A2Z_SOURCE,
      subtopics,
      createdAt: nowMs,
      updatedAt: nowMs,
    };
  }

  // Preserve custom topics (including Placement Plan)
  for (const [tid, t] of Object.entries(existingCurriculum || {})) {
    if (t.source === OFFICIAL_A2Z_SOURCE) continue;
    curr[tid] = t;
  }

  return {
    curriculum: curr,
    totalProblems: rows.length,
    totalTopics: groups.size,
  };
}

export interface DataAuditReport {
  topics: number;
  problems: number;
  activeSessions: number;
  trashedSessions: number;
  orphanSessions: number;
  invalidSessions: number;
  malformedNodes: number;
}

export function runDataAudit(db: UserDatabase): DataAuditReport {
  const probIds = new Set<string>();
  let topics = 0;
  let problems = 0;
  let malformedNodes = 0;

  for (const t of Object.values(db.curriculum || {})) {
    topics++;
    if (!String(t.name || '').trim()) malformedNodes++;
    for (const s of Object.values(t.subtopics || {})) {
      if (!String(s.name || '').trim()) malformedNodes++;
      for (const [pid, p] of Object.entries(s.problems || {})) {
        problems++;
        probIds.add(pid);
        if (!String(p.name || '').trim()) malformedNodes++;
      }
    }
  }

  let activeSessions = 0;
  let trashedSessions = 0;
  let orphanSessions = 0;
  let invalidSessions = 0;

  for (const s of Object.values(db.sessions || {})) {
    if (!s) continue;
    if (s.deletedAt) {
      trashedSessions++;
      continue;
    }
    activeSessions++;
    if (s.type === 'problem' && (!s.problemId || !probIds.has(s.problemId))) {
      orphanSessions++;
    }
    if (!Number.isFinite(Number(s.startedAt)) || Number(s.durationSeconds) < 0) {
      invalidSessions++;
    }
  }

  return {
    topics,
    problems,
    activeSessions,
    trashedSessions,
    orphanSessions,
    invalidSessions,
    malformedNodes,
  };
}

export function rebuildLatestStatusesInCurriculum(
  curriculum: CurriculumTree,
  sessions: Record<string, SessionRecord>,
  semantics: Record<string, StatusSemantic>,
  defaultStatus: string = 'Not Touched'
): CurriculumTree {
  const next: CurriculumTree = JSON.parse(JSON.stringify(curriculum)) as CurriculumTree;
  const summaries = summarizeProblemSessions(sessions, semantics);

  for (const t of Object.values(next)) {
    for (const s of Object.values(t.subtopics || {})) {
      for (const [pid, p] of Object.entries(s.problems || {})) {
        p.latestStatus = summaries.get(pid)?.latestStatus || defaultStatus;
      }
    }
  }
  return next;
}
