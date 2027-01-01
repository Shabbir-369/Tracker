# Tracker — Phase A Architecture, Product & Database Specification

> **Scope:** Complete blueprint for the from-scratch rebuild of **Tracker** anchored on `Plan, 2027.docx` (Jan 1 – Aug 31, 2027; `Asia/Kolkata`).
> **Phase Status:** Phase A deliverable for user review. Zero application implementation, dependency installation, or deployment has been started.

---

## 1. Security Clarification & Environment Prerequisite Ledger

1. **Unresolved Historical Secret-Scanning Alerts (Must Remain Documented):**
   - Pre-rebuild Git history (preserved intentionally on `main` and tagged `pre-rebuild-2027-01-01`) triggered GitHub secret-scanning alerts for Google API keys in historical versions of `public/firebase-config.js` and `dsa-tracker/index.html`.
   - Those alerts remain **unresolved verification items** until the user rotates/restricts those keys or closes the alerts in Google Cloud / GitHub Security. We do not rewrite Git history and never claim no Google API keys were exposed.
2. **Legacy Firebase Isolation Rule:**
   - The legacy Firebase project **`tracker-83156`** is untouched and will **never** be referenced, queried, mutated, or reused by the rebuilt application.
3. **New Firebase Setup (Phase B Prerequisite):**
   - When ready to connect cloud persistence in Phase B, we will guide the user to create a **brand-new Firebase project** (Google Sign-In enabled + Realtime Database in locked mode) and supply its public Web SDK config via `.env.local` (`VITE_FIREBASE_*`, excluded by `.gitignore`).

---

## 2. Product Requirements & Acceptance Criteria

### Core Architecture Promise
Tracker is a single, coherent application—**not** separate apps stitched under one header. Every action (`Today` checklist completion, `DSA` timer stop, Quick Log, manual entry, or `Applications` update) flows through one unified `TrackerRepository` and updates the single underlying event/progress store, so **`Today`, `DSA`, and `Progress` always agree mathematically**.

### Module Acceptance Criteria

| Area | Requirements & Acceptance Criteria |
|---|---|
| **Onboarding & Bundled Plan** | Every newly authenticated (or local-demo) account receives the complete Jan–Aug 2027 canonical roadmap automatically from the app bundle (`0` JSON import needed). Refreshing or signing in across devices never duplicates plans or tasks. User customizations live in compact deltas (`/users/{uid}/planOverrides`), leaving the bundled canonical template untouched and safely restorable after preview + confirmation. |
| **Today (Home)** | Answers within ~5 seconds on `380×844`: (1) Profile greeting & IST date switcher, (2) Single unambiguous status badge (`On track`, `Slightly behind`, `Behind schedule`, `Done for today`, or `Insufficient activity`), (3) Next milestone card with exact target/actual/remaining, (4) Actionable Today checklist (`Done`, `Skip`, `Undo`, `Edit`, `Start timer`, multi-unit progress e.g. `1 of 3 completed`, deep link to plan item), (5) `This week` summary + `Manual Assign` + `Smart Assign` (preview required, never silent). Custom todos never inflate roadmap progress. |
| **DSA** | Topic-wise & month-wise catalog of all `450` canonical unique problems (`Jan–Jul`) + `50` August timed re-solves, preserving sheet order, LeetCode links, notes, mistake tags, status (`Not Touched` / `Attempted` / `Solved with Hint` / `Solved` / `Revisit`), hard-problem 7-day re-solve queue (`493`, `410`, `4`), Sunday 5-problem re-solve cadence, and session history. Strict separation: re-solves NEVER increment new-problem count; skipping NEVER counts as solved; stable canonical problem IDs prevent timer/import duplicates. |
| **Unified Timer** | Single global active timer visible in header across all routes, persisted to `/users/{uid}/timer` + `localStorage` fallback so it survives refresh & device switches. Controls: `Start` (from Today or DSA), `Pause`, `Resume`, `Stop`, `Discard`, inline notes, elapsed vs estimate. Stopping opens Quick Log pre-filled (`durationMinutes`, `problemId` / `taskId`, `notes`). Sessions `>= 180 min` require explicit confirmation before saving (preventing overnight corruption). |
| **Applications Pipeline** | Full 10-stage pipeline (`To research` -> `Interested` -> `Preparing` -> `Applied` -> `Referral requested` -> `Assessment` -> `Interview` -> `Offer` -> `Rejected` -> `Withdrawn`). Supports company, role, type, location, job URL, applied/deadline/follow-up dates, source, CTC/stipend, batch eligibility, contacts, referrals, resume version, interview notes, and explicit outcome. Includes `5`-day configurable follow-up reminders, canonical portals (`Where to apply`), and Referral + Cold Email + Follow-up templates parameterized by user `profile` (`passingYear=2028`, zero hardcoded `"Movie"`). |
| **Progress & Analytics** | Single central pure calculation engine tracking all 20 roadmap domains: DSA new, DSA re-solves, DSA time, Dev lectures, Dev features shipped, Core CS topics, SQL (`/50`), Aptitude questions + accuracy %, LLD designs (`/10`), HLD topics/systems (`/8`), Communication recordings + filler WPM, Mock interviews (`/19`) + scores, Applications & referrals, STAR stories (`/10`), Machine coding (`/10`), Debugging (`/12`), Paper coding (`/20`), Projects (`2` live + Docker/CI), and OSS PRs (`2`). Shows synchronized integer daily catch-up pace (`ceil`), realistic effort check against configured weekly capacity, heatmap, weekly/monthly plan vs actual charts, and conservative forecasts (`null` unless `>= 14` active days, capped strictly inside `Jan 1 – Aug 31, 2027`). |
| **Plan Explorer** | Organized browsable source roadmap covering all 15 DOCX pages (`Overview`, `College Calendar`, `Weekly Routine`, `Week-by-Week`, `Monthly Targets`, `DSA`, `Dev`, `Core CS`, `SQL`, `Aptitude`, `System Design`, `Communication`, `Interview Prep`, `Applications/Outreach`, `Resources`, plus `Source Notes & Discrepancies`). Deep links from any item to weekly/daily progress and allows editing personal targets/dates/blocks without touching canonical source. |
| **History, Backup & Settings** | Profile (`name` with Google displayName fallback & zero hardcoded names, `passingYear` default `2028`, institution, course, `offerTarget`, timezone `Asia/Kolkata`, weekday/weekend hours, Sunday evening rest, internship `15h/wk` toggle, theme `light/dark`, busy dates, May end-sem override). Git-like lazy-loaded `commits/` timeline with diff preview, restore (which writes a *new* commit preserving forward history), versioned full JSON Export/Import with dry-run diff preview, and rule-enforced immutable commit history (advanced recovery unlock requires explicit confirmation + auto-backup). |

