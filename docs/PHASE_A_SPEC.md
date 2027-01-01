# Tracker — Phase A Architecture, Product & Database Specification (Revised)

> **Scope:** Complete blueprint for the from-scratch rebuild of **Tracker** anchored on `Plan, 2027.docx` (Jan 1 – Aug 31, 2027; `Asia/Kolkata`).
> **Phase Status:** Revised Phase A specification for explicit user approval. Zero dependencies installed, zero application code written, no Firebase project created, and nothing deployed.

---

## 1. Security Clarification & Environment Prerequisite Ledger

1. **Unresolved Historical Secret-Scanning Alerts:**
   - Pre-rebuild Git history (intentionally preserved under `main` and tag `pre-rebuild-2027-01-01`) had GitHub secret-scanning alerts for Google API keys in historical `public/firebase-config.js` and `dsa-tracker/index.html`.
   - Those alerts remain **unresolved verification items** until the keys are rotated/restricted or closed by the repository owner. Git history is not rewritten, and we never claim no API keys were exposed.
2. **Legacy Firebase Isolation:**
   - Legacy project **`tracker-83156`** will never be modified, read, or connected to by the rebuilt app.
3. **New Firebase Project (Phase B Prerequisite):**
   - Cloud sync in Phase B will target a **brand-new Firebase project** configured by the user with Google Auth and Realtime Database, supplied via gitignored `.env.local` (`VITE_FIREBASE_*`).

---

## 2. Explicit Separation: Source Requirements vs Previously Agreed vs Recommendations

Every rule and constant in Tracker belongs strictly to one of three provenance tiers. All **`[C]` Configurable Recommendations** are editable by the user in `More -> Settings` / `PlanOverrides` and explicitly labelled in the UI.

| Parameter / Rule | Tier | Exact Value / Behaviour | Editable? | Rationale & Notes |
|---|---|---|---|---|
| Roadmap dates (`Jan 1 – Aug 31, 2027`) & `Week 1–17` + `Jan–Aug` targets | **`[A]` DOCX** | `17` weekly targets (`B024/B027`), `8` monthly running totals (`B058`), `450` new + `50` Aug re-solves (`B076–B085`), `122` recording prompts (`B089`) | User can override personal targets via `planOverrides` while canonical copy stays read-only | Stored independently—weekly & monthly tables are never forced to reconcile artificially. |
| `MST-1` (`Mar 1–7`) & `MST-2` (`Apr 11–18`) | **`[A]` DOCX** | `1 DSA problem per day` (`B003`) | Dates/target editable in overrides | Daily `1/day` exam mode applied strictly to MST-1 & MST-2. |
| `May End-sems` (`May`) | **`[A]` DOCX** | `5 DSA problems per week, no new development` (`B003`, `B060`) | Exact May exam date window & spread editable in `planOverrides` | **Never** converts May into MST's `1/day` daily rule; spreads `5/week` across May open/non-exam days with `0` new Dev. |
| Sunday Re-solve Target | **`[A]` DOCX** | `5` re-solves scheduled every Sunday (`B021`) | Weekly target editable in overrides | Measured strictly against the `5` scheduled problems on Sunday (`X / 5`). |
| Sunday `3-of-5` Pause Rule | **`[B]` Agreed** | Completing `< 3` of the `5` Sunday re-solves triggers a **2-day pause recommendation** for new DSA problems (Mon–Tue focused on re-solves/review) | Dismiss / Accept / Undo (`never` automatic) | Explained clearly with exact counts; never silently mutates tasks or counts Sundays-out-of-five. |
| Weekday / Weekend Routine Totals | **`[A]` DOCX** | `3 h 40 min` (`220m`) weekday; `8 h 15 min` (`495m`) weekend Total row (`B019`, though weekend sub-rows sum to `505m`) | Fully editable in `Settings` | Source `10m` weekend discrepancy flagged transparently in `Plan`. |
| Internship Mode (`Jun–Aug`) | **`[A]` DOCX** | `15h/wk` (`1h` weekday + `5h` per weekend day, `12/wk` DSA floor in `B052`/`B086`) | Toggle & hours editable in `Settings` | Applies when `internshipMode` is enabled. |
| Application Follow-up Cadence | **`[A]` DOCX** | `5`-day follow-up interval (`B069`), `5/wk` Jan / `10/wk` Feb+ outreach (`B038`) | Editable interval in `Settings` | Generates due reminders without fabricating outcomes. |
| Default Passing Year & Profile Name | **`[B]` Agreed** | `passingYear = 2028` (independent of 2027 plan), profile `name` with Google displayName fallback, zero hardcoded `"Movie"` | Editable in `Settings` | Parameterizes referral/cold-email templates & header. |
| `> 3h` Timer Safety Prompt | **`[B]` Agreed** | Sessions `>= 180 min` require explicit confirmation/trim before logging | Threshold editable in `Settings` (`[C]`) | Prevents accidental overnight timer corruption. |
| `Moonstone Fest` (`Feb 4–6`) Capacity | **`[C]` Rec.** | Defaults `"Light"` (`B003`) to `50%` daily minute budget (`110m` vs `220m`) | Editable daily budget % / mins | Source says `"Light"` without specifying minutes; user may set any custom minute limit. |
| `Sunday Evening Off` Capacity Ceiling | **`[C]` Rec.** | Caps Sunday schedulable capacity at `65%` of configured weekend minutes (`~320m` of `495m`) | Toggle + ceiling % editable | Operationalizes `"Take Sunday evening off and sleep >= 7 hours"` (`B020`). |
| `MST-1` / `MST-2` Minute Cap | **`[C]` Rec.** | Defaults MST exam days to `60m` max study budget for the `1` daily DSA problem | Editable (`15..240m`) | Source specifies problem count (`1/day`), not minute budget. |
| Status Thresholds | **`[C]` Rec.** | `On track` (`>=90%`), `Slightly behind` (`75–89.9%`), `Behind schedule` (`<75%`), `Insufficient activity` (`<3` active days), `Done for today` (all scheduled tasks done) | Thresholds editable in `Settings` | Separately surfaced from DOCX `"80% adherence"` benchmark (`thresholdDefaults.adherenceFloorPct`). |
| Conservative Forecast Gate | **`[C]` Rec.** | Requires `>= 14` elapsed roadmap days AND `>= 7` active logged days across a `21`-calendar-day rolling window | Documented as policy constant | Prevents misleading completion projections from 1–2 cram days. |
| `Calm Restart Mode` after Gap | **`[C]` Rec.** | After `>= 3` consecutive zero-log missed days, Day 1 starts at `60%` daily capacity (`1` small win first) | Previewed & adjustable | Prevents overwhelming overdue task walls after a break. |

