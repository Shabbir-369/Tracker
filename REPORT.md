# Placement Journey Tracker — Live Audit & Fix-Planning Report

**Scope:** Read-only code and live Firebase Auth + RTDB Emulator audit against `plan-seed.json` with synthetic accounts and mocked IST clocks (zero production `tracker-83156` data read; zero app source files modified).
**Test runs executed:** `vite` (`VITE_USE_FIREBASE_EMULATOR=true`) + Firebase Auth Emulator (`127.0.0.1:9099`) + Firebase RTDB Emulator (`127.0.0.1:9000`) + Playwright Chromium (`1440×900` & `380×844`).

---

## 1. Screens & Sheets (Top to Bottom)

### 1.1 Shell & Error Recovery

#### `AppShell` — `src/components/AppShell.tsx:1-522`
- **Desktop Sidebar (`md:flex`, lines 156–291):**
  - Header: `{displayName || 'Placement 2027'}`, `Class of {passingYear}`, theme icon button (`aria-label`: `Switch to dark theme` / `Switch to light theme`) → flips `data-theme`, `localStorage.placement_theme`, and `<meta name="theme-color">`.
  - Primary `<nav aria-label="Main navigation">`: `Today` (`/`), `DSA` (`/dsa`), `Applications` (`/applications`), `Progress` (`/progress`), `Plan` (`/plan`).
  - Footer:
    - `Start timer` (hidden while `db.activeTimer` exists) → starts `type: 'study'`, `label: 'Focus session'`, `estimateMinutes: 25`.
    - `Search` + `<kbd>/</kbd>` → opens `GlobalSearchSheet`.
    - Save badge (`data-testid="save-status"`): `Saving…` | `Waiting (N queued)` | `Save failed` | `Saved` | `Saved locally` | `Synced` | `Offline`.
    - Settings link (`/settings`): shows `Local mode` | Google `displayName || email` | `Sign in` + status dot.
- **Mobile Top Bar (`md:hidden`, lines 296–361):** `{displayName || 'Placement 2027'}`, compact save pill (`data-testid="save-status-mobile"`), `Start` timer button, Search icon, Theme toggle (`aria-label="Toggle theme"`), Settings link (`/settings`).
- **Persistent Timer Bar (when `db.activeTimer` set, lines 364–428):** Status dot, `{problemName || label || 'Study session'}`, `HH:MM:SS` (`/ {estimateMinutes}m` on `sm+`), `Focus` (opens `TimerFocusSheet`), `Pause` / `Resume`, `Stop` (opens `over3hOpen` sheet if `> 10800s`, else `LogSheet`), `X` (`aria-label="Discard timer"`).
- **Firebase Sign-in Banner (`mode === 'firebase' && !authLoading && !user`, lines 431–442):** `Sign in with Google to sync your real Firebase data.` + `Continue with Google`.
- **Loading State (`authLoading`, line 445):** `Checking account…`.
- **Mobile Bottom Nav (`md:hidden`, lines 456–478):** `Today`, `DSA`, `Applications`, `Progress`, `Plan`.
- **Sub-sheet — Over-3h Timer Confirmation (`AppShell.tsx:487-519`):** Title `Timer ran over 3 hours`, subtitle `Elapsed time is {HH:MM:SS}. Confirm before saving.`, body `Did you study for the full duration, or did you leave the timer running?`, buttons `Cap at 3h (180m)` and `Save full {M}m`.

#### `ErrorBoundary` — `src/components/ErrorBoundary.tsx:1-95` & `src/App.tsx:1-99`
- Wraps `<TrackerProvider>`. Catches render exceptions and renders: `<h1>` `Something went wrong`, `{errorMessage}`, buttons `One-click JSON backup` (reads `window.__PLACEMENT_BACKUP_SNAPSHOT__` → `localStorage.placement_local_db_v1` → empty DB and downloads `placement-recovery-{date}.json`), `Reload app` (`window.location.reload()`), `Try to recover` (clears error state).
- **Global shortcuts (`App.tsx:26-42`):** `Ctrl/Cmd+K` opens `LogSheet` (even when focus is inside inputs); `/` opens `GlobalSearchSheet` (ignored inside `INPUT`/`TEXTAREA`/`SELECT`). Unknown routes inside `<Routes>` have no `<Route path="*">` fallback (render blank `<main>`).

### 1.2 Pages

#### `TodayPage` (`/`) — `src/pages/TodayPage.tsx:1-1146`
- **No-plan state (lines 159–176):** `Today`, `Import your plan to begin`, `Open Settings (profile icon) and upload plan-seed.json.`, button `Open Settings` → `/settings`.
- **Populated view (top to bottom):**
  1. **Header (lines 496–550):** `h1` (`{countdownDays} days to start` in `pre_start`, else `formatISTDisplay(selectedDate)`), running status pill (`{running.label}`), date `<input type="date" aria-label="Select date">`, `· {activeEvent.name}`, `· Week {n}`, `45m` / `45m mode` toggle (`buildCompactDay`), `Edit list` / `Done editing` toggle, primary button `+ Log` → opens `LogSheet({ date: selectedDate })`.
  2. **Daily progress & budget (lines 553–588):** `{doneCount} of {visibleTasks.length} completed`, `Remaining: {plannedMinutes}m / Available:` `<input type="number" aria-label="Available minutes today">` `m`, `{progressPct}%`, progress bar.
  3. **Conditional alerts (lines 591–628):**
     - Overbooked (`plannedMinutes > availableMinutes`): `Today has {plannedMinutes}m left, which exceeds your {availableMinutes}m available. Use 45m mode or Split my week.`
     - Gap (`gapDays >= 3 && doneCount === 0`): `Returning after {gapDays} days? Start with a small restart day (1 re-solve + 1 problem).` + `Use light restart`.
     - Plan rule (`rules[0]`): `{rules[0].title}: {rules[0].explanation}` + optional `{rules[0].actionLabel}` → calls `addPlanChange`.
  4. **Daily tasks (`<section aria-label="Daily tasks">`, lines 631–890):**
     - Empty text: `No tasks on today's list. Add one below or pick from this week.`
     - Per row: chevron button (expands `detail` + `problems[]` sub-rows with external link, status, `Mistake note` reveal toggle, `Play` icon, `Log` button), title, `{estimateMinutes}m`, optional `· Personal`, optional `({reason})`.
     - Actions (edit mode): `Move up`, `Move down`, `Remove (X)`. Actions (normal mode): `Undo` (if skipped or done non-DSA), `✓ Done` static text (if done DSA), or `Play` + `Done` (opens `LogSheet` except `setup`/`isCustom` which complete immediately) + `Skip` (reveals inline `<Input placeholder="Reason for skipping...">` + `Confirm`).
  5. **Build today's list (`editListMode`, lines 893–951):** `<Input placeholder="Add your own todo...">`, minutes input, checkbox `Personal (outside plan)` (unchecked sets `area: 'dsa_new'`), `Add todo`; `<Select>` `Pick an item from Week {N}…` + `Add to today`.
  6. **This week (`weeklySummary`, lines 954–1006):** `h2` `This week (Week {N})`, `{start} – {end} · {daysLeftInWeek} day(s) left`, button `Split my week` (opens `SplitWeekSheet`), 8 progress bars (`New problems`, `Re-solves`, `Lectures / Dev`, `Core CS`, `SQL`, `Aptitude`, `Recordings`, `Applications`) with `{done} / {target} {unit}` + `· {dailyPaceNeeded}/day`.
  7. **Backlog accordion (`schedule.backlog.length > 0`, lines 1009–1074):** `Backlog: {N} uncompleted task(s) from earlier days` → shows up to 8 rows (`.slice(0, 8)`) with `Move to today` and `Drop`.
  8. **Motivation footer (lines 1077–1093):** `Streak: {current}d (longest {longest}d)`, `Today: {doneCount} done [· {skippedCount} skipped] · {loggedMinutesToday}m logged`, `Next halt: {nextMilestoneLabel} [({projectedDate})]`.
  9. **Sunday review (Sundays only, lines 1096–1133):** `h2` `Sunday review · Week {N}`, `{done}/{planned} tasks · {solvedInWeek} new DSA`, 3 required textareas (`1. What worked well this week?`, `2. What slowed you down?`, `3. #1 focus for next week`), `Save weekly review` → `upsertLog('reviews', ...)`.

