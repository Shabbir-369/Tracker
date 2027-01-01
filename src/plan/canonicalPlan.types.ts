export interface CanonicalLink {
  anchorText: string;
  url: string;
  normalizedUrl: string;
}

export interface OrderedHyperlinkTuple {
  blockIndex: number;
  rowIndex: number;
  colIndex: number;
  linkIndex: number;
  anchorText: string;
  normalizedUrl: string;
}

export interface CanonicalParagraphBlock {
  blockId: string;
  blockIndex: number;
  type: 'paragraph';
  style: string;
  isList: boolean;
  text: string;
  links: CanonicalLink[];
}

export interface CanonicalTableCell {
  text: string;
  links: CanonicalLink[];
}

export interface CanonicalTableBlock {
  blockId: string;
  blockIndex: number;
  type: 'table';
  rows: CanonicalTableCell[][];
}

export type CanonicalRawBlock = CanonicalParagraphBlock | CanonicalTableBlock;

export interface CollegeCalendarEvent {
  id: string;
  when: string;
  event: string;
  mode: string;
}

export interface CanonicalResourceRow {
  id: string;
  area: string;
  source: string;
  measure: string;
  doneBy: string;
}

export interface WeeklyRoutineRow {
  area: string;
  eachWeekday: string;
  eachWeekendDay: string;
}

export interface CanonicalWeeklyTarget {
  weekNumber: number;
  startsLabel: string;
  dsaTopic: string;
  dsaRunningTotal: number;
  developmentLectures: string;
  coreCs: string;
  applyTarget: string;
  sqlRunningTotal: number;
  aptitudeTopic: string;
  aptitudeQuestions: number;
}

export interface CanonicalMonthlyTarget {
  monthIndex: number;
  endOfMonth: string;
  dsaTargetText: string;
  sqlTotal: number;
  aptitudeCumulative: number;
  mocksCumulative: number;
  applicationsTargetText: string;
  milestone: string;
}

export interface CoreCsTopicRow {
  id: string;
  weekLabel: string;
  topics: string;
  watch: string;
}

export interface SystemDesignRow {
  id: string;
  when: string;
  lldText: string;
  lldLinks: CanonicalLink[];
  hldText: string;
  hldLinks: CanonicalLink[];
}

export interface InterviewSkillRow {
  id: string;
  skill: string;
  when: string;
  target: string;
}

export interface PortalRow {
  id: string;
  whereText: string;
  links: CanonicalLink[];
  bestFor: string;
  howOften: string;
}

export type DsaPhase = 'jan_daily' | 'feb_daily' | 'mar_apr_weekly' | 'may_jul_monthly' | 'aug_resolve';

export interface CanonicalDsaProblem {
  id: string; // e.g. "lc-1"
  leetcodeNumber: number;
  title: string;
  url: string;
  phase: DsaPhase;
  scheduleLabel: string;
  isoDate: string | null;
  watchTopic: string;
  isHardSevenDayReSolve: boolean;
  orderIndex: number;
}

export interface JanDailyDsaRow {
  dateLabel: string;
  isoDate: string;
  watch: string;
  solveText: string;
  problemIds: string[];
}

export interface FebDailyDsaRow {
  febDay: string;
  isoDate: string;
  topic: string;
  solveText: string;
  problemIds: string[];
}

export interface MarAprWeeklyDsaRow {
  weekLabel: string;
  topic: string;
  solveText: string;
  problemIds: string[];
}

export interface MayAugMonthlyDsaRow {
  month: string;
  plan: string;
  solveText: string;
  problemIds: string[];
}

export interface RecordingWeekRow {
  weekNumber: number;
  weekOf: string;
  topicsText: string;
  topics: string[];
}

export interface AptitudeLinkRow {
  id: string;
  topic: string;
  lessonLabel: string;
  lessonUrl: string;
  practiceLabel: string;
  practiceUrl: string;
}

export interface CoreCsToolGroup {
  blockId: string;
  category: string;
  text: string;
  links: CanonicalLink[];
}

export interface SourceDiscrepancyNote {
  id: string;
  title: string;
  sourceLocations: string;
  summary: string;
}

export interface CanonicalPlan {
  meta: {
    sourceFile: string;
    sourceSha256: string;
    title: string;
    subtitle: string;
    blockCount: number;
    hyperlinkCount: number;
  };
  overview: {
    doFirstHeading: string;
    doFirstIntro: { text: string; links: CanonicalLink[] };
    doFirstBullets: string[];
    readThisFirstHeading: string;
    readThisFirstIntro: string;
    readThisFirstBullets: string[];
  };
  collegeCalendar: CollegeCalendarEvent[];
  resources: CanonicalResourceRow[];
  weeklyRoutine: {
    rows: WeeklyRoutineRow[];
    restNote: string;
    contestAndReSolveRule: string;
  };
  weeklyTargetsIntro: string;
  weeklyTargets: CanonicalWeeklyTarget[];
  sqlAndAptitudeNote: string;
  coreCsNote: string;
  coreCsTopics: CoreCsTopicRow[];
  systemDesignNote: string;
  systemDesign: SystemDesignRow[];
  interviewPrep: {
    heading: string;
    bullets: string[];
    yourDayInOrderHeading: string;
    yourDayInOrderSteps: string[];
    alsoPartOfPlanHeading: string;
    alsoPartOfPlanBullets: string[];
    skillsIntro: string;
    skills: InterviewSkillRow[];
  };
  monthlyTargets: CanonicalMonthlyTarget[];
  monthlyNotes: string[];
  applicationsAndOutreach: {
    portals: PortalRow[];
    howToApplySteps: string[];
    weeklySplit: string;
    referralTemplate: string;
    coldEmailTemplate: string;
  };
  dsa: {
    janNote: string;
    janHardRule: string;
    febNote: string;
    marAprNote: string;
    mayAugInternshipNote: string;
    newProblems: CanonicalDsaProblem[];
    augResolves: CanonicalDsaProblem[];
    janDailySchedule: JanDailyDsaRow[];
    febDailySchedule: FebDailyDsaRow[];
    marAprWeeklySchedule: MarAprWeeklyDsaRow[];
    mayAugMonthlySchedule: MayAugMonthlyDsaRow[];
  };
  recording: {
    protocol: string;
    weeks: RecordingWeekRow[];
    postAprilRotationNote: string;
  };
  aptitudeLinks: AptitudeLinkRow[];
  coreCsToolLinks: {
    intro: string;
    groups: CoreCsToolGroup[];
  };
  sourceDiscrepancies: SourceDiscrepancyNote[];
  orderedHyperlinks: OrderedHyperlinkTuple[];
  rawBlocks: CanonicalRawBlock[];
}
