// The planner is one static file, so tests open index.html straight from disk.
const { defineConfig } = require('@playwright/test');
module.exports = defineConfig({
  testDir: 'tests',
  timeout: 60000,
  fullyParallel: true,
  reporter: process.env.CI ? 'github' : 'list',
  use: { browserName: 'chromium', trace: 'off', acceptDownloads: true, viewport: { width: 1400, height: 900 } },
});