---

## 3. Data Authority, Projections & Progress Calculation Rules

Every metric across `Today`, `DSA`, `Applications`, and `Progress` enforces strict separation between **authoritative events** and **derived projections**:

### 3.1 Authoritative vs Derived Data Classification

| Store Path | Authority Role | What It Holds | Integrity Rule |
|---|---|---|---|
| `/users/{uid}/logsByMonth/{ym}/{logId}` | **Authoritative** | Uniquely identified saved `WorkLog` events across all categories (`dsa_new`, `dsa_resolve`, `dev`, `core_cs`, `sql`, `aptitude`, `sys_design`, `recording`, `mock`, `app_activity`, `interview_skill`, `custom`) with `status: "active" | "reverted"`, `date`, `units`, `durationMin`, category refs (`problemId`, `taskId`, `topicId`), and optional metrics (`accuracyPct`, `fillerWpm`, `scoreOutOf10`). | **Sole source of truth** for actual completed work & time across all categories. Core quantities are immutable after write; Undo transitions `status` from `"active"` to `"reverted"` (never silent edits). |
| `/users/{uid}/applications/{appId}` | **Authoritative** | Portfolio pipeline records including explicit `appliedAtDate`, `replyReceived` + `replyReceivedAt`, `assessmentAt`, `interviewAt`, `offerAt`, `stage`, notes. | Application KPIs come directly from explicit timestamps/flags and pipeline records. |
| `/users/{uid}/profile` & `/planOverrides` | **Authoritative** | User preferences, capacity, custom targets, editable May dates, and non-log checklists (e.g., 10 STAR drafts if no timed session). | Overrides canonical defaults cleanly; never mutates canonical seed. |
| `/users/{uid}/dsaProblems/{problemId}` | **Derived Projection + Metadata** | Derived counters (`newSolvedAt`, `resolveCount`, `totalMinutes`, derived completion state) + user metadata (`notes`, `mistakes`, `personalTag`, `nextReviewDate`). | **Never treated as authoritative proof of completion.** A problem marked `Solved` without a matching `active` `"dsa_new"` `WorkLog` does **not** increment actual DSA progress. Marking Solved in the DSA UI atomically creates both the `WorkLog` and projection update in one commit. |
| `/users/{uid}/daily/{date}/tasks/{taskId}` | **Derived Execution Projection** | Daily assignment checklist (`status: "todo" | "done" | "skipped"`, `targetUnits`, `completedUnits`, `linkedLogIds`). | Skipping sets `status = "skipped"` and `0` work logs—never increments progress. Marking Done creates authoritative `WorkLog`(s). Undo reverts the linked `WorkLog` -> `"reverted"` and recomputes `completedUnits` & `status`. |

