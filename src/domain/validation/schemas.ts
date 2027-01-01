import { z } from 'zod';
import type {
  AccountState,
  CommitEntry,
  DailyTaskIntent,
  SnapshotEntry,
  WorkLog
} from '../models';
import { COMMIT_ID_REGEX, SCHEMA_VERSION } from '../../data/bootstrap';

const istDateRegex = /^\d{4}-\d{2}-\d{2}$/;
const yearMonthRegex = /^\d{4}-\d{2}$/;
const problemIdRegex = /^lc-[0-9]+$/;

export const WorkCategorySchema = z.enum([
  'dsa_new',
  'dsa_resolve',
  'dev',
  'core_cs',
  'sql',
  'aptitude',
  'sys_design',
  'recording',
  'mock',
  'app_activity',
  'interview_skill',
  'custom'
]);

export const AllocationOriginSchema = z.enum([
  'canonical_daily',
  'canonical_weekly',
  'generated_from_monthly',
  'manual',
  'restart'
]);

export const ProfileSettingsSchema = z
  .object({
    name: z.string().max(80),
    passingYear: z.number().int().min(2020).max(2035),
    institution: z.string().max(120),
    course: z.string().max(120),
    offerTarget: z.string().max(60),
    timezone: z.literal('Asia/Kolkata'),
    weekdayMinutes: z.number().int().min(0).max(1440),
    weekendMinutes: z.number().int().min(0).max(1440),
    sundayEveningOff: z.boolean(),
    internshipMode: z.boolean(),
    theme: z.enum(['light', 'dark']),
    updatedAtMs: z.number().nonnegative()
  })
  .strict();

export const PlanOverridesSchema = z
  .object({
    calendarOverrides: z
      .object({
        mayEndSemStart: z.string().regex(istDateRegex).optional(),
        mayEndSemEnd: z.string().regex(istDateRegex).optional(),
        moonstoneCapacityPct: z.number().min(10).max(100),
        sundayMaxCapacityPct: z.number().min(10).max(100),
        mstDailyCapMin: z.number().min(15).max(360),
        restartDay1Pct: z.number().min(20).max(100)
      })
      .strict(),
    blockedDates: z.record(
      z.string().regex(istDateRegex),
      z
        .object({
          reason: z.string().min(1).max(120),
          blockedAtMs: z.number().nonnegative()
        })
        .strict()
    ),
    weeklyOverrides: z.record(z.string(), z.record(z.string(), z.unknown())),
    monthlyOverrides: z.record(z.string(), z.record(z.string(), z.unknown())),
    statusThresholds: z
      .object({
        onTrackMinPct: z.number().min(50).max(100),
        slightlyBehindMinPct: z.number().min(20).max(95),
        twoWeekReviewPct: z.number().min(20).max(100),
        longTimerGuardMin: z.number().min(30).max(720),
        minForecastElapsedDays: z.number().int().min(7).max(60),
        minForecastActiveDays: z.number().int().min(3).max(30)
      })
      .strict()
  })
  .strict();

export const DailyTaskIntentSchema = z
  .object({
    id: z.string().min(1).max(128),
    sourcePlanRef: z.string().max(120).optional(),
    category: WorkCategorySchema,
    title: z.string().min(1).max(200),
    estimatedMin: z.number().min(0).max(1440),
    targetUnits: z.number().int().min(1).max(100),
    priority: z.enum(['low', 'medium', 'high']),
    locked: z.boolean(),
    isCustom: z.boolean(),
    order: z.number().int().min(0).max(1000),
    allocationOrigin: AllocationOriginSchema,
    skippedAtMs: z.number().positive().optional(),
    skipReason: z.string().max(200).optional(),
    notes: z.string().max(1000).optional(),
    scheduledPeriodLabel: z.string().max(80).optional(),
    createdAtMs: z.number().positive(),
    updatedAtMs: z.number().positive()
  })
  .strict();