#### `DsaPage` (`/dsa`) — `src/pages/DsaPage.tsx:1-900`
- **Header & tabs (lines 221–266):** `h1` `DSA`, subtitle `Curriculum problems and session history. Statistics live in Progress.`, `+ Log` (`kind: 'dsa'`), tabs `Problems` and `History ({activeSessions.length})`. On `Problems`: `Sync A2Z` / `Syncing…`, `+ Topic`.
- **Problems tab (lines 269–602):** `<Input placeholder="Filter topics or problems...">`, `Expand all`, `Collapse`. Empty state: `No DSA problems yet` + `Sync official A2Z`. Accordion tree: Topic row (`{name}`, `{solved}/{total}`, `+`, Edit, Delete) → Sub-topic row (`{name}`, `({count})`, `+`, Delete — no Edit icon) → Problem row (`{name}`, `{difficulty}`, `{latestStatus}`, external link, `Play`, `Log`, Edit, Delete).
- **History tab (lines 605–773):** Search `<Input placeholder="Search sessions...">`, `<Select>` Topic (`All topics`), `<Select>` Status (`All statuses`), `<Select>` Grouping (`By day` / `By week`), `Trash ({trashedSessions.length})` toggle, `From date` / `To date` date inputs. Trash view shows `Trash is empty.` or rows with `Restore`. Normal view shows `No sessions logged` or grouped session rows (`Edit session`, `Move to trash`).
- **Sub-sheets:**
  - Node Editor (`Edit {kind}`, lines 776–846): `Name` (+ `Difficulty`, `Tags`, `Link`, `Notes` for problems), `Cancel`, `Save`.
  - Edit Session (`Edit session`, subtitle `Previous version is preserved in history/.`, lines 849–897): `Status` (for problems), `Minutes`, `Notes`, `Cancel`, `Save changes`.

#### `ApplicationsPage` (`/applications`) — `src/pages/ApplicationsPage.tsx:1-428`
- **Header (lines 149–159):** `h1` `Applications`, `{apps.length} total · Follow-up alerts after {followUpDays} days.`, `Add application`.
- **Follow-up due card (when `dueFollowUps.length > 0`, lines 161–189):** `Follow-up due ({N})`, `{company} — {role} (since {date})`, `Mark followed up`.
- **Filters (lines 191–208):** `<Input placeholder="Search company, role, notes...">`, stage `<Select>` (`All stages`, `To apply`, `Applied`, `Referral asked`, `OA`, `Interview`, `Offer`, `Rejected`).
- **Table (lines 216–275):** Columns `Company`, `Role`, `Tier` (renders raw enum e.g. `20+_LPA`), `Stage` (inline `<Select>`), `Applied`, `""` (Edit + Delete icon buttons with no `aria-label`). Empty state: `No applications match`.
- **Templates (lines 279–325):** `Cold email (<120 words)` + `Copy`/`Copied`; `Referral message` + `Copy`/`Copied`. Uses `{displayName}` and `{passingYear}`, hardcodes `"pre-final year CSE student"`, `"450+ DSA in C++, MERN stack"`.
- **Sub-sheet — Application Editor (lines 327–425):** `Add application` / `Edit application`: `Company`, `Role`, `Tier`, `Channel`, `Stage`, `Job link`, `Referral contact`, `Notes`, `Cancel`, `Save`.

#### `ProgressPage` (`/progress`) — `src/pages/ProgressPage.tsx:1-385`
- **No-plan state (lines 125–142):** `Progress`, `Import your plan first`, `Open Settings`.
- **Main view (always uses `todayIST()`, no date picker):**
  1. **Header (lines 176–189):** `Progress`, `{running.label} · {streak.current}d streak (longest {streak.longest}d) · {totalHours}h logged`, `14d pace: {pacePerDay}/day [· Next halt {projectedDate}]`.
  2. **Recovery options (`deltaProblems < 0`, lines 192–209):** `Recovery options ({N} problems behind)` — 3 informational cards (`Steady 7-day catch-up`, `Weekend + 3-day sprint`, `Rebalance target to month end`). No action buttons.
  3. **DSA trajectory (`450 target`, lines 212–231):** `{actualSolved} solved · {hintFree.sharePct}% without hint`, caption `Dashed: original plan · Blue: current target · Green: actual unique problems.`, `<SimpleLineChart>` (`Original`, `Current`, `Actual` over `Jan..Aug`).
  4. **Summary rows (lines 234–251):** `SQL 50` (`{sqlDone} / 50`), `Aptitude accuracy` (`{aptAttempted} Qs · {aptAcc}%`), `Development & PRs` (`{devHours}h · {prsMerged} merged PRs`), `Applications reply rate` (`{sent} sent · {replyRate}%`).
  5. **Heatmap & Velocity (lines 254–281):** `12-week study heatmap` (`{N} active days in the last 84 days.`, 12×7 hover cells), `Weekly study minutes (8 weeks)` (`<SimpleBarChart>` with dates `MM-DD` and no Y-axis).
  6. **Curriculum status mix (lines 284–303):** `Curriculum status mix ({total} problems)` with one bar per status in `db.settings.statuses`.
  7. **Week-by-week journey (lines 306–363):** Accordions for Weeks 1–17 (`{actualSolved} / {w.dsaSolvedTotal} DSA`; expanded: topic, `{done}/{planned}` tasks, Dev, Core CS, Aptitude, SQL target).
  8. **Past weekly reviews (`pastReviews.length > 0`, lines 366–382):** `Week {N} · {date}`, `Worked:`, `Slowed down:`, `Next focus:`.

#### `PlanPage` (`/plan`) — `src/pages/PlanPage.tsx:1-521`
- **No-plan state (lines 49–66):** `Plan`, `Import your plan first`, `Open Settings`.
- **Main view:** `h1` `{formatPlanTitle(effectivePlan.title, displayName)}`, `<Input placeholder="Search plan...">`, 4 tabs (`Targets & Dates`, `Document`, `Interview bank`, `Resources & Links`):
  - `Targets & Dates`: `College calendar` (rows + Edit), `Monthly targets` (rows + Edit — `Mocks` shown but missing from edit fields), `Weekly targets` (rows + Edit), `Change history ({N})`.
  - `Document`: `<details>` accordions from `effectivePlan.sections`.
  - `Interview bank`: `STAR stories ({N}/10)` form (`Story title`, `Situation`, `Task`, `Action`, `Result`, `Add story` — no edit/delete), `Resume defence sheet ({N})` form (`Add defence` — no edit/delete), `System design checklist` (`<Select>` saves LLD only).
  - `Resources & Links`: `Lesson` + `Practice` external links from `aptitudeLinks`.
- **Sub-sheet — Target Editor (lines 481–518):** Dynamic target/date inputs + required `Reason for change` (`Why are you changing this?`), `Cancel`, `Save change`.

