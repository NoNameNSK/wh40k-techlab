import { defineConfig } from '@playwright/test';
process.env.TECHLAB_CORE_BROWSER_AUDIT = '1';
export default defineConfig({
  testDir:'./tests', workers: 2, reporter: [['line'],['json',{outputFile:process.env.QA_JSON ?? 'core-audit-results.json'}]],
  outputDir:process.env.QA_RESULTS,
  use:{baseURL: 'http://127.0.0.1:' + (process.env.PORT ?? '4233'), launchOptions:{executablePath:process.env.TECHLAB_QA_CHROMIUM,args:['--disable-dev-shm-usage']}, trace:'retain-on-failure', screenshot:'only-on-failure'},
});