export const WorkLogSchema = z
  .object({
    id: z.string().min(1).max(128),
    kind: WorkCategorySchema,
    date: z.string().regex(istDateRegex),
    durationMin: z.number().min(0).max(1440),
    units: z.number().min(0).max(500),
    status: z.enum(['active', 'reverted']),
    problemId: z.string().regex(problemIdRegex).optional(),
    taskId: z.string().max(128).optional(),
    topicId: z.string().max(128).optional(),
    fillerWpm: z.number().min(0).max(400).optional(),
    accuracyPct: z.number().min(0).max(100).optional(),
    scoreOutOf10: z.number().min(0).max(10).optional(),
    notes: z.string().max(2000).optional(),
    timerStopRequestId: z.string().max(128).optional(),
    clientMutationId: z.string().min(1).max(128),
    createdAtMs: z.number().positive(),
    revertedAtMs: z.number().positive().optional(),
    revertedByCommitId: z.string().max(128).optional()
  })
  .strict();

export const DsaProblemMetaSchema = z
  .object({
    problemId: z.string().regex(problemIdRegex),
    notes: z.string().max(4000).optional(),
    mistakes: z.string().max(2000).optional(),
    personalTag: z.enum(['none', 'revisit', 'hard', 'star']).optional(),
    nextReviewDate: z.string().regex(istDateRegex).optional(),
    cachedStatusFromLogs: z
      .enum(['not_touched', 'attempted', 'solved_hint', 'solved', 'revisit'])
      .optional(),
    cachedResolveCount: z.number().int().min(0).max(500).optional(),
    cachedTotalMinutes: z.number().min(0).max(50000).optional(),
    cachedLastLogAtMs: z.number().nonnegative().optional(),
    updatedAtMs: z.number().nonnegative()
  })
  .strict();

export const ApplicationStageSchema = z.enum([
  'To research',
  'Interested',
  'Preparing',
  'Applied',
  'Referral requested',
  'Assessment',
  'Interview',
  'Offer',
  'Rejected',
  'Withdrawn'
]);

export const ApplicationRecordSchema = z
  .object({
    id: z.string().min(1).max(128),
    company: z.string().min(1).max(120),
    role: z.string().min(1).max(120),
    roleType: z.string().max(80).optional(),
    location: z.string().max(120).optional(),
    jobUrl: z.string().max(500).optional(),
    stage: ApplicationStageSchema,
    replyReceived: z.boolean(),
    appliedAtDate: z.string().regex(istDateRegex).optional(),
    deadlineDate: z.string().regex(istDateRegex).optional(),
    followUpDate: z.string().regex(istDateRegex).optional(),
    replyReceivedAt: z.string().regex(istDateRegex).optional(),
    assessmentAt: z.string().regex(istDateRegex).optional(),
    interviewAt: z.string().regex(istDateRegex).optional(),
    offerAt: z.string().regex(istDateRegex).optional(),
    rejectedAt: z.string().regex(istDateRegex).optional(),
    withdrawnAt: z.string().regex(istDateRegex).optional(),
    source: z.string().max(120).optional(),
    stipendOrCtc: z.string().max(80).optional(),
    batchEligibility: z.string().max(80).optional(),
    contactName: z.string().max(120).optional(),
    contactInfo: z.string().max(200).optional(),
    referredBy: z.string().max(120).optional(),
    resumeVersion: z.string().max(80).optional(),
    notes: z.string().max(4000).optional(),
    interviewNotes: z.string().max(4000).optional(),
    result: z.string().max(120).optional(),
    createdAtMs: z.number().positive(),
    updatedAtMs: z.number().positive()
  })
  .strict();

