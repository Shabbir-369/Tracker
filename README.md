# Placement Journey Tracker

**One unified workspace for your placement preparation — daily checklist, DSA curriculum & history, applications pipeline, progress analytics, and editable plan.**

Built with Vite, React, TypeScript (strict), Tailwind CSS, Firebase Authentication, and Firebase Realtime Database.

> **Open source:** Licensed under the [MIT License](LICENSE). Built on top of [DSA Journey Tracker](dsa-tracker/Readme.md).

---

## Contents

- [What it is](#what-it-is)
- [Highlights](#highlights)
- [Screens](#screens)
- [Technology](#technology)
- [Data layout](#data-layout)
- [Quick start](#quick-start)
- [Firebase setup & rules](#firebase-setup--rules)
- [Run, test & deploy](#run-test--deploy)
- [Everyday usage](#everyday-usage)
- [Backup & restore](#backup--restore)
- [Privacy & security](#privacy--security)
- [Troubleshooting](#troubleshooting)
- [Project structure](#project-structure)
- [Roadmap / Planned](#roadmap--planned)
- [Credits](#credits)

---

## What it is

Placement Journey Tracker turns a multi-month placement plan (`2027-01-01` to `2027-08-31`) into an actionable daily timetable. Every log — whether from Today, `Ctrl+K`, or the DSA screen — flows through one `saveLog()` pipeline and updates all derived totals, streaks, and schedules in real time.

## Highlights

- **Week-first dashboard (`Today`):** Shows today's todo list, **"This week"** progress across all 8 areas (`new problems`, `re-solves`, `lectures/dev`, `core CS`, `SQL`, `aptitude`, `recordings`, `applications`) with daily pace needed, **"Split my week"** preview/approval (respecting busy days, available hours, fest/exam modes), hand-built list controls (add personal todo, pick from week, reorder, remove), overbooked warnings, and quiet motivation (streak, end-of-day summary, next milestone, gap restart).
- **Derived DSA progress:** DSA tasks (`New problems` and `Re-solves`) compute progress (`1 of 3`) directly from logged sessions using `settings/statusSemantics`.
- **Single `LogSheet` (`Ctrl+K`):** Log DSA problems (with curriculum search), Development, Speaking recordings (with filler WPM), Core CS, Aptitude, SQL 50, Pull Requests, and Mocks.
- **Native DSA workspace (`/dsa`):** Hierarchical curriculum tree (Topics → Sub-topics → Problems) with CRUD, Official Striver A2Z sync, session history with filters, edit revision history (`history/`), and Trash/Restore.
- **Smart scheduling (`Asia/Kolkata`):** Handles normal, Moonstone fest, MST-1/2 exam, End-sem, and August re-solve modes, plus a 45-minute compact mode and non-piling backlog.
- **Profile personalization:** Editable Name and Passing year (defaults to `2028`) used across the header, plan title, outreach templates, and exports.
- **Persistent live timer & Focus view:** Start a timer from the header, any Today task, or any DSA problem. Survives refresh and syncs across devices, with Pause/Resume, Focus view (problem link, elapsed vs estimate, live notes), Stop → `LogSheet`, and a >3 hour confirmation prompt.
- **Immutable `commits/` history & Error Recovery:** Every data change writes an atomic commit entry (`time`, `device`, `message`, `diffs`, periodic snapshots) under `commits/`, enforced by `database.rules.json` (history edits require typing `UNLOCK` + downloading a backup). Includes a live save-state badge (`Saving…`, `Saved`, `Waiting`, `Save failed`) and an `ErrorBoundary` recovery screen with one-click JSON backup.

## Screens

| Route | Purpose |
|---|---|
| `/` (`Today`) | Running status, daily progress bar, tasks (Done/Skip), quiet backlog, and inline Sunday weekly review. |
| `/dsa` (`DSA`) | Curriculum tree (Problems) and session log (History + Trash). |
| `/applications` (`Applications`) | Pipeline tracker, search/stage filter, 5-day follow-up alerts, and copyable cold email / referral templates. |
| `/progress` (`Progress`) | DSA trajectory chart, 14-day forecast, recovery options, 12-week heatmap, weekly velocity, status mix, week-by-week breakdown, and past reviews. |
| `/plan` (`Plan`) | Searchable plan document, editable weekly/monthly/calendar targets with `plan/changes` history, Interview Bank (STAR, Resume Defence, System Design), and resources. |
| `/settings` (`Settings`) | Profile (Name & Passing year), Firebase/Local mode status, `plan-seed.json` import, JSON/CSV export & restore, Curriculum JSON editor, status workflow, data audit, and duplicate problem merger. |

## Technology

- **Frontend:** React 18, TypeScript (strict), React Router v6, Tailwind CSS v4, Lucide icons
- **Backend:** Firebase Authentication (Google) & Firebase Realtime Database (modular SDK)
- **Testing:** Vitest (32/32 unit & break tests passing), Playwright + Chromium (E2E & break suites passing), Firebase RTDB Emulator (8/8 security rules checks passing)
- **Build & Hosting:** Vite, PWA manifest + service worker, Vercel

## Data layout

All user records live under `users/{uid}/`:

```text
users/{uid}/
├── schemaVersion
├── curriculum/        # Topics, sub-topics, problems, latestStatus
├── sessions/          # Problem & study sessions (soft-delete via deletedAt)
├── history/           # Append-only pre-edit session snapshots
├── commits/           # Append-only atomic commit log (time, device, message, before, after, snapshots)
├── activeTimer/       # Persistent live timer state
├── settings/          # profile {name, passingYear}, statuses, statusSemantics, thresholds, links
├── meta/              # Curriculum sync metadata
├── plan/
│   ├── base/          # Imported plan-seed.json
│   └── changes/       # Append-only target/date edits with reason
├── daily/{YYYY-MM-DD}/# Task completions, recording fillerWpm & oneFix
└── logs/              # sql, aptitude, coreCs, development, applications, mocks, stories, designs, prs, reviews, resumeDefence
```

## Quick start

```bash
npm install
npm test
npm run dev
```

Open `http://localhost:5173`, go to **Settings** (profile icon), and import `plan-seed.json`.

## Firebase setup & rules

1. Create a Firebase project in the [Firebase Console](https://console.firebase.google.com/) and register a Web App.
2. Copy your config into `public/firebase-config.js` (shared by `/` and `/dsa/`).
3. Enable **Google** under **Authentication → Sign-in method** and add `localhost` plus your production domain under **Authorized domains**.
4. Create a **Realtime Database** and deploy `database.rules.json`:
   ```bash
   npx firebase-tools login
   npx firebase-tools deploy --only database
   ```

## Run, test & deploy

- **Unit tests:** `npm test` (32/32 passing in Vitest)
- **End-to-end browser tests:** `npm run test:e2e` (2/2 Playwright suites in Chromium)
- **Firebase rules emulator:** `npx firebase-tools emulators:exec --only database --project demo-tracker "node scripts/test-rules-emulator.mjs"` (8/8 checks passing)
- **Production build:** `npm run build` (`tsc -b && vite build`)
- **Deploy to Vercel:** `npx vercel --prod` (`vercel.json` handles SPA routing)

## Everyday usage

- Press `Ctrl+K` (or `Cmd+K`) anywhere to open `LogSheet` and log a problem or study block.
- Press `/` anywhere to open Global Search across problems, history, and plan sections.
- On **Today**, click **Done** to log and complete a task, or **Skip** with a reason.

## Backup & restore

- **Export JSON** in **Settings** downloads a full snapshot of your database (`version: 2`) including profile, curriculum, sessions, plan, daily logs, and logs.
- **Export CSV** downloads active DSA/study sessions.
- **Restore JSON** restores a previously exported backup.

## Privacy & security

- Database rules in `database.rules.json` restrict `users/{uid}` reads and writes to `auth != null && auth.uid === $uid`.
- Real secrets (`.env*`, private keys, service-account JSONs) are excluded in `.gitignore`.

## Troubleshooting

- **App shows "Local mode":** Check that `public/firebase-config.js` has all required keys including `databaseURL`.
- **Duplicate problems from earlier sessions:** Open **Settings → Duplicate problem check** and click **Merge duplicates** to consolidate without losing sessions.

## Project structure

```text
├── public/            # firebase-config.js, PWA manifest/SW, legacy dsa/ (temporary)
├── src/
│   ├── ui/            # Shared primitives (Button, Input, Sheet, Row, Chart, EmptyState, Toast)
│   ├── engine/        # Pure Asia/Kolkata dates, scheduler, DSA logic, analytics + Vitest tests
│   ├── data/          # Firebase client, offlineQueue, backup, saveLog, repository
│   ├── components/    # AppShell, LogSheet, GlobalSearchSheet
│   └── pages/         # TodayPage, DsaPage, ApplicationsPage, ProgressPage, PlanPage, SettingsPage
├── e2e/               # Playwright E2E suite
├── database.rules.json
└── vercel.json
```

## Roadmap / Planned

- **Firebase Emulator Rules Test:** Verify append-only `commits/` and `history/` rejection against a local RTDB emulator (Java runtime required). Deploy `database.rules.json` to enforce in production.

## Credits

Created by **Shabbir Ezzy**. Built upon the open-source [DSA Journey Tracker](dsa-tracker/Readme.md) (MIT License).