---

## 3. Navigation, Screen Hierarchy & Design System

### 3.1 Top-Level Navigation & Shell
- **6 Primary Routes** (no nested sub-nav menus, max 1-tap from anywhere):
  1. `/today` — Daily execution home (`Today` + `This Week` + `Smart Assign` / `+ Add Task`)
  2. `/dsa` — Problem catalog, topics, filters, revision queue, problem detail drawer
  3. `/applications` — Kanban/List pipeline, outreach templates, portals, 5-day follow-ups
  4. `/progress` — Unified analytics, monthly/weekly actual vs plan, catch-up planner, heatmap
  5. `/plan` — Organized 15-page roadmap explorer & personal target editor
  6. `/settings` — Profile, Schedule & Calendar overrides, History timeline, Export/Import, Account & Sync
- **Global Persistent Shell Elements:**
  - **Top Utility Bar:** Brand + Active View Title | **Active Timer Chip** (hidden when idle; live `MM:SS` + Pause/Stop/Focus when active) | **Quick Log (`Ctrl+K`)** button | **Sync Pill** (`Saved` · `Saving...` · `Offline queued (N)` · `Save failed - Retry`) | **User Avatar / Theme Toggle**.
  - **Desktop (`>= 1024px`, verified at `1440×900`):** Fixed `220px` calm left navigation rail + single fluid content column (`max-width: 1120px`, generous breathing room).
  - **Mobile (`< 768px`, verified at `380×844` & `390×844`):** Clean compact top bar + sticky bottom 5-icon navigation bar (`Today`, `DSA`, `Apps`, `Progress`, `More -> Plan / Settings`) or 6 compact icon tabs with `>= 44px` hit targets and `0px` horizontal overflow.

### 3.2 Visual Design System Tokens
- **Aesthetic Direction:** Quiet, high-craft editorial workspace (Linear / Things / Stripe Docs discipline). Zero neon gradients, zero glassmorphism blobs, zero fake badges or motivational popups.
- **Typography:** `Inter` (UI) + `JetBrains Mono` (tabular numerals for dates, timers, problem IDs, paces, fractions — `font-variant-numeric: tabular-nums`). Clear hierarchy: `24px/600` Page Title, `16px/600` Section Heading, `14px/500` Task Row, `12px/500` Metadata.
- **Color Palette (WCAG AA compliant in both themes):**
  - **Light Theme:** Canvas `#F8F9FA`, Surface `#FFFFFF`, Subtle Surface `#F1F3F5`, Border `#E2E8F0`, Ink `#0F172A`, Muted Ink `#475569`, Primary Accent `#1E40AF` (deep indigo-blue), Positive `#15803D`, Warning `#B45309`, Danger `#B91C1C`.
  - **Dark Theme:** Canvas `#0B0F17`, Surface `#111827`, Subtle Surface `#1E293B`, Border `#263244`, Ink `#F1F5F9`, Muted Ink `#94A3B8`, Primary Accent `#60A5FA`, Positive `#4ADE80`, Warning `#FBBF24`, Danger `#F87171`.