### 3.2 Category-Wide Consistency, Undo, Restore & Import Rules
- **Same Rule Everywhere:** `Dev`, `Core CS`, `SQL`, `Aptitude`, `LLD`, `HLD`, `Communication`, `Mocks`, `STAR`, `Machine coding`, `Debugging`, `Paper coding`, and `OSS PRs` follow the identical authoritative-log rule: progress counters aggregate active `WorkLog` records filtered by `kind` and `date`.
- **Re-solves vs New:** `dsa_resolve` logs NEVER increment `dsa_new` totals or progress bars (`Today`, `DSA`, `Progress`).
- **Safe Undo:** Reversing a task completion runs a single atomic commit setting linked `WorkLog.status = "reverted"` (storing `revertedByCommitId`), decrementing/resetting `daily` task status, and recomputing `dsaProblems/{id}` projection from remaining active logs for that problem.
- **Restore Reconciliation:** Whenever a snapshot/commit restore executes, `reconcileProjectionsFromLogs(activeLogs, dsaMeta)` deterministically rebuilds `dsaProblems` solved/resolve counts/minutes and `daily` completion counters directly from the restored authoritative `WorkLog` set.
- **Validated Imports:** Full/partial JSON imports pass strict runtime Zod/schema checks (`schemaVersion`), normalize legacy/missing keys (`lc-` canonical IDs, missing empty Firebase objects `?? {}`), strip invalid orphan summary counters, run `reconcileProjectionsFromLogs()`, and require explicit dry-run diff preview confirmation before writing a `"import"` commit.

---

## 4. Timer Concurrency & Multi-Device Recovery Design

Single active timer path: `/users/{uid}/timer`. All mutations use Firebase RTDB **`runTransaction()`** (and matching compare-and-set revision logic in local/test adapters).

### 4.1 Timer Record Structure
```ts
interface TimerState {
  state: 'idle' | 'running' | 'paused';
  activeTimerId: string | null;       // UUID created cleanly per Start; used for idempotent Stop logId
  revision: number;                   // Monotonically incremented integer (0, 1, 2...) on every CAS transition
  activeTaskId: string | null;
  activeProblemId: string | null;     // Canonical "lc-..." if tied to a DSA problem
  category: WorkCategory | null;
  label: string;
  targetMinutes: number | null;
  startedAtMs: number | null;         // Server-offset or epoch UTC ms for continuous elapsed timing
  pausedAccumulatedMs: number;
  pausedAtMs: number | null;
  notes: string;
  ownerDeviceId: string;
  ownerTabId: string;
  updatedAtMs: number;
  lastStopLogId: string | null;       // Idempotency receipt for last completed Stop
}
```

### 4.2 Compare-and-Set (`runTransaction`) Transition Rules
1. **Start (Claim Lock):** Transaction accepts ONLY if `current == null || current.state === 'idle'`. Sets `state: 'running'`, fresh `activeTimerId`, `revision: (current?.revision ?? 0) + 1`, `startedAtMs: nowMs`, `ownerDeviceId`, `ownerTabId`.
   - *Conflict Handling:* If another tab/device already holds `state !== 'idle'`, transaction aborts and UI shows an explicit conflict banner (`"Timer already active on <device> for '<label>' — Resume / Stop that session or Discard it first"`). **Two simultaneous active timers are impossible.**
2. **Pause / Resume / Edit Notes / Discard:** Transaction requires `current.activeTimerId === expectedTimerId && current.revision === expectedRevision` and increments `revision + 1`. Stale tabs receive the newer server snapshot automatically via `.onValue` subscription and reject stale overwrites with a non-destructive notice.
3. **Stop -> Guaranteed Exactly-One Work Log:**
   - Stop opens the Quick Log sheet pre-filled with computed elapsed minutes (`> 3h` triggers explicit confirmation/edit guard).
   - Confirming Log builds deterministic `logId = "timer-" + activeTimerId` and `commitId` (derived deterministically from `mutationId`).
   - First runs CAS check/atomic multi-path `update()`: verifies `/users/{uid}/timer/activeTimerId === expectedTimerId` (or idempotency guard) -> writes `/logsByMonth/{ym}/{stopLogId}`, updates task & `dsaProblems` projection, resets `/timer` (`state: 'idle'`, `activeTimerId: null`, `lastStopLogId: stopLogId`, `revision + 1`), and appends `/commits/{commitId}`.
   - If network drops mid-flight and user/offline-queue retries, `logId` is still `"timer-" + activeTimerId`: writing the same deterministic `logId` and checking `/logsByMonth/{ym}/{stopLogId}` guarantees **at most 1 work log** even across concurrent tabs or retries.

### 4.3 LocalStorage & Firebase Recovery Interaction
- `localStorage` holds ONLY a per-user mirror (`tracker_timer_mirror_{uid}`) + idempotent offline pending queue (`tracker_pending_mutations_{uid}`).
- **Refresh while online:** Continuous elapsed time computes dynamically from `nowMs - startedAtMs - pausedAccumulatedMs`, synchronized immediately with server `/timer`.
- **Offline Start / Pause / Stop -> Reconnect:** Offline intent queue stores `{ expectedRevision, activeTimerId, pendingLogId }`. On reconnect, engine checks remote `/timer`:
  - If remote `revision > expectedRevision` (another device already stopped or modified it), local stale mutation is NOT blindly applied; if a `Stop` is pending for a timer that remote still shows active, it executes the atomic multi-path commit; if remote already logged `lastStopLogId === stopLogId`, the duplicate retry is retired cleanly as already-applied.
