# Rebuild my tracker from scratch

## 0. Rules you must follow
- Do only what this file says. No extra features, libraries, screens, content or "improvements".
- If something is unclear or impossible, stop and ask. Do not guess.
- Never invent plan content, numbers, links or data. Never delete anything in Firebase.
- Stop at every **STOP** and wait for my reply.
- Never say something passed unless you ran it. Report passed, failed and not tested.

## 1. Save, then clear the folder
1. On `main`, commit all current work as "final v1", tag it `v1-final`, push both.
2. Zip the whole folder, including untracked and ignored files (not `node_modules`), to a file outside the folder. Open the zip to verify it.
3. If the old app holds any data of mine, ask me to export a backup.
4. Create branch `v2`. Do not push to `main` again until I say, so the live site keeps working.
5. Show me the list of what you will delete. **STOP.**
6. After my yes, delete everything except `.git/`, `Plan__2027.docx`, `Plan__2027.odt` and `BUILD_PROMPT.md`. Commit.

The only things you may reuse from `v1-final`: the Firebase web config, the existing database rules (old data must stay protected), and the A2Z catalogue URL below. Copy no other code.

## 2. The product
A personal tracker for my plan, Jan to Aug 2027. It must tell me in 5 seconds what to do today, where I stand against the target, and what I need to catch up. It should feel like a paid product: calm, clear, fast, reliable. Anyone who signs in with Google gets the plan already inside. There is no seed or import step. Each user edits their own copy.

Stack: Vite, React, TypeScript strict, React Router, Tailwind, Lucide icons, Firebase (Auth, Realtime Database, project `tracker-83156`), Vitest, Playwright, Vercel, installable PWA. Hand-written SVG charts. All dates use Asia/Kolkata.

## 3. The plan is built into the app
`Plan__2027.docx` is the only source of truth. Write `scripts/build-plan.ts` that reads it and generates typed static data in `src/plan/`. Never type plan content by hand. Keep the wording, order, links and placeholders such as "X LPA" exactly. Skip only the one empty table and page numbers. Every item gets a stable ID that does not change when the script runs again.

The build must fail unless all of these match:
- 25 headings: title, 22 sections, 2 subsections.
- 16 tables with content. Data rows: calendar 4, resources 9, weekly routine 7, week by week 17, SQL and aptitude 17, core CS 14, system design 12, interview skills 7, monthly targets 8, where to apply 6, January 31, February 28, March and April 9, May to August 4, recording 17, aptitude links 16.
- 600 links, 550 unique.
- LeetCode problems: Jan 74, Feb 76, Mar and Apr 175, May to Jul 125 (20, 55, 50). That is 450 new, all unique. August 50 re-solves, all from those 450.
- Running totals at the end of each Mar and Apr week: 155, 180, 205, 230, 255, 272, 277, 300, 325.
- 122 recording topics: 10 for Jan 1, then 7 in each of 16 weeks.
- A test proves that every heading, paragraph, bullet and table cell of the document appears on the Plan screen.

Also download https://raw.githubusercontent.com/septilex/a2z-tracker/main/dsa_tracker/a2z_problems_simple.json once at build time and bundle it. If that fails, tell me.

**STOP** and show me the counts.

## 4. Firebase: store only what the user changes
The plan and catalogue are never written to Firebase. Use `v2/users/{uid}/`, leaving old data untouched:

| Path | Holds |
| --- | --- |
| `profile` | name, passing year (2028), theme, hours, time estimates |
| `edits/{itemId}` | only the user's changes to plan items, and hidden items |
| `custom/{id}` | tasks, problems and items the user adds |
| `tasks/{date}/{id}` | that day's list: source item, order, state, manual or automatic |
| `progress/{itemId}` | status, dates, attempts, minutes, short note, mistake note |
| `days/{date}` | small daily summary: minutes and counts |
| `applications/{id}` | one application |
| `timer` | the running timer |
| `events/{id}` | change history: time, path, old value, new value |

