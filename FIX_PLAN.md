# Fix plan, from REPORT.md

## Rules
- Fix only what is here. No new features.
- Do the phases in order. One commit per fix, push after each phase.
- Test only against the Firebase emulator, never my real data.
- For every bug, write a failing test first, then fix it.
- Keep `public/dsa/` until I approve removing it.

## Phase A: my data must be safe (do first, then stop and report)
**A1. History size.** A snapshot commit is about 513 KB. Tell me: does the app download all of `commits` when it opens, and copy it to `localStorage`? If so:
- Load history only when the History screen opens, 30 entries at a time.
- Never put commits in `localStorage`.
- Leave static data (`plan/base`, the A2Z catalogue) out of repeated snapshots. Snapshot at most weekly.
- Restore must still give exactly the same state. Test it.
- Measure download size on open and bytes added per day, and project to 31 Aug 2027 against the free limits (1 GB stored, 10 GB downloaded a month).

**A2. Backup that really restores.** Export, wipe the emulator, import, and compare: the data must be identical, including history. Show "Last backup: N days ago" in Settings and a reminder on Sunday after 7 days.

**A3. No accidental loss.** Add an undo toast for deleting topics, problems and applications. Ask before discarding a timer or restoring history.

**A4. JSON editor.** Do not load snapshot bodies into the textarea. Lock again when I leave the screen or after 10 minutes. Use server time so a wrong device clock cannot break unlock.

## Phase B: broken controls
1. `scheduler.ts:206`: custom, split-week, restart-day and rescheduled DSA tasks must complete from logs or Done.
2. `LogSheet.tsx:138`: a validation error must not lock Save.
3. LogSheet: add status for SQL; reset all fields on open. A week-picked SQL task must log SQL, not `setup`.
4. Expanded sub-problem Play must keep `taskId` and date.
5. Settings: fields must update after Firebase loads and accept 0. Do not save on every keystroke.
6. Sunday review must load the saved review.
7. At 380 px: DSA rows show full titles (move actions into a menu); Applications become stacked rows.

## Phase C: one truth for every number
- **Solved:** any counted solve in a non-deleted session up to the date being viewed. Once solved, it stays solved; "Revisit" is a separate flag. DSA, Today, Progress and Status Mix use the same function, including problems with no curriculum entry.
- **Behind or ahead:** compare with what was due by the end of yesterday. Today's work is "due today", never "behind". Always count in problems, not days.
- **Pace and forecast:** new problems only, no re-solves.
- **Exam weeks:** a zero or "None" target stays zero in This week.
- **Re-solves:** none scheduled when nothing is eligible. The 3 of 5 rule fires only when 5 were attempted and fewer than 3 succeeded.
- **Rules must act:** "Pause new problems" stops them for 2 days. "Lower target" changes the coming days' tasks. Show before and after, with undo.
- **Hours and streak:** include every kind of log. Sunday evening off never breaks a streak.
- **Graphs:** use real milestone dates and scale the axis to the data.

## Phase D: Today gives clarity and motivation
Order, top to bottom:
1. Date and one sentence: "On track. 2 problems today." or "14 behind. 4 a day reaches the next milestone."
2. Milestone bar: "January: 47 of 74, 27 to go, 11 days left."
3. Today's tasks with day progress, Done and Skip.
4. At most one suggestion. Priority: return after a gap, then re-solve trouble, then target change. Never two that contradict.
5. This week: the 3 areas furthest behind, with "Show all".
6. One line: streak and backlog count.

Daily need = (milestone target - solved) / days left. Show this one catch-up number everywhere. If it is unrealistic for my hours, say so and offer a new date, keeping the original visible.

- Move "45m" (rename to "Short on time"), available minutes and Edit list into one "Adjust today" menu.
- Behind by less than a week is amber, not red.
- After a gap: "Welcome back. Start with these two."
- When all is done, show one calm card: what I finished and how much closer the milestone is.
- Rename "Next halt" to "Next milestone". Remove the setup task for an already imported plan.

## Phase E: prove it
- E2E tests against the emulator with sign-in, not only local mode.
- Two browser windows: a log in one appears once in the other.
- Refresh and go offline during saves: nothing lost, nothing doubled.
- Re-run the 7 scenarios. Save new screenshots.
- Update REPORT.md: each item fixed, failed or not tested.