export const TimerRecordSchema = z
  .object({
    state: z.enum(['idle', 'running', 'paused', 'stopping']),
    revision: z.number().int().min(0),
    activeTimerId: z.string().max(128).nullable().optional(),
    stopRequestId: z.string().max(128).nullable().optional(),
    lastStopRequestId: z.string().max(128).nullable().optional(),
    lastStopLogId: z.string().max(128).nullable().optional(),
    activeTaskId: z.string().max(128).nullable().optional(),
    activeProblemId: z.string().max(128).nullable().optional(),
    category: WorkCategorySchema.nullable().optional(),
    label: z.string().max(200).optional(),
    targetMinutes: z.number().min(0).max(1440).nullable().optional(),
    startedAtMs: z.number().nullable().optional(),
    pausedAccumulatedMs: z.number().min(0),
    pausedAtMs: z.number().nullable().optional(),
    stoppedAtMs: z.number().nullable().optional(),
    frozenElapsedMs: z.number().min(0).nullable().optional(),
    notes: z.string().max(2000).optional(),
    ownerDeviceId: z.string().max(128).optional(),
    ownerTabId: z.string().max(128).optional(),
    syncState: z.enum(['confirmed', 'provisional_offline']).optional(),
    updatedAtMs: z.number().nonnegative()
  })
  .strict();

export const CommitEntrySchema = z
  .object({
    id: z.string().regex(COMMIT_ID_REGEX),
    seq: z.number().int().min(1),
    timestampMs: z.number().positive(),
    deviceId: z.string().min(1).max(64),
    actionType: z.enum([
      'bootstrap',
      'log',
      'undo',
      'skip',
      'assign',
      'smart_assign',
      'edit_plan',
      'application',
      'json_edit',
      'restore',
      'import',
      'profile'
    ]),
    summary: z.string().min(1).max(240),
    mutationId: z.string().min(1).max(128),
    baseCommitId: z.string().min(1).max(128),
    changedPaths: z.record(
      z.string(),
      z.object({ before: z.unknown(), after: z.unknown() })
    )
  })
  .strict();

export const AccountMutableStateSchema = z
  .object({
    profile: ProfileSettingsSchema,
    planOverrides: PlanOverridesSchema,
    daily: z.record(
      z.string().regex(istDateRegex),
      z.object({ tasks: z.record(z.string(), DailyTaskIntentSchema) }).strict()
    ),
    logsByMonth: z.record(
      z.string().regex(yearMonthRegex),
      z.record(z.string(), WorkLogSchema)
    ),
    dsaProblems: z.record(z.string().regex(problemIdRegex), DsaProblemMetaSchema),
    applications: z.record(z.string(), ApplicationRecordSchema),
    timer: TimerRecordSchema
  })
  .strict();

export const SnapshotEntrySchema = z
  .object({
    id: z.string().min(1).max(128),
    createdAtMs: z.number().positive(),
    commitId: z.string().regex(COMMIT_ID_REGEX),
    schemaVersion: z.number().int().min(1),
    payload: AccountMutableStateSchema
  })
  .strict();

export const AccountMetaSchema = z
  .object({
    schemaVersion: z.number().int().min(1),
    commitCount: z.number().int().min(1),
    lastCommitId: z.string().regex(COMMIT_ID_REGEX),
    lastMutationId: z.string().min(1).max(128)
  })
  .strict();

export const AccountStateSchema = AccountMutableStateSchema.extend({
  commits: z.record(z.string().regex(COMMIT_ID_REGEX), CommitEntrySchema),
  snapshots: z.record(z.string(), SnapshotEntrySchema),
  meta: AccountMetaSchema
}).strict();

export type StorageInspectionResult =
  | { status: 'empty' }
  | { status: 'valid'; account: AccountState }
  | {
      status: 'corrupted';
      errorType:
        | 'malformed_json'
        | 'invalid_schema'
        | 'missing_commit_ref'
        | 'inconsistent_history';
      reason: string;
      rawString: string;
    };

/**
 * Verify structural schema and causal commit history integrity of raw stored JSON.
 */
