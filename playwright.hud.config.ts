import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests', testMatch: 'aging-hud-render.spec.ts', workers: 1,
  use: { baseURL: 'http://127.0.0.1:4235', launchOptions: {
    executablePath: process.env.TECHLAB_HUD_CHROMIUM,
  } },
  webServer: { command: 'node node_modules/vite/bin/vite.js apps/web --configLoader native --host 127.0.0.1 --port 4235', port: 4235, reuseExistingServer: true },
});
