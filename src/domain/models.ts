export type ThemeMode = 'light' | 'dark';

export type WorkCategory =
  | 'dsa_new'
  | 'dsa_resolve'
  | 'dev'
  | 'core_cs'
  | 'sql'
  | 'aptitude'
  | 'sys_design'
  | 'recording'
  | 'mock'
  | 'app_activity'
  | 'interview_skill'
  | 'custom';

export type AllocationOrigin =
  | 'canonical_daily'
  | 'canonical_weekly'
  | 'generated_from_monthly'
  | 'manual'
  | 'restart';

export interface ProfileSettings {
  name: string;
  passingYear: number;
  institution: string;
  course: string;
  offerTarget: string;
  timezone: 'Asia/Kolkata';
  weekdayMinutes: number;
  weekendMinutes: number;
  sundayEveningOff: boolean;
  internshipMode: boolean;
  theme: ThemeMode;
  updatedAtMs: number;
}

export interface CalendarOverrides {
  mayEndSemStart?: string;
  mayEndSemEnd?: string;
  moonstoneCapacityPct: number;
  sundayMaxCapacityPct: number;
  mstDailyCapMin: number;
  restartDay1Pct: number;
}

export interface StatusThresholds {
  onTrackMinPct: number;
  slightlyBehindMinPct: number;
  twoWeekReviewPct: number;
  longTimerGuardMin: number;
  minForecastElapsedDays: number;
  minForecastActiveDays: number;
}

export interface PlanOverrides {
  calendarOverrides: CalendarOverrides;
  blockedDates: Record<string, { reason: string; blockedAtMs: number }>;
  weeklyOverrides: Record<string, Record<string, unknown>>;
  monthlyOverrides: Record<string, Record<string, unknown>>;
  statusThresholds: StatusThresholds;
}

/** Persisted user assignment intent only. Completion status derives from active WorkLogs. */
export interface DailyTaskIntent {
  id: string;
  sourcePlanRef?: string;
  category: WorkCategory;
  title: string;
  estimatedMin: number;
  targetUnits: number;
  priority: 'low' | 'medium' | 'high';
  locked: boolean;
  isCustom: boolean;
  order: number;
  allocationOrigin: AllocationOrigin;
  dependsOnRefs?: string[];
  skippedAtMs?: number;
  skipReason?: string;
  notes?: string;
  scheduledPeriodLabel?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

/** Authoritative completion event record under /users/{uid}/logsByMonth/{yyyy-mm}/{logId}. */
export interface WorkLog {
  id: string;
  kind: WorkCategory;
  date: string; // YYYY-MM-DD in Asia/Kolkata
  durationMin: number;
  units: number;
  status: 'active' | 'reverted';
  problemId?: string;
  taskId?: string;
  topicId?: string;
  fillerWpm?: number;
  accuracyPct?: number;
  scoreOutOf10?: number;
  notes?: string;
  timerStopRequestId?: string;
  clientMutationId: string;
  createdAtMs: number;
  revertedAtMs?: number;
  revertedByCommitId?: string;
}

export type DsaPersonalTag = 'none' | 'revisit' | 'hard' | 'star';
export type DsaProblemStatus = 'not_touched' | 'attempted' | 'solved_hint' | 'solved' | 'revisit';

export interface DsaProblemMeta {
  problemId: string;
  notes?: string;
  mistakes?: string;
  personalTag?: DsaPersonalTag;
  nextReviewDate?: string;
  cachedStatusFromLogs?: DsaProblemStatus;
  cachedResolveCount?: number;
  cachedTotalMinutes?: number;
  cachedLastLogAtMs?: number;
  updatedAtMs: number;
}

export type ApplicationStage =
  | 'To research'
  | 'Interested'
  | 'Preparing'
  | 'Applied'
  | 'Referral requested'
  | 'Assessment'
  | 'Interview'
  | 'Offer'
  | 'Rejected'
  | 'Withdrawn';

export interface ApplicationRecord {
  id: string;
  company: string;
  role: string;
  roleType?: string;
  location?: string;
  jobUrl?: string;
  stage: ApplicationStage;
  replyReceived: boolean;
  appliedAtDate?: string;
  deadlineDate?: string;
  followUpDate?: string;
  replyReceivedAt?: string;
  assessmentAt?: string;
  interviewAt?: string;
  offerAt?: string;
  rejectedAt?: string;
  withdrawnAt?: string;
  source?: string;
  stipendOrCtc?: string;
  batchEligibility?: string;
  contactName?: string;
  contactInfo?: string;
  referredBy?: string;
  resumeVersion?: string;
  notes?: string;
  interviewNotes?: string;
  result?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export type TimerMachineState = 'idle' | 'running' | 'paused' | 'stopping';
export type TimerSyncState = 'confirmed' | 'provisional_offline';

export interface TimerRecord {
  state: TimerMachineState;
  revision: number;
  activeTimerId?: string | null;
  stopRequestId?: string | null;
  lastStopRequestId?: string | null;
  lastStopLogId?: string | null;
  activeTaskId?: string | null;
  activeProblemId?: string | null;
  category?: WorkCategory | null;
  label?: string;
  targetMinutes?: number | null;
  startedAtMs?: number | null;
  pausedAccumulatedMs: number;
  pausedAtMs?: number | null;
  stoppedAtMs?: number | null;
  frozenElapsedMs?: number | null;
  notes?: string;
  ownerDeviceId?: string;
  ownerTabId?: string;
  syncState?: TimerSyncState;
  updatedAtMs: number;
}

export type CommitActionType =
  | 'bootstrap'
  | 'log'
  | 'undo'
  | 'skip'
  | 'assign'
  | 'smart_assign'
  | 'edit_plan'
  | 'application'
  | 'json_edit'
  | 'restore'
  | 'import'
  | 'profile';

export interface CommitEntry {
  id: string; // Matches ^c-[0-9]{6}-[a-zA-Z0-9_-]{4,64}$
  seq: number;
  timestampMs: number;
  deviceId: string;
  actionType: CommitActionType;
  summary: string;
  mutationId: string;
  baseCommitId: string;
  changedPaths: Record<string, { before: unknown; after: unknown }>;
}

export interface SnapshotEntry {
  id: string; // e.g. s-000001-boot0000
  createdAtMs: number;
  commitId: string;
  schemaVersion: number;
  payload: AccountMutableState;
}

export interface AccountMeta {
  schemaVersion: number;
  commitCount: number;
  lastCommitId: string;
  lastMutationId: string;
}

export interface AccountMutableState {
  profile: ProfileSettings;
  planOverrides: PlanOverrides;
  daily: Record<string, { tasks: Record<string, DailyTaskIntent> }>;
  logsByMonth: Record<string, Record<string, WorkLog>>;
  dsaProblems: Record<string, DsaProblemMeta>;
  applications: Record<string, ApplicationRecord>;
  timer: TimerRecord;
}

export interface AccountState extends AccountMutableState {
  commits: Record<string, CommitEntry>;
  snapshots: Record<string, SnapshotEntry>;
  meta: AccountMeta;
}

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'queued_offline' | 'failed';