#### `SettingsPage` (`/settings`) — `src/pages/SettingsPage.tsx:1-775`
- **Sections (top to bottom):**
  1. **Profile:** `Name` (initialized once on mount — stays blank after async Firebase sync unless edited locally), `Passing year` (default `2028`), `Save profile`.
  2. **Account:** `Real Firebase (tracker-83156)` or `Local browser mode`, connection + queue status, `{user.email}`, `Sign out` / `Sign in with Google`.
  3. **Duplicate problem check:** group count + `Merge duplicates` button (when `> 0`).
  4. **Plan & backups:** Loaded plan summary, `Import plan-seed.json`, `Export JSON`, `Export CSV`, `Restore JSON`.
  5. **Status workflow:** editable labels (`onBlur` → `renameStatus`), semantic badge, Delete button (`idx === 0` disabled), add row (`New status label...`, semantic `<Select>`, `Add`).
  6. **Data tools:** `Rebuild statuses`, `Run data audit`, `Curriculum JSON editor` (reveals `UNLOCK` input + `Unlock` → downloads backup & sets `meta/historyUnlockUntil`; once unlocked shows `Curriculum` & `History (commits)` toggle, monospace `<Textarea>`, `Apply & lock`, `Cancel`).
  7. **History (`commitsList.length` commits):** `Append-only · enforced by database rules`, commit rows with `Preview` (opens diff / `Show full state` sheet) and `Restore` (immediate click, no confirmation).
  8. **Thresholds & links:** `Hint-free target (%)`, `Follow-up alert (days)`, `Development playlist`, `DSA sheet URL`, `Save preferences`.

### 1.3 Global Sheets

- **`LogSheet` (`src/components/LogSheet.tsx:1-647`):** Title `Complete session` (from timer) or `Log work`. `Category` `<Select>` (9 kinds: `dsa`, `study`, `development`, `recording`, `core_cs`, `aptitude`, `sql`, `pr`, `mock`; disabled from timer) + `Date`. Conditional fields per kind (`dsa` search + 12-row dropdown, `Status`, `Minutes`, `One-line mistake note`; `recording` `Filler words per minute`, `Minutes`, `One fix for next time`; `pr` `Repository`, `PR Status`, `PR Title`, `PR URL`; `core_cs` `Subject`; `mock` `Mock type`, `Score (%)`; `aptitude` `Attempted`, `Correct`; `Notes` on non-recording/PR/aptitude kinds). `Cancel`, `Save`.
- **`GlobalSearchSheet` (`src/components/GlobalSearchSheet.tsx:1-188`):** `Search` (`/`), autoFocus `<Input placeholder="Search problems, sessions, plan sections...">`, up to 15 `Problems` (opens `LogSheet`), 10 unsorted `History` (`/dsa?tab=history`), 6 `Plan` (`/plan`), or `No matches found.`.
- **`SplitWeekSheet` (`src/components/SplitWeekSheet.tsx:1-173`):** `Split Week {N}` (`wide`), per-day row (`date`, `modeLabel`, `Busy` checkbox, `Hours` number input, assigned todos preview), `Cancel`, `Accept split`.
- **`TimerFocusSheet` (`src/components/TimerFocusSheet.tsx:1-147`):** Problem title, topic/subtopic subtitle, `Open problem link`, `HH:MM:SS`, `Target: {estMin}m ({pct}%)` + bar, `Session notes (saved to timer)` textarea (live `updateTimerNotes`), `Discard`, `Pause`/`Resume`, `Stop & log`.

---

## 2. Numbers, Formulas & Cross-Screen Discrepancies

### 2.1 Formula Inventory & Worked Examples

| Metric | Where Shown | Formula & Data Source | Function (`file:lines`) | Worked Example |
|---|---|---|---|---|
| **Solved semantics** | Everywhere DSA counts run | `solved \| solved_hint` count as solved; `solved` alone is hint-free (`db.settings.statusSemantics`) | `isCountedSolved`, `isHintFreeSolved` (`src/engine/dsa.ts:44-55`) | `Solved` → solved & hint-free; `Solved with Hint` → solved only; `Revisit Later` → failure |
| **Unique new solved** | Today/Progress running status & forecast | Distinct `problemId`s in `!s.deletedAt` `type==='problem'` sessions with any counted solve (`db.sessions`) | `countUniqueNewProblemsSolved` (`src/engine/dsa.ts:405-417`) | Scenario 3 (`2027-01-20`): 47 unique problems logged → `47` |
| **Expected problems by date** | Running status | If `date < start`: `0`; else sum `dsaDaily` (`<= date`) + proportional `dsaWeekly` (`floor(daysDone*len/7)`) + proportional non-resolve `dsaMonthly` (`plan.*`) | `expectedNewProblemsByDate` (`src/engine/analytics.ts:21-52`) | `2027-01-20` in `plan-seed.json`: Jan 1–20 `dsaDaily` lengths sum to `47` |
| **Running status badge** | Today & Progress headers | `delta = actual - expected`; `0`→`On time`; `>0`→`max(1, round(delta/2.2))` days ahead; `<0`→`abs(delta)` problem(s) behind | `computeRunningStatus` (`src/engine/analytics.ts:54-107`) | Scenario 4 (`2027-01-20`, `14` solved): `14 - 47 = -33` → `33 problems behind` |
| **14d pace & forecast** | Today footer, Progress header | `solvedInWindow` = distinct `problemId`s solved in `[date-13, date]`; `pace = round2(size/14)`; `proj = addDays(date, ceil((nextTarget - actual)/pace))` (`db.sessions`, `monthlyTargets`) | `compute14DayForecast` (`src/engine/analytics.ts:116-164`) | Scenario 3 (`2027-01-20`): `38` distinct problem IDs in `Jan 7..20` → `38/14 = 2.71/day`; `ceil((74-47)/2.71) = 10d` → `2027-01-30` |
| **Recovery options** | Progress (`delta < 0`) | 7d: `ceil((behind+14)/7)`/day (extra `ceil(behind/7)`); 3d sprint: `ceil((behind+6)/3)`/day; 14d: `ceil((behind+28)/14)`/day | `computeRecoveryOptions` (`src/engine/analytics.ts:174-199`) | Scenario 4 (`behind=33`): 7d adds `ceil(33/7) = 5` extra/day; 3d clears `33` in 3d |
| **Today completion % & mins** | Today progress bar & footer | `doneCount / visibleTasks.length * 100` (`isTaskCompleted`); `plannedMinutes` = sum non-done/non-skipped estimates; `loggedMinutesToday` = sum `(entry.minutes ?? estimate)` for done visible tasks (`db.daily`, `visibleTasks`) | `TodayPage.tsx:179-196`, `scheduler.ts:200-210` | Scenario 3 (`2027-01-20`): 5/5 done (`25+95+60+10+30`) → `100%`, `Remaining: 0m`, `220m logged` |
| **Task DSA progress** | Today task titles | `newSolvedCount` (sessions where `firstSolvedDate === date`) & `resolveCount` (where `firstSolvedDate < date`); `derivedDone = count >= target` (`db.sessions`) | `countDsaActivityOnDate` (`src/engine/dsa.ts:422-446`), `scheduler.ts:326-392` | `2027-01-01` with `Two Sum` solved: `New problems (1 of 2)` (`derivedDone=false`) |
| **Weekly 8 areas & pace** | Today `This week` | Sum over `week.start..week.end`: DSA new/resolve from `countDsaActivityOnDate`; Dev (`logs.development`), CoreCS (`logs.coreCs`), SQL (`logs.sql`), Apt (`sum attempted`), Rec (`daily.recording.done`), Apps (`logs.applications.appliedDate`); `dailyPace = remaining / daysLeft` | `computeWeeklySummary` (`src/engine/weekly.ts:42-158`) | Scenario 4 (`2027-01-20`, Week 3 ends `24th`, `daysLeft=5`): `16` remaining new probs → `16/5 = 3.2/day` |
| **Gap days** | Today restart banner (`>=3`) | `latestDate < dateKey` across `!s.deletedAt` sessions & `daily` tasks with `status==='done'`; `daysBetweenIST(latestDate, dateKey)` | `detectGapDays` (`src/engine/weekly.ts:338-360`) | Scenario 5 (`today=2027-01-20`, last active `2027-01-14`): `20 - 14 = 6` days → `Returning after 6 days?` |
| **Study streak** | Today footer, Progress header | Unique IST dates of `!s.deletedAt` sessions (`db.sessions`); backward run from `today` (or `today-1`); `longest` across all dates | `computeStudyStreak` (`src/engine/dsa.ts:476-514`) | Scenario 5: active `Jan 1..14`, `0` on `Jan 19–20` → `0d (longest 14d)` |
| **Hint-free share %** | Progress Trajectory header | `round((hasHintFreeSolve / solvedTotal) * 100)` (or `100` if `0` solved) (`db.sessions`) | `computeHintFreeShare` (`src/engine/dsa.ts:451-471`) | Scenario 3 (`47` solved, `39` hint-free): `39/47 = 83%` |
| **DSA trajectory graph** | Progress `SimpleLineChart` | `Original` (`plan.base.monthlyTargets[i].DSA`), `Current` (`effectivePlan`), `Actual` (`summaries` with `firstSolvedDate <= 2027-{i+1}-31`), `maxY=460` | `ProgressPage.tsx:144-153, 222-230`, `Chart.tsx:15-90` | Scenario 6 (`150` solved by Mar 2): Jan=`74`, Feb=`150`, Mar..Aug=`150` (flat) |
| **Heatmap & 8w velocity** | Progress | 84 days & 8×7d rolling buckets summing `round(s.durationSeconds/60)` over `!s.deletedAt` `db.sessions`; `totalHours` sums raw seconds | `ProgressPage.tsx:65-100, 278` | Scenario 3 (`47×1800s + 31×1200s = 121,800s`): shows `33.8h logged` & `20 active days` |
| **Rule 1 (Adherence < 80%)** | Today banner | Last 2 ended weeks: `(doneTasks / scheduledTasks) * 100` (`includeBacklog: false`); if both `<80`, proposes `round(nextTarget * 0.9)` | `evaluatePlanRules` (`src/engine/analytics.ts:226-265`) | Scenario 4 (`28%` and `0%`): proposes `Lower upcoming weekly DSA target to 51` |
| **Rule 2 (<3/5 re-solves)** | Today banner | Scans 0..6 days back for latest Sunday; if `<3` distinct `resolveCount` on Sunday, proposes pause | `evaluatePlanRules` (`src/engine/analytics.ts:268-316`) | Scenario 7 (`2027-01-05`, Sunday `01-03` had 2 re-solves): fires `Only 2 of 5 Sunday re-solves` |
| **Curriculum counts & mix** | DSA Problems tab, Progress Mix | Iterates `db.curriculum` checking `p.latestStatus` (`ProgressPage.tsx:102-115`, `DsaPage.tsx:336-344`) | `DsaPage`, `ProgressPage` | Empty `db.curriculum` (`Scenario 3`): `Curriculum status mix (0 problems)` despite `47` solved in `db.sessions`! |

