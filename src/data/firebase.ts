import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  connectAuthEmulator,
  type Auth,
} from 'firebase/auth';
import {
  getDatabase,
  connectDatabaseEmulator,
  type Database,
} from 'firebase/database';
import { getFirebaseConfig } from '../config/firebaseConfig';

export interface FirebaseClients {
  app: FirebaseApp;
  auth: Auth;
  db: Database;
  provider: GoogleAuthProvider;
}

let cachedClients: FirebaseClients | null = null;

export function getFirebaseClients(): FirebaseClients | null {
  if (cachedClients) return cachedClients;
  const cfg = getFirebaseConfig();
  if (!cfg) return null;

  const app = getApps().length > 0 ? getApps()[0]! : initializeApp(cfg);
  const auth = getAuth(app);
  const db = getDatabase(app);
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });

  const isLocalHost =
    typeof window !== 'undefined' &&
    (window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost');
  const runtimeEmulator =
    isLocalHost &&
    (window as unknown as { __PLACEMENT_USE_EMULATOR__?: boolean })
      .__PLACEMENT_USE_EMULATOR__ === true;

  if (import.meta.env.VITE_USE_FIREBASE_EMULATOR === 'true' || runtimeEmulator) {
    try {
      connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
      connectDatabaseEmulator(db, '127.0.0.1', 9000);
    } catch {
      // ignore if already connected
    }
  }

  cachedClients = { app, auth, db, provider };
  return cachedClients;
}