- **Explicit Concurrency Tests Required:** Simultaneous 2-tab `Start` (only 1 succeeds), stale-tab `Pause` after Tab B paused/stopped, offline `Stop` + second-tab `Stop` producing `1` log, page refresh mid-session preserving elapsed seconds.

---

## 5. Navigation, Wireframes & Mobile Clarity (Locked)

### 5.1 Locked Cross-Device Navigation Model
No duplicate or ambiguous navigation alternatives:
- **Mobile (`< 768px`, tested at `380×844` & `390×844`):** Fixed bottom navigation bar with **5 destinations**:
  1. `Today` (`/today`)
  2. `DSA` (`/dsa`)
  3. `Applications` (`/applications`)
  4. `Progress` (`/progress`)
  5. `More` (opens accessible bottom sheet linking to **`Plan`** (`/plan`), **`Settings`** (`/settings`), and quick sync/account summary).
- **Desktop (`>= 1024px`, tested at `1440×900`):** Fixed `220px` left navigation rail exposing the **exact same 6 primary routes** (`Today`, `DSA`, `Applications`, `Progress`, `Plan`, `Settings`) with active timer widget in header/rail and `Ctrl+K` Quick Log trigger.

### 5.2 Visual Direction & Clean Wireframes
- **No `"Overall Index"`:** Removed completely—`Progress` displays concrete, transparent actual/target counts and percentages per domain (`DSA New`, `DSA Re-solves`, `Dev`, `Core CS`, `SQL`, `Aptitude`, `System Design`, `Communication`, `Mocks`, `Applications`, `Interview Skills`) rather than an opaque composite number.
- **Design System:** Clean `Inter` + `JetBrains Mono` (`tabular-nums`), light (`#F8F9FA` / `#FFFFFF` / `#1E40AF`) and dark (`#0B0F17` / `#111827` / `#60A5FA`) surfaces, `1px` borders, zero gradient spam or fake cards.

```text
MOBILE TODAY (380x844 — Locked 5-Tab Bottom Nav)
+---------------------------------------------------------------+
| Tracker  [14:22 LC 560 || []]           [Saved]  [+ Log]     |
|---------------------------------------------------------------|
| Good morning, Shabbir · Fri, Jan 15         [<] [Today] [>]   |
| [On track] Next milestone: Jan (48/74 DSA · 26 left · +2/d)   |
|---------------------------------------------------------------|
| TODAY'S CHECKLIST (3h 40m budget)             [+Task] [Smart] |
| [x] Re-solve 1 old (LC 15) · 18m                      [Undo]  |
| [>] Striver Arrays + 2 new (1 of 2 done)   [1/2] [Log] [Timer]|
| [ ] Dev lecture #13 + commit · 1h          [Done][Skip] [...] |
| [ ] Record 3-min: "Kadane's algorithm" · 10m [Done][Skip] [...] |
| [ ] Weekly apps sprint (Wk 2: 5 target) · 30m [Done][Skip]     |
|---------------------------------------------------------------|
| THIS WEEK (Wk 2) · 12/18 DSA · 3/8 Dev · 3/5 Apps   [Expand]  |
+---------------------------------------------------------------+
| [Today]    [DSA]    [Apps]    [Progress]    [More (Plan/Set)] |
+---------------------------------------------------------------+
```

---

## 6. Application Architecture & Project Structure

Strict 4-layer dependency hierarchy (`pages / ui` -> `data` -> `domain` -> `plan`):
```text
Tracker/
├── Plan, 2027.docx                     # Unmodified canonical Word document
├── PLAN_SOURCE_COVERAGE.md             # Source inventory & automated parity test spec
├── docs/
│   ├── PHASE_A_SPEC.md                 # This specification
│   └── PHASE_A_DECISIONS.md            # Concise Phase A decision ledger
├── database.rules.json                 # Strict field-validated RTDB rules
├── database.rules.test.ts              # Firebase Emulator security & tamper test suite
├── scripts/
│   └── verify-plan-parity.mjs          # Direct DOCX <-> canonicalPlan.ts parity verifier
└── src/
    ├── plan/                           # Bundled canonical 2027 plan (static read-only)
    ├── domain/                         # Pure TS: istDate, models, analytics, forecast, smartAssign, schemas
    ├── data/                           # Repository, FirebaseAdapter, LocalFallbackAdapter, commitEngine, offlineQueue, backup
    ├── ui/                             # Design tokens, primitives
    └── pages/                          # TodayPage, DsaPage, ApplicationsPage, ProgressPage, PlanPage, SettingsPage
```

---

## 7. Revised Firebase Schema, Field Validation & Immutable History Rules

