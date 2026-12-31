import { defineConfig, devices } from '@playwright/test'

const PORT = 4173

// SPEC §3 Testing: Android and iPhone run only the tests that could fail differently on a phone (layout, touch,
// native pickers, Safari's engine): these whole files, plus tests tagged @phone elsewhere. Everything runs on desktop.
const PHONE_FILES = ['every-page', 'a11y', 'header', 'post-it', 'dashboard', 'account-layout', 'calm-ux', 'app-shell', 'security', 'capture', 'my-people']
const phoneOnly = new RegExp(String.raw`\b(${PHONE_FILES.join('|')})\.spec\.ts|@phone`)

export default defineConfig({
  testDir: './src/tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // CI retries to record a trace, but a test that passes only on a retry still fails the run: every "flake" looked into
  // so far was a real bug (DECISIONS 2026-11-24 "Flaky tests fail CI").
  retries: process.env.CI ? 2 : 0,
  failOnFlakyTests: !!process.env.CI,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    // Locally there are no retries, so a failing test keeps its trace instead (`npx playwright show-trace`).
    trace: process.env.CI ? 'on-first-retry' : 'retain-on-failure',
  },
  projects: [
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'] } },
    // Spec §3: test a phone-sized screen. Android is the target phone.
    { name: 'android-phone', use: { ...devices['Pixel 7'] }, grep: phoneOnly },
    // Spec §10 iPhone: also run as an iPhone, on Safari's engine (WebKit).
    // Its service worker is off: on WebKit, requests through a service worker skip Playwright's stand-in server.
    { name: 'iphone', use: { ...devices['iPhone 14'], serviceWorkers: 'block' }, grep: phoneOnly },
  ],
  webServer: {
    // vite build, not npm run build: the quick checks and the full review type-check first, so the browser tests don't
    // do it again. A fresh server every run, so a server left over from an earlier run never tests an old build.
    command: 'npx vite build && npx vite build --config vite.tv.config.ts && node scripts/check-tv-bundle.mjs && npm run preview',
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    // SPEC §10: a client id so the Account page shows Connect Claude.
    env: { VITE_CLAUDE_CLIENT_ID: 'test-claude-client' },
    timeout: 120_000,
  },
})