- All screens write through one function that saves the data and its event in one atomic update.
- Do not store totals that can be calculated. Store IDs, not copies of plan text.
- On open, load only profile, edits, custom, progress, days, this week's tasks and the timer. Load applications on its screen and events only on History, 30 at a time.
- No full-state snapshots. Never put events in localStorage.
- Firebase removes empty lists and objects. Every read must handle missing fields.
- Queue saves made offline; sync once, no duplicates. Always show Saved, Waiting or Failed. A failed save must never look saved.
- Target: under 200 KB downloaded on open with 8 months of data. Measure it.

Rules: each user reads and writes only their own data. Events can be created but not changed or deleted, except during a 10 minute unlock from the JSON editor, checked with server time.

## 5. Definitions (use one function for each)
- **Solved:** status Solved or Solved with help, at least once. **Re-solve:** success on a later day; never counts as new.
- **Weeks:** weeks 1 to 17 as in the plan (week 1 is Jan 1 to 10, week 17 ends May 2). After that, Monday to Sunday.
- **Daily plan:** Jan and Feb use exact dates. Spread weekly (Mar, Apr) and monthly (May to Aug) lists evenly over eligible days, in order. August is 2 timed re-solves a day.
- **Milestones:** the monthly targets table.
- **Behind or ahead:** solved compared with what was due by the end of yesterday. Today's work is never "behind".
- **Daily number:** on track, today's planned count. Behind, the larger of that and `ceil((milestone target - solved before today) / days left including today)`. Use this same number everywhere.
- **Available time:** weekday 220 minutes, weekend 505 (sum of the routine rows; keep the document's text unchanged). June to August: 60 and 300.
- **Modes:** Moonstone fest, half time. MST days, 1 DSA problem and the recording. May, 5 new problems a week and no new development.
- **Short item:** core CS Mon and Wed, aptitude Tue and Thu, applications Fri; on weekend days, the routine's three weekend rows.
- **Recording:** 3 minutes recorded, 10 minute slot.
- **"April week 3"** and similar in system design: days 1 to 7 are week 1, 8 to 14 week 2, 15 to 21 week 3, the rest week 4.
- **Default estimates (editable, minutes):** new problem 30, re-solve 12, development video 20, core CS item 30, aptitude learning 45, 40 questions 80, SQL problem 20, recording 10, applications 30, mock 60, STAR story 30, design 60.
- **Streak:** days with at least one completed task. A free Sunday does not break it.

## 6. Screens
Five tabs: **Today, DSA, Applications, Progress, Plan.** Settings is behind the profile icon. One search (Ctrl+K), one Log sheet and one timer work everywhere.

### Today
Top to bottom:
1. Date and week, Add task, Plan my day.
2. One status line: "2 problems today", "9 behind. 4 a day to catch up" or "Done for today".
3. Milestone card: "36 / 74", bar with a marker for where I should be, "38 to go, 12 days".
4. Today's tasks: checkbox, title, estimate, start timer, more menu (edit, move to tomorrow, skip with reason, remove). Done can always be undone.
5. This week: target, done and left for every area; today's areas first. Tap an area to see its items and add any to today.
6. Streak, next milestone with its planned date, unfinished older tasks.

**Add task:** from this week, from anywhere in the plan, a DSA problem, or my own (title, minutes, area). My own tasks count toward the day, not plan targets.

**Plan my day:** a preview I accept or change. For each area: `ceil(left this week / eligible days left)`; new problems use the daily number. Fill in this order: 1 re-solve (5 on Sunday), new problems, development, recording, short item, weekly extras from the plan (contest from week 5, STAR story weeks 3 to 12, mock every two weeks from week 6, paper coding Sundays from April, machine coding and debugging from March, system design by date). Stop at available time. List what did not fit; never drop it silently. The minimum day is 1 re-solve, 1 new problem and the recording. Running it again replaces only untouched automatic tasks. Nothing ever reshuffles by itself.

**States:** empty day (large Plan my day button), all done (one card: what I finished, how far the milestone moved, what is tomorrow), back after 2+ missed days (offer a small day), before a fest or exam (say the mode). No guilt wording.

### DSA
- **Up next:** today's and the following problems.
- **Roadmap:** the 450 by month, week, day and topic with progress on each.
- **Revise:** solved problems due after 3, 7 and 21 days, sooner after failure.
- **All problems:** search; filter by status, month and topic; add my own.
- **Striver sheet:** the bundled catalogue.
- **History:** every attempt; edit or remove (recorded in events).

A problem row: number, title from the link, topic, status, last attempt. Opening it shows: Open on LeetCode, Start timer, status, minutes, note, "what tripped me" (hidden during a re-solve until I ask). The same problem has one progress record wherever it appears.

### Applications
- Stages: To apply, Applied, Assessment, Interview, Offer, Rejected. Change stage in one tap. Search and filter.
- Fields: company, role, link, source, dates, referral people and status, notes. Follow-up due after 5 days, also shown on Today.
- This week: applications and referrals against target; the Friday, Saturday, Sunday rhythm.
- The where-to-apply table, the 6 how-to steps as a checklist per application, and both message templates with copy buttons.

### Progress
- One sentence for where I stand, then a table for each area: target by today, done, gap.
- DSA line chart: original target, my edited target, actual, with labelled axes.
- Activity heatmap, hours per week, aptitude accuracy, mock scores, filler words.
- Milestones with planned dates. A forecast only after 7 days of data, and never a date outside the plan.
- Sunday review filled in for me, plus three short answers.

### Plan
- The whole document, unchanged, with grouped navigation: Overview, Schedule, DSA lists, Career (interview prep, skills, applications), Links. Search. Section order inside the document stays available.
- Trackable rows have a checkbox or status that shares progress with Today and DSA. Include note fields for the 10 STAR stories and the resume defence sheet.
- Edit mode: change, hide or add items. Show that it was changed and offer Reset to original. Edited targets and dates drive all calculations; the original stays visible.

### Settings
Name (from Google by default), passing year, theme, hours, estimates, export and restore backup with "last backup" date, History (what changed, restore to that point by adding new events), JSON editor for my data (history editable only after typing UNLOCK), sign out.

## 7. Design
- Design at 390 px first. Phone: 5 bottom tabs, with page padding so nothing hides behind them. Desktop: 232 px sidebar, content up to 760 px (tables may be wider).
- Light and dark. Neutral surfaces, one accent `#1D4ED8` (dark `#60A5FA`), green, amber and red only for status, always with words. Behind by under a week is amber.
- Instrument Sans with tabular numbers; sizes 13, 15, 18, 24, 32; spacing in 4s and 8s; radius 10; thin dividers; almost no shadows.
- No gradients, glow, emoji, decorative art, rows of identical stat cards or repeated information.
- Touch targets 44 px. Full keyboard use, visible focus, reduced motion.
- Tables become stacked rows on phones. No sideways page scroll.
- Short plain words. Loading, empty, offline and error states on every screen. An error screen with reload and backup.

After the shell and Today, send 390 x 844 screenshots (viewport only) of: day one, on track, behind, back after a gap, all done. **STOP** for my approval of the design.

## 8. Build order
Commit after each step. Write the test first for all calculations.
1. Step 1 above, then plan script and count tests. STOP.
2. Data layer, rules, sign-in, calculations.
3. Shell and Today. STOP.
4. DSA.
5. Plan.
6. Applications.
7. Progress and Settings.
8. Full testing, preview deployment.

## 9. Testing
- Fixed dates: Jan 1 gives LeetCode 2235 and 412; Jan 16 gives 75, 169, 53, 121; Feb 4 is fest; Mar 1 is MST; every date to Aug 31 builds without error.
- Firebase emulator with real sign-in: every screen on an empty account; done and undo; timer across refresh; two windows; offline then reconnect; double clicks; midnight; restore; another user denied; history protected.
- 390 px and 1440 px, both themes, every screen. No console, type or lint errors.
- Backup, wipe the emulator, restore: data identical.

## 10. Finish
Deploy a preview from `v2`. Give me the URL, any domain I must authorise, the rules to publish, and a table of passed, failed and not tested. **STOP.** Merge to `main` only when I say.