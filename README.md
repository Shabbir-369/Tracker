# Tracker (v2)

Personal tracker for the January to August 2027 placement plan (`Plan, 2027.docx`).

Status: built on branch `v2` through Step 3 (plan build, data layer, draft rules, calculations, shell, and Today screen). `main` still serves v1 untouched. Step 4 (DSA) has not started.

## Plan and calculation notes

- **Source of truth:** `Plan, 2027.docx` (parsed deterministically by `scripts/build-plan.ts` into `src/plan/`).
- **A2Z catalogue:** `src/plan/a2z-catalogue.json` contains **474** entries from the upstream JSON. The plan text saying `495` is kept unchanged and no entries are added.
- **Accepted schedule adjustment (April 30 boundary):** Week 17's `marapr-09` row (`Apr 26`, 25 problems) in `Plan, 2027.docx` spans `2027-04-26` to `2027-05-02`. In `src/domain/calculations.ts`, `marapr-09` is spread over `2027-04-26` to `2027-04-30` (5 days) so `2027-05-01` begins May cleanly without dropping problems. This keeps all 450 unique new problems scheduled once across Jan 1–Jul 31, matching the monthly target totals (`74`, `150`, `325`, `345`, `400`, `450`). Accepted by user on 2027-01-02.
- **Available time:** Weekday `220` min, weekend `505` min (sum of the routine rows; document text unchanged); June–August `60` / `300` min.

## Firebase rules (draft only — not published)

`database.rules.json` keeps the `v1-final` rules under `users/$uid/...` unchanged and adds `v2/users/$uid/...` (owner-only read/write, field validations, and append-only `events/$eventId` unless `meta/historyUnlockAt` is within 10 minutes of server time).

- Do **not** publish `database.rules.json` until it has been compared against the rules currently live in Firebase `tracker-83156`.
- All testing so far has run strictly against the local Firebase Auth and Realtime Database emulators. No writes have been made to live `tracker-83156`.

## Commands

```bash
npm run build:plan   # Regenerate src/plan/generated-plan.json and verify counts
npm run typecheck    # TypeScript strict check
npm run test         # Vitest unit and component tests
npm run build        # Plan build + typecheck + Vite production build
npm run test:e2e     # Playwright tests and 390x844 Today screenshots
```

Emulator rules test:

```bash
firebase emulators:exec --only auth,database --project tracker-83156 "node scripts/test-rules-emulator.mjs"
```
