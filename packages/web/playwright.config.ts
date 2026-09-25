import { defineConfig, devices } from '@playwright/test';

/**
 * Two mobile projects, per spec section 3 T0.
 *
 * The WebKit project is a LAYOUT PROXY ONLY. It does not reproduce WKWebView's
 * keyboard behaviour, safe-area insets, Push API absence or autoplay gating, so
 * the rubric is split: the layout subset is scored from here, the device subset
 * only from emulator and simulator screenshots (spec section 4.4).
 *
 * There is no `webServer` block. Each worker boots its own seeded instance on
 * its own port through the `instance` fixture, because a shared server would
 * make the seed shared state between tests.
 */
export default defineConfig({
  testDir: './e2e',
  // Outside testDir on purpose: Playwright writes traces and failure
  // screenshots here, and a directory of artifacts inside testDir is one
  // careless glob away from being collected as tests.
  outputDir: './e2e-artifacts',
  // One worker: every worker boots a server plus a browser, and five task
  // agents share this machine. The suite is small enough that serial is fine.
  workers: 1,
  fullyParallel: false,
  // Only a CI run should refuse a stray test.only; locally it is a normal way
  // to iterate, and failing the whole suite for it wastes a gate round.
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [['list']],
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
  },
  projects: [
    { name: 'mobile-android', use: { ...devices['Pixel 7'] } },
    { name: 'mobile-ios', use: { ...devices['iPhone 15'] } },
  ],
});
