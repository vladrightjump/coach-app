import { expect, test, type Page } from '@playwright/test';
import { serve } from './server.ts';

const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(500); // Lets the motion finish.
  await page.screenshot({ path: `test-results/shots/${test.info().project.name}-${name}.png` });
};
const google = (page: Page) => page.getByRole('button', { name: 'Continue with Google' });

test('someone in a group signs in with Google', async ({ page }) => {
  const state = await serve(page, 'coach');
  state.google = true;
  await page.goto('/');
  await expect(google(page)).toBeVisible();
  await shot(page, 'google-sign-in');
  await google(page).click();
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  expect(state.sent[0]!.searchParams.get('provider')).toBe('google');
});

test('a client uses an invite with Google', async ({ page }) => {
  const state = await serve(page, 'client', false);
  state.google = true;
  await page.goto(`/join/${'f'.repeat(64)}`);
  await expect(page.getByText('Your coach will see your workouts')).toBeVisible();
  await expect(google(page)).toBeVisible();
  await shot(page, 'google-join');
  await google(page).click();
  await page.getByRole('button', { name: 'Join with this account' }).click();
  await expect(page.getByRole('heading', { name: 'Ana is writing your first week' })).toBeVisible();
  expect(state.joined).toHaveLength(0);
});

test('Google without an invite opens nothing', async ({ page }) => {
  const state = await serve(page, 'client', false);
  state.google = true;
  await page.goto('/');
  await google(page).click();
  await expect(page.getByRole('heading', { name: "You're not in a group yet" })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(0);
});

test('anyone can read the privacy page', async ({ page }) => {
  await serve(page, 'client');
  await page.goto('/');
  await page.getByRole('link', { name: 'Privacy' }).click();
  await expect(page.getByRole('heading', { name: 'Who sees it' })).toBeVisible();
  await shot(page, 'google-privacy');
});

test('Google is hidden until it is switched on', async ({ page }) => {
  await serve(page, 'coach');
  const asked = page.waitForResponse(/auth\/v1\/settings/);
  await page.goto('/');
  await asked;
  await expect(page.getByLabel('Email')).toBeVisible();
  await expect(google(page)).toHaveCount(0);
});
