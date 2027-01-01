# Tracker — Personal 2027 Placement Journey OS

A unified, local-first placement journey tracker rebuilt from scratch around **`Plan, 2027.docx`** (`Jan 1 – Aug 31, 2027`, `Asia/Kolkata`).

## What Works Today
- **One unified app shell** with desktop left rail (6 destinations: Today, DSA, Applications, Progress, Plan, Settings) and mobile 5-destination bottom nav (`Today`, `DSA`, `Apps`, `Progress`, `More` → `Plan` & `Settings`).
- **Complete bundled canonical roadmap (`src/plan/canonicalPlan.json`):** 101 source blocks, 600 ordered hyperlinks, 450 unique new DSA problems (`Jan–Jul`), 50 August timed re-solves, 122 daily recording prompts, 17 weekly rows, and 8 monthly milestones—verified directly against `Plan, 2027.docx`.
- **Today execution hub:** IST date switcher, single status badge, next-milestone card with synchronized integer daily catch-up pace, manual add/edit/reorder/lock/remove/skip/unskip/undo, **Smart Assign** preview & approval modal (deterministic, never silently rearranges), Calm Restart banner, Sunday `3-of-5` pause banner, two-consecutive-weeks `< 80%` per-metric review banner, and `This week` breakdown.
- **Global Two-Stage Timer, Focus View & Quick Log (`Ctrl+K`):** Single active timer bar across every screen, pause/resume/stop/discard, scratchpad notes, `> 180 min` long-session safety guard, Stage 1/1b/2 recovery, offline provisional indicator, and global search (`/`).
- **DSA Roadmap & Logbook:** All 500 entries accessible (`Load next 100` / `Show all 500`), search/phase/status/tag filters, problem notes/mistakes/review dates, hard 7-day re-solve alerts (`LC 493`, `LC 410`, `LC 4`), and authoritative WorkLog history with Undo.
- **Applications & Outreach:** 10-stage pipeline, explicit `replyReceived`/event stats & conversion rates, 5-day follow-up reminders, profile-driven referral/cold-email/follow-up/recruiter templates (uses your profile name and passing year, default `2028`), and canonical portals.
- **Progress & Analytics:** Single central calculation engine (`computeAnalyticsSnapshot`), zero blended overall score, independent weekly bar chart, Jan–Aug consistency heatmap, time distribution, mock/aptitude sparklines, per-metric 21-day forecasts capped inside `Aug 31, 2027`, and monthly milestones.
- **Plan Personalization & Settings:** Sparse per-user overrides (blocked dates, May End-sem window, Moonstone/Sunday/MST/Restart heuristics, weekly/monthly overrides, safe restore-defaults preview), light/dark themes, backup export & validated import, **diff-first commit history inspector with Restore** (preserving forward history), guarded **Advanced JSON Editor** (`UNLOCK HISTORY EDITOR` + automatic backup + immediate re-lock), and non-destructive corrupted-storage recovery screen.

## Planned / Not Yet Verified Against Live Cloud
- **Firebase Auth + Realtime Database runtime adapter & Emulator rules verification:** `database.rules.json` and `docs/FIREBASE_SETUP.md` are prepared as unverified drafts; the app runs on `LocalFallbackAdapter` by default and never touches legacy project `tracker-83156`.

## Scripts
```bash
npm install
npm run dev                  # Start Vite dev server
npm run typecheck            # Strict TypeScript check
npm run verify:plan-parity   # Verify canonicalPlan.json directly against Plan, 2027.docx
npm run test                 # Run Vitest unit & integration suite
npm run build                # Type-check & build production bundle
npm run test:e2e             # Run Playwright E2E suite (Chromium)
```

## Documentation
- [docs/PHASE_A_SPEC.md](docs/PHASE_A_SPEC.md) — Architecture, data authority, timer state machine, and security design.
- [docs/PHASE_A_DECISIONS.md](docs/PHASE_A_DECISIONS.md) — Resolved technical decisions (`[A]`/`[B]`/`[C]` tiers).
- [PLAN_SOURCE_COVERAGE.md](PLAN_SOURCE_COVERAGE.md) — Source document inventory and UI coverage status.
- [docs/FIREBASE_SETUP.md](docs/FIREBASE_SETUP.md) — Guide for connecting a brand-new Firebase project.

## Data & Privacy Notes
- Keep real credentials out of Git (`.env.local` is gitignored).
- Note: Historical pre-rebuild commits on `main` (`pre-rebuild-2027-01-01`) retain legacy API-key secret-scanning alerts from the old `public/firebase-config.js` and `dsa-tracker/index.html`; review/rotate those in Google Cloud Console independently.