- **Spacing & Density:** `4px` base grid (`8, 12, 16, 24, 32px`), `8px` button/card radius (`12px` modals/drawers), hairline `1px` borders instead of heavy drop shadows.

### 3.3 Screen Wireframes (Desktop `1440×900` & Mobile `380×844`)

```text
+-----------------------------------------------------------------------------------+
| MOBILE TODAY (380x844) — 5-Second Above-the-Fold Clarity                          |
+-----------------------------------------------------------------------------------+
| [Tracker]   [Timer 14:22 || []]   [Saved]   [+Log]                                |
|-----------------------------------------------------------------------------------|
| Good morning, Shabbir · Fri, Jan 15, 2027               [<] [Today] [>]           |
| [On track]  Next milestone: End of Jan (48 / 74 DSA · 26 left · +2/day)           |
|===================================================================================|
| TODAY'S TASKS (2 / 5 done · 2h 10m left · Routine cap 3h 40m)    [+Task] [Smart]  |
|-----------------------------------------------------------------------------------|
| [x] Re-solve 1 old problem (LC 15)                                        [Undo]  |
| [>] Striver Array Medium + Solve 2 new (1 of 2 done)    [1/2] [Log] [Start Timer] |
| [ ] Dev lecture #13 + commit                             1h   [Done] [Skip] [..]  |
| [ ] Record 3-min topic: "Kadane's algorithm"            10m   [Done] [Skip] [..]  |
| [ ] Weekly applications sprint (Wk 2: 5 target)         30m   [Done] [Skip] [..]  |
|-----------------------------------------------------------------------------------|
| THIS WEEK (Wk 2: Jan 11–17) · 12 of 18 DSA · 2/8 Dev · 0/5 Apps      [View all v] |
+-----------------------------------------------------------------------------------|
|  [Today]       [DSA]       [Apps]       [Progress]       [Plan]       [Settings]  |
+-----------------------------------------------------------------------------------+
```

```text
+-----------------------------------------------------------------------------------+
| DESKTOP SHELL (1440x900)                                                          |
+--------------+--------------------------------------------------------------------+
| Tracker 2027 | Good morning, Shabbir · Fri, Jan 15, 2027        [Saved ✓] [Ctrl+K]|
|--------------|--------------------------------------------------------------------|
| > Today      | [On track]   Next: Jan Milestone — DSA 48/74 (65%) | SQL 0/0       |
|   DSA        |              Aptitude 60/160 | Apps 3/23 · Remaining: 26 DSA (+2/d) |
|   Apps       |--------------------------------------------------------------------|
|   Progress   | TODAY'S CHECKLIST (3h 40m budget)              [+ Assign / Add]    |
|   Plan       |  1. [x] Re-solve LC 15 (3Sum) · 18m               [Undo]           |
|   Settings   |  2. [>] DSA New: 1 / 2 solved (LC 1 done, LC 560 next)  [Timer]    |
|              |  3. [ ] Dev: Code Thread #13 + GitHub commit · 1h     [Done] [...] |
|              |  4. [ ] Record 3-min: "Kadane's algorithm" · 10m      [Done] [...] |
|              |  5. [ ] Applications: 5 target this week · 30m        [Done] [...] |
|--------------|--------------------------------------------------------------------|
| Active Timer | THIS WEEK AT A GLANCE (Wk 2 · Jan 11–17)           [Smart Assign]  |
| LC 560       |  DSA New    [########....] 12/18   Dev Lectures  [###.......] 3/8  |
| 14:22  [||]  |  Re-solves  [###.........]  1/5    Aptitude Qs   [#####.....] 20/40|
| [Stop & Log] |  Core CS    [#####.......]  1/2    Applications  [###.......] 3/5  |
+--------------+--------------------------------------------------------------------+
```