> **Unverified Draft Notice:** The security rules below are an architectural design draft. **Security compliance will not be claimed complete until `database.rules.test.ts` passes against the Firebase Emulator Suite in Phase B/F.**

### 7.1 Revised Schema Structure (`/users/{uid}/...`)
- `profile`: `{ name, passingYear, institution, course, offerTarget, timezone, weekdayMinutes, weekendMinutes, sundayEveningOff, internshipMode, theme, updatedAtMs }`
- `planOverrides`: `{ calendarOverrides, weeklyOverrides, monthlyOverrides, statusThresholds, heuristicSettings }`
- `daily/{yyyy-mm-dd}/tasks/{taskId}`: `{ id, sourcePlanRef, category, title, estimatedMin, status, targetUnits, completedUnits, linkedLogIds, priority, locked, isCustom, order, updatedAtMs }`
- `logsByMonth/{yyyy-mm}/{logId}` (Authoritative): `{ id, kind, date, durationMin, units, status, problemId?, taskId?, topicId?, fillerWpm?, accuracyPct?, scoreOutOf10?, notes?, clientMutationId, createdAtMs, revertedAtMs?, revertedByCommitId? }`
- `dsaProblems/{problemId}` (Derived projection + metadata): `{ problemId, status, newSolvedAt?, resolveCount, lastResolvedAt?, totalMinutes, notes?, mistakes?, nextReviewDate?, updatedAtMs }`
- `applications/{appId}`: `{ id, company, role, roleType, location, jobUrl, stage, appliedAtDate?, deadlineDate?, followUpDate?, replyReceived, replyReceivedAt?, assessmentAt?, interviewAt?, offerAt?, source, stipendOrCtc, batchEligibility, contactName, contactInfo, referredBy, resumeVersion, notes, interviewNotes, result, updatedAtMs }`
- `timer`: CAS-protected single timer node (Section 4.1)
- `commits/{commitId}` (Append-only): `{ id, timestampMs, deviceId, actionType, summary, mutationId, baseCommitId, changedPaths }`
- `snapshots/{snapId}` (Append-only periodic/restore checkpoints): `{ id, createdAtMs, commitId, schemaVersion, payload }`
- `meta`: Tightly scoped explicit leaves ONLY (`schemaVersion`, `commitCount`, `lastCommitId`, `lastMutationId`) — **NO broad `.write` wildcard**, NO fake unlock flag.

### 7.2 Atomic Multi-Path Updates & History Integrity
- Every normal action (`Done`, `Undo`, `Quick Log`, `Timer Stop`, `Smart Assign Apply`, `Plan Override`, `Application Edit`, `Restore`, `Advanced JSON Edit`) executes one RTDB `update(ref('/users/' + uid), multiPathPatch)` combining:
  1. Target mutable leaf updates (`logsByMonth/...`, `daily/...`, `dsaProblems/...`, `profile/...`, etc.)
  2. One new append-only `commits/{commitId}` entry referencing `baseCommitId` and `mutationId`
  3. Specific updated `meta/commitCount`, `meta/lastCommitId`, `meta/lastMutationId`
  4. Optional new append-only `snapshots/{snapId}` (every `25` commits or pre-restore/pre-JSON-edit).
- **Atomicity Guarantee:** Firebase evaluates security & `.validate` rules on every affected path inside the multi-path `update()`. If ANY field fails validation or attempts to mutate an existing commit/snapshot, the entire atomic `update()` is rejected and zero state is altered.
- **How Advanced JSON Editing & Restore Respect Immutability:**
  - Client unlock NEVER alters or bypasses Firebase rules—it only unlocks the UI warning flow after typing explicit confirmation, automatically writes a backup snapshot + new `"json_edit"` / `"restore"` commit, and writes **new** updated mutable leaves (plus newly appended/reverted `logsByMonth` entries).
  - Existing `commits/{commitId}` and `snapshots/{snapId}` entries are strictly `!data.exists() && newData.exists()` and **cannot** be modified or deleted by the app or JSON editor. Restoring state `C5` from `C20` creates commit `C21` (`actionType: "restore"`), keeping `C5..C20` intact so forward history is never lost.

