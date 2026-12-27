# Placement Journey 2027

A personal, railway-timetable-inspired placement preparation tracker for 1 Jan – 31 Aug 2027, integrated with a standalone DSA Journey Tracker at `/dsa/`.

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Run unit tests:
   ```bash
   npm test
   ```
3. Run locally:
   ```bash
   npm run dev
   ```
4. Import your `plan-seed.json` in **Settings → Plan seed** (the file is gitignored and never bundled into the build).

## Data Layout (`users/{uid}`)

All user data lives under `users/{uid}` in Firebase Realtime Database (or `localStorage` in local mode before Firebase is connected):

- `curriculum`, `sessions`, `activeTimer`, `settings`, `meta`: compatible with `/dsa/`.
- `plan/base`: imported `plan-seed.json` (read-only after import).
- `plan/changes`: append-only edits (`date`, `field`, `oldValue`, `newValue`, `reason`).
- `daily/{YYYY-MM-DD}`: task completions, minutes by area, recording WPM + 1 fix, GitHub commit check.
- `logs/{sql,aptitude,coreCs,development,applications,mocks,stories,designs,prs,reviews,resumeDefence}`: structured logs.
- `schemaVersion`: schema version integer.

All date logic uses `Asia/Kolkata` (`UTC+5:30`).

## Security Rules

Deploy `database.rules.json`:
```bash
npx firebase-tools deploy --only database
```
Rules enforce `auth != null && auth.uid === $uid` on `users/$uid`, and make `history` and `plan/changes` entries write-once.

## Deployment (Vercel)

1. `vercel.json` serves `/dsa/` as a static page load (`public/dsa/index.html`) and falls back all other routes to `index.html`.
2. Update `public/firebase-config.js` with your Firebase Web App config (shared by `/` and `/dsa/`).
3. Add your Vercel domain to **Firebase Console → Authentication → Settings → Authorized domains**.
4. Deploy:
   ```bash
   npx vercel --prod
   ```
