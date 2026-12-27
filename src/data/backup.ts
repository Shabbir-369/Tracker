import type { PlanSeed } from '../types/plan';
import type { UserDatabase } from '../types/logs';

export const CURRENT_SCHEMA_VERSION = 1;

export function createEmptyDatabase(): UserDatabase {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    curriculum: {},
    sessions: {},
    activeTimer: null,
    settings: {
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
        dsaSheet: 'https://takeuforward.org/strivers-a2z-dsa-course/strivers-a2z-dsa-course-sheet-2',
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
  if (!Array.isArray(obj.dsaDaily) || !Array.isArray(obj.dsaWeekly) || !Array.isArray(obj.dsaMonthly)) {
    throw new Error('Plan seed is missing dsaDaily, dsaWeekly, or dsaMonthly.');
  }
  if (!obj.routineMinutes?.weekday || !obj.routineMinutes?.weekend) {
    throw new Error('Plan seed is missing routineMinutes.');
  }
  return obj as PlanSeed;
}

export function exportDatabaseJson(db: UserDatabase): string {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      ...db,
    },
    null,
    2
  );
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