**Additional Wireframed Flows:**
- **Smart Assign Preview Modal/Drawer:** Shows `(A) Week capacity summary & active calendar mode (e.g. Normal / Fest / MST-1 / Blocked Sun)`, `(B) Day-by-day proposed columns Mon..Sun with workload bar vs cap`, `(C) Warning banner if overload or unscheduled spillover exists + Recovery options (Trim to weekly minimum / Spread spillover to next week / Keep manual backlog)`, `(D) Explicit reason log per placement`, `(E) Editable controls (move day / lock / adjust minutes)` -> `[Approve & Apply (N tasks)]` / `[Cancel]`.
- **DSA Screen (`/dsa`):** Filter bar (`Search ID/title`, `Month Jan..Aug`, `Topic`, `Status`, `New vs Re-solve`), Summary strip (`48 / 450 New · 6 / 50 Aug Re-solve · 3-of-5 Rule: Healthy`), Topic/Day accordions in canonical roadmap order (`Jan 1..31`, `Feb 1..28`, `Mar–Apr weeks`, `May–Aug months`), row click opens non-intrusive slide-over inspector (`Problem Link`, `Status`, `Time Logged`, `Notes`, `Mistakes`, `Next Revisit Date`, `Start Timer`, `Log Session`).
- **Applications Screen (`/applications`):** Top KPI strip (`This Week 3/5`, `Total`, `Replies`, `Assessments`, `Interviews`, `Offers`, `Conversion %`), Due-Today `5-day` Follow-ups strip, View toggle (`Pipeline Board` / `Table`), `Portals & Templates` drawer (`Referral`, `Cold Email <120w`, `5-day Follow-up`, `Recruiter DM` bound to `profile`).
- **Progress Screen (`/progress`):** Hero Overall Index + Honest Forecast Banner (shows realistic estimate or `"Need >=14 active days before forecasting"`), Catch-Up Calculator card (strictly synchronized integer daily pace + feasibility check), Monthly Plan-vs-Actual grouped bars, Study Consistency Heatmap (`Jan 1 – Aug 31, 2027`), Category Matrix covering all 20 metrics + Score/WPM trends (Aptitude accuracy %, Mock `/10`, Recording filler WPM).

---

## 4. Application Architecture & Project Structure

Clean 4-layer unidirectional dependency architecture (`UI -> Data/Repo -> Domain -> Bundled Canonical Plan`):

```text
Tracker/
├── Plan, 2027.docx                     # Unmodified 15-page canonical Word doc
├── PLAN_SOURCE_COVERAGE.md             # Exact 15-page, 600-link source inventory
├── docs/
│   └── PHASE_A_SPEC.md                 # Architecture, schema, UI, scheduling & test spec
├── package.json                        # React 18, TypeScript, Vite, Firebase JS SDK, Vitest, Playwright
├── vite.config.ts
├── tsconfig.json
├── database.rules.json                 # Strict new-project RTDB security rules
├── database.rules.test.ts              # Firebase Emulator rules test suite
├── scripts/
│   └── extract-canonical-plan.mjs      # Reproducible build/verify script checking DOCX parity
└── src/
    ├── main.tsx
    ├── app/
    │   ├── App.tsx                     # Router, ThemeProvider, AuthProvider, RepoProvider
    │   ├── Shell.tsx                   # Unified nav, ActiveTimerBanner, SyncStatusPill
    │   └── ErrorBoundary.tsx           # Recovery screen + one-click local JSON backup
    ├── plan/                           # LAYER 1: Read-only canonical 2027 seed (zero DB duplication)
    │   ├── canonicalPlan.ts            # Complete Jan–Aug 2027 roadmap (17 wks, 8 mos, 450+50 DSA, 600 links, 122 topics)
    │   ├── canonicalPlan.types.ts
    │   └── index.ts                    # Pure mergeCanonicalWithOverrides(canonical, overrides)
    ├── domain/                         # LAYER 2: 100% pure TypeScript, zero React/Firebase imports
    │   ├── date/istDate.ts             # Strictly Asia/Kolkata calendar math, week index, midnight boundaries
    │   ├── models.ts                   # Task, WorkLog, DsaProblemState, ApplicationRecord, CommitEntry, BackupFile
    │   ├── analytics/metrics.ts        # SINGLE SOURCE OF TRUTH for all Today/DSA/Progress calculations
    │   ├── analytics/forecast.ts       # Conservative completion & catch-up pace calculations
    │   ├── scheduler/smartAssign.ts    # Deterministic Smart Assign engine + overload/recovery diagnostics
    │   ├── templates/outreach.ts       # Profile-bound Referral/Cold Email/Follow-up generators
    │   └── validation/schemas.ts       # Strict runtime validation for imports, mutations, Firebase nulls
    ├── data/                           # LAYER 3: State orchestration, Firebase RTDB & reliability
    │   ├── Repository.tsx              # Single write path, optimistic state + rollback + save state machine
    │   ├── firebaseClient.ts           # Reads VITE_FIREBASE_* config; never connects to tracker-83156
    │   ├── adapters/
    │   │   ├── StorageAdapter.ts       # Interface implemented identically by Firebase & InMemory/Local test adapters
    │   │   ├── FirebaseAdapter.ts      # Multi-path atomic update(), lazy month queries, offline queue
    │   │   └── LocalFallbackAdapter.ts # For local/e2e offline mode without cloud credentials
    │   ├── commitEngine.ts             # Atomic multi-path write + append-only commit entry + periodic snapshots
    │   ├── offlineQueue.ts             # Idempotent clientMutationId queue persisted in IndexedDB/localStorage
    │   └── backup/exportImport.ts      # Versioned JSON full export + diff preview + safe restore
    ├── ui/                             # Design system primitives (zero business logic)
    │   ├── tokens.css                  # Light/dark CSS variables, typography, spacing
    │   └── components/                 # Button, Badge, Sheet, Drawer, ProgressBar, Heatmap, ChartPrimitives
    └── pages/                          # LAYER 4: Screen views (read derived metrics from domain/analytics)
        ├── TodayPage.tsx
        ├── DsaPage.tsx
        ├── ApplicationsPage.tsx
        ├── ProgressPage.tsx
        ├── PlanPage.tsx
        └── SettingsPage.tsx
```

