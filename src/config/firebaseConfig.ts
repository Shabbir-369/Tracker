export interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  databaseURL: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
}

declare global {
  interface Window {
    __PLACEMENT_FIREBASE_CONFIG__?: Partial<FirebaseWebConfig>;
  }
}

export function getFirebaseConfig(): FirebaseWebConfig | null {
  const winCfg = typeof window !== 'undefined' ? window.__PLACEMENT_FIREBASE_CONFIG__ : undefined;
  const cfg: FirebaseWebConfig = {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY || winCfg?.apiKey || '',
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || winCfg?.authDomain || '',
    databaseURL: import.meta.env.VITE_FIREBASE_DATABASE_URL || winCfg?.databaseURL || '',
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || winCfg?.projectId || '',
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || winCfg?.storageBucket || '',
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || winCfg?.messagingSenderId || '',
    appId: import.meta.env.VITE_FIREBASE_APP_ID || winCfg?.appId || '',
  };

  if (!cfg.apiKey || !cfg.databaseURL || !cfg.projectId || !cfg.appId) {
    return null;
  }
  return cfg;
}
