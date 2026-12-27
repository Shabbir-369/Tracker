import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useTracker } from '../data/repository';
import { addDaysIST, todayIST } from '../engine/dates';
import { summarizeProblemSessions } from '../engine/dsa';
import { buildDaySchedule, findCalendarEvent } from '../engine/scheduler';

export function JourneyPage() {
  const { db, effectivePlan } = useTracker();
  const [openWeek, setOpenWeek] = useState<number | null>(1);
  const today = todayIST();

  const summaries = useMemo(() => summarizeProblemSessions(db.sessions), [db.sessions]);

  if (!effectivePlan) {
    return (
      <div className="space-y-4">
        <header className="pb-4 border-b border-[var(--rule)]">
          <h1 className="font-display text-2xl sm:text-3xl font-bold">Journey</h1>
        </header>
        <div className="border border-[var(--rule)] bg-[var(--surface)] rounded-[var(--radius-sm)] p-5 text-sm">
          Import <code>plan-seed.json</code> in{' '}
          <Link to="/settings" className="text-[var(--route-blue)] underline">
            Settings
          </Link>{' '}
          to view the Jan–Aug route.
        </div>
      </div>
    );
  }

  const countSolvedUpTo = (endDate: string) => {
    let n = 0;
    for (const s of summaries.values()) {
      if (s.firstSolvedDate && s.firstSolvedDate <= endDate) n++;
    }
    return n;
  };

  return (
    <div className="space-y-5">
      <header className="pb-4 border-b border-[var(--rule)]">
        <h1 className="font-display text-2xl sm:text-3xl font-bold">Journey</h1>
        <p className="text-sm text-[var(--ink-muted)] mt-1">
          Every station from Jan 1 to Aug 31, 2027. Open any week to compare timetable targets
          against actuals.
        </p>
      </header>

      {/* Monthly Halts */}
      <section className="border border-[var(--rule)] bg-[var(--surface)] rounded-[var(--radius-sm)] overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-[var(--rule)] bg-[var(--surface-alt)] text-[var(--ink-muted)] font-display">
              <th className="py-2.5 px-3">Halt</th>
              <th className="py-2.5 px-3">DSA</th>
              <th className="py-2.5 px-3">SQL 50</th>
              <th className="py-2.5 px-3">Aptitude</th>
              <th className="py-2.5 px-3">Mocks</th>
              <th className="py-2.5 px-3">Applications</th>
              <th className="py-2.5 px-3">Milestone</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--rule)] tabular">
            {effectivePlan.monthlyTargets.map((m) => (
              <tr key={m['End of']} className="hover:bg-[var(--surface-alt)]">
                <td className="py-2 px-3 font-display font-bold">{m['End of']}</td>
                <td className="py-2 px-3">{m.DSA}</td>
                <td className="py-2 px-3">{m['SQL 50']}</td>
                <td className="py-2 px-3">{m['Aptitude questions']}</td>
                <td className="py-2 px-3">{m.Mocks}</td>
                <td className="py-2 px-3">{m.Applications}</td>
                <td className="py-2 px-3 font-sans">{m.Milestone}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* Weekly Stations */}
      <section className="border border-[var(--rule)] bg-[var(--surface)] rounded-[var(--radius-sm)] divide-y divide-[var(--rule)]">
        {effectivePlan.weeks.map((w) => {
          const isOpen = openWeek === w.week;
          const isCurrent = today >= w.start && today <= w.end;
          const ev = findCalendarEvent(w.start, effectivePlan.calendar);
          const actualSolvedByEnd = countSolvedUpTo(w.end);

          // Count completed daily tasks in this week
          let plannedTasks = 0;
          let doneTasks = 0;
          if (isOpen) {
            let cur = w.start;
            while (cur <= w.end) {
              const sched = buildDaySchedule(cur, effectivePlan, db.sessions, db.daily, {
                includeBacklog: false,
              });
              plannedTasks += sched.tasks.length;
              const log = db.daily[cur];
              for (const t of sched.tasks) {
                if (log?.tasks?.[t.id]?.status === 'done') doneTasks++;
              }
              cur = addDaysIST(cur, 1);
            }
          }

          return (
            <div key={w.week}>
              <button
                type="button"
                onClick={() => setOpenWeek(isOpen ? null : w.week)}
                className="w-full px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-left hover:bg-[var(--surface-alt)]"
              >
                <div className="flex items-center gap-2.5">
                  {isOpen ? (
                    <ChevronDown className="w-4 h-4 text-[var(--ink-muted)]" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-[var(--ink-muted)]" />
                  )}
                  <span className="font-display font-bold text-sm tabular">
                    Week {w.week}
                  </span>
                  <span className="text-xs text-[var(--ink-muted)] tabular">
                    {w.start} – {w.end}
                  </span>
                  {isCurrent && (
                    <span className="px-1.5 py-0.5 text-[10px] font-bold bg-[var(--station-yellow)] text-[var(--station-yellow-ink)] border border-[var(--ink)] rounded-[2px]">
                      Current
                    </span>
                  )}
                  {ev && (
                    <span className="px-1.5 py-0.5 text-[10px] font-semibold border border-[var(--rule-strong)] rounded-[2px] text-[var(--ink-muted)]">
                      {ev.name}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-4 text-xs tabular">
                  <span className="text-[var(--ink-muted)]">{w.dsaTopic}</span>
                  <span className="font-display font-semibold">
                    {actualSolvedByEnd} / {w.dsaSolvedTotal} DSA
                  </span>
                </div>
              </button>

              {isOpen && (
                <div className="px-4 pb-4 pt-2 bg-[var(--paper)] border-t border-[var(--rule)] grid sm:grid-cols-2 gap-3 text-xs">
                  <div className="space-y-1">
                    <div>
                      <span className="text-[var(--ink-muted)]">DSA target:</span>{' '}
                      <strong className="tabular">{w.dsaSolvedTotal}</strong> ({w.dsaTopic})
                    </div>
                    <div>
                      <span className="text-[var(--ink-muted)]">Actual DSA by week end:</span>{' '}
                      <strong className="tabular">{actualSolvedByEnd}</strong>
                    </div>
                    <div>
                      <span className="text-[var(--ink-muted)]">Tasks done:</span>{' '}
                      <strong className="tabular">
                        {doneTasks} / {plannedTasks}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[var(--ink-muted)]">Development:</span>{' '}
                      {w.development}
                    </div>
                  </div>
                  <div className="space-y-1">
                    <div>
                      <span className="text-[var(--ink-muted)]">Core CS:</span> {w.coreCs} —{' '}
                      <span className="text-[var(--ink-muted)]">{w.coreCsTopics}</span>
                    </div>
                    <div>
                      <span className="text-[var(--ink-muted)]">Aptitude:</span>{' '}
                      {w.aptitudeTopic} ({w.aptitudeQuestions} Qs)
                    </div>
                    <div>
                      <span className="text-[var(--ink-muted)]">SQL cumulative target:</span>{' '}
                      <strong className="tabular">{w.sqlTotal}</strong>
                    </div>
                    <div>
                      <span className="text-[var(--ink-muted)]">Applications target:</span>{' '}
                      {w.applications}
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </section>
    </div>
  );
}