---

## 5. Firebase Realtime Database Schema & Security Rules Strategy

> **Target:** A **brand-new Firebase project** configured in Phase B (Realtime Database + Google Auth). Never `tracker-83156`.

### 5.1 Storage-Efficient RTDB Path Layout

Static canonical plan items (`450` DSA problem URLs, `17` week descriptions, `600` reference URLs, `122` recording prompts) live **exclusively in `src/plan/canonicalPlan.ts`**. Firebase stores ONLY user-specific mutable state:

```text
/users/{uid}/
  profile/                      # Small (~1 KB) — loaded on boot
    name, passingYear (2028), institution, course, offerTarget, timezone ("Asia/Kolkata"),
    weekdayMinutes (220), weekendMinutes (495), sundayEveningOff (true),
    internshipMode (false), theme ("light"|"dark"), updatedAt

  planOverrides/                # Small (~5 KB) — loaded on boot (only user edits/customizations)
    calendarOverrides/          # e.g., exact May end-sem date range, manually blocked dates ["2027-02-19"]
    weeklyOverrides/{weekNum}/  # Custom edited targets, dates, durations, or disabled flags
    monthlyOverrides/{month}/   # Custom edited monthly goals
    coreCsCompleted/{topicId}
    sysDesignCompleted/{itemId}
    starStories/{storyId}       # status, draftNotes
    interviewSkills/{skillId}   # machine_coding, debugging, paper_coding, oss_pr, etc. counts/notes
    dailyScheduleSlots/         # Optional routine customization

  daily/                        # Date-keyed tasks — Today loads ONLY active week +-7 days via shallow/range query!
    {yyyy-mm-dd}/
      tasks/{taskId}/           # id, sourcePlanRef, category, title, estimatedMin, status ("todo"|"done"|"skipped"),
                                # targetUnits, completedUnits, priority, locked, isCustom, order, updatedAt

  logsByMonth/                  # Partitioned by YYYY-MM — prevents downloading full history on boot!
    {yyyy-mm}/
      {logId}/                  # Client UUIDv4 (idempotent retries!).
                                # kind ("dsa_new"|"dsa_resolve"|"dev"|"core_cs"|"sql"|"aptitude"|"sys_design"|"recording"|"mock"|"app"|"interview_skill"|"custom"),
                                # date ("yyyy-mm-dd"), durationMin, units, topicId, problemId, taskId,
                                # fillerWpm?, accuracyPct?, scoreOutOf10?, notes?, clientMutationId, createdAt

  dsaProblems/                  # Sparse map ONLY for problems the user has touched (~0–500 entries)
    {canonicalProblemId}/       # e.g. "lc-1", "lc-493" (numeric/canonical slug ONLY — prevents duplicates!)
      status ("not_touched"|"attempted"|"solved_hint"|"solved"|"revisit"),
      newSolvedAt?, resolveCount, lastResolvedAt?, totalMinutes, notes, mistakes, nextReviewDate

  applications/                 # Portfolio applications pipeline
    {appId}/                    # company, role, roleType, location, jobUrl, stage, appliedDate, deadlineDate,
                                # followUpDate, source, stipendOrCtc, batchEligibility, contactName, contactInfo,
                                # referredBy, resumeVersion, notes, interviewNotes, result, updatedAt

  timer/                        # Single active timer node (~300 bytes) — synced live across tabs/devices
    activeTaskId, activeProblemId?, label, targetMinutes?, startedAtMs, pausedAccumulatedMs,
    pausedAtMs?, isPaused, notes, deviceId, updatedAt

  commits/                      # Append-only Git-like audit log — paginated lazy-load (last 20 in Settings)
    {commitId}/                 # Timestamp-ordered push/UUID key:
                                # timestampMs, deviceId, actionType, summary, mutationId,
                                # changedPaths (compact path diffs ONLY: before/after per touched leaf!)

  snapshots/                    # Periodic compact state checkpoints (every 25 commits or manual export/restore)
    {snapshotId}/               # createdAtMs, commitId, schemaVersion, payload (user delta tree — NO static plan!)

  meta/
    schemaVersion (1)
    commitCount
    lastMutationId
    recoveryUnlock/             # Server-verified unlock window for emergency JSON restore/repair only
      unlockedAtMs, reason, expiresAtMs
```

