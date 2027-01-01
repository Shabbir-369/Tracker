# Phase A Architectural Decisions & Resolved Ambiguities

> **Purpose:** Concise record of architectural, domain, security, and UI decisions locked during Phase A review before Phase B implementation begins.

---

## 1. Resolved Decisions Summary

| ID | Topic | Final Decision | Category |
|---|---|---|---|
| **D1** | **Exam Mode Split (`MST` vs `May End-sems`)** | `MST-1 (Mar 1–7)` & `MST-2 (Apr 11–18)` schedule **1 DSA problem/day**. `May End-sems` keeps the source's **5 DSA problems/week, 0 new development**, spread across user-configurable May open/exam dates—never forced into daily MST mode. | `[A]` DOCX + `[C]` Editable May dates |
| **D2** | **Sunday Re-solve & 3-of-5 Rule** | Schedule **5 re-solves every Sunday** (`[A]`). Measure adherence directly against those **5** problems (`X / 5`). Completing **`< 3` of `5`** triggers an explained, opt-in **2-day pause recommendation** on new problems (`[B]`) without silently mutating the plan. Never redefined as "3 Sundays out of 5". | `[A]` Target + `[B]` Pause trigger |
| **D3** | **WorkLog Authority & Projections** | `/logsByMonth/{ym}/{logId}` is the **sole authoritative record** for all learning categories. `dsaProblems` & `daily` task status are derived projections/metadata. Marking `Solved` without an active `WorkLog` never increments progress; skips `= 0`; Undo transitions `WorkLog.status: "active" -> "reverted"` via atomic commit; Restore reconciles all projections from active logs. | Core Architecture |
| **D4** | **Timer Concurrency (`runTransaction`)** | `/timer` uses Firebase `runTransaction()` with monotonically increasing `revision` + `activeTimerId` + `ownerDeviceId/TabId`. Blocks dual timers cleanly, rejects stale writes, ties `Stop` deterministically to `logId = "timer-" + activeTimerId` for single-log idempotency on retry, requires `> 3h` confirmation, and reconciles `localStorage` mirrors against server `revision`. | Reliability / Sync |
| **D5** | **Strict Firebase Rules & Immutable History** | Zero broad write permissions on `/users/$uid` or `meta/`. Field-level `.validate` + `$other: false` everywhere. `commits/` & `snapshots/` require `!data.exists() && newData.exists()`. `logsByMonth` core fields immutable with one-way `active -> reverted`. Client "JSON unlock" never bypasses RTDB rules; Restore appends a new commit preserving forward history. Rules stay **unverified draft** until Emulator tests pass. | Security |
| **D6** | **Heuristic & Recommendation Transparency** | All constants tagged `[A]` Source, `[B]` Previously agreed, or `[C]` Configurable recommendation (`Moonstone 50%`, `Sunday 65% ceiling`, `MST 60m cap`, `On track >=90%` / `Slightly behind 75–89.9%` / `Behind <75%`, `Calm Restart 60%`). All `[C]` defaults are editable in `Settings`. | Domain Clarity |
| **D7** | **Weekly & Monthly Table Independence** | `Week by week (B024/B027)` and `Monthly targets (B058)` remain independent verbatim source tables. Month-boundary overlaps (`Wk 13` `255` vs `End Mar 250`; `Apr Apps 160` vs `164`) stay preserved & noted. `May–Aug` weekly breakdowns created by `Smart Assign` are explicitly labeled `Generated Weekly Allocation (from Monthly Target)`. | Source Integrity |
| **D8** | **Forecasts, Progress Metrics & App Conversion** | Undefined `"Overall Index"` removed—replaced by concrete per-domain completion totals. Forecast uses a **21-calendar-day** window requiring **`>= 14` elapsed roadmap days AND `>= 7` active logged days**, dividing by total calendar days, and capping outside `Aug 31, 2027`. Application `Replies` use explicit `replyReceived` / event timestamps; conversion denominator = `submittedApplications` (excluding `To research`, `Interested`, `Preparing`). | Analytics Honesty |
| **D9** | **Locked Cross-Device Navigation** | Mobile (`380×844`, `390×844`): **5-destination bottom bar** (`Today`, `DSA`, `Applications`, `Progress`, `More` -> `Plan` & `Settings`). Desktop (`1440×900`): left rail with the exact same **6 destinations**. | UX / Navigation |
| **D10** | **Automated Plan Parity Gate** | The `101`-block / `600`-link DOCX audit proves source extraction only. Application completeness requires `verify-plan-parity` (`Plan, 2027.docx` vs `CANONICAL_PLAN` 1-to-1 check) passing in Phase B/F. | QA Gate |

---

## 2. Remaining Ambiguities & Phase B Prerequisites (External / User Inputs)

1. **Exact May End-Sem Exam Dates:** `Plan, 2027.docx` specifies `"May"` (`End-sems`) without exact start/end day numbers. Defaults to customizable May window in `planOverrides.calendarOverrides` until the college exam timetable is published.
2. **New Firebase Project Creation:** No Firebase project has been created for the rebuild yet (by policy, `tracker-83156` will not be reused). Needed in Phase B before wiring cloud auth/RTDB and Emulator deployment.
3. **Old Pre-Rebuild Google API Keys:** Historical GitHub secret-scanning alerts (`public/firebase-config.js` and `dsa-tracker/index.html` in pre-rebuild commits) remain open verification items requiring key rotation/restriction or alert resolution in Google Cloud / GitHub Security.
4. **Canonical Source Arithmetic Discrepancies (Preserved Deliberately):**
   - `495` problem count note (`B017`) vs `450` scheduled unique new problems + `50` Aug re-solves.
   - Weekend routine row sum `8 h 25 min` (`505m`) vs Total row `8 h 15 min` (`495m`).
   - `HLD out of 8` (`B017`) vs `HLD 4 / 5` (`B058`) vs `19` watch links (`B033`).
   - Week 13 / Week 17 month-boundary totals vs monthly targets (`B024` vs `B058`).
   - Recording duration (`5–10m` vs `10m` vs `3m`) and empty table `B056` (`10×2` blanks).
