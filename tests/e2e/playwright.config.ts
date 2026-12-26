import { existsSync } from 'node:fs';
import { defineConfig } from 'playwright/test';
import { localStack } from './support/localStack';

// LOCAL Supabase only (localStack refuses anything else). Needs `npm run db:start` and the Edge
// Functions (`supabase functions serve --env-file <file>` with a made-up SIGN_IN_PEPPER and
// ALLOWED_ORIGINS=http://localhost:5179). Vite is started here.
//   npm run test:e2e    pilot specs; needs a freshly reset database
//   npm run test:a11y   accessibility checks; run after test:e2e or on a reset database
const stack = localStack();
const PORT = 5179;
const chrome = process.env.CHROME_PATH ?? '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome';

export default defineConfig({
  testDir: '.',
  timeout: 90_000,
  workers: 1,
  fullyParallel: false,
  reporter: [['list']],
  outputDir: '../../test-results',
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    trace: 'off',
    // Without the preinstalled browser (CI), Playwright uses its own download.
    launchOptions: existsSync(chrome) ? { executablePath: chrome } : {},
  },
  projects: [
    { name: 'pilot-setup', testMatch: 'support/pilot.setup.ts' },
    { name: 'pilot', testMatch: 'pilot-*.spec.ts', dependencies: ['pilot-setup'] },
    { name: 'a11y', testMatch: 'a11y.spec.ts' },
  ],
  webServer: {
    command: `npx vite --port ${PORT} --strictPort`,
    cwd: '../..',
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    env: {
      VITE_SUPABASE_URL: stack.url,
      VITE_SUPABASE_PUBLISHABLE_KEY: stack.publishableKey,
    },
  },
});
