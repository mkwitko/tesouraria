import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/rules/**/*.test.ts', 'src/data/**/*.test.ts'],
    env: { VITE_USE_EMULATORS: 'true', VITE_FIREBASE_PROJECT_ID: 'demo-tesouraria' },
    fileParallelism: false,
    testTimeout: 20000,
  },
});
