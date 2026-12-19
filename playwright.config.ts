import { defineConfig } from '@playwright/test';

export default defineConfig({
  timeout: 60_000,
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
  ],
  webServer: {
    command: 'pnpm --filter @kynepix/renderer-three exec vite --config vite.harness.config.ts',
    url: 'http://localhost:5174',
    reuseExistingServer: !process.env.CI,
  },
});
