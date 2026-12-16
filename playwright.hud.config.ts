import { defineConfig } from '@playwright/test';
const port = Number(process.env.TECHLAB_HUD_PORT ?? 4235);
export default defineConfig({
  testDir: './tests', testMatch: 'aging-hud-render.spec.ts', workers: 1,
  use: { baseURL: 'http://127.0.0.1:' + port, launchOptions: {
    executablePath: process.env.TECHLAB_HUD_CHROMIUM,
  } },
  webServer: { command: 'node node_modules/vite/bin/vite.js apps/web --configLoader native --host 127.0.0.1 --strictPort --port ' + port, port, reuseExistingServer: true },
});
