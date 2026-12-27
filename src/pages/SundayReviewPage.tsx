import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTracker } from '../data/repository';
import { addDaysIST, todayIST } from '../engine/dates';
import { evaluatePlanRules } from '../engine/analytics';
import { buildDaySchedule, findWeekForDate } from '../engine/scheduler';
import { summarizeProblemSessions } from '../engine/dsa';

export function SundayReviewPage() {
  const { db, effectivePlan, upsertLog } = useTracker();
  const today = todayIST();

  const [workedWell, setWorkedWell] = useState('');
  const [slowedDown, setSlowedDown] = useState('');
  const [nextWeekFocus, setNextWeekFocus] = useState('');
  const [accepted, setAccepted] = useState<string[]>([]);
  const [savedNotice, setSavedNotice] = useState(false);

  const currentWeek = useMemo(() => {
    if (!effectivePlan) return null;
    return findWeekForDate(today, effectivePlan.weeks) || effectivePlan.weeks[0] || null;
  }, [effectivePlan, today]);

  const weekSummary = useMemo(() => {
    if (!effectivePlan || !currentWeek) return null;
    let planned = 0;
    let done = 0;
    let cur = currentWeek.start;
    while (cur <= currentWeek.end) {
      const sched = buildDaySchedule(cur, effectivePlan, db.sessions, db.daily, {
        includeBacklog: false,
      });
      planned += sched.tasks.length;
      const log = db.daily[cur];
      for (const t of sched.tasks) {
        if (log?.tasks?.[t.id]?.status === 'done') done++;
      }
      cur = addDaysIST(cur, 1);
    }

    const summaries = summarizeProblemSessions(db.sessions);
    let solvedInWeek = 0;
    for (const s of summaries.values()) {
      if (
        s.firstSolvedDate &&
        s.firstSolvedDate >= currentWeek.start &&
        s.firstSolvedDate <= currentWeek.end
      ) {
        solvedInWeek++;
      }
    }
    return { planned, done, solvedInWeek };
  }, [effectivePlan, currentWeek, db.sessions, db.daily]);

  const suggestions = useMemo(() => {
    if (!effectivePlan) return [];
    return evaluatePlanRules(today, effectivePlan, db.sessions, db.daily, db.logs);
  }, [today, effectivePlan, db.sessions, db.daily, db.logs]);

  const pastReviews = useMemo(
    () =>
      Object.values(db.logs.reviews || {}).sort(
        (a, b) => Number(b.createdAt) - Number(a.createdAt)
      ),
    [db.logs.reviews]
  );

  if (!effectivePlan || !currentWeek || !weekSummary) {
    return (
      <div className="space-y-4">
        <header className="pb-4 border-b border-[var(--rule)]">
          <h1 className="font-display text-2xl sm:text-3xl font-bold">Sunday review</h1>
        </header>
        <div className="border border-[var(--rule)] bg-[var(--surface)] rounded-[var(--radius-sm)] p-5 text-sm">
          Import <code>plan-seed.json</code> in{' '}
          <Link to="/settings" className="text-[var(--route-blue)] underline">
            Settings
          </Link>{' '}
          to enable weekly reviews.
        </div>
      </div>
    );
  }

  const toggleSuggestion = (id: string) => {
    setAccepted((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = `rev_${currentWeek.week}_${today}`;
    await upsertLog('reviews', id, {
      id,
      weekNumber: currentWeek.week,
      date: today,
      workedWell: workedWell.trim(),
      slowedDown: slowedDown.trim(),
      nextWeekFocus: nextWeekFocus.trim(),
      acceptedSuggestions: accepted,
      createdAt: Date.now(),
    });
    setWorkedWell('');
    setSlowedDown('');
    setNextWeekFocus('');
    setAccepted([]);
    setSavedNotice(true);
  };

  return (
    <div className="space-y-6">
      <header className="pb-4 border-b border-[var(--rule)]">
        <h1 className="font-display text-2xl sm:text-3xl font-bold">Sunday review</h1>
        <p className="text-sm text-[var(--ink-muted)] mt-1">
          Week {currentWeek.week} ({currentWeek.start} – {currentWeek.end}) · Target vs actual
          auto-filled.
        </p>
      </header>

      {/* Auto-filled Target vs Actual */}
      <section className="border border-[var(--rule)] bg-[var(--surface)] rounded-[var(--radius-sm)] p-4 grid sm:grid-cols-3 gap-4 text-sm tabular">
        <div>
          <div className="text-xs text-[var(--ink-muted)]">Tasks completed</div>
          <div className="font-display text-xl font-bold">
            {weekSummary.done} / {weekSummary.planned}
          </div>
        </div>
        <div>
          <div className="text-xs text-[var(--ink-muted)]">New DSA this week</div>
          <div className="font-display text-xl font-bold">{weekSummary.solvedInWeek}</div>
        </div>
        <div>
          <div className="text-xs text-[var(--ink-muted)]">Week DSA cumulative target</div>
          <div className="font-display text-xl font-bold">{currentWeek.dsaSolvedTotal}</div>
        </div>
      </section>

      {/* Rule Suggestions */}
      {suggestions.length > 0 && (
        <section className="border border-[var(--station-yellow)] bg-[var(--surface)] rounded-[var(--radius-sm)] p-4 space-y-2">
          <h2 className="font-display text-base font-bold">Suggested adjustments</h2>
          {suggestions.map((s) => (
            <label
              key={s.id}
              className="flex items-start gap-2.5 p-2.5 border border-[var(--rule)] bg-[var(--paper)] rounded-[var(--radius-sm)] text-xs cursor-pointer"
            >
              <input
                type="checkbox"
                checked={accepted.includes(s.id)}
                onChange={() => toggleSuggestion(s.id)}
                className="mt-0.5"
              />
              <div>
                <div className="font-semibold">{s.title}</div>
                <div className="text-[var(--ink-muted)] mt-0.5">{s.explanation}</div>
              </div>
            </label>
          ))}
        </section>
      )}

      {/* 3 Reflection Questions */}
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="border border-[var(--rule)] bg-[var(--surface)] rounded-[var(--radius-sm)] p-5 space-y-4 text-sm"
      >
        <label className="block space-y-1">
          <span className="font-semibold">1. What worked well this week?</span>
          <textarea
            rows={2}
            value={workedWell}
            onChange={(e) => setWorkedWell(e.target.value)}
            required
            className="w-full px-3 py-2 border border-[var(--rule)] bg-[var(--paper)] rounded-[var(--radius-sm)]"
          />
        </label>
        <label className="block space-y-1">
          <span className="font-semibold">2. What slowed you down?</span>
          <textarea
            rows={2}
            value={slowedDown}
            onChange={(e) => setSlowedDown(e.target.value)}
            required
            className="w-full px-3 py-2 border border-[var(--rule)] bg-[var(--paper)] rounded-[var(--radius-sm)]"
          />
        </label>
        <label className="block space-y-1">
          <span className="font-semibold">3. What is your #1 focus for next week?</span>
          <textarea
            rows={2}
            value={nextWeekFocus}
            onChange={(e) => setNextWeekFocus(e.target.value)}
            required
            className="w-full px-3 py-2 border border-[var(--rule)] bg-[var(--paper)] rounded-[var(--radius-sm)]"
          />
        </label>
        <div className="flex items-center gap-3">
          <button
            type="submit"
            className="px-4 py-2 text-xs font-semibold bg-[var(--route-blue)] text-white rounded-[var(--radius-sm)]"
          >
            Save Sunday review
          </button>
          {savedNotice && (
            <span className="text-xs text-[var(--on-time)] font-semibold">Review saved.</span>
          )}
        </div>
      </form>

      {/* Past Reviews */}
      {pastReviews.length > 0 && (
        <section className="border border-[var(--rule)] bg-[var(--surface)] rounded-[var(--radius-sm)] divide-y divide-[var(--rule)] text-xs">
          {pastReviews.map((r) => (
            <div key={r.id} className="p-4 space-y-1">
              <div className="font-display font-bold text-sm">
                Week {r.weekNumber} · {r.date}
              </div>
              <div>
                <strong>Worked:</strong> {r.workedWell}
              </div>
              <div>
                <strong>Slowed down:</strong> {r.slowedDown}
              </div>
              <div>
                <strong>Next focus:</strong> {r.nextWeekFocus}
              </div>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
