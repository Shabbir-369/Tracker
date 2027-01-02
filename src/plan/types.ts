export interface PlanLink {
  anchorText: string;
  url: string;
}

export interface PlanRun {
  text: string;
  url?: string;
}

export interface PlanHeading {
  id: string;
  blockId: string;
  level: 1 | 2 | 3;
  text: string;
}

export interface PlanParagraphBlock {
  kind: 'heading' | 'paragraph' | 'bullet';
  id: string;
  level?: 1 | 2 | 3;
  sectionId: string;
  text: string;
  runs: PlanRun[];
  links: PlanLink[];
}

export interface PlanTableCell {
  text: string;
  runs: PlanRun[];
  links: PlanLink[];
}

export interface PlanTableRow {
  id: string;
  cells: PlanTableCell[];
}

export interface PlanTableBlock {
  kind: 'table';
  id: string;
  key: TableKey;
  sectionId: string;
  headers: string[];
  rows: PlanTableRow[];
}

export type PlanDocumentBlock = PlanParagraphBlock | PlanTableBlock;

export type TableKey =
  | 'calendar'
  | 'resources'
  | 'weeklyRoutine'
  | 'weekByWeek'
  | 'sqlAndAptitude'
  | 'coreCs'
  | 'systemDesign'
  | 'interviewSkills'
  | 'monthlyTargets'
  | 'whereToApply'
  | 'january'
  | 'february'
  | 'marchAndApril'
  | 'mayToAugust'
  | 'recording'
  | 'aptitudeLinks';

export type DsaPhase = 'jan' | 'feb' | 'mar_apr' | 'may_jul' | 'aug_resolve';

export interface PlanDsaProblem {
  id: string; // stable "lc-{number}"
  number: number;
  title: string; // derived from link slug
  slug: string;
  url: string;
  phase: DsaPhase;
  scheduleId: string;
  scheduleLabel: string;
  isoDate: string | null; // exact for jan/feb
  topic: string;
  month: string; // '2027-01' .. '2027-08'
  orderIndex: number; // 1..450 for new, 1..50 for aug_resolve
}

export interface PlanRecordingTopic {
  id: string;
  weekIndex: number; // 0 = Jan 1 (10 days), 1..16 = Jan 11..Apr 26
  weekOf: string;
  dayOffset: number; // 0..9 for week 0, 0..6 for weeks 1..16
  text: string;
}

export interface PlanCounts {
  headingsTotal: number;
  headingsTitle: number;
  headingsSections: number;
  headingsSubsections: number;
  tablesWithContent: number;
  tableRowCounts: Record<TableKey, number>;
  totalLinks: number;
  uniqueLinks: number;
  dsaJan: number;
  dsaFeb: number;
  dsaMarApr: number;
  dsaMay: number;
  dsaJune: number;
  dsaJuly: number;
  dsaMayToJul: number;
  dsaNewTotal: number;
  dsaNewUnique: number;
  dsaAugustResolves: number;
  dsaAugustAllInNew: boolean;
  marAprRunningTotals: number[];
  recordingTopicsTotal: number;
  recordingJan1Count: number;
  recordingWeeklyCounts: number[];
  a2zCatalogueCount: number;
}

export interface GeneratedPlan {
  sourceFile: string;
  headings: PlanHeading[];
  documentBlocks: PlanDocumentBlock[];
  tables: Record<TableKey, { id: string; headers: string[]; rows: PlanTableRow[] }>;
  allLinks: (PlanLink & { blockId: string; orderIndex: number })[];
  dsa: {
    newProblems: PlanDsaProblem[];
    augustResolves: PlanDsaProblem[];
    marAprRunningTotals: number[];
  };
  recordingTopics: PlanRecordingTopic[];
  counts: PlanCounts;
}

export interface A2zProblem {
  id: number;
  problem_name: string;
  topic: string;
  difficulty: string;
  leetcode_url: string;
  youtube_url: string;
}
