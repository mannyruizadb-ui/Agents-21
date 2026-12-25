import { existsSync } from 'node:fs';
import { defineConfig } from '@playwright/test';
import { localStack } from './tests/e2e/helpers/localStack';

// End-to-end tests against the LOCAL Supabase stack (`npm run db:start` first).
const stack = localStack();
const PORT = 5173; // manage-users' default CORS allow-list is localhost:5173
const PREINSTALLED = '/opt/pw-browsers/chromium';

export default defineConfig({
  testDir: 'tests/e2e',
  globalSetup: './tests/e2e/global-setup.ts',
  workers: 1,
  reporter: [['list']],
  timeout: 60_000,
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    trace: 'off',
    launchOptions: existsSync(PREINSTALLED) ? { executablePath: PREINSTALLED } : {},
  },
  webServer: {
    command: `npx vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    env: {
      VITE_SUPABASE_URL: stack.url,
      VITE_SUPABASE_PUBLISHABLE_KEY: stack.publishableKey,
    },
  },
});
