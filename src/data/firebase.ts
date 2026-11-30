import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth } from 'firebase/auth';
import { connectFirestoreEmulator, initializeFirestore } from 'firebase/firestore';

const env = import.meta.env;
const useEmu = env.VITE_USE_EMULATORS === 'true';
if (env.PROD && !useEmu) {
  const missing = ['API_KEY', 'AUTH_DOMAIN', 'PROJECT_ID', 'APP_ID'].filter(k => !env[`VITE_FIREBASE_${k}`]);
  if (missing.length) throw new Error(`Configuração Firebase ausente no build de produção: ${missing.map(k => `VITE_FIREBASE_${k}`).join(', ')}`);
}
const app = initializeApp({
  apiKey: env.VITE_FIREBASE_API_KEY ?? 'demo-key',
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID ?? 'demo-tesouraria',
  appId: env.VITE_FIREBASE_APP_ID,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
});

export const auth = getAuth(app);
export const db = initializeFirestore(app, { ignoreUndefinedProperties: true });

if (useEmu) {
  connectAuthEmulator(auth, `http://127.0.0.1:${env.VITE_AUTH_EMULATOR_PORT ?? 9099}`, { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', Number(env.VITE_FIRESTORE_EMULATOR_PORT ?? 8080));
}
