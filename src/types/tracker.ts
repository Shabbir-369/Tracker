export type StatusSemantic =
  | 'neutral'
  | 'attempted'
  | 'solved_hint'
  | 'solved'
  | 'revisit';

export type ProblemStatus = string;

export interface SessionRevision extends SessionRecord {
  revisedAt: number | object;
}

export interface CurriculumProblem {
  name: string;
  difficulty: 'Easy' | 'Medium' | 'Hard' | string;
  link?: string;
  youtubeUrl?: string;
  tags?: string[];
  notes?: string;
  order: number;
  officialOrder?: number;
  source?: string;
  sourceId?: number;
  latestStatus?: ProblemStatus;
  createdAt?: number;
  updatedAt?: number;
}

export interface CurriculumSubtopic {
  name: string;
  order: number;
  source?: string;
  problems?: Record<string, CurriculumProblem>;
  createdAt?: number;
  updatedAt?: number;
}

export interface CurriculumTopic {
  name: string;
  order: number;
  source?: string;
  subtopics?: Record<string, CurriculumSubtopic>;
  createdAt?: number;
  updatedAt?: number;
}

export type CurriculumTree = Record<string, CurriculumTopic>;

export interface SessionRecord {
  id?: string;
  type: 'problem' | 'study';
  mode: 'live' | 'manual';
  problemId?: string | null;
  topicId: string;
  subtopicId: string;
  topicName?: string;
  subtopicName?: string;
  problemName?: string | null;
  label?: string;
  status?: ProblemStatus | null;
  startedAt: number;
  durationSeconds: number;
  notes?: string;
  mistakeNote?: string;
  clientMutationId?: string;
  createdAt?: number | object;
  updatedAt?: number | object;
  deletedAt?: number | null;
}

export interface ActiveTimer {
  sessionDraftId: string;
  type: 'problem' | 'study';
  topicId: string;
  subtopicId: string;
  problemId?: string | null;
  topicName?: string;
  subtopicName?: string;
  problemName?: string | null;
  label?: string;
  link?: string;
  taskId?: string;
  date?: string;
  estimateMinutes?: number;
  status?: ProblemStatus | null;
  notes?: string;
  startedAt: number;
  elapsedBeforeRun: number;
  runningSince: number | null;
  isPaused: boolean;
  updatedAt: number;
}