### 2.2 Cross-Screen Duplicates & Discrepancies

1. **CRITICAL — Solved count differs between `db.sessions` (Today/Trajectory/Weekly) and `p.latestStatus` (DSA/Status Mix):**
   - If a user solves Problem X (`firstSolvedDate` set) and later logs `Attempted` or `Revisit Later` on it, `countUniqueNewProblemsSolved`, `ProgressPage` Trajectory, and `Week-by-week journey` still count it as **solved**, while `DsaPage` topic counts and `ProgressPage` Status Mix mark it **unsolved**.
   - Conversely, if problems are logged as free-text slugs without curriculum entries (or imported problems sit in `db.sessions` only, as in our emulator Scenarios 3–7), `ProgressPage` shows **`47 solved`** in Trajectory alongside **`Curriculum status mix (0 problems)`** directly beneath it.
2. **CRITICAL — `TodayPage` has a date picker, `ProgressPage` does not, and `TodayPage` ignores upper-date caps in 3 metrics:**
   - Viewing an earlier date on `TodayPage` passes `selectedDate` to `expectedNewProblemsByDate(selectedDate)` while `countUniqueNewProblemsSolved` counts **all** sessions regardless of date (including future sessions), corrupting `Today`'s running status badge whenever looking at past dates. `computeStudyStreak.longest` similarly includes future dates.
3. **Rule 1 code vs UI/comment mismatch & zero impact on daily/weekly schedules:**
   - `analytics.ts:212` documents a **15%** reduction, whereas line `253` uses `* 0.9` (**10%** reduction). Worse, changing `weeks[nextIdx].dsaSolvedTotal` does **not** alter `expectedNewProblemsByDate`, `TodayPage` tasks, or `computeWeeklySummary` (which prefers `scheduledNewTarget` whenever `> 0`), so accepting Rule 1 leaves Today's and This Week's DSA targets unchanged.
4. **Forecast mixes re-solves into new-problem pace:**
   - `compute14DayForecast` counts **any** solved `problemId` in the 14-day window (including re-solves of already-solved problems!) as `pacePerDay` to project completion of **new-problem** monthly targets.
5. **Trajectories hardcode `2027-{i+1}-31`:**
   - `ProgressPage.tsx:147` derives `monthEnd` from array index `i` + literal `'2027'` instead of `effectivePlan.monthlyTargets[i]` dates.
6. **Non-DSA logs are invisible to `Progress` hours, heatmap, bar chart, and streak:**
   - `totalHours`, `12-week study heatmap`, `Weekly study minutes`, and `computeStudyStreak` sum only `db.sessions` (`dsa` + `study`), completely ignoring `logs.development`, `logs.aptitude`, `logs.coreCs`, `logs.sql`, `logs.mocks`, `logs.prs`, and `daily.recording`.
7. **Week-by-week vs `This week` adherence & `Today` minutes:**
   - `TodayPage.loggedMinutesToday` credits `t.estimateMinutes` (always `95m` / `25m`) for DSA tasks even if the user logged `15m` or `60m`, and `compactMode` omits completed tasks' minutes.
   - `evaluatePlanRules` Rule 1 & `ProgressPage` expanded week pass `includeBacklog: false`, so removing a task **increases** historical week adherence %, even though removing tasks must not shrink plan targets.
8. **Application Reply Rate differs (`0%` vs `100%`) when `sent === 0`:**
   - `ProgressPage.tsx:166` yields `0%`; `evaluatePlanRules` (`analytics.ts:324`) yields `100` (avoiding Rule 3 false positive). `computeWeeklySummary` counts applications by `appliedDate` without excluding `stage === 'to_apply'`.
9. **Duplicate finder counts soft-deleted sessions:**
   - `findDuplicateProblems` (`dsa.ts:243-250`) includes `deletedAt` sessions in `affectedSessionCount`, unlike every other metric.

---

## 3. Emulator + Fake-Date Scenarios

