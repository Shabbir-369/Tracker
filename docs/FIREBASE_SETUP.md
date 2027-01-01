# Connecting a New Firebase Project (Optional — Local Mode Works Standalone)

> **Safety reminder:** Never reuse or modify legacy Firebase project `tracker-83156`.
> **`database.rules.json` status:** Draft reviewed structurally against `PHASE_A_SPEC.md`, **not yet executed in the Firebase Auth + RTDB Emulator**. Do **not** publish to production until emulator tests pass.

## 1. Create a Brand-New Firebase Project
1. Go to [Firebase Console](https://console.firebase.google.com/) and create a new project (e.g., `tracker-2027-prod`).
2. **Authentication → Sign-in method:** enable **Google**, add your support email, and save. Under **Settings → Authorized domains**, ensure `localhost` is listed (and later your deployed domain).
3. **Realtime Database:** create a database in your preferred region (e.g., `asia-southeast1`) starting in **Locked mode**.
4. **Project settings → General → Your apps:** register a Web (`</>`) app and copy the config values.

## 2. Configure Local Environment
Copy `.env.example` to `.env.local` (gitignored) and populate:
```env
VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=...
VITE_FIREBASE_DATABASE_URL=...
VITE_FIREBASE_PROJECT_ID=...
VITE_FIREBASE_STORAGE_BUCKET=...
VITE_FIREBASE_MESSAGING_SENDER_ID=...
VITE_FIREBASE_APP_ID=...
```

## 3. Emulator Verification Checklist (Required Before Publishing Rules)
Java is required (`java -version`). Once `firebase-tools` and `@firebase/rules-unit-testing` are installed in an online environment:
1. Run `firebase emulators:start --only auth,database`.
2. Execute emulator rule tests covering:
   - Account isolation (`uidB` denied on `users/uidA/...`).
   - Unknown keys rejected (`$other: false`) across `profile`, `planOverrides`, `daily`, `logsByMonth`, `dsaProblems`, `applications`, `timer`, `commits`, `snapshots`, `meta`.
   - `logsByMonth` delete denied, original field edits denied, single `active -> reverted` transition allowed.
   - `commits/` & `snapshots/` append-only (update & delete denied).
   - Causal `seq` and `baseCommitId` checked against pre-write `root.meta`.
   - Timer two-stage `running|paused -> stopping -> idle` with matching `stopRequestId` and `lastStopLogId`; stale Stage 2 rejected.
   - Initial multi-path provisioning with `c-000001-boot0000` / `s-000001-boot0000`.
3. Only after every emulator test passes should you publish `database.rules.json` via `firebase deploy --only database`.

## 4. Note on Historical Secret-Scanning Alerts
Earlier pre-rebuild Git history (preserved under `main` / `pre-rebuild-2027-01-01`) contains historical references to `public/firebase-config.js` and `dsa-tracker/index.html` flagged by GitHub secret scanning for Google API keys. Rotate/restrict those keys in Google Cloud Console before production launch.
