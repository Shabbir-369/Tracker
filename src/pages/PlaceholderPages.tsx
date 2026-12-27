interface PageStubProps {
  title: string;
  subtitle: string;
  milestone: string;
}

function PageStub({ title, subtitle, milestone }: PageStubProps) {
  return (
    <div className="space-y-4">
      <header className="pb-4 border-b border-[var(--rule)]">
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
          {title}
        </h1>
        <p className="text-sm text-[var(--ink-muted)] mt-1">{subtitle}</p>
      </header>

      <div className="border border-[var(--rule)] bg-[var(--surface)] rounded-[var(--radius-sm)] px-4 py-3 text-sm text-[var(--ink-muted)]">
        Scheduled for {milestone}. Navigation and theme tokens are active.
      </div>
    </div>
  );
}

export function TodayPage() {
  return (
    <PageStub
      title="Today"
      subtitle="Route position, running status, and today's ordered timetable."
      milestone="Milestone 3"
    />
  );
}

export function JourneyPage() {
  return (
    <PageStub
      title="Journey"
      subtitle="Every station from Jan 1 to Aug 31, 2027 with weekly target vs actual."
      milestone="Milestone 4"
    />
  );
}

export function ProgressPage() {
  return (
    <PageStub
      title="Progress"
      subtitle="Original target, current target, and actuals across DSA, SQL, aptitude, and applications."
      milestone="Milestone 5"
    />
  );
}

export function PlanPage() {
  return (
    <PageStub
      title="Plan"
      subtitle="Searchable source plan with links, editable targets, and change history."
      milestone="Milestone 4"
    />
  );
}

export function ApplicationsPage() {
  return (
    <PageStub
      title="Applications"
      subtitle="Pipeline, 5-day follow-up alerts, referral and cold email templates."
      milestone="Milestone 6"
    />
  );
}

export function InterviewBankPage() {
  return (
    <PageStub
      title="Interview bank"
      subtitle="STAR stories, resume defence sheet, core CS notes, and system design checklist."
      milestone="Milestone 6"
    />
  );
}

export function SundayReviewPage() {
  return (
    <PageStub
      title="Sunday review"
      subtitle="Weekly target vs actual, reflection prompts, and rule-based adjustments."
      milestone="Milestone 5"
    />
  );
}

export function SettingsPage() {
  return (
    <PageStub
      title="Settings"
      subtitle="Import plan-seed.json, export/restore JSON backups, thresholds, and account."
      milestone="Milestone 2 & 7"
    />
  );
}