export function inspectStoredAccountRaw(rawString: string | null): StorageInspectionResult {
  if (rawString === null) {
    return { status: 'empty' };
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawString);
  } catch (err) {
    return {
      status: 'corrupted',
      errorType: 'malformed_json',
      reason: err instanceof Error ? err.message : 'Stored local data is not valid JSON',
      rawString
    };
  }

  const parsed = AccountStateSchema.safeParse(parsedJson);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return {
      status: 'corrupted',
      errorType: 'invalid_schema',
      reason: issue
        ? `Invalid schema at ${issue.path.join('.') || 'root'}: ${issue.message}`
        : 'Stored local data failed schema validation',
      rawString
    };
  }

  const account = parsed.data as AccountState;
  const lastCommit = account.commits[account.meta.lastCommitId];
  if (!lastCommit) {
    return {
      status: 'corrupted',
      errorType: 'missing_commit_ref',
      reason: `meta.lastCommitId "${account.meta.lastCommitId}" does not exist in commits/`,
      rawString
    };
  }

  if (lastCommit.seq !== account.meta.commitCount) {
    return {
      status: 'corrupted',
      errorType: 'inconsistent_history',
      reason: `Commit seq (${lastCommit.seq}) disagrees with meta.commitCount (${account.meta.commitCount})`,
      rawString
    };
  }

  // Verify every non-genesis commit references an existing ancestor & logs month matches date prefix
  for (const [key, commit] of Object.entries(account.commits)) {
    if (commit.id !== key) {
      return {
        status: 'corrupted',
        errorType: 'inconsistent_history',
        reason: `Commit key "${key}" disagrees with commit.id "${commit.id}"`,
        rawString
      };
    }
    if (commit.seq === 1 && commit.baseCommitId !== 'GENESIS') {
      return {
        status: 'corrupted',
        errorType: 'inconsistent_history',
        reason: `Bootstrap commit seq=1 must point to GENESIS, got "${commit.baseCommitId}"`,
        rawString
      };
    }
    if (commit.seq > 1 && !account.commits[commit.baseCommitId]) {
      return {
        status: 'corrupted',
        errorType: 'missing_commit_ref',
        reason: `Commit "${commit.id}" references missing baseCommitId "${commit.baseCommitId}"`,
        rawString
      };
    }
  }

  for (const [ym, logs] of Object.entries(account.logsByMonth)) {
    for (const [lid, log] of Object.entries(logs)) {
      if (log.id !== lid || !log.date.startsWith(ym)) {
        return {
          status: 'corrupted',
          errorType: 'invalid_schema',
          reason: `WorkLog "${lid}" in "${ym}" has mismatched id or date "${log.date}"`,
          rawString
        };
      }
    }
  }

  return { status: 'valid', account };
}

export interface BackupEnvelope {
  format: 'tracker-2027-backup';
  schemaVersion: number;
  exportedAtMs: number;
  account: AccountState;
}

export function createVersionedBackupJson(account: AccountState, nowMs = Date.now()): string {
  const envelope: BackupEnvelope = {
    format: 'tracker-2027-backup',
    schemaVersion: SCHEMA_VERSION,
    exportedAtMs: nowMs,
    account
  };
  return JSON.stringify(envelope, null, 2);
}

export function validateBackupJson(
  rawText: string
): { ok: true; account: AccountState; summary: { commitCount: number; activeLogs: number } } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: 'Backup file is not valid JSON.' };
  }

  // Accept either wrapped BackupEnvelope or bare AccountState JSON
  let candidateRaw: string;
  if (
    typeof parsed === 'object' &&
    parsed !== null &&
    'format' in parsed &&
    (parsed as Record<string, unknown>).format === 'tracker-2027-backup' &&
    'account' in parsed
  ) {
    candidateRaw = JSON.stringify((parsed as BackupEnvelope).account);
  } else {
    candidateRaw = rawText;
  }

  const inspection = inspectStoredAccountRaw(candidateRaw);
  if (inspection.status !== 'valid') {
    return {
      ok: false,
      error: inspection.status === 'corrupted' ? inspection.reason : 'Empty backup payload'
    };
  }

  const activeLogs = Object.values(inspection.account.logsByMonth).reduce((acc, byId) => {
    return acc + Object.values(byId).filter((l) => l.status === 'active').length;
  }, 0);

  return {
    ok: true,
    account: inspection.account,
    summary: {
      commitCount: inspection.account.meta.commitCount,
      activeLogs
    }
  };
}

export type { CommitEntry, SnapshotEntry, DailyTaskIntent, WorkLog };
