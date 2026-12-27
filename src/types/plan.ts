export type CalendarEventType = 'fest' | 'exam' | 'endsem';

export interface CalendarEvent {
  name: string;
  type: CalendarEventType;
  start: string; // YYYY-MM-DD
  end: string;   // YYYY-MM-DD
}

export interface RoutineMinutes {
  weekday: {
    dsa: number;
    development: number;
    recording: number;
    shortItem: number;
  };
  weekend: {
    dsa: number;
    development: number;
    recording: number;
    coreCsOrDesign: number;
    aptitude: number;
    applicationsMocksTracker: number;
  };
}

export type WeekdayShortArea = 'coreCs' | 'aptitude' | 'applications';

export interface WeekdayShortItem {
  mon: WeekdayShortArea;
  tue: WeekdayShortArea;
  wed: WeekdayShortArea;
  thu: WeekdayShortArea;
  fri: WeekdayShortArea;
}

export interface WeekTarget {
  week: number;
  start: string;
  end: string;
  dsaTopic: string;
  dsaSolvedTotal: number;
  development: string;
  coreCs: string;
  applications: string;
  sqlTotal: number;
  aptitudeTopic: string;
  aptitudeQuestions: number;
  coreCsTopics: string;
  coreCsWatch: string;
}

export interface DsaProblemRef {
  number: number;
  url: string;
  slug: string;
}

export interface DsaDailyEntry {
  date: string; // YYYY-MM-DD
  topic: string;
  problems: DsaProblemRef[];
}

export interface DsaWeeklyEntry {
  start: string; // YYYY-MM-DD
  topic: string;
  problems: DsaProblemRef[];
}

export interface DsaMonthlyEntry {
  month: string; // YYYY-MM
  plan: string;
  resolveOnly?: boolean;
  problems: DsaProblemRef[];
}

export interface RecordingTopic {
  date: string;
  topic: string;
}

export interface MonthlyTarget {
  'End of': string;
  DSA: string;
  'SQL 50': string;
  'Aptitude questions': string;
  Mocks: string;
  Applications: string;
  Milestone: string;
}

export interface PlanResource {
  Area: string;
  'Learn and practise from': string;
  Measure: string;
  'Done by': string;
}

export interface PlanMeasure {
  Measure: string;
  Target: string;
}

export interface SystemDesignItem {
  When: string;
  'LLD: code it': string;
  'HLD: draw and explain': string;
}

export interface AptitudeLink {
  Topic: string;
  Lesson: string;
  Practice: string;
}

export interface InterviewSkill {
  Skill: string;
  When: string;
  Target: string;
}

export interface PlanSection {
  level: number;
  title: string;
  markdown: string;
}

export interface PlanSeed {
  schemaVersion: number;
  title: string;
  start: string;
  end: string;
  calendar: CalendarEvent[];
  routineMinutes: RoutineMinutes;
  weekdayShortItem: WeekdayShortItem;
  weeks: WeekTarget[];
  dsaDaily: DsaDailyEntry[];
  dsaWeekly: DsaWeeklyEntry[];
  dsaMonthly: DsaMonthlyEntry[];
  recordingTopics: RecordingTopic[];
  monthlyTargets: MonthlyTarget[];
  resources: PlanResource[];
  measures: PlanMeasure[];
  systemDesign: SystemDesignItem[];
  aptitudeLinks: AptitudeLink[];
  interviewSkills: InterviewSkill[];
  sections: PlanSection[];
  pauseNewProblemsWindow?: string; // "YYYY-MM-DD..YYYY-MM-DD"
}

export interface PlanChange {
  id: string;
  date: string; // YYYY-MM-DD (IST)
  field: string; // e.g., "weeks.2.dsaSolvedTotal" or "monthlyTargets.2.DSA"
  oldValue: string | number;
  newValue: string | number;
  reason: string;
  createdAt: number;
}