**Why this fixes every past flaw:**
1. **Zero Full-State Overwrites:** Completing one task uses a Firebase multi-path `update()` touching ONLY `daily/{date}/tasks/{taskId}`, `logsByMonth/{yyyy-mm}/{logId}`, `dsaProblems/{id}`, and `commits/{commitId}`.
2. **Firebase Empty-Array Safe:** We never depend on empty arrays (`[]`) or `{}` existing in Firebase snapshots; domain normalization wraps every missing branch (`snapshot ?? {}`) through a strict defensive normalizer.
3. **Zero Duplicate Writes on Retry:** Every mutation carries a deterministic or pre-generated `clientMutationId` / `logId`; retried multi-path writes hit the exact same keys idempotently.

### 5.2 Database Rules (`database.rules.json` Security Strategy)

```json
{
  "rules": {
    ".read": false,
    ".write": false,
    "users": {
      "$uid": {
        ".read": "auth != null && auth.uid === $uid",
        "profile":        { ".write": "auth != null && auth.uid === $uid" },
        "planOverrides":  { ".write": "auth != null && auth.uid === $uid" },
        "daily":          { ".write": "auth != null && auth.uid === $uid" },
        "dsaProblems":    { ".write": "auth != null && auth.uid === $uid" },
        "applications":   { ".write": "auth != null && auth.uid === $uid" },
        "timer":          { ".write": "auth != null && auth.uid === $uid" },
        "logsByMonth": {
          "$ym": {
            "$logId": {
              ".write": "auth != null && auth.uid === $uid",
              ".validate": "newData.hasChildren(['kind', 'date', 'createdAt'])"
            }
          }
        },
        "commits": {
          "$commitId": {
            ".write": "auth != null && auth.uid === $uid && !data.exists() && newData.exists()",
            ".validate": "newData.hasChildren(['timestampMs', 'actionType', 'summary', 'changedPaths'])"
          }
        },
        "snapshots": {
          "$snapId": {
            ".write": "auth != null && auth.uid === $uid && !data.exists() && newData.exists()",
            ".validate": "newData.hasChildren(['createdAtMs', 'commitId', 'payload'])"
          }
        },
        "meta": {
          ".write": "auth != null && auth.uid === $uid"
        }
      }
    }
  }
}
```
> **Critical Security Property:** Because `.write` is declared at each child node (`profile`, `daily`, ..., and NEVER on `/users/$uid`), Firebase cannot accidentally inherit `.write = true` onto `commits/`. Once `$commitId` exists (`data.exists()`), normal app access **cannot overwrite or delete a commit** (`!data.exists() && newData.exists()`). Restoring an earlier state writes a **new** commit + **new** state leaves rather than deleting history! If an emergency recovery export/import happens, it writes the restored leaves cleanly and appends a `"restore"` commit.

---

## 6. Unified Data Model & Single Calculation Strategy

### 6.1 Strict `Asia/Kolkata` Date Engine (`src/domain/date/istDate.ts`)
- Every timestamp is converted via `Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' })` into canonical `YYYY-MM-DD` strings (`2027-01-01` .. `2027-08-31`). Zero UTC `.toISOString().slice(0,10)` bugs around midnight!
- Dynamically reads system clock `now` (with pure dependency injection `nowDate?: IstDateString` for deterministic testing). Never hardcodes `"2027-01-01"`.
- Roadmap phase classification: `before_roadmap` (`< 2027-01-01`), `in_roadmap` (`2027-01-01 .. 2027-08-31`), `post_roadmap` (`> 2027-08-31`).
- Week index mapping strictly matches the DOCX table (`Week 1` = `Jan 1–Jan 10`, `Week 2` = `Jan 11–Jan 17`, ..., `Week 17` = `Apr 26–May 2`, followed by monthly-bounded weeks `May 3–Aug 31`).

### 6.2 Single Source of Truth Formulas (`src/domain/analytics/metrics.ts`)

Every number shown on **`Today`**, **`DSA`**, and **`Progress`** comes from one pure function `computeAnalyticsSnapshot(canonicalPlan, userState, todayIst)`:

1. **DSA New Problems (`Jan–Jul`, target `450` canonical IDs):**
   - **Source:** `logsByMonth` entries with `kind === "dsa_new"` OR `dsaProblems` entries whose canonical `problemId` is in the `450` list with `status in {"solved", "solved_hint"}` (reconciled without double-counting by deduplicating on canonical `problemId`).
   - **Rule:** Re-solves (`kind === "dsa_resolve"`) NEVER increment `dsaNewCount`. Skipped tasks NEVER increment.
2. **DSA Re-solves (Sunday `5/wk` + August `50` timed re-solves):**
   - **Source:** `logsByMonth` entries with `kind === "dsa_resolve"`.
   - **3-of-5 Sunday Re-solve Health Rule:** Checks the previous 4 completed Sundays + current week's Sunday goal (`5` problems/Sunday); tracks consecutive compliant Sundays (`>= 5` re-solves) vs `"3-of-5 rule"` adherence (`>= 3 of last 5` Sundays met).