### 7.3 Strict `database.rules.json` Design (No Wildcard `meta` Write)
```json
{
  "rules": {
    ".read": false,
    ".write": false,
    "users": {
      "$uid": {
        ".read": "auth != null && auth.uid === $uid",
        "profile": {
          ".write": "auth != null && auth.uid === $uid",
          ".validate": "newData.hasChildren(['passingYear', 'timezone', 'weekdayMinutes', 'weekendMinutes', 'theme', 'updatedAtMs']) && newData.child('passingYear').isNumber() && newData.child('passingYear').val() >= 2020 && newData.child('passingYear').val() <= 2035 && newData.child('timezone').val() === 'Asia/Kolkata' && (newData.child('theme').val() === 'light' || newData.child('theme').val() === 'dark') && newData.child('weekdayMinutes').isNumber() && newData.child('weekdayMinutes').val() >= 0 && newData.child('weekdayMinutes').val() <= 1440 && newData.child('weekendMinutes').isNumber() && newData.child('weekendMinutes').val() >= 0 && newData.child('weekendMinutes').val() <= 1440"
        },
        "planOverrides": {
          ".write": "auth != null && auth.uid === $uid",
          ".validate": "newData.isObject() || newData.val() === null"
        },
        "daily": {
          "$date": {
            "tasks": {
              "$taskId": {
                ".write": "auth != null && auth.uid === $uid && $date.matches(/^\\d{4}-\\d{2}-\\d{2}$/)",
                ".validate": "!newData.exists() || (newData.hasChildren(['id', 'category', 'title', 'status', 'targetUnits', 'completedUnits', 'updatedAtMs']) && (newData.child('status').val() === 'todo' || newData.child('status').val() === 'done' || newData.child('status').val() === 'skipped') && newData.child('targetUnits').isNumber() && newData.child('targetUnits').val() >= 1 && newData.child('completedUnits').isNumber() && newData.child('completedUnits').val() >= 0)"
              }
            }
          }
        },
        "logsByMonth": {
          "$ym": {
            "$logId": {
              ".write": "auth != null && auth.uid === $uid && $ym.matches(/^\\d{4}-\\d{2}$/) && newData.exists()",
              ".validate": "newData.hasChildren(['id', 'kind', 'date', 'durationMin', 'units', 'status', 'clientMutationId', 'createdAtMs']) && newData.child('kind').val().matches(/^(dsa_new|dsa_resolve|dev|core_cs|sql|aptitude|sys_design|recording|mock|app_activity|interview_skill|custom)$/) && newData.child('date').val().beginsWith($ym) && newData.child('durationMin').isNumber() && newData.child('durationMin').val() >= 0 && newData.child('durationMin').val() <= 1440 && newData.child('units').isNumber() && newData.child('units').val() >= 0 && newData.child('units').val() <= 500 && (!data.exists() ? newData.child('status').val() === 'active' : (data.child('status').val() === 'active' && newData.child('status').val() === 'reverted' && newData.child('kind').val() === data.child('kind').val() && newData.child('date').val() === data.child('date').val() && newData.child('durationMin').val() === data.child('durationMin').val() && newData.child('units').val() === data.child('units').val() && newData.child('revertedByCommitId').isString()))"
            }
          }
        },
        "dsaProblems": {
          "$problemId": {
            ".write": "auth != null && auth.uid === $uid && $problemId.matches(/^lc-[0-9]+$/)",
            ".validate": "!newData.exists() || (newData.hasChildren(['problemId', 'status', 'resolveCount', 'totalMinutes', 'updatedAtMs']) && newData.child('problemId').val() === $problemId && (newData.child('status').val() === 'not_touched' || newData.child('status').val() === 'attempted' || newData.child('status').val() === 'solved_hint' || newData.child('status').val() === 'solved' || newData.child('status').val() === 'revisit') && newData.child('resolveCount').isNumber() && newData.child('resolveCount').val() >= 0)"
          }
        },
        "applications": {
          "$appId": {
            ".write": "auth != null && auth.uid === $uid",
            ".validate": "!newData.exists() || (newData.hasChildren(['id', 'company', 'role', 'stage', 'replyReceived', 'updatedAtMs']) && newData.child('company').isString() && newData.child('company').val().length > 0 && newData.child('stage').val().matches(/^(To research|Interested|Preparing|Applied|Referral requested|Assessment|Interview|Offer|Rejected|Withdrawn)$/) && newData.child('replyReceived').isBoolean())"
          }
        },
        "timer": {
          ".write": "auth != null && auth.uid === $uid",
          ".validate": "newData.hasChildren(['state', 'revision', 'pausedAccumulatedMs', 'updatedAtMs']) && (newData.child('state').val() === 'idle' || newData.child('state').val() === 'running' || newData.child('state').val() === 'paused') && newData.child('revision').isNumber() && newData.child('revision').val() >= 0 && (!data.exists() || newData.child('revision').val() === data.child('revision').val() + 1)"
        },
        "commits": {
          "$commitId": {
            ".write": "auth != null && auth.uid === $uid && !data.exists() && newData.exists()",
            ".validate": "newData.hasChildren(['id', 'timestampMs', 'deviceId', 'actionType', 'summary', 'mutationId', 'baseCommitId', 'changedPaths']) && newData.child('id').val() === $commitId && newData.child('summary').isString() && newData.child('summary').val().length > 0 && newData.child('mutationId').isString()"
          }
        },
        "snapshots": {
          "$snapId": {
            ".write": "auth != null && auth.uid === $uid && !data.exists() && newData.exists()",
            ".validate": "newData.hasChildren(['id', 'createdAtMs', 'commitId', 'schemaVersion', 'payload']) && newData.child('id').val() === $snapId && newData.child('schemaVersion').isNumber() && newData.child('schemaVersion').val() >= 1"
          }
        },
        "meta": {
          "schemaVersion": { ".write": "auth != null && auth.uid === $uid", ".validate": "newData.isNumber() && newData.val() >= 1" },
          "commitCount":   { ".write": "auth != null && auth.uid === $uid", ".validate": "newData.isNumber() && (!data.exists() ? newData.val() >= 0 : newData.val() === data.val() + 1)" },
          "lastCommitId":  { ".write": "auth != null && auth.uid === $uid", ".validate": "newData.isString() && root.child('users').child($uid).child('commits').child(newData.val()).exists()" },
          "lastMutationId":{ ".write": "auth != null && auth.uid === $uid", ".validate": "newData.isString() && newData.val().length > 0" },
          "$other":        { ".validate": false }
        },
        "$other": { ".validate": false }
      }
    }
  }
}
```
*(Exact per-leaf rules for `planOverrides` children & `$other: false` guards will be completed alongside `database.rules.test.ts` and verified in the Firebase Emulator.)*

