// Playwright (decisions RB-L6, RB-L12): the room's screenshot baselines and the frame budget on the dev server, and
// Phase 8's checks (the smoke test, the keyboard) on the e2e build, which is a production build that keeps the
// hooks the tests drive the game with (`vite build --mode e2e`); the boot check builds the real one-file game itself.
// It uses the browser build that comes with this Playwright version. The baselines carry no platform name: the room
// is smooth vector art since M119, so another platform's anti-aliasing may differ a little, within the tolerance.
import { defineConfig } from '@playwright/test';

const PORT = 5180;
/** The e2e build, served as the one file it is. */
export const E2E_PORT = 5181;

export default defineConfig({
  testDir: 'tests/e2e',
  outputDir: 'node_modules/.cache/e2e-results',
  snapshotPathTemplate: '{testDir}/__screenshots__/{testFileName}/{arg}{ext}',
  timeout: 60_000,
  workers: 1,
  reporter: [['list']],
  expect: { toHaveScreenshot: { maxDiffPixelRatio: 0.005 } },
  use: { baseURL: `http://localhost:${PORT}`, viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1, trace: 'off' },
  webServer: [
    { command: `npx vite --port ${PORT} --strictPort`, url: `http://localhost:${PORT}/`, reuseExistingServer: !process.env.CI, timeout: 120_000 },
    // Built fresh every run, so the checks never see an old build.
    { command: `npm run build:e2e && npx vite preview --port ${E2E_PORT} --strictPort --outDir node_modules/.cache/e2e-dist`, url: `http://localhost:${E2E_PORT}/`, reuseExistingServer: false, timeout: 180_000 },
  ],
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
});
