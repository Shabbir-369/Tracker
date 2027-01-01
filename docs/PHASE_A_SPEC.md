# Tracker — Phase A Architecture, Product & Database Specification (Final Phase A)

> **Scope:** Authoritative Phase A blueprint for rebuilding **Tracker** from scratch around `Plan, 2027.docx` (`Jan 1 – Aug 31, 2027`; `Asia/Kolkata`).
> **Phase Status:** Technical review revisions complete; awaiting explicit user approval before Phase B. Zero dependencies installed, zero application code written, no Firebase project created, and nothing deployed.

---

## 1. Security Clarification & Environment Prerequisite Ledger

1. **Unresolved Historical Secret-Scanning Alerts:**
   - Pre-rebuild Git history (intentionally preserved under `main` and annotated tag `pre-rebuild-2027-01-01`) retains historical versions of `public/firebase-config.js` and `dsa-tracker/index.html` that triggered GitHub secret-scanning alerts for Google API keys.
   - These remain **unresolved security assumptions / verification items** until the repository owner rotates/restricts those keys in Google Cloud or resolves them in GitHub Security. History is never rewritten, and we never claim keys were not exposed.
2. **Legacy Firebase Isolation:**
   - Legacy project **`tracker-83156`** is untouched and will never be referenced, queried, mutated, or reused.
3. **New Firebase Project (Phase B Prerequisite):**
   - Cloud persistence in Phase B requires a **brand-new Firebase project** (Google Auth + Realtime Database) supplied via gitignored `.env.local` (`VITE_FIREBASE_*`).

---

## 2. Explicit Classification: Source Requirements `[A]` vs Agreed Behaviour `[B]` vs Configurable Recommendations `[C]`

All `[C]` Configurable Recommendations are **editable in `More -> Settings` / `PlanOverrides`** and explicitly labelled as configurable defaults in the UI.

