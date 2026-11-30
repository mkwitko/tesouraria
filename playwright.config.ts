import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  globalSetup: './e2e/global-setup.ts',
  workers: 1,
  timeout: 60_000,
  use: { baseURL: 'http://127.0.0.1:5310' },
  webServer: {
    command: 'pnpm vite --host 127.0.0.1 --port 5310 --strictPort --bypass-lock',
    url: 'http://127.0.0.1:5310',
    reuseExistingServer: false,
    env: { VITE_USE_EMULATORS: 'true', VITE_FIREBASE_PROJECT_ID: 'demo-tesouraria', VITE_FIRESTORE_EMULATOR_PORT: '8180', VITE_AUTH_EMULATOR_PORT: '9199' },
  },
});
