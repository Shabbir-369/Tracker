import type { ApplicationStage, WorkCategory } from './models';

export interface CategoryDisplayMeta {
  key: WorkCategory;
  label: string;
  shortLabel: string;
  unitLabel: string;
  defaultDurationMin: number;
}

export const CATEGORY_META: Record<WorkCategory, CategoryDisplayMeta> = {
  dsa_new: {
    key: 'dsa_new',
    label: 'DSA New Problem',
    shortLabel: 'DSA New',
    unitLabel: 'problem',
    defaultDurationMin: 30
  },
  dsa_resolve: {
    key: 'dsa_resolve',
    label: 'DSA Re-solve',
    shortLabel: 'Re-solve',
    unitLabel: 're-solve',
    defaultDurationMin: 20
  },
  dev: {
    key: 'dev',
    label: 'Development Lecture',
    shortLabel: 'Dev',
    unitLabel: 'lecture',
    defaultDurationMin: 45
  },
  core_cs: {
    key: 'core_cs',
    label: 'Core CS',
    shortLabel: 'Core CS',
    unitLabel: 'topic',
    defaultDurationMin: 60
  },
  sql: {
    key: 'sql',
    label: 'LeetCode SQL 50',
    shortLabel: 'SQL',
    unitLabel: 'problem',
    defaultDurationMin: 20
  },
  aptitude: {
    key: 'aptitude',
    label: 'Aptitude Practice',
    shortLabel: 'Aptitude',
    unitLabel: 'question',
    defaultDurationMin: 30
  },
  sys_design: {
    key: 'sys_design',
    label: 'System Design (LLD / HLD)',
    shortLabel: 'Sys Design',
    unitLabel: 'design',
    defaultDurationMin: 60
  },
  recording: {
    key: 'recording',
    label: 'Communication Recording',
    shortLabel: 'Recording',
    unitLabel: 'recording',
    defaultDurationMin: 10
  },
  mock: {
    key: 'mock',
    label: 'Mock Interview',
    shortLabel: 'Mock',
    unitLabel: 'mock',
    defaultDurationMin: 60
  },
  app_activity: {
    key: 'app_activity',
    label: 'Applications & Outreach',
    shortLabel: 'Apps',
    unitLabel: 'application',
    defaultDurationMin: 20
  },
  interview_skill: {
    key: 'interview_skill',
    label: 'Interview Prep / PR / STAR',
    shortLabel: 'Interview',
    unitLabel: 'item',
    defaultDurationMin: 30
  },
  custom: {
    key: 'custom',
    label: 'Personal Todo',
    shortLabel: 'Custom',
    unitLabel: 'item',
    defaultDurationMin: 30
  }
};

export const ALL_WORK_CATEGORIES: WorkCategory[] = Object.keys(CATEGORY_META) as WorkCategory[];

export const ALL_APPLICATION_STAGES: ApplicationStage[] = [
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
];

export function formatDurationCompact(totalMin: number): string {
  const m = Math.max(0, Math.round(totalMin));
  if (m < 60) return `${m}m`;
  const hrs = Math.floor(m / 60);
  const rem = m % 60;
  return rem === 0 ? `${hrs}h` : `${hrs}h ${rem}m`;
}

export function formatClockMs(elapsedMs: number): string {
  const totalSec = Math.max(0, Math.floor(elapsedMs / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}
