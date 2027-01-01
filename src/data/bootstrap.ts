import type {
  AccountMutableState,
  AccountState,
  CommitEntry,
  ProfileSettings,
  SnapshotEntry
} from '../domain/models';

export const SCHEMA_VERSION = 1;
export const COMMIT_ID_REGEX = /^c-[0-9]{6}-[a-zA-Z0-9_-]{4,64}$/;
export const BOOTSTRAP_COMMIT_ID = 'c-000001-boot0000';
export const BOOTSTRAP_SNAPSHOT_ID = 's-000001-boot0000';
export const BOOTSTRAP_MUTATION_ID = 'mut-000001-boot0000';

/**
 * Resolve display greeting name strictly from user profile or auth provider.
 * Never returns a hardcoded persona name.
 */
export function resolveDisplayName(profileName?: string, authDisplayName?: string): string {
  const custom = profileName?.trim();
  if (custom) return custom;
  const auth = authDisplayName?.trim();
  if (auth) return auth;
  return 'There';
}

export function formatCommitId(seq: number, entropySuffix: string): string {
  const padded = String(seq).padStart(6, '0');
  const cleanSuffix = entropySuffix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16) || 'auto0001';
  const suffix = cleanSuffix.length < 4 ? cleanSuffix.padEnd(4, '0') : cleanSuffix;
  return `c-${padded}-${suffix}`;
}

export function formatSnapshotId(seq: number, entropySuffix: string): string {
  const padded = String(seq).padStart(6, '0');
  const cleanSuffix = entropySuffix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16) || 'snap0001';
  const suffix = cleanSuffix.length < 4 ? cleanSuffix.padEnd(4, '0') : cleanSuffix;
  return `s-${padded}-${suffix}`;
}

export function createDefaultProfile(
  nowMs: number,
  overrides: Partial<ProfileSettings> = {}
): ProfileSettings {
  return {
    name: '',
    passingYear: 2028,
    institution: '',
    course: '',
    offerTarget: '',
    timezone: 'Asia/Kolkata',
    weekdayMinutes: 220, // DOCX B019: 3 h 40 min [A]
    weekendMinutes: 495, // DOCX B019 Total row: 8 h 15 min [A] (row sum 505m flagged)
    sundayEveningOff: true,
    internshipMode: false,
    theme: 'light',
    updatedAtMs: nowMs,
    ...overrides
  };
}

export function createDefaultMutableState(
  nowMs: number,
  profileOverrides: Partial<ProfileSettings> = {}
): AccountMutableState {
  return {
    profile: createDefaultProfile(nowMs, profileOverrides),
    planOverrides: {
      calendarOverrides: {
        moonstoneCapacityPct: 50, // [C] configurable heuristic
        sundayMaxCapacityPct: 65, // [C] configurable heuristic
        mstDailyCapMin: 60, // [C] configurable heuristic
        restartDay1Pct: 60 // [C] configurable heuristic
      },
      blockedDates: {},
      weeklyOverrides: {},
      monthlyOverrides: {},
      statusThresholds: {
        onTrackMinPct: 90, // [C]
        slightlyBehindMinPct: 75, // [C]
        twoWeekReviewPct: 80, // [B]
        longTimerGuardMin: 180, // [B] (> 180 minutes / > 3 hours)
        minForecastElapsedDays: 14, // [C]
        minForecastActiveDays: 7 // [C]
      }
    },
    daily: {},
    logsByMonth: {},
    dsaProblems: {},
    applications: {},
    timer: {
      state: 'idle',
      revision: 0,
      activeTimerId: null,
      stopRequestId: null,
      lastStopRequestId: null,
      lastStopLogId: null,
      activeTaskId: null,
      activeProblemId: null,
      category: null,
      label: '',
      targetMinutes: null,
      startedAtMs: null,
      pausedAccumulatedMs: 0,
      pausedAtMs: null,
      stoppedAtMs: null,
      frozenElapsedMs: null,
      notes: '',
      syncState: 'confirmed',
      updatedAtMs: nowMs
    }
  };
}

/**
 * Provision an initial AccountState using Gate A's strictly consistent
 * bootstrap identifiers (c-000001-boot0000 / s-000001-boot0000 / seq 1 / GENESIS).
 */
export function createInitialAccountState(
  nowMs = Date.now(),
  deviceId = 'local-browser',
  profileOverrides: Partial<ProfileSettings> = {}
): AccountState {
  const mutable = createDefaultMutableState(nowMs, profileOverrides);

  const initialCommit: CommitEntry = {
    id: BOOTSTRAP_COMMIT_ID,
    seq: 1,
    timestampMs: nowMs,
    deviceId,
    actionType: 'bootstrap',
    summary: 'Initial account provisioning',
    mutationId: BOOTSTRAP_MUTATION_ID,
    baseCommitId: 'GENESIS',
    changedPaths: {
      profile: { before: null, after: mutable.profile },
      planOverrides: { before: null, after: mutable.planOverrides },
      timer: { before: null, after: mutable.timer }
    }
  };

  const initialSnapshot: SnapshotEntry = {
    id: BOOTSTRAP_SNAPSHOT_ID,
    createdAtMs: nowMs,
    commitId: BOOTSTRAP_COMMIT_ID,
    schemaVersion: SCHEMA_VERSION,
    payload: structuredClone(mutable)
  };

  return {
    ...mutable,
    commits: {
      [BOOTSTRAP_COMMIT_ID]: initialCommit
    },
    snapshots: {
      [BOOTSTRAP_SNAPSHOT_ID]: initialSnapshot
    },
    meta: {
      schemaVersion: SCHEMA_VERSION,
      commitCount: 1,
      lastCommitId: BOOTSTRAP_COMMIT_ID,
      lastMutationId: BOOTSTRAP_MUTATION_ID
    }
  };
}
