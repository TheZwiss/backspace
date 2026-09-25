import { test, expect } from './fixtures/instance';

/**
 * The phase-0 proof that the harness is real: a seeded server, the production
 * bundle it serves itself, and a login that gets all the way into the app on
 * both mobile projects.
 */
test('the instance serves the built bundle and answers /api/health', async ({ request, instance }) => {
  const health = await request.get(`${instance.origin}/api/health`);
  expect(health.status()).toBe(200);
  expect((await health.json()).status).toBe('ok');

  const index = await request.get(`${instance.origin}/`);
  expect(index.status()).toBe(200);
  expect((await index.text()).toLowerCase()).toContain('<!doctype html');
});

test('the seed is present and the instance reports itself', async ({ request, instance }) => {
  const info = await request.get(`${instance.origin}/api/instance/info`);
  expect(info.status()).toBe(200);
  expect((await info.json()).name).toBe('Backspace Seed');
});

test('seed_alice can log in and reach the app', async ({ page, instance }) => {
  await page.goto(`${instance.origin}/login`);

  // The login inputs carry no id, name or associated label, so autocomplete is
  // the only stable handle. Task P2.7 adds accessible names to the mobile
  // layout; the auth screens are outside that sweep.
  const username = page.locator('input[autocomplete="username"]');
  const password = page.locator('input[autocomplete="current-password"]');
  await expect(username).toBeVisible();

  await username.fill('seed_alice');
  await password.fill('seed-alice-pass-2026');
  await page.locator('button[type="submit"]').click();

  await expect(page).toHaveURL(/\/channels\//, { timeout: 30_000 });
  await expect(password).toHaveCount(0);
});