| Parameter / Rule | Tier | Exact Definition & Behaviour | Editable? | Notes |
|---|---|---|---|---|
| Roadmap span (`Jan 1 – Aug 31, 2027`), `Week 1–17` (`B024/B027`), `Jan–Aug` running totals (`B058`), `450` new + `50` Aug re-solves, `122` recording prompts | **`[A]` DOCX** | Stored read-only in bundled `CANONICAL_PLAN`; Weekly and Monthly tables stored **independently** without forced reconciliation. | Personal overrides stored separately in `planOverrides` | Discrepancies preserved verbatim with UI source notes. |
| `MST-1` (`Mar 1–7`) & `MST-2` (`Apr 11–18`) | **`[A]` DOCX** | **`1` DSA problem per day** (`B003`). | Dates/counts overridable | Daily exam cadence applied strictly to MST-1 & MST-2. |
| `May End-sems` (`May`) | **`[A]` DOCX** | **`5` DSA problems per week, no new development** (`B003`, `B060`). | Exact May exam date window & weekly day spread editable | **Never** imposes MST's `1/day` daily rule onto May. |
| Sunday Re-solve Target | **`[A]` DOCX** | **`5`** old problems scheduled every Sunday (`B021`). | Weekly target editable | Adherence measured directly against the `5` scheduled Sunday problems (`X / 5`). |
| Sunday `3-of-5` Pause Rule | **`[B]` Agreed** | Completing **`< 3` of those `5`** Sunday re-solves triggers an explained, opt-in **2-day pause recommendation** on new DSA problems (Mon–Tue consolidation). | Dismiss / Accept / Undo (never automatic) | Distinct from the `5/wk` Sunday target; never redefined as "3 Sundays out of 5". |
| Two-Week `< 80%` Target Review Rule | **`[B]` Agreed** | If weekly roadmap adherence stays **`< 80%` for two consecutive completed weeks**, surface an explainable **Target Review Prompt** asking the user to identify blocking factors and optionally review targets. | Threshold default `80%` editable (`thresholds.adherenceFloorPct`); suggestion-only | Strictly a non-mutating prompt; never alters targets automatically. |
| Long Timer Session Safety Guard | **`[B]` Agreed** | Sessions whose elapsed duration exceeds 3 hours (**`> 180` minutes**) trigger an explicit confirmation/trim prompt before Stage 2 WorkLog save. | Guard threshold editable (default `> 180` min `[C]` customization) | Same definition (`> 180` min / `> 3` hours) enforced everywhere. |
| Default Passing Year & Profile Name | **`[B]` Agreed** | `passingYear = 2028` (roadmap stays `Jan–Aug 2027`), editable `profile.name` with Google `displayName` fallback, zero hardcoded `"Movie"`. | Editable in `Settings` | Parameterizes referral/cold-email templates & header. |
| Weekday / Weekend Routine Totals & Internship `15h/wk` | **`[A]` DOCX** | Weekday `3h 40m` (`220m`), Weekend Total `8h 15m` (`495m`; row sum `505m` flagged), `Jun–Aug` Internship `15h/wk` (`1h` weekday / `5h` weekend, `12/wk` DSA floor). | Editable in `Settings` | Source arithmetic note shown transparently. |
| Application `5`-day Follow-up & Outreach Volume | **`[A]` DOCX** | `5`-day follow-up interval (`B069`), `5/wk` Jan & `10/wk` Feb+ referrals (`B038`). | Editable interval & targets | Reminder only; never fabricates replies or results. |
| `Moonstone Fest` (`Feb 4–6`) Capacity | **`[C]` Rec.** | Defaults `"Light"` (`B003`) to `50%` weekday minute capacity (`110m`). | Editable % / mins | Source says `"Light"` without specifying minutes. |
| `Sunday Evening Off` Capacity Ceiling | **`[C]` Rec.** | Caps schedulable Sunday load at `65%` of weekend minutes (`~320m` of `495m`). | Toggle + ceiling % editable | Operationalizes `"Sunday evening off & >=7h sleep"` (`B020`). |
| `MST-1` / `MST-2` Time Cap | **`[C]` Rec.** | Defaults exam-day slot time cap to `60m` for the `1` daily problem. | Editable (`15..240m`) | Source specifies problem count (`1/day`), not minute budget. |
| Daily Status Thresholds | **`[C]` Rec.** | `On track` (`>= 90%`), `Slightly behind` (`75–89.9%`), `Behind schedule` (`< 75%`), `Insufficient activity` (`< 3` active days), `Done for today` (all today's active-target tasks complete). | Thresholds editable | Separate from the two-week `< 80%` review rule (`[B]`). |
| Per-Metric Forecast Gate | **`[C]` Rec.** | Per-metric `>= 14` elapsed days into that metric's phase AND `>= 7` active study days for that specific metric inside a **21-calendar-day** window. | Policy defaults documented | Prevents single-session extrapolation across unrelated categories. |
| `Calm Restart Mode` after Gap | **`[C]` Rec.** | After `>= 3` zero-log missed days, Day 1 starts at `60%` daily capacity (`1` small win first) with explicit recovery choices. | Previewed & adjustable | Never silently compresses/drops backlog. |

---

## 3. Data Authority, Persisted Intent vs Derived Progress

Tracker cleanly separates **Persisted User Intent** (`daily` assignments, custom tasks, locks, schedules) from **Authoritative Completion Events** (`logsByMonth`) and **Derived Projections** (`dsaProblems` summary counters, progress percentages, task completion state).

| RTDB Node | Authority Classification | Exact Responsibility | Strict Invariant |
|---|---|---|---|
| `/users/{uid}/logsByMonth/{ym}/{logId}` | **Authoritative Completion Events** | Saved, uniquely identified `WorkLog` events for **all** roadmap categories (`dsa_new`, `dsa_resolve`, `dev`, `core_cs`, `sql`, `aptitude`, `sys_design`, `recording`, `mock`, `app_activity`, `interview_skill`, `custom`) with `status: "active" | "reverted"`. | **Sole source of actual progress & elapsed time across every screen.** Core fields (`kind`, `date`, `durationMin`, `units`, `problemId`, etc.) are immutable forever. Deletion is forbidden by RTDB rules; Undo creates an atomic commit setting `status = "reverted"` once. |
| `/users/{uid}/daily/{date}/tasks/{taskId}` | **Persisted User Intent** | Stores manual/Smart-Assign task assignments, custom todos (`isCustom`), display `order`, `locked`, `estimatedMin`, `targetUnits`, `allocationOrigin`, and optional explicit `skippedAtMs`. | **Assignment never requires or writes a completion log.** Adding, reordering, locking, or deleting a task only records scheduling intent. Completion counts (`completedUnits`) & status (`todo`, `in_progress`, `done`, `skipped`) are **derived dynamically** from active `WorkLog`s (`linkedLogIds` / `taskId`) paired with `skippedAtMs`. Skipped tasks yield `0` progress. |
| `/users/{uid}/dsaProblems/{problemId}` | **User Metadata + Non-Authoritative Projection** | Stores personal `notes`, `mistakes`, `personalTag`, `nextReviewDate` + convenience cached counts (`cachedStatusFromLogs`, `cachedResolveCount`, `cachedTotalMinutes`). | **Never treated as authoritative proof of completion.** A DSA problem with cached `"solved"` but zero active `dsa_new` `WorkLog`s contributes **`0` to actual DSA progress**. Updating status to `"Solved"` from `/dsa` atomically writes a valid `WorkLog` alongside metadata in one commit. |
| `/users/{uid}/applications/{appId}` | **Authoritative Pipeline Record** | Tracks explicit application stage, `replyReceived` bool + event dates (`appliedAtDate`, `replyReceivedAt`, `assessmentAt`, `interviewAt`, `offerAt`, `rejectedAt`, `withdrawnAt`), links, contacts, notes. | Statistics use explicit flags/dates; categorical stage names are never ordered numerically. |
| `/users/{uid}/profile` & `/planOverrides` | **Authoritative Preferences & Overrides** | Profile settings, availability, calendar overrides (May dates, blocked dates), personal targets, STAR/skill non-log checklists. | Never mutates canonical bundled seed. |

### Undo, Restore & Import Reconciliation
- **Undo:** Atomic multi-path `commit()` transitions target `WorkLog.status` from `"active"` -> `"reverted"` (preserving original values + `revertedAtMs` + `revertedByCommitId`), appends an `"undo"` commit, and recomputes derived UI/projection caches.
- **Restore:** Writes a new `"restore"` commit restoring snapshot state to mutable leaves and runs **`reconcileProjectionsFromLogs(activeLogs, dsaMeta)`** so `dsaProblems` cached fields match authoritative active `WorkLog`s identically.
- **Import:** Runs versioned Zod schema validation (`schemaVersion`), applies schema migrations (`v1 -> current`), normalizes problem keys (`lc-{num}`), rejects invalid payloads cleanly, strips unbacked orphaned progress numbers, shows dry-run diff preview, and writes an `"import"` commit after user approval.

---

## 4. Two-Stage Timer Concurrency & Offline Protocol

Single server timer path: `/users/{uid}/timer`. No dual timers can exist on an authenticated server account.

### 4.1 Explicit Two-Stage Stop State Machine

```text
  +------+   Start (CAS rev+1)    +---------+   Pause (CAS rev+1)   +--------+
  | idle | ---------------------> | running | <-------------------> | paused |
  +------+                        +---------+   Resume (CAS rev+1)  +--------+
     ^                                 |                                 |
     |                                 +---------------+-----------------+
     |                                                 |
     | Stage 2 (Atomic Multi-Path Update):             | Stage 1 (runTransaction):
     | - logsByMonth/{ym}/timer-{activeTimerId}        | claimStop: running|paused -> stopping
     | - timer -> idle (lastStopRequestId matches)     | set stopRequestId = uuid(), revision+1,
     | - commits/{commitId} + meta updates             | freeze elapsed ms
     |                                                 v
     |                                           +----------+
     +------------------------------------------ | stopping |
       (Wait/Retry same stopRequestId on crash)  +----------+
                                                       | Cancel Stop (runTransaction):
                                                       | stopping -> paused (stopRequestId match, rev+1)
                                                       v
                                                  [Quick Log Prompt / >180m Guard -> Abort back to paused]
```

#### Stage 1 — Claim Stop Lock (`runTransaction` on `/users/{uid}/timer`)
1. Precondition inside `runTransaction`: `(current.state === 'running' || current.state === 'paused') && current.activeTimerId === expectedTimerId && current.revision === expectedRevision`.
2. Mutation sets `state: 'stopping'`, `stopRequestId: uuid()`, `stopRequestedAtMs: nowMs`, `stoppedAtMs: nowMs`, `frozenElapsedMs` (exact ms computed before locking), and `revision: current.revision + 1`.
3. **Exclusivity while `stopping`:**
   - `Start` requires `state === 'idle'` -> **rejected**.
   - `Pause`/`Resume`/`Discard`/duplicate `Start-Stop` require `state in {'running', 'paused'}` -> **rejected**.
4. **Long Session Guard & Quick Log Form:**
   - Client displays frozen elapsed time. If `frozenElapsedMs > 180 * 60_000` (`> 180` minutes / `> 3 hours`), Quick Log blocks Stage 2 until user explicitly confirms `"Keep Xh Ym"` or trims duration.
   - If user clicks **Cancel**, **Stage 1b (`Cancel Stop`)** runs `runTransaction` verifying `state === 'stopping' && stopRequestId === currentStopRequestId && revision === expectedRevision` -> transitions `stopping -> paused` (`stopRequestId: null`, `revision + 1`).

#### Stage 2 — Finalize Atomically (`update()` at `/users/{uid}`)
1. Uses **deterministic IDs**:
   - `logId = "timer-" + activeTimerId`
   - `mutationId = "mut-stop-" + stopRequestId`
   - `commitId = "c-" + zeroPad(nextSeq, 6) + "-" + stopRequestId.slice(0, 8)`
2. Executes **one atomic RTDB multi-path `update()`**:
   - `logsByMonth/{ym}/{logId}`: creates immutable active `WorkLog` (`timerStopRequestId: stopRequestId`, `clientMutationId: mutationId`).
   - `dsaProblems/{problemId}` (if linked): updates derived metadata/notes cache atomically.
   - `timer`: sets `state: 'idle'`, `activeTimerId: null`, `stopRequestId: null`, `lastStopRequestId: stopRequestId`, `lastStopLogId: logId`, `revision: stage1Revision + 1`, `pausedAccumulatedMs: 0`, resets session fields.
   - `commits/{commitId}` & `meta/{commitCount, lastCommitId, lastMutationId}`.
3. **RTDB Security Rule Protection Against Late/Stale Stop:**
   - `timer` rule strictly requires for `stopping -> idle`:
     `data.child('state').val() === 'stopping' && newData.child('state').val() === 'idle' && newData.child('revision').val() === data.child('revision').val() + 1 && newData.child('lastStopRequestId').val() === data.child('stopRequestId').val() && newData.child('lastStopLogId').val() === 'timer-' + data.child('activeTimerId').val()`.
   - Therefore, any stale Stage 2 packet (whether arriving after recovery cancelled Stop, or after a newer timer `T2` started) **fails the `/timer` rule validation -> the entire multi-path `update()` aborts atomically** -> zero duplicate logs and zero overwrite of `T2`!

#### Crash Recovery Rules (Every Possible Crash Point)
- **Crash before Stage 1 completes:** Remote timer remains `running` or `paused`; reload resumes displaying it seamlessly.
- **Crash after Stage 1 (`state === 'stopping'`) before Stage 2 runs:** Next boot/tab reads `/timer`, sees `state === 'stopping'` with preserved `stopRequestId`, `activeTimerId`, `frozenElapsedMs`. Opens recovery Quick Log sheet pinned to that **exact** `stopRequestId` so user either finishes Stage 2 with deterministic `logId = "timer-" + activeTimerId` or explicitly cancels back to `paused`.
- **Crash after Stage 2 succeeds in RTDB before UI receives ACK:** Reload reads `/timer` (`state === 'idle'`, `lastStopLogId === 'timer-' + activeTimerId`) and verifies `logsByMonth/{ym}/timer-{activeTimerId}` exists; clears any matching pending local request cleanly with zero duplicate save.

### 4.2 Offline Timer Semantics & Conflict Resolution
- **Server-Confirmed vs Provisional Local State:**
  - Server-confirmed (`syncState: 'confirmed'`): backed by Firebase `revision` + global transaction lock.
  - Offline (`syncState: 'provisional_offline'`): persisted in `localStorage` (`tracker_provisional_timer_{uid}`). **UI explicitly renders `"Provisional (Offline) — Local only"` badge and NEVER claims global exclusivity.**
- **Reconnect Reconciliation (Never Silent Merge):**
  - On reconnect, client fetches remote `/users/{uid}/timer` and recent `logsByMonth`.
  - If remote was untouched (`idle` at same `revision` & no logs recorded during offline window), client cleanly promotes or finalizes the provisional session via Stage 1/2.
  - If **conflicting/overlapping work** is detected (remote `revision` changed, remote timer is active/stopping on another device, or logs exist overlapping `[provisionalStart..End]`): client **stops auto-sync** and opens the **Session Conflict Resolver**:
    1. **Keep Server State & Discard Provisional**
    2. **Log Both Separately** (if truly distinct offline study; writes provisional log with unique offline `logId` + `"offline_reconcile"` commit only after explicit user confirmation)
    3. **Force Replace Idle/Paused Server Timer** (runs explicit `runTransaction` takeover if server session was abandoned).

### 4.3 Required Timer Concurrency & Offline Test Scenarios
1. **Two-tab simultaneous Start:** Only 1 `runTransaction` commits; Tab 2 displays server lock holder (`<device>`).
2. **Double-click Stop / Stage 1 race:** First request transitions `running -> stopping` (`rev + 1`); second Stop fails `state in {running, paused}` precondition.
3. **Stale Stage 2 vs Cancelled Stop + New Timer:** Cancel runs `stopping -> paused`, new Start runs later (`rev` advanced, new `activeTimerId`); replaying stale Stage 2 multi-path `update()` fails RTDB rules cleanly—0 `WorkLog`s created, new timer untouched.
4. **Crash during `stopping`:** Reload while `state === 'stopping'` resumes exact `stopRequestId` and produces exactly 1 log upon submit.
5. **Dual-device offline Start & reconnect in BOTH orders:** Device A starts offline at `10:00`, Device B starts offline at `10:05`. Test `(i)` A reconnects first -> B reconnects & sees explicit conflict modal without silent overwrite; Test `(ii)` B reconnects first -> A reconnects & sees explicit conflict modal without silent overwrite.

---

## 5. Locked Navigation, Wireframes & UX Clarity

- **Mobile (`< 768px`, `380×844` & `390×844`):** Fixed bottom bar with **5 destinations**: `Today` · `DSA` · `Applications` · `Progress` · `More` (opens sheet with `Plan`, `Settings`, and sync status).
- **Desktop (`>= 1024px`, `1440×900`):** Fixed `220px` left rail with the exact same **6 destinations** (`Today`, `DSA`, `Applications`, `Progress`, `Plan`, `Settings`).
- **`Overall Index` Removed:** Replaced completely with concrete domain completion breakdowns across all roadmap categories.
- **Today First-Screen Hierarchy (`380×844`):** Profile greeting + IST date -> single status badge -> next milestone (`actual / target`) -> Today's checklist -> compact `This week` strip -> `[+Task]` & `[Smart Assign]`.

---

## 6. Complete Firebase Security Rules & Validation Design

> **Draft Verification Rule:** Every rule below is an unverified architectural design until executed and proven against malicious, malformed, and conflicting writes in the Firebase Emulator Suite (`database.rules.test.ts`).

### 6.1 Critical RTDB `root` vs `newData` Multi-Path Investigation Result
- In Firebase Realtime Database rules, **`root` represents the database state strictly BEFORE the atomic multi-path `update()` begins** (there is no global `newRoot` across sibling branches).
- **Consequence & Fix:** In an atomic multi-path commit creating a brand-new `commits/{commitId}` alongside updating `meta/lastCommitId = commitId`:
  - `meta/lastCommitId` **cannot** validate `root.child('users/$uid/commits/' + newData.val()).exists()` because `commits/{commitId}` is still incoming in the same request—using `root` there would reject every commit including initial provisioning!
  - Instead, **`commits/$commitId` validates its causal parent `baseCommitId` against pre-write `root`**:
    - **Bootstrap (`!root('meta/lastCommitId').exists()`):** requires `seq === 1` and `baseCommitId === 'GENESIS'`.
    - **Every subsequent commit:** requires `seq === root('meta/commitCount') + 1` and `baseCommitId === root('meta/lastCommitId')` (AND `root('commits/' + baseCommitId).exists()`).
  - **`meta` validates exact strict leaf formats & counters (`$other: false`)**: `commitCount` strictly monotonic (`1` on init when `!data.exists()`, `data.val() + 1` thereafter), `lastCommitId` valid commit ID string differing from prior `data.val()`, `schemaVersion >= 1`, `lastMutationId` non-empty ID string. On load, repository cross-verifies `commits[meta.lastCommitId]` exists (detecting external console edits).

### 6.2 Complete Field Schema, Ranges & Unknown-Key Rejection (`"$other": { ".validate": false }`)

Every object node explicitly includes `"$other": { ".validate": false }`:

1. **`users/$uid/profile`:**
   - **Required:** `passingYear` (int `2020..2035`), `timezone` (`=== 'Asia/Kolkata'`), `weekdayMinutes` (`0..1440`), `weekendMinutes` (`0..1440`), `sundayEveningOff` (bool), `internshipMode` (bool), `theme` (`'light'|'dark'`), `updatedAtMs` (int `> 0`).
   - **Optional:** `name` (str `<= 80`), `institution` (str `<= 120`), `course` (str `<= 120`), `offerTarget` (str `<= 60`).
2. **`users/$uid/planOverrides` (explicit subtrees, `$other: false` at `planOverrides` root & children):**
   - `calendarOverrides`: `mayEndSemStart` / `mayEndSemEnd` (`YYYY-MM-DD`), `moonstoneCapacityPct` (`10..100`), `sundayMaxCapacityPct` (`10..100`), `mstDailyCapMin` (`15..360`), `restartDay1Pct` (`20..100`), `$other: false`.
   - `blockedDates/$date`: key `^\d{4}-\d{2}-\d{2}$`, value `{ reason: str(1..120), blockedAtMs: num, $other: false }`.
   - `weeklyOverrides/$wk` (`wk_1`..`wk_35`): `{ dsaTarget?: 0..200, resolveTarget?: 0..50, devTarget?: 0..50, sqlTarget?: 0..50, aptTarget?: 0..200, appTarget?: 0..100, notes?: str(<=500), updatedAtMs: num, $other: false }`.
   - `monthlyOverrides/$ym` (`^\d{4}-\d{2}$`): `{ dsaTarget?: 0..600, resolveTarget?: 0..150, sqlTarget?: 0..50, aptTarget?: 0..2000, mockTarget?: 0..50, appTarget?: 0..500, milestoneNote?: str(<=200), updatedAtMs: num, $other: false }`.
   - `statusThresholds`: `{ onTrackMinPct: 50..100, slightlyBehindMinPct: 20..95, twoWeekReviewPct: 20..100, longTimerGuardMin: 30..720, minForecastElapsedDays: 7..60, minForecastActiveDays: 3..30, $other: false }`.
   - `coreCsCompleted/$topicId`, `sysDesignCompleted/$itemId`, `starStories/$storyId`, `interviewSkills/$skillId`: each validated with `{ id === $key, completedAtMs?: num, notes?: str(<=2000), count?: 0..100, updatedAtMs: num, $other: false }`.
3. **`users/$uid/daily/$date/tasks/$taskId` (`$date` matches `^\d{4}-\d{2}-\d{2}$`, `$other: false` on `$date` allowing only `tasks`):**
   - **Required:** `id === $taskId`, `category` (`dsa_new|dsa_resolve|dev|core_cs|sql|aptitude|sys_design|recording|mock|app_activity|interview_skill|custom`), `title` (`1..200`), `estimatedMin` (`0..1440`), `targetUnits` (`1..100`), `priority` (`low|medium|high`), `locked` (bool), `isCustom` (bool), `order` (`0..1000`), `allocationOrigin` (`canonical_daily|canonical_weekly|generated_from_monthly|manual|restart`), `createdAtMs` (`> 0`), `updatedAtMs` (`> 0`).
   - **Optional:** `sourcePlanRef` (`<= 120`), `skippedAtMs` (`> 0`), `skipReason` (`<= 200`), `notes` (`<= 1000`), `scheduledPeriodLabel` (`<= 80`).
4. **`users/$uid/logsByMonth/$ym/$logId` (NEVER deletable: `newData.exists()`, `$ym` matches `^\d{4}-\d{2}$`, `$other: false`):**
   - **Required:** `id === $logId`, `kind` (`dsa_new|dsa_resolve|dev|core_cs|sql|aptitude|sys_design|recording|mock|app_activity|interview_skill|custom`), `date` (`beginsWith($ym)`, `^\d{4}-\d{2}-\d{2}$`), `durationMin` (`0..1440`), `units` (`0..500`), `status` (`active` on create; only transitions `active -> reverted` on update), `clientMutationId` (`1..128`), `createdAtMs` (`> 0`).
   - **Optional (all immutable once created):** `problemId` (`^lc-[0-9]+$`), `taskId` (`<=128`), `topicId` (`<=128`), `fillerWpm` (`0..400`), `accuracyPct` (`0..100`), `scoreOutOf10` (`0..10`), `notes` (`<=2000`), `timerStopRequestId` (`<=128`).
   - **Optional Revert Metadata (added ONLY when transitioning `active -> reverted`):** `revertedAtMs` (`> 0`), `revertedByCommitId` (`1..128`). Rule verifies every original required AND optional field (`problemId`, `taskId`, `topicId`, `fillerWpm`, `accuracyPct`, `scoreOutOf10`, `notes`, `timerStopRequestId`) equals `data.child(...).val()` identically on revert!
5. **`users/$uid/dsaProblems/$problemId` (`$problemId` matches `^lc-[0-9]+$`, `$other: false`):**
   - **Required:** `problemId === $problemId`, `updatedAtMs` (`> 0`).
   - **Optional metadata/cached projection:** `notes` (`<= 4000`), `mistakes` (`<= 2000`), `personalTag` (`none|revisit|hard|star`), `nextReviewDate` (`^\d{4}-\d{2}-\d{2}$`), `cachedStatusFromLogs` (`not_touched|attempted|solved_hint|solved|revisit`), `cachedResolveCount` (`0..500`), `cachedTotalMinutes` (`0..50000`), `cachedLastLogAtMs` (`>= 0`).
6. **`users/$uid/applications/$appId` (`$other: false`):**
   - **Required:** `id === $appId`, `company` (`1..120`), `role` (`1..120`), `stage` (10-stage enum), `replyReceived` (bool), `createdAtMs`, `updatedAtMs`.
   - **Optional:** `roleType`, `location`, `jobUrl` (`<= 500`), `appliedAtDate`, `deadlineDate`, `followUpDate`, `replyReceivedAt`, `assessmentAt`, `interviewAt`, `offerAt`, `rejectedAt`, `withdrawnAt`, `source`, `stipendOrCtc`, `batchEligibility`, `contactName`, `contactInfo`, `referredBy`, `resumeVersion`, `notes` (`<= 4000`), `interviewNotes` (`<= 4000`), `result` (`<= 120`).
7. **`users/$uid/timer` (`$other: false`):**
   - **Required:** `state` (`idle|running|paused|stopping`), `revision` (int `>= 0`), `pausedAccumulatedMs` (`>= 0`), `updatedAtMs` (`> 0`).
   - **Optional:** `activeTimerId`, `stopRequestId`, `lastStopRequestId`, `lastStopLogId`, `activeTaskId`, `activeProblemId`, `category`, `label` (`<= 200`), `targetMinutes` (`0..1440`), `startedAtMs`, `pausedAtMs`, `stoppedAtMs`, `frozenElapsedMs` (`>= 0`), `notes` (`<= 2000`), `ownerDeviceId`, `ownerTabId`.
   - **Valid transitions:** Initial `!data.exists()` (`idle`, `revision === 0`) OR valid state-machine transitions (`idle -> running`, `running <-> paused`, `running|paused -> stopping`, `stopping -> paused` cancel, `stopping -> idle` Stage 2 with matching `stopRequestId` & `lastStopLogId`) always requiring `newData.revision === data.revision + 1` (except in-place `notes` edit only while `running|paused` maintaining `activeTimerId` and `revision + 1`—keep **every** mutation `revision + 1` for linearizable CAS!).
8. **`users/$uid/commits/$commitId` (`!data.exists() && newData.exists()`, `$other: false`):**
   - **Required:** `id === $commitId`, `seq === (root('meta/commitCount').exists() ? root('meta/commitCount').val() + 1 : 1)`, `timestampMs` (`> 0`), `deviceId` (`1..64`), `actionType` (enum), `summary` (`1..240`), `mutationId` (`1..128`), `baseCommitId` (`!root('meta/lastCommitId').exists() ? 'GENESIS' : root('meta/lastCommitId').val()`), `changedPaths` (`newData.hasChildren()`).
9. **`users/$uid/snapshots/$snapId` (`!data.exists() && newData.exists()`, `$other: false`):**
   - **Required:** `id === $snapId`, `createdAtMs` (`> 0`), `commitId` (`1..128`), `schemaVersion` (`>= 1`), `payload` (`isObject()`).
10. **`users/$uid/meta` (`$other: false`):**
    - `schemaVersion`: int `>= 1`
    - `commitCount`: `!data.exists() ? newData.val() === 1 : newData.val() === data.val() + 1`
    - `lastCommitId`: string matching `^c-[0-9]{6}-[a-zA-Z0-9_-]{4,64}$`, `!data.exists() || newData.val() !== data.val()`
    - `lastMutationId`: string `1..128`

### 6.3 Validation Guarantee -> Rule Path -> Emulator Test Mapping

| Guarantee | Exact Rule Location | Required `database.rules.test.ts` Test Case |
|---|---|---|
| Account isolation | `users/$uid/.read`, child `.write` | User B (`uidB`) read/write/update on `users/uidA/...` all `assertFails` |
| No unknown keys anywhere | `"$other": { ".validate": false }` on every node above | Adding `extraField: 1` inside `profile`, `planOverrides/weeklyOverrides/wk_1`, `daily/.../task`, `logsByMonth`, `dsaProblems`, `applications`, `timer`, `commits`, `snapshots`, `meta` all `assertFails` |
| WorkLog delete & core-field tamper blocked | `logsByMonth/$ym/$logId`: `.write` checks `newData.exists()`, `.validate` checks unchanged original fields on update | `remove(logRef)`, editing `units`/`durationMin`/`kind`/`date`/`notes`/`problemId`, and re-activating `reverted -> active` all `assertFails` |
| Safe WorkLog Undo permitted once | `logsByMonth/$ym/$logId`: `active -> reverted` allowed with `revertedAtMs`, `revertedByCommitId` | Atomic commit reverting active `WorkLog` alongside unchanged fields `assertSucceeds` |
| Commits & Snapshots append-only | `commits/$commitId`, `snapshots/$snapId`: `!data.exists() && newData.exists()` | Modifying or deleting any existing commit/snapshot `assertFails`; writing sequential new commit/snapshot `assertSucceeds` |
| Linear causal commit & seq check | `commits/$commitId`: `seq` & `baseCommitId` vs `root.meta` | Out-of-order `seq`, wrong `baseCommitId`, or non-`'GENESIS'` on bootstrap `assertFails` |
| Timer Stage 1/2 transition & stale Stop blocked | `timer/.validate` state machine + `stopRequestId` + `lastStopLogId` | Two-step valid `idle->running->stopping->idle` `assertSucceeds`; `idle->stopping`, `running->idle` skipping Stage 1, or stale `stopRequestId`/`revision` during Stage 2 all `assertFails` |
| Initial account provisioning | Combined multi-path bootstrap at `users/$uid` (`profile`, `timer rev 0`, `commits/c0`, `snapshots/s0`, `meta seq 1`) | Fresh UID multi-path provisioning `assertSucceeds`; malformed field rejects whole atomic batch cleanly |

---

## 7. Analytics, Per-Metric Forecasts & Application Statistics

### 7.1 Per-Metric Forecasts (`src/domain/analytics/forecast.ts`)
Each tracked metric computes its **own independent forecast** using ONLY its own active logs and phase window (`DSA New`, `DSA Aug Re-solves`, `Dev Lectures`, `SQL 50`, `Aptitude Qs`, `LLD`, `HLD`, `Mocks`, `Submitted Applications`):
- **Metric Observation Window:** Rolling **21 calendar days** ending on `todayIst`, clamped to `[metricPhaseStartDate, todayIst]` (`e.g. SQL starts Week 5 Feb 1; LLD starts Apr wk 3; Aug Re-solves start Aug 1`).
- **Per-Metric Minimum Usable Data:**
  1. `elapsedDaysInMetricPhase >= 14` (never extrapolates a new metric from its first week), **AND**
  2. `activeDaysForThisMetricInWindow >= 7` (days with `>= 1` active `WorkLog` matching **that specific metric's `kind`**).
  - Unmet -> `"Insufficient history for this metric (need >= 14 days in phase and >= 7 active study days)"`.
- **Per-Metric Calendar Velocity:**
  $$\text{velocity}_m = \frac{\text{completedUnitsInWindow}_m}{\text{calendarDaysInWindow}_m}$$
- **Boundary Rule:** Projected date past `2027-08-31` is never shown as a valid roadmap completion milestone; displays `"Past Aug 31, 2027 at current pace (+X/day needed to finish on schedule)"`.

### 7.2 Synchronized Daily Catch-Up & `< 80%` Two-Week Review
- **Integer Catch-Up Pace (`ceil`):** Shared from one selector across `Today`, `DSA`, and `Progress`:
  $$\text{dailyRequired} = \left\lceil \frac{\max(0, \text{periodTarget} - \text{actualActiveLogs})}{\max(1, \text{remainingCalendarDaysInPeriod})} \right\rceil$$
- **Two Consecutive Weeks `< 80%` Review (`[B]`):** Evaluates the last 2 completed calendar weeks against `thresholds.twoWeekReviewPct` (`80%`). If both fall below `80%`, shows an actionable Review banner asking for blocker tags and optional schedule inspection—zero silent target changes.

### 7.3 Application Statistics
- `submittedApplications` (Denominator) = count where `appliedAtDate != null` (i.e. moved past wishlist stages `To research`, `Interested`, `Preparing`).
- `repliesCount` = explicit `replyReceived === true` (or explicit `assessmentAt` / `interviewAt` / `offerAt` event set by user)—never inferred by numeric comparison of stage enums.
- `Reply Rate = repliesCount / submittedApplications`, `Interview Rate = interviewsCount / submittedApplications`, `Offer Rate = offersCount / submittedApplications` (rendered as `"count / denom (pct%)"` or `"—"` when `0`).

---

## 8. Deterministic `Smart Assign` Scheduler

Pure `src/domain/scheduler/smartAssign.ts`:
- Resolves day budgets cleanly (`Normal` -> `220m` weekday / `495m` weekend `[A]`; `Moonstone Fest` -> `50%` `[C]`; `MST-1` & `MST-2` -> `1 DSA/day`, `60m` `[C]` cap, `0` new Dev; `May End-sems` -> **`5 DSA/week, 0 new Dev`** `[A]` spread across configurable May schedule without MST daily rule; `Internship 15h/wk` -> `60m/300m` `[A]`; `Sunday evening ceiling` -> `65%` `[C]`; `Blocked` -> `0m`).
- Respects locked manual assignments (`never` overwrites or unassigns).
- May–Aug weekly schedules generated from DOCX monthly targets carry `allocationOrigin: "generated_from_monthly"` and visible label **`Generated Weekly Allocation (from Monthly Target)`**.
- Always checks Sunday re-solve count against `5`: `< 3` triggers explained opt-in **2-day new-problem pause recommendation** (`[B]`).
- Requires visual preview, supports manual adjustments, and commits atomically via `commitEngine`.

---

## 9. Testing & Verification Matrix

1. **Plan Parity Suite:** Automated DOCX AST/link extractor comparing ALL 101 text/table blocks + exact ordered multiset of `(blockIndex, rowIndex, colIndex, linkIndex, anchorText, normalizedUrl)` for all 600 hyperlinks (`verify-plan-parity`).
2. **Unit & Per-Metric Forecast Suite (`Vitest`):** Intent vs log separation, Undo `active -> reverted`, Restore projection reconciliation, MST `1/day` vs May `5/wk`, Sunday `5`-target + `<3` pause, two-week `<80%` review suggestion, per-metric `21`-day forecast gating, `submittedApplications` & `replyReceived` stats, `Smart Assign` determinism.
3. **Timer Concurrency & Offline Matrix (`Vitest`):** Two-tab `Start`, `stopping` lock, stale Stage 2 rejection, Stage 1 crash recovery, `> 180` min guard, dual-device offline Start & reconnect in both orderings (`A->B` and `B->A`).
4. **Firebase Emulator Rules Suite (`database.rules.test.ts`):** Every rule row in Section 6.3 (`auth != uid`, `$other: false` everywhere, WorkLog delete/tamper, Commit/Snapshot overwrite/delete, causal `seq`/`baseCommitId`, Timer `stopping -> idle` & stale rejection, initial provisioning).
5. **Playwright E2E & Adversarial (`380×844`, `390×844`, `1440×900`, light/dark):** Mobile `More` drawer navigation, 0 console errors, 0 overflow, double-click safety, refresh mid-timer, offline disconnect/reconnect, 5 missed days, exam weeks, JSON backup/restore.