*(All 7 scenarios ran in Firebase Auth + RTDB Emulators under fake IST clocks with `plan-seed.json` loaded.)*

| Scenario (Fake Date) | Today Displays (Exact Key Output) | Progress Displays (Exact Key Output) | Obvious What To Do Now? | Distance From Target | Daily Catch-up Shown? |
|---|---|---|---|---|---|
| **1. Before 1 Jan** (`2026-12-27`, pre-start) | `5 days to start` · badge `5d to start` · `0 of 4 completed` (`Remaining: 27m`) · 4 setup tasks (`Verify Google sign-in...`, `Import plan-seed.json in Settings`, `Check Amazon SDE intern...`, `Record baseline 1-minute speaking clip`) · `This week (Week 1) 2027-01-01 – 2027-01-10 · 10 day(s) left` · `Streak: 0d · Next halt: Jan (Resume and LinkedIn ready)` | `5d to start · 0d streak · 0.0h logged` · `14d pace: 0/day` · `0 solved · 100% without hint` · `0 active days` · Weeks 1–17 `0 / ... DSA` | **Mostly yes**, except task #2 still tells user to `Import plan-seed.json in Settings` after it is already imported, and `This week (Week 1)` shows Jan targets prematurely. | `0` problems (`expected = 0`, 5d before start). | Week 1 preview shows `2.3/day` new, `1.8/day` re-solve. |
| **2. First day, no history** (`2027-01-01`) | `Fri, 1 Jan, 2027` · red badge **`2 problems behind`** · `0 of 5 completed` (`Remaining: 220m`) · `Re-solve (0 of 1)`, `New problems (0 of 2)`, `Development`, `Speaking recording`, `Applications & referrals` · `This week (Week 1)`: `2.3/day` new, `1.8/day` re-solve | **`2 problems behind`** · `0d streak` · **`Recovery options (2 problems behind)`** (`Add 1 extra problem(s)/day for 7 days`, `Weekend + 3-day sprint`, `Rebalance target to month end`) · `0 solved · 100% without hint` | **Confusing on Day 1:** At noon on Jan 1 (start day!), it immediately shames user with red `2 problems behind` and `Recovery options` + `Re-solve (0 of 1)` when there are **0** prior problems to re-solve! | `-2` problems (`0` solved vs `2` due today). | `Recovery`: `+1/day` extra; Week 1: `2.3/day` new, `1.8/day` re-solve. |
| **3. 20 Jan, on track** (`2027-01-20`, 47 solved) | `Wed, 20 Jan, 2027` · green badge **`On time`** · `5 of 5 completed` (`Remaining: 0m / Available: 220m 100%`) · all 5 tasks struck through (`✓ Done` / `Undo`) · `This week (Week 3)`: `New problems 6 / 16 probs · 2/day` · `Streak: 20d · Today: 5 done · 220m logged · Next halt: Jan (2027-01-30)` | `On time · 20d streak · 33.8h logged` · `14d pace: 2.71/day · Next halt 2027-01-30` · `47 solved · 83% without hint` · `20 active days` · `Dev 20.0h` · Weeks 1–3 `23/23`, `41/41`, `47/57` | **Yes** — clearly shows today complete (`100%`, `0m` remaining), `On time`, and Week 3 remaining daily pace (`2/day` new, `1.6/day` re-solve, `8/day` aptitude). | `0` (`47 / 47` expected). | On pace (`2.71/day` vs `2/day` needed for Week 3). |
| **4. 20 Jan, 2 wks behind** (`2027-01-20`, 14 solved) | `Wed, 20 Jan, 2027` · red badge **`33 problems behind`** · `0 of 5 completed` (`220m`) · Banner 1: `Returning after 14 days? Use light restart` · Banner 2: `Two weeks under 80% completion (28%, 0%). Lower upcoming weekly DSA target to 51` · `Backlog: 75 uncompleted task(s)` · `Streak: 0d (longest 6d)` · `Next halt: Jan` (no date) | **`33 problems behind`** · `14d pace: 0/day` · **`Recovery options (33 problems behind)`**: `Add 5 extra problem(s)/day for 7 days` / `Clear 33 problems across 3 focused days` / `Spread the gap over 14 days` · `14 solved · 86% without hint` | **Overwhelming / noisy:** Two competing banners (`Use light restart` vs `Lower upcoming target`) + `75` backlog items + `33 behind` (`5/day` week pace + `5 extra/day` catch-up) without telling total daily problems (`~7/day`). | `-33` problems (`14` vs `47`). | Week 3: `3.2/day` new + `2.2/day` re-solve; Recovery adds `+5/day` for 7d. |
| **5. Back after 5 missed days** (`2027-01-20`, last active `Jan 14`) | `Wed, 20 Jan, 2027` · red badge **`14 problems behind`** · `Returning after 6 days? Use light restart` · `Pause new DSA problems for 2 days (0 of 5 Sunday re-solves on 2027-01-17)` · `Backlog: 29 uncompleted task(s)` · `Streak: 0d (longest 14d)` · `Next halt: Jan (2027-02-13)` | **`14 problems behind`** · `14d pace: 1.43/day · Next halt 2027-02-13` · `Recovery options (14 problems behind)`: `Add 2 extra problem(s)/day for 7 days` · `33 solved · 82% without hint` · `14 active days` | **Conflicting:** Banner 1 says **do 1 new problem + 1 re-solve (`Use light restart`)** while Banner 2 right below says **`Pause new DSA problems for 2 days`**! | `-14` problems (`33` vs `47`). | Recovery: `+2/day` extra for 7d; Week 3: `3.2/day` new. |
| **6. Exam week MST-1** (`2027-03-03`) | `Wed, 3 Mar, 2027` · `2 problems behind` · `· MST-1 · Week 9` · `0 of 3 completed` (`Remaining: 80m`): `Re-solve (0 of 1)`, `Exam DSA (0 of 1) 45m`, `Speaking recording 10m` · Gap prompt (`3 days`, `Use light restart`) · `This week (Week 9)`: `Lectures / Dev 0 / 5 sessions · 1/day`, `Core CS 0 / 3 topics · 0.6/day`, `New problems 0 / 7 probs · 1.4/day` | `2 problems behind · 0d streak (longest 59d) · 106.3h logged` · `14d pace: 2.21/day · Next halt 2027-04-18` · `150 solved · 80% without hint` · `59 active days` | **Contradictory:** Today properly scales down to `Exam` mode (`80m`, 3 tasks), yet `This week` still demands **`5` Dev sessions** (`plan.weeks[8].development` is `"None"`!) and `3` Core CS topics, plus `Gap` prompt ignores exam prep. | `-2` problems (`150` solved vs `152` expected Mar 3). | Recovery: `+1/day` extra for 7d; Week 9: `1.4/day` new, `2.2/day` re-solve. |
| **7. All of today's tasks done** (`2027-01-05`) | `Tue, 5 Jan, 2027` · green badge **`On time`** · **`5 of 5 completed`** (`Remaining: 0m / Available: 220m 100%`) · all 5 struck through · `Pause new DSA problems for 2 days (Only 2 of 5 Sunday re-solves on 2027-01-03)` · `This week (Week 1)`: `Lectures / Dev 5 / 5` (green), `New problems 12 / 23 · 1.8/day` · `Streak: 5d · Today: 5 done · 220m logged` | `On time · 5d streak · 7.3h logged` · `14d pace: 0.86/day · Next halt 2027-03-19` · `12 solved · 92% without hint` · `5 active days` | **Mostly clear**, though `Pause new DSA problems` warning stays visible even at `100%` done, and clicking `Pause new problems (2 days)` only appends text to `weeks.1.dsaTopic` instead of actually pausing new problems. | `0` (`12 / 12` expected). | On time; Week 1 remaining needs `1.8/day` new, `2/day` re-solve. |

