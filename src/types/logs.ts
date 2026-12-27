import type { PlanChange, PlanSeed } from './plan';
import type { ActiveTimer, CurriculumTree, ProblemStatus, SessionRecord, SessionRevision, StatusSemantic } from './tracker';

export type TaskStatus = 'pending' | 'done' | 'skipped' | 'rescheduled' | 'dropped';

export interface DailyTaskCompletion {
  taskId: string;
  status: TaskStatus;
  reason?: string;
  rescheduledTo?: string; // YYYY-MM-DD
  completedAt?: number;
  minutes?: number;
}

export interface CustomTodoItem {
  id: string;
  title: string;
  estimateMinutes: number;
  area?: string;
  isCustom: boolean; // true = user's own todo (never counts toward plan targets)
}

export interface DailyLog {
  date: string; // YYYY-MM-DD
  tasks: Record<string, DailyTaskCompletion>;
  minutesByArea: Record<string, number>;
  customTodos?: CustomTodoItem[];
  removedTaskIds?: string[];
  taskOrder?: string[];
  availableMinutes?: number;
  busy?: boolean;
  recording?: {
    done: boolean;
    wpm?: number;
    fillerWpm?: number;
    oneFix?: string;
    minutes?: number;
  };
  githubCommit?: boolean;
}

export interface SqlLog {
  id: string;
  date: string;
  problemName: string;
  url?: string;
  solvedWithoutHelp: boolean;
  notes?: string;
  minutes?: number;
  createdAt: number;
}

export interface AptitudeLog {
  id: string;
  date: string;
  topic: string;
  attempted: number;
  correct: number;
  minutes: number;
  createdAt: number;
}

export interface CoreCsLog {
  id: string;
  date: string;
  subject: 'OOP' | 'DBMS' | 'OS' | 'CN';
  topic: string;
  answeredAloud: boolean;
  notes?: string;
  minutes?: number;
  createdAt: number;
}

export interface DevLog {
  id: string;
  date: string;
  module: string;
  minutes: number;
  featureShipped?: string;
  repoOrLiveUrl?: string;
  createdAt: number;
}

export type ApplicationStage =
  | 'to_apply'
  | 'applied'
  | 'referral_asked'
  | 'oa'
  | 'interview'
  | 'offer'
  | 'rejected';

export interface ApplicationLog {
  id: string;
  company: string;
  role: string;
  tier: '20+_LPA' | '8-15_LPA' | 'internship';
  channel: 'off_campus' | 'referral' | 'cold_email' | 'campus';
  stage: ApplicationStage;
  appliedDate?: string; // YYYY-MM-DD
  lastFollowUpDate?: string;
  referralContact?: string;
  link?: string;
  notes?: string;
  createdAt: number;
  updatedAt: number;
}

export interface MockLog {
  id: string;
  date: string;
  kind: 'dsa_mock' | 'oa_mock' | 'system_design_mock' | 'hr_mock';
  scorePct: number;
  maxScore?: number;
  notes?: string;
  minutes?: number;
  createdAt: number;
}

export interface StoryItem {
  id: string;
  title: string;
  situation: string;
  task: string;
  action: string;
  result: string;
  projectTag?: string;
  updatedAt: number;
}

export interface DesignLog {
  id: string;
  date: string;
  kind: 'LLD' | 'HLD';
  title: string;
  status: 'planned' | 'coded' | 'explained';
  notes?: string;
  minutes?: number;
  createdAt: number;
}

export interface PrLog {
  id: string;
  date: string;
  repo: string;
  title: string;
  url?: string;
  status: 'open' | 'merged';
  minutes?: number;
  createdAt: number;
}

export interface ReviewLog {
  id: string;
  weekNumber: number;
  date: string;
  workedWell: string;
  slowedDown: string;
  nextWeekFocus: string;
  acceptedSuggestions: string[];
  createdAt: number;
}

export interface ResumeDefenceItem {
  id: string;
  project: string;
  what: string;
  why: string;
  whatBroke: string;
  wouldChange: string;
}

export interface LogsCollection {
  sql: Record<string, SqlLog>;
  aptitude: Record<string, AptitudeLog>;
  coreCs: Record<string, CoreCsLog>;
  development: Record<string, DevLog>;
  applications: Record<string, ApplicationLog>;
  mocks: Record<string, MockLog>;
  stories: Record<string, StoryItem>;
  designs: Record<string, DesignLog>;
  prs: Record<string, PrLog>;
  reviews: Record<string, ReviewLog>;
  resumeDefence?: Record<string, ResumeDefenceItem>;
}

export interface UserSettings {
  profile?: {
    name: string;
    passingYear: number;
  };
  statuses: ProblemStatus[];
  statusSemantics: Record<string, StatusSemantic>;
  thresholds: {
    hintFreeTargetPct: number; // default 60
    followUpDays: number;      // default 5
    adherenceFloorPct: number; // default 80
  };
  links: {
    devPlaylist: string;
    dsaSheet: string;
    resumeUrl: string;
    githubUrl: string;
  };
}

export interface CommitDiff {
  path: string;
  before: unknown;
  after: unknown;
}

export interface CommitEntry {
  id: string;
  seq: number;
  time: number;
  device: string;
  message: string;
  diffs?: CommitDiff[];
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
  snapshot?: Record<string, unknown>;
}

export interface UserDatabase {
  schemaVersion: number;
  curriculum: CurriculumTree;
  sessions: Record<string, SessionRecord>;
  history?: Record<string, Record<string, SessionRevision>>;
  commits?: Record<string, CommitEntry>;
  activeTimer: ActiveTimer | null;
  settings: UserSettings;
  meta: {
    curriculumInitialized?: boolean;
    lastCommitDigest?: string;
    lastCommitSeq?: number;
    lastSnapshotTime?: number;
    lastBackupAt?: number;
    historyUnlockAt?: number | null;
    curriculumSource?: {
      source: string;
      totalProblems: number;
      totalTopics: number;
      syncedAt: number;
    };
  };
  plan: {
    base: PlanSeed | null;
    changes: Record<string, PlanChange>;
  };
  daily: Record<string, DailyLog>;
  logs: LogsCollection;
}