---

## 8. Unified Analytics, Forecasts & Application Statistics

### 8.1 IST Date Handling & Weekly/Monthly Independence
- Pure `src/domain/date/istDate.ts` formats all epochs via `Asia/Kolkata` into `YYYY-MM-DD`, handles midnight transitions cleanly, and reads clock dynamically (`now` injectable for tests).
- **Weekly targets (`Wk 1–17`)** and **Monthly running totals (`Jan–Aug`)** remain **independent** (as defined in DOCX `B024`/`B027` vs `B058`)—overlapping boundary discrepancies (Week 13 vs End of Mar; Week 17 vs End of Apr) are preserved verbatim with source notes, never reconciled via fake rows.

### 8.2 Synchronized Daily Catch-Up Pace
$$\text{dailyRequired} = \left\lceil \frac{\max(0, \text{periodTarget} - \text{actualActiveLogs})}{\max(1, \text{remainingCalendarDaysInPeriod})} \right\rceil$$
One pure selector exports this integer (`dailyRequired`) to `Today`, `DSA`, and `Progress` simultaneously so no screen can ever display a different daily number.

### 8.3 Exact Conservative Forecast Specification (`src/domain/analytics/forecast.ts`)
- **Observation Window:** Rolling **21 calendar days** ending on `todayIst` (`startWindow = max('2027-01-01', todayIst - 20 days)`).
- **Minimum Usable Data Gate:** Forecast is computed **ONLY** when BOTH hold:
  1. Elapsed roadmap calendar days `>= 14` (`todayIst >= '2027-01-14'`)
  2. Distinct active study days (`>= 1` active completion log) inside the 21-day window `>= 7`.
  - Otherwise displays: `"Insufficient study history for forecast (need >= 14 roadmap days elapsed and >= 7 active study days)."` Zero extrapolation from 1–2 sessions.
- **Calendar-Day Velocity Formula:**
  $$\text{calendarVelocity} = \frac{\sum \text{activeCompletedUnitsInWindow}}{\text{calendarDaysInWindow}}$$
  Dividing strictly by **total calendar days in the window** (including missed/rest days) guarantees realistic conservative pacing.
- **Projection & Boundary Cap:**
  $$\text{daysRemainingEst} = \left\lceil \frac{\text{remainingUnits}}{\text{calendarVelocity}} \right\rceil, \quad \text{projectedDate} = \text{todayIst} + \text{daysRemainingEst}$$
  - If `calendarVelocity === 0` or `projectedDate > '2027-08-31'`, **never display `projectedDate` as a valid planned milestone completion date**; display `"Exceeds Aug 31, 2027 roadmap at current 21-day pace (+X/day needed to finish on schedule)."`

### 8.4 Exact Application Statistics (`ApplicationsPage` & `Progress`)
- Never compare categorical `stage` names numerically!
- **`submittedApplications`** (Denominator): Count of applications where `appliedAtDate != null` (or explicit transition into `Applied`, `Referral requested`, `Assessment`, `Interview`, `Offer`, `Rejected`, or `Withdrawn` recorded by user action—excluding pre-application wishlist stages `To research`, `Interested`, `Preparing`).
- **`repliesCount`**: Count of applications with explicit `replyReceived === true` (set automatically when user logs an interview/OA/recruiter reply timestamp or checks `Reply received`).
- **`assessmentsCount`**, **`interviewsCount`**, **`offersCount`**: Counted strictly from explicit non-null event flags/timestamps (`assessmentAt`, `interviewAt`, `offerAt`).
- **Conversion Rates:** Displayed with explicit numerator & denominator (`Reply rate = repliesCount / submittedApplications`, `Interview rate = interviewsCount / submittedApplications`, `Offer rate = offersCount / submittedApplications`; shows `"—"` if `submittedApplications === 0`).