---

## 4. Click Test Matrix

| Screen / Sheet | Control | Expected Result | Actual Result | Status |
|---|---|---|---|---|
| `AppShell` | Desktop Theme toggle | Flips `data-theme` light ↔ dark | Switched to `dark` and back | **PASS** |
| `AppShell` | Mobile Header `Name` / Status badge | Shows user Name + live sync state | `Shabbir` + `Saved` / `Synced` / `Waiting (N)` shown | **PASS** |
| `AppShell` | `Start timer` → `Focus` → `Pause` → `Discard` | Starts persistent timer, opens Focus dialog, pauses to `Resume`, discards | Timer started, dialog Pause→Resume worked, Discard cleared bar | **PASS** |
| `AppShell` | Over-3h timer `Stop` | Prompts `Cap at 3h (180m)` / `Save full` before `LogSheet` | Covered in `e2e/app.spec.ts` (`Cap at 3h (180m)` → `LogSheet` 180m); **not re-run in emulator script** | **PASS (local E2E)** |
| `GlobalSearchSheet` | `/` or Search button + query | Finds problems, sessions, plan sections; clicking problem opens `LogSheet` | Found `Two Sum`; closed cleanly | **PASS** |
| `LogSheet` | `+ Log` → type `Two Sum` → `Save` | Logs DSA problem, increments `New problems (1 of 2)` | Incremented to `1 of 2`, toast `Logged` | **PASS** |
| `LogSheet` | `Save` after validation error (e.g. empty PR) | Fixes error and submits on second `Save` | **Button stayed dead** (`savingRef.current=true` never reset on early `return`) | **FAIL** |
| `LogSheet` | `kind === 'sql'` solved-without-help toggle | User can pick `Solved` vs `Solved with Hint` | **No Status `<Select>` rendered** for SQL; uses leftover `status` default | **FAIL** |
| `TodayPage` | `Skip` → reason → `Confirm` → `Undo` | Marks task skipped with reason, then `Undo` restores pending | Toast `Task skipped`, then `Restored to pending` | **PASS** |
| `TodayPage` | `Done` on non-personal custom DSA todo | Completing logged DSA problem marks manual todo Done | **Remained Pending** (`isTaskCompleted` checks `derivedDone`, missing on custom/split/rescheduled tasks) | **FAIL** |
| `TodayPage` | Pick `SQL` from week + `Done` | Opens `LogSheet` (`kind: 'sql'`) | Maps `sql` to `area: 'setup'` → marks Done without logging SQL | **FAIL** (code verified) |
| `SplitWeekSheet` | `Split my week` → check `Busy` → `Accept split` | Saves split todos and sets busy day `0m` | Toast `Week split saved to timetable` shown | **PASS** |
| `TodayPage` | `45m` compact mode toggle | Reduces day tasks to `<= 45m` and toggles `45m mode` | Toggled cleanly | **PASS** |
| `DsaPage` | `Collapse` while search filter active | Collapses tree or indicates forced match | Topics stayed forced open (`isOpen = !!q \|\| ...`) | **FAIL** |
| `DsaPage` | `History` → `Trash` → `Restore` | Soft-deletes session then restores it | Session moved to Trash and restored | **PASS** |
| `ApplicationsPage` | `Add application` → `Save` | Adds row to table with toast | Row `Razorpay` added (`Tier` rendered raw `20+_LPA`; on 380px action buttons clipped off right edge) | **PASS** (functional) / **FAIL** (380px layout) |
| `PlanPage` | `Search plan...` while on `Targets & Dates` tab | Filters targets or hides irrelevant box | Search ignored on `Targets & Dates` & `Interview bank` tabs | **FAIL** |
| `SettingsPage` | `Profile Name` input after Firebase sync | Pre-fills `"Shabbir"` from RTDB | Input `value` stayed `""` (empty) because `useState` didn't sync after async `onValue` | **FAIL** |
| `SettingsPage` | `UNLOCK` with skewed client clock (`2027-01-01` vs emulator `2026`) | Unlocks JSON editor | Rejected by RTDB rule `newData <= now + 600000` (`PERMISSION_DENIED`) | **FAIL** (under future clock) |
| `SettingsPage` | `UNLOCK` → `History (commits)` → `Apply & lock` (real wall-clock) | Edits commit message under RTDB emulator rules & re-locks | Edited `c_...` (`~513 KB`), toast `Commit history JSON updated and locked` shown | **PASS** |
| `SettingsPage` | `History Preview` & `Restore` | Opens leaf-diff modal; Restore creates new commit | Preview showed Before/After diff cleanly; Restore added commit | **PASS** |
| `ErrorBoundary` | Recovery screen + One-click JSON backup | Catches throw & downloads backup | Not triggered live in UI (`handleOneClickBackup` & render verified by code read only) | **Not tested** |

---

## 5. Requirements Compliance Matrix

