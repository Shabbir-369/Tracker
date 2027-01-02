import { initializeApp, getApps } from 'firebase/app';
import { connectAuthEmulator, getAuth } from 'firebase/auth';
import { connectDatabaseEmulator, getDatabase } from 'firebase/database';

/**
 * Reused strictly from v1-final public/firebase-config.js (tracker-83156).
 * All v2 data lives exclusively under v2/users/{uid}/ — old v1 data is never touched.
 */
export const FIREBASE_WEB_CONFIG = {
  apiKey: 'AIzaSyDxFU4dKgo24SQBUlTbd8OYrf-NZUNDLG8',
  authDomain: 'tracker-83156.firebaseapp.com',
  databaseURL: 'https://tracker-83156-default-rtdb.asia-southeast1.firebasedatabase.app/',
  projectId: 'tracker-83156',
  storageBucket: 'tracker-83156.firebasestorage.app',
  messagingSenderId: '619976575941',
  appId: '1:619976575941:web:cf568d88932dd9216b59ac'
};

export const USE_EMULATOR = import.meta.env.VITE_USE_EMULATOR === 'true';

let emulatorsConnected = false;

export function getFirebaseServices() {
  const app = getApps().length > 0 ? getApps()[0]! : initializeApp(FIREBASE_WEB_CONFIG);
  const auth = getAuth(app);
  const db = getDatabase(app);

  if (USE_EMULATOR && !emulatorsConnected) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectDatabaseEmulator(db, '127.0.0.1', 9000);
    emulatorsConnected = true;
  }

  return { app, auth, db, isEmulator: USE_EMULATOR };
}