3. **Multi-Unit Task Completion:**
   - A task with `targetUnits = 3` shows `{completedUnits} of {targetUnits} completed`. Task auto-transitions to `done` **only when** `completedUnits >= targetUnits`. Undo decrements or restores previous status cleanly.
4. **Custom Tasks Isolation:**
   - Tasks with `isCustom === true && !sourcePlanRef` appear in Today's completion check and study minutes, **never** in weekly/monthly roadmap `actual / target` denominators.
5. **Weekly Progress (`Wk N`):**
   - Weekly delta targets derived directly from canonical `Week N` minus `Week N-1` (or user `weeklyOverrides`):
     - New DSA problems, Sunday re-solves (`5`), Dev lectures (`endLec - startLec + 1`), Core CS / LLD topics, SQL problems (`sqlN - sqlN_1`), Aptitude questions (`40`/`20`/`0`), Recordings (`daysInWeek`), Applications (`Wk N` target).
6. **Synchronized Daily Catch-Up Pace (`Today` == `DSA` == `Progress`):**
   - Let `plannedByToday = expectedCanonicalTotal(todayIst)` and `actual = dsaNewActual`.
   - `deficit = max(0, plannedByToday - actual)`.
   - Compute remaining target to the current active milestone / week end (over `remainingDaysInPeriod >= 1`):
     $$\text{dailyRequired} = \left\lceil \frac{\text{periodTarget} - \text{actual}}{\text{remainingDaysInPeriod}} \right\rceil$$
   - Because `Math.ceil` produces one shared integer across all selectors, **`Today` badge, `Today` DSA task target, `DSA` banner, and `Progress` catch-up card always display the exact same integer**.
7. **Status Classification (Single Badge, Never Contradictory):**
   - If `todayIst < '2027-01-01'` or active logged days `< 3`: `"Insufficient activity"` (or `"Pre-roadmap"` before Jan 1).
   - Else if all scheduled non-skipped tasks on `todayIst` are `done` (`count > 0`): `"Done for today"`.
   - Else let `adherencePct = actualToDate / max(1, plannedToDate) * 100`:
     - `>= 90%`: `"On track"`
     - `75% .. 89.9%`: `"Slightly behind"`
     - `< 75%`: `"Behind schedule"`
8. **Conservative Completion Forecast & Feasibility:**
   - Only computed when `activeDays >= 14` (otherwise explicitly returns `"Forecast unavailable — need at least 14 active study days"`).
   - Velocity = rolling 14-day mean (`actual14d / 14`), never single-day extrapolation.
   - Forecast completion date is capped/flagged if projected past `2027-08-31` (`"At current pace, target extends past Aug 31, 2027 — switch to Recovery or increase weekly capacity"`).
   - Feasibility compares required daily hours at current pace against configured `profile.weekdayMinutes / weekendMinutes` (respecting exam/internship mode).
9. **Applications Stats (`ApplicationsPage` & `Progress`):**
   - Computed strictly from `applications`: `thisWeekCount` (IST week), `totalCount`, `repliesCount` (`stage >= Assessment || replyReceived`), `assessmentsCount`, `interviewsCount`, `offersCount`, `dueFollowUpsCount` (`todayIst >= followUpDate && stage in {Applied, Referral requested}`), conversion % = `interviews / max(1, appliedAndBeyond)`. Never guessed or fabricated.

---

## 7. Deterministic `Smart Assign` Scheduling Algorithm

Module: `src/domain/scheduler/smartAssign.ts` (100% pure, deterministic given `(weekStartDate, canonicalWeek, planOverrides, existingDailyTasks, logsInWeek, profile, calendarEvents, lockedDays)`).

### 7.1 Step-by-Step Execution
1. **Resolve Day Capacity (`Mon..Sun` of target week, or today..Sunday):**
   - Default weekday = `profile.weekdayMinutes` (`220m` = `3h 40m`), weekend = `profile.weekendMinutes` (`495m` = `8h 15m` source total).
   - If `profile.internshipMode && date >= '2027-06-01'`: weekday = `60m`, weekend = `300m` (`15h/wk`).
   - Check College Calendar (`Feb 4–6 Moonstone Fest`: `50%` light capacity; `Mar 1–7 MST-1` & `Apr 11–18 MST-2` & configured `May End-sem` window: exam mode = `1 DSA problem / day`, max `60m`, `0` new Dev).
   - Check `blockedDates`: set capacity = `0m`.
   - Enforce **`Sunday evening off`** (`profile.sundayEveningOff`): reserve evening buffer (`max capacity <= 65%` of full weekend budget by default, protecting rest/sleep).
   - Subtract already-locked manual tasks (`locked === true`) from each day's remaining budget (`never` move or overwrite locked tasks).
