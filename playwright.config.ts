import { defineConfig } from '@playwright/test';

const port = Number(process.env.PORT ?? 4233);
const baseURL = 'http://127.0.0.1:' + port;
export default defineConfig({
  testDir: './tests',
  use: {
    baseURL,
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
  },
  webServer: process.env.TECHLAB_TEST_SERVER === 'external' ? undefined : {
    command: 'node --disable-warning=ExperimentalWarning apps/server/main.ts',
    port,
    reuseExistingServer: false,
  },
});