---

## 9. Deterministic `Smart Assign` Scheduling Algorithm

Pure module `src/domain/scheduler/smartAssign.ts`:
1. **Calendar Capacity Resolution per Day (`Asia/Kolkata`):**
   - `Normal Weekday`: `profile.weekdayMinutes` (`220m` `[A]`). `Normal Weekend`: `profile.weekendMinutes` (`495m` `[A]`).
   - `Internship Mode` (`>= Jun 1` or manual): `60m` weekday, `300m` weekend (`[A]`).
   - `Moonstone Fest` (`Feb 4–6`): user-configurable Fest % (default `50%` `[C]`).
   - `MST-1` (`Mar 1–7`) & `MST-2` (`Apr 11–18`): **Exam Daily Mode** (`[A]` `1 DSA problem / day`, default time budget `60m` `[C]`, `0` new Dev).
   - `May End-sems` (configurable May exam range): **Exam Weekly Mode** (`[A]` **`5 DSA problems / week, 0 new Dev`**—never imposing MST's `1/day` daily schedule). Spreads those `5` weekly problems across open May days with explicit generated label.
   - `Sunday Evening Off`: Weekend cap adjusted by configurable ceiling (default `65%` `[C]`).
   - `Blocked Dates`: `0m`. Locked manual tasks stay untouched and subtract from that day's open budget.
2. **Sunday Re-solve & 3-of-5 Recommendation:**
   - Schedules `5` Sunday re-solves every Sunday (`[A]`). Checks previous Sunday's completion against `5`: if `< 3` were completed (`[B]`), surfaces an explicit, dismissible **2-Day New-Problem Pause Recommendation** with exact explanation (`"X of 5 Sunday re-solves completed (< 3); proposing 2 consolidation days before new DSA"`). User must explicitly accept or decline.
3. **Calm Restart Mode (`>= 3` Missed Days):**
   - Detects gap, proposes Day-1 gentle capacity (`60%` default `[C]`), avoids stacking giant overdue piles, offers clear recovery options (`Compress`, `Spread 2 weeks`, `Backlog`).
4. **May–Aug Generated Weekly Breakdown Labelling:**
   - Because DOCX has monthly (not weekly) targets for May–Aug, any weekly task breakdown generated by `Smart Assign` in May–Aug is tagged `allocationOrigin: "generated_from_monthly"` and visibly labelled **`Generated Weekly Allocation (from Monthly Target)`**.
5. **Preview -> Adjust -> Explicit Approve:**
   - Outputs `{ proposedByDate, warnings, overloadedDays, unplacedRemainder, rationalePerTask }`; only mutates DB when user clicks **`Approve & Apply`**.

---

## 10. Comprehensive Testing & Verification Strategy

1. **Plan Parity Verification (`scripts/verify-plan-parity.mjs` + Vitest):** Parses `Plan, 2027.docx` directly and asserts 1-to-1 equality with `CANONICAL_PLAN` across all `450` new IDs, `50` Aug IDs, `600` hyperlinks, `17` weeks, `8` months, `122` recording topics, and `14`/`12`/`7`/`16`/`6` resource tables.
2. **Domain Unit & Calculation Tests (`Vitest`):** IST midnight/month transitions, authoritative `WorkLog` isolation (DSA `"Solved"` without log `= 0` progress, skip `= 0`, re-solve != new), Undo `"active" -> "reverted"` & Restore projection reconciliation, Sunday `5`-target + `<3` pause trigger, May End-sem weekly `5/wk` vs MST `1/day`, `21`-day forecast (`<14` elapsed or `<7` active days gated), application reply & `submittedApplications` conversion math, deterministic `Smart Assign` (fest/MST/May/blocked/locked/overload/restart).
3. **Timer Concurrency & Recovery Tests (`Vitest`):** Concurrent two-tab CAS `Start` (only 1 wins), stale-tab `revision` rejection on `Pause`/`Discard`, idempotent `Stop` with deterministic `stopLogId` creating `1` log on retry, `>3h` prompt, offline queue replay.
4. **Firebase Emulator Security & Adversarial Rules Tests (`database.rules.test.ts`):** Cross-UID read/write denial, commit/snapshot overwrite & delete denial, `WorkLog` tampering denial (`durationMin` edit rejected, valid `active -> reverted` allowed once), broad `meta` arbitrary key write rejected (`$other: false`), malformed stage/kind/date/problemId rejected, empty Firebase node normalization (`undefined` lists/maps).
5. **End-to-End Browser Verification (`Playwright Chromium`):** Verified at **`380×844`**, **`390×844`**, and **`1440×900`** in **light & dark themes** against Firebase Auth+RTDB Emulator covering mobile 5-tab `More` navigation, zero console errors, zero horizontal overflow, full execution, timer survival across refresh, history diff/restore, backup export/import, double clicks, 5 missed days, exam weeks, and 365-day synthetic scale.