| Requirement | Rating | Proof (`file:lines` + Observed Evidence) |
|---|---|---|
| **One unified app** | **Partial** | Single React app handles Today, DSA, Applications, Progress, Plan, Settings ([App.tsx](file:///home/shabbir/Documents/Tracker/src/App.tsx:58-68)); [public/dsa/](file:///home/shabbir/Documents/Tracker/public/dsa) intentionally retained until user approval. Unknown URLs show blank `<main>`. |
| **Done / Skip** | **Partial** | Standard scheduled tasks (`dsa_new` via logs, non-DSA via `LogSheet`, `setup`/`isCustom` direct) + `Skip` + `Undo` work ([TodayPage.tsx:224-296](file:///home/shabbir/Documents/Tracker/src/pages/TodayPage.tsx:224-296)). **Broken** for custom `dsa_new`, split-week DSA todos, restart-day todos, and rescheduled DSA tasks (`scheduler.ts:206-208`). |
| **Split week & manual todo** | **Partial** | `SplitWeekSheet` previews/adjusts `Busy` + `Hours` and commits (`SplitWeekSheet.tsx:91-169`); `Edit list` reorders, removes, adds personal/week todos without altering targets (`weekly.test.ts`). **Fails** completion for non-personal/split DSA todos and week-picked `sql` tasks. |
| **One quick log** | **Partial** | `LogSheet` (`Ctrl+K` / `+ Log`) covers all 9 categories (`LogSheet.tsx:10-438`) and routes through `saveLog()`. **Broken**: validation errors permanently lock `Save`; `sql` lacks a `Status` picker; `pr`/`aptitude`/`mock` fields don't reset across opens. |
| **Timer** | **Done** | Header `Start timer`, per-task & per-problem `Play`, persistent bar, `Pause`/`Resume`, `TimerFocusSheet` with live notes/estimate/link, refresh & RTDB sync, `>3h` confirmation modal (`AppShell.tsx:131-519`, `e2e/app.spec.ts`). Minor bug: sub-problem `Play` in Today expanded rows omits `taskId`/`date`. |
| **Restorable history** | **Done** | Every mutation goes through `commitMutation` (`commits.ts:150-188`) with leaf diffs + baseline/10th snapshots, Preview diff + full-state view, non-destructive `Restore` appending new commits, external-edit detection, and `history/` session revisions (`repository.tsx:380-445`). |
| **JSON editor unlock** | **Partial** | Typing `UNLOCK` downloads backup and writes `meta/historyUnlockUntil` (`SettingsPage.tsx:160-174`); RTDB emulator verified locked edits are denied and unlocked edits succeed then relock. **Issues:** `commits` JSON includes full snapshots (`>500 KB` on day 1, lagging `<textarea>`); fails if device clock is `>10m` fast; navigating away leaks active unlock window. |
| **My name & 2028** | **Partial** | `"Movie"` removed cleanly (`formatPlanTitle` in `backup.ts:101-107`), `passingYear` defaults to `2028` and drives header/Plan/templates/exports (`SettingsPage`, `ApplicationsPage`). **Bug:** Settings `Name` input initializes once on mount so it shows blank (`""`) after async Firebase load (`screen-settings-1440.png`). |
| **Motivation** | **Partial** | Streak, Today summary, gap restart banner, Sunday review, and recovery cards all render (`TodayPage`, `ProgressPage`). **Weaknesses:** Day 1 shames user (`2 problems behind`); `"Next halt"` wording is awkward; `5 missed days` pairs contradictory `Use light restart` with `Pause new DSA problems`; Sunday review inputs don't load saved text. |
| **Plan against actual** | **Partial** | `ProgressPage` plots Original vs Current vs Actual & Week-by-week targets (`ProgressPage.tsx:144-363`). **Bugs:** Trajectory hardcodes `2027-{i+1}-31`; Today `RunningStatus` doesn't cap `actualSolved` by `selectedDate`; Rule 1 (`Lower upcoming target`) modifies `dsaSolvedTotal` (`10%`, not `15%`) without updating Today or This Week schedules; Exam week `This week` ignores zero-dev targets. |

---

## 6. Problems Ranked by Impact (P0 → P3) & Tap Count Audit

### Tap / Click Count to Log ONE DSA Problem (from `/`)
- **Path A — Today `Done` on `New problems`:** `Done` (1) → type/pick problem (0 desktop `autoFocus` free-text; +1 click if curriculum dropdown, +1 tap on mobile if focusing input) → `Save` (2) = **2–3 taps/clicks** (`2` if task pre-fills `problemName`).
- **Path B — `+ Log` / `Ctrl+K`:** `+ Log` (1 click, or `0` via `Ctrl+K`) → type query (`0` desktop) → optional dropdown pick (`+1`) → `Save` (1) = **2–3 clicks** (**1–2 clicks** with `Ctrl+K`).
- **Path C — DSA Page (`/dsa`):** Nav `DSA` (1) → Expand Topic (2) → Expand Sub-topic (3) → `Log` (4) → `Save` (5) = **5 clicks** (or **3 clicks** using `+ Log` on `/dsa`).

### Ranked Problems

1. **[P0] Non-plan / custom / split-week / restarted / rescheduled DSA tasks cannot complete (`src/engine/scheduler.ts:206-208`):** `isTaskCompleted` exits early on `derivedDone` even for `customTodos`, `buildWeekSplitProposal`, `apply_restart_day`, and `_resched` tasks which never get `derivedDone` updated, leaving them permanently pending after clicking `Done` + logging. *(Confirmed live FAIL.)*
2. **[P0] `LogSheet` locks `Save` permanently after any validation error (`src/components/LogSheet.tsx:138-264`):** `savingRef.current = true` runs before early validation `return`s without resetting to `false`, freezing the form until closed. *(Confirmed live FAIL.)*
3. **[P0] Today `RunningStatus` ignores `selectedDate` cutoff (`src/engine/analytics.ts:54-62`):** Viewing any past date compares `expected(selectedDate)` against **all-time** `countUniqueNewProblemsSolved`, misreporting status on historical navigation.
4. **[P1] `ProgressPage` trajectory hardcodes `2027-{i+1}-31` (`src/pages/ProgressPage.tsx:147`) and `SimpleLineChart` hardcodes `maxY=460` (`src/ui/Chart.tsx:15`):** Wrong year/month indexing breaks non-Jan-2027 plans; targets `>460` clip outside SVG bounds.
5. **[P1] Solved count split (`db.sessions` vs `p.latestStatus`) + `Status Mix (0 problems)` (`DsaPage.tsx`, `ProgressPage.tsx:102-115`):** Free-text / unindexed sessions increment Trajectory & Today while leaving `Curriculum status mix` at `0`; re-attempting a solved problem with `Attempted` counts it as solved in Progress/Today but unsolved in DSA/Status Mix.
6. **[P1] Accepting `Rule 1` or `Pause new problems (2 days)` doesn't update schedules (`src/engine/analytics.ts:253, 300-309`):** Rule 1 cuts `dsaSolvedTotal` by `10%` (doc says `15%`), which neither `Today` nor `This week` reads when `dsaDaily`/`dsaWeekly` exist; Rule 2 only appends text to `dsaTopic` instead of pausing new problems.
7. **[P1] `SettingsPage` Profile & Preferences inputs stay stale/blank after Firebase sync (`src/pages/SettingsPage.tsx:69-78`):** `useState` runs before `onValue` loads, leaving Profile `Name` blank (`""`) when `Shabbir` is saved in RTDB (`screen-settings-1440.png`), and `Number(x) || default` prevents setting `0`.
8. **[P1] Applications table breaks on `380px` mobile (`src/pages/ApplicationsPage.tsx:216-275`):** `Stage` `<Select>` collapses to an arrow and the Edit/Delete column overflows off-screen (`screen-applications-380.png`); `Tier` displays raw `20+_LPA`.
9. **[P1] `DsaPage` problem row crushes titles to 2 characters on `380px` (`src/pages/DsaPage.tsx:472-590`):** Action buttons take ~180px on the same flex row, crushing `"Two Sum"` into `"T."` (`screen-dsa-problems-380.png`).
10. **[P1] `History (commits)` JSON editor dumps full snapshots (`>500 KB` on Day 1) & leaks unlock state / fails on fast clock (`SettingsPage.tsx:160-174`, `database.rules.json:24`):** Large snapshot payloads freeze `<textarea>`; `meta/historyUnlockUntil` stays `true` if user navigates away before `Cancel`/`Apply & lock`; fails on clocks `>10m` fast.
11. **[P1] `Exam week` (`MST-1`) keeps full `5` Dev / `3` Core CS weekly targets in `This week` (`src/engine/weekly.ts:104-110`)** even when `plan.weeks[i].development === "None"`.
12. **[P2] Day 1 (`no history`) shames user (`2 problems behind` + `Recovery options`) & `Back after gap` shows contradictory banners (`Use light restart` vs `Pause new DSA problems`).**
13. **[P2] `LogSheet` missing `sql` status selector, `TodayPage` picking `sql` maps to `setup`, `LogSheet` retains stale `pr`/`aptitude`/`mock` fields across opens, and expanded Today sub-problems omit `taskId`/`date`.**
14. **[P2] `TodayPage` `Available` minutes & `SplitWeekSheet` `Hours` snap empty inputs to `0` per keystroke and fire immediate commits; `Sunday review` discards/never loads prior saved review for that Sunday.**
15. **[P2] Destructive 1-click actions without confirmation/undo:** `DsaPage` topic/subtopic/problem `Trash2`, `ApplicationsPage` `Trash2`, `TimerFocusSheet` `Discard`, and `SettingsPage` commit `Restore`.
16. **[P2] `Progress` study hours / heatmap / velocity / streak ignore all non-session logs (`Development`, `Aptitude`, `Core CS`, `SQL`, `PRs`, `Recordings`, `Mocks`)**, and `SimpleBarChart` has no Y-axis scale.
17. **[P2] Confusing wording & UI inconsistencies:** `"Next halt:"` instead of `"Next milestone:"`, cryptic `"45m"` button, `"Edit topic"` title when adding a new topic, sub-topics missing Edit icon while `openNodeEditor('subtopic')` exists, `GlobalSearch` retains old query & opens History/Plan without filtering/scrolling, `Plan` search ignored on Targets/Interview tabs, `DsaPage` `Collapse` ignored while searching.
18. **[P3] Weak spots in existing tests (`e2e/app.spec.ts` & `src/**/*.test.ts`):**
    - `e2e/app.spec.ts` stubs `firebase-config.js` to `{}` (always tests `local` mode only, missing Firebase async hydration/sync races like the stale `SettingsPage` `Name` input).
    - `e2e/app.spec.ts` only checks `overflow` on `Today`, missing the `380px` `Applications` clipping and `DSA` crushed title (`T.`).
    - Existing tests never test submitting `LogSheet` after a validation error, completing custom/split-week DSA todos, `DsaPage` `Collapse` during search, `ErrorBoundary` rendering, or `database.rules.json` rules via live UI `UNLOCK` (only synthetic REST in `scripts/test-rules-emulator.mjs`).

---

## 7. Screenshots (`report/screens/`)

All **54** screenshots captured live at `1440×900` (`*-1440.png`) and `380×844` (`*-380.png`) in `report/screens/`:
- **Scenarios (Today & Progress, 28 files):** `scenario-01-before-jan1-{today,progress}-{380,1440}.png` through `scenario-07-all-today-done-{today,progress}-{380,1440}.png`
- **All other screens (16 files):** `screen-dsa-problems-{380,1440}.png`, `screen-dsa-history-{380,1440}.png`, `screen-applications-{380,1440}.png`, `screen-plan-targets-{380,1440}.png`, `screen-plan-document-{380,1440}.png`, `screen-plan-interview-{380,1440}.png`, `screen-plan-resources-{380,1440}.png`, `screen-settings-{380,1440}.png`
- **Sheets (10 files):** `sheet-log-{380,1440}.png`, `sheet-global-search-{380,1440}.png`, `sheet-split-week-{380,1440}.png`, `sheet-timer-focus-{380,1440}.png`, `sheet-commit-preview-{380,1440}.png`

---

## 8. Phase A–E Verification Ledger (Fixed / Failed / Not Tested)

### Fixed & Verified

| Phase / Item | Fix Summary | Verification Evidence |
|---|---|---|
| **A1** History size & lazy load | Commits load 30 at a time on History open, stripped from `localStorage`; compact diffs omit static `plan/base` & unchanged A2Z catalog; weekly snapshots | Vitest `phaseA1.test.ts` + `staticRestore.test.ts` (`openDownloadBytes=283842`) |
| **A2** Backup export & restore parity | Exports include commits/history; `buildFullBackupRestorePatches` preserves `plan/changes`; `Last backup: N days ago` + Sunday reminder | Vitest `phaseA2.test.ts` + `phaseA4.test.ts` |
| **A3** No accidental loss | Undo toasts on Topic/Problem/Application deletes; confirmation modals before timer discard and commit restore | Playwright `e2e/phaseA.spec.ts` |
| **A4** JSON editor safety | Snapshot bodies omitted from textarea; re-locks on leaving Settings and uses RTDB `serverTimestamp()` (`meta/historyUnlockAt`) | Playwright `e2e/phaseA.spec.ts` + RTDB rules emulator `scripts/test-rules-emulator.mjs` |
| **B1** Custom/split/restart/resched DSA completion | Derived completion from logs in `scheduler.ts` (`phaseB1.test.ts`) | Vitest `phaseB1.test.ts` |
| **B2** Validation error doesn't lock Save | Reset `savingRef.current` in `try/finally` (`LogSheet.tsx`) | Playwright `e2e/phaseB.spec.ts` (`B2`) |
| **B3** SQL status & LogSheet resets; week-picked SQL | Added Status picker for `sql`; reset all fields on open; fixed `AREA_TO_LOG_KIND`; guarded stripped `daily[date].tasks` (`saveLog.ts`) | Playwright `e2e/phaseB.spec.ts` (`B3`) + `e2e-emulator/emulator.spec.ts` |
| **B4** Expanded sub-problem Play | Preserves `taskId` & `selectedDate` (`TodayPage.tsx`) | Playwright `e2e/phaseB.spec.ts` (`B4`) |
| **B5** Settings async sync & available minutes debounce | Synced form inputs on async load, accepted `0`, saved Today available minutes on blur/Enter (`SettingsPage.tsx`, `TodayPage.tsx`) | Playwright `e2e/phaseB.spec.ts` (`B5`) |
| **B6** Sunday review reload persistence | Hydrated saved review for selected Sunday | Playwright `e2e/phaseB.spec.ts` (`B6`) |
| **B7** 380px mobile layout (DSA & Applications) | Action overflow menu on DSA rows; stacked card layout for Applications | Playwright `e2e/phaseB.spec.ts` (`B7`) |
| **C1–C8** Unified metrics, pace, rules & graphs | Unified `computeProblemStatusOverview`; compared against end of yesterday; pace new problems only; zero dev target in exam week; 3-of-5 Sunday rule + active plan pause/lower-target rules with undo; all log kinds in hours/streak/heatmap; calendar milestone dates & scaled charts | Vitest `phaseC1.test.ts`–`phaseC8.test.ts` |
| **D** Today clarity & motivation | Reordered Today (`Date+Status` -> `Milestone bar` -> `Today's tasks` -> `1 suggestion` -> `Top 3 This week + Show all` -> `Streak + Backlog + Next milestone`); synced catch-up `dailyNeed` with `New problems (0 of N)`; amber `< 1 week` behind; `Adjust today` menu; `"Welcome back. Start with these two."`; calm all-done card; dropped `setup_seed` for imported plan | Vitest `phaseD1.test.ts` + Playwright `e2e/phaseD.spec.ts` (incl. Rule Suggestion + Undo click test) + `report/phaseD-screens/*.png` |
| **E** Live Firebase Auth + RTDB Emulator & stripped fields | Added `normalizeUserDatabase` & `canonicalizeForDigest` empty-array fix; fixed React Hook #310 crash in `TodayPage.tsx` before `plan` import; fixed `restoreToCommit` for strict `database.rules.json` (`plan/base` + append-only `plan/changes`); added `flushingQueueRef` mutex, `dbRef` serialization, optimistic `activeTimer`, and debounced external-edit detection | Vitest `phaseE1.test.ts` + Playwright `e2e-emulator/emulator.spec.ts` (`E1` stripped fields & full workflow + restore, `E2` two-window live sync without duplicate commits, `E3` offline/refresh recovery) + `report/phaseE-screens/*.png` |

### Failed
- None after final Phase E fixes (`npm test`, `npm run build`, `npm run test:e2e`, and `playwright.emulator.config.ts` all pass).

### Not Tested
- **Live Firebase project `tracker-83156` RTDB rules inspection/deployment:** Local `firebase-tools` CLI has no signed-in Firebase account (`firebase login:list` shows `No authorized accounts`), so publishing/verifying the latest `database.rules.json` on `tracker-83156` must be done via Firebase Console or `npx firebase-tools login`.
- **Live browser session against production Firebase (`tracker-83156` with real Google OAuth):** Verified against local Firebase Auth + RTDB Emulators enforcing `database.rules.json`, not against the user's live production account data.
- **Deletion of `public/dsa/`:** Preserved untouched until explicit user approval.
