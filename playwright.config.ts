import { defineConfig } from '@playwright/test';

export default defineConfig({
  timeout: 60_000,
  // Every test draws in software, so on a busy or slow computer even a button can take a while to show.
  expect: { timeout: 20_000 },
  // GitHub's machines now and then stall for minutes. A test that passes the second time is reported as flaky.
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'list' : 'line',
  projects: [
    {
      name: 'renderer',
      testDir: 'packages/renderer-three/e2e',
      use: {
        baseURL: 'http://localhost:5174',
        browserName: 'chromium',
        launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] },
      },
    },
    {
      name: 'desktop',
      testDir: 'apps/desktop/e2e',
    },
    {
      // The built web app (after `pnpm build`).
      name: 'web',
      testDir: 'apps/web/e2e',
      use: {
        baseURL: 'http://localhost:5175',
        browserName: 'chromium',
        launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] },
      },
    },
  ],
  webServer: [
    {
      command: 'pnpm --filter @kynepix/renderer-three exec vite --config vite.harness.config.ts',
      url: 'http://localhost:5174',
      reuseExistingServer: !process.env.CI,
    },
    {
      command: 'pnpm --filter @kynepix/web preview',
      url: 'http://localhost:5175',
      reuseExistingServer: !process.env.CI,
    },
  ],
});