2. **Detect Multi-Day Gap / Restart Condition:**
   - If the user has `>= 3` consecutive zero-log missed days immediately preceding `todayIst`, trigger **Calm Restart Mode** for Day 1 (`60%` of normal daily load, starting with 1 small win — re-solve or short lecture — instead of dumping a huge overdue stack). Surface a clear banner explaining the restart plan and offer recovery choices for older uncompleted work (`Compress into current week`, `Spread across next 2 weeks`, or `Archive unscheduled backlog`).
3. **Compute Remaining Weekly Unassigned Pool (from single source truth):**
   - For each roadmap category (`DSA Re-solve` -> `DSA New` -> `Dev` -> `Communication 3-min Recording` -> `Core CS / System Design` -> `SQL` -> `Aptitude` -> `Applications / Mocks`), compute `remainingUnits = max(0, weeklyTarget - alreadyDoneInWeek - alreadyLockedRemainingInWeek)`.
4. **Order & Allocate Deterministically:**
   - Respect **"Your day, in order" (`B040–B045`)**:
     - Morning/Slot 1: Sunday `5` old re-solves (on Sun) or `1` warm-up re-solve.
     - Slot 2: DSA new problems (grouped in manageable chunks `1..4`, never splitting one single problem across days, strictly respecting canonical sequence).
     - Slot 3: Development lectures / project step (skipped automatically during `MST-1`, `MST-2`, `End-sem`).
     - Slot 4: Daily Recording (`10m` slot — exact day's `B089` topic or `B090` rotation).
     - Slot 5 (Day-affinity): `Core CS` prioritized `Mon/Wed` (+ weekend overflow), `Aptitude` prioritized `Tue/Thu/Sat`, `Applications / Outreach / Follow-ups` prioritized `Fri/Sat/Sun` (`B071` split: Fri apply, Sat outreach, Sun follow-ups/career pages).
5. **Emit Proposal + Diagnostics (No Auto-Mutation):**
   - Outputs `{ proposedByDate, warnings, overloadedDays, unplacedRemainder, rationalePerTask }`.
   - Every proposed placement carries a deterministic explanation string (e.g., `"Scheduled Fri due to Fri Applications routine + 30m open capacity"`).
   - User reviews visually in the `Smart Assign Preview` sheet, can drag/move between days, reduce minutes, or lock items, and clicks **`Approve & Apply`** -> commits atomically via `commitEngine` as a single `"smart_assign"` commit.

---

## 8. Comprehensive Testing & Verification Strategy

| Layer | Tooling | Coverage Scope & Verification Bar |
|---|---|---|
| **Domain Unit Tests** | **Vitest** | `istDate` (midnight IST transitions, Jan 1 / Feb 28 / Mar 31 / Apr 30 boundaries, pre/post roadmap), canonical seed parity (`450` unique + `50` Aug + `600` links + `122` recording topics), DSA new vs re-solve isolation, 3-of-5 Sunday rule, multi-unit tasks, conservative forecast (`<14` days -> unavailable), synchronized catch-up pace, `Smart Assign` determinism, fest/MST/end-sem/internship/blocked-day/gap-restart scheduling, overload warnings, export/import schema validation. |
| **Integration Tests** | **Vitest + React Testing Library + In-Memory/Mock Adapter** | Complete UI -> `Repository` -> `commitEngine` flow: marking Done on `Today` updates `DSA` & `Progress` identically; timer stop pre-fills Quick Log & saves exactly once; Undo recomputes all metrics; restore appends new commit without losing forward state. |
| **Firebase Security Rules Tests** | **Firebase Emulator Suite (`Auth + RTDB`)** | Automated `database.rules.test.ts`: unauthenticated denied; User B cannot read/write User A's path; User A cannot update/delete existing `/commits/$id` or `/snapshots/$id`; invalid `logsByMonth` payload rejected; missing arrays/objects handled gracefully. |
| **End-to-End Browser Tests** | **Playwright (Chromium)** | Tested against live Vite dev/preview + Firebase Emulator at **`380×844`**, **`390×844`**, and **`1440×900`** in **both light and dark themes**: all 6 routes, zero console errors, zero horizontal overflow, full flows (`+ Task`, `Smart Assign` preview/adjust/apply, `Done`/`Skip`/`Undo`, Quick Log `Ctrl+K`, DSA filter/notes/timer + refresh persistence, >3h timer guard, Application stage transitions + templates using custom name & `2028`, Settings history diff preview & restore, JSON backup/restore). |
| **Adversarial & Recovery Matrix** | **Vitest + Playwright** | Double-click Done/Save protection (no duplicate logs), offline queue disconnect + reconnect flush, mid-write page reload recovery, two-tab/device timer sync, empty Firebase snapshots (`undefined` lists/maps), 5 missed days restart scenario, exam week (`Mar 1–7`), all tasks done, overloaded schedule, repeated identical JSON import idempotency, 365-day synthetic dataset performance. |
