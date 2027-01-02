export type ThemeMode = 'light' | 'dark';

export type TaskArea =
  | 'resolve'
  | 'dsa'
  | 'development'
  | 'recording'
  | 'coreCs'
  | 'aptitude'
  | 'sql'
  | 'applications'
  | 'contest'
  | 'star'
  | 'mock'
  | 'paperCoding'
  | 'machineCoding'
  | 'debugging'
  | 'systemDesign'
  | 'custom';

export type ProgressStatus =
  | 'unseen'
  | 'attempted'
  | 'solved_help'
  | 'solved'
  | 'done'
  | 'skipped';

export interface Estimates {
  newProblem: number;
  resolve: number;
  devVideo: number;
  coreCs: number;
  aptitudeLearn: number;
  aptitudeQuestions40: number;
  sql: number;
  recording: number;
  applications: number;
  mock: number;
  starStory: number;
  design: number;
}

export const DEFAULT_ESTIMATES: Estimates = {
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
};

export interface Profile {
  name: string;
  passingYear: number;
  theme: ThemeMode;
  weekdayMinutes: number;
  weekendMinutes: number;
  juneAugWeekdayMinutes: number;
  juneAugWeekendMinutes: number;
  estimates: Estimates;
  updatedAt: number;
}

export function createDefaultProfile(name = ''): Profile {
  return {
    name,
    passingYear: 2028,
    theme: 'light',
    weekdayMinutes: 220,
    weekendMinutes: 505, // sum of routine rows per BUILD_PROMPT.md Section 5
    juneAugWeekdayMinutes: 60,
    juneAugWeekendMinutes: 300,
    estimates: { ...DEFAULT_ESTIMATES },
    updatedAt: 0
  };
}

export interface PlanItemEdit {
  hidden?: boolean;
  title?: string;
  target?: number;
  date?: string;
  note?: string;
  updatedAt: number;
}

export interface CustomItem {
  id: string;
  title: string;
  area: TaskArea;
  minutes: number;
  url?: string;
  note?: string;
  createdAt: number;
}

export type TaskState = 'todo' | 'done' | 'skipped';
export type TaskOrigin = 'auto' | 'manual';

export interface TaskRecord {
  id: string;
  sourceId?: string;
  title: string;
  area: TaskArea;
  minutes: number;
  order: number;
  state: TaskState;
  origin: TaskOrigin;
  skipReason?: string;
  note?: string;
  url?: string;
  createdAt: number;
}

export interface AttemptRecord {
  id: string;
  date: string;
  status: ProgressStatus;
  minutes: number;
  note?: string;
  mistake?: string;
  isResolve?: boolean;
}

export interface ProgressRecord {
  status: ProgressStatus;
  firstSolvedDate?: string;
  lastDate?: string;
  attempts: number;
  minutes: number;
  note?: string;
  mistake?: string;
  reSolveDates?: string[];
  attemptLog?: AttemptRecord[];
  updatedAt: number;
}

export interface DaySummary {
  minutes: number;
  completedCount: number;
  areaCounts?: Record<string, number>;
  aptitudeAccuracy?: number;
  mockScore?: number;
  fillerWpm?: number;
}

export type ApplicationStage =
  | 'To apply'
  | 'Applied'
  | 'Assessment'
  | 'Interview'
  | 'Offer'
  | 'Rejected';

export interface ApplicationRecord {
  id: string;
  company: string;
  role: string;
  link?: string;
  source?: string;
  stage: ApplicationStage;
  appliedDate?: string;
  followUpDate?: string;
  followedUpDate?: string;
  referrals?: string;
  referral2?: string;
  referralStatus?: string;
  checklist?: boolean[];
  notes?: string;
  createdAt: number;
  updatedAt: number;
}

export interface TimerState {
  running: boolean;
  paused: boolean;
  sourceId?: string;
  taskId?: string;
  date?: string;
  title: string;
  area: TaskArea;
  estimateMinutes?: number;
  startedAt: number | null;
  accumulatedMs: number;
  updatedAt: number;
}

export interface EventRecord {
  id: string;
  time: number;
  path: string;
  source: string;
  oldValue: unknown;
  newValue: unknown;
}

export interface MetaRecord {
  historyUnlockAt?: number;
  lastBackupAt?: number;
}

/** In-memory view of v2/users/{uid}/ — plan & catalogue never stored in Firebase. */
export interface UserData {
  profile: Profile;
  edits: Record<string, PlanItemEdit>;
  custom: Record<string, CustomItem>;
  tasks: Record<string, Record<string, TaskRecord>>;
  progress: Record<string, ProgressRecord>;
  days: Record<string, DaySummary>;
  applications: Record<string, ApplicationRecord>;
  timer: TimerState | null;
  meta: MetaRecord;
}

export type SaveStatus = 'saved' | 'waiting' | 'failed';
