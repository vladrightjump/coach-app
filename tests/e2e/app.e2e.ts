import { expect, test, type Page } from '@playwright/test';
import { serve, signIn } from './server.ts';

const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/shots/${test.info().project.name}-${name}.png` });
const noSideScroll = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

test('a wrong password says what to do', async ({ page }) => {
  await serve(page, 'coach');
  await page.goto('/');
  await page.getByLabel('Email').fill('ana@example.com');
  await page.getByLabel('Password').fill('wrong-password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert')).toContainText("don't match");
  await shot(page, 'sign-in');
});

test('a coach finds an exercise and adds a video', async ({ page }) => {
  await serve(page, 'coach');
  await signIn(page);
  await expect(page.getByText('64 exercises')).toBeVisible();
  await shot(page, 'library');
  await noSideScroll(page);
  await page.getByLabel('Find an exercise').fill('genuflexiuni');
  await expect(page.locator('.row')).toHaveCount(1);
  await page.getByLabel('Find an exercise').press('Enter');
  const panel = page.getByRole('complementary', { name: 'Back Squat' });
  await expect(panel).toContainText('Move with control');
  await page.waitForTimeout(600);
  await shot(page, 'exercise');
  await panel.getByRole('button', { name: 'Play How to back squat' }).click();
  await expect(panel.locator('iframe')).toHaveAttribute('src', /youtube-nocookie\.com\/embed\/aaaaaaaaaaa/);

  await panel.getByLabel('Add a YouTube video').fill('not a link');
  await panel.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(panel.getByRole('alert')).toContainText('Paste a link');
  await panel.getByLabel('Add a YouTube video').fill('https://youtu.be/ggggggggggg');
  await panel.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(panel.getByRole('alert')).toContainText("won't let this video play");
  await panel.getByLabel('Add a YouTube video').fill('https://youtu.be/bbbbbbbbbbb?t=30');
  await panel.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(panel.getByText('Video bbbbbbbbbbb')).toBeVisible();
  await panel.getByRole('button', { name: 'Use Video bbbbbbbbbbb first' }).click();
  await expect(panel.locator('.clip').first()).toContainText('Video bbbbbbbbbbb');
});

test('a coach creates, edits, deletes and restores an exercise', async ({ page }) => {
  await serve(page, 'coach');
  await signIn(page);
  await page.getByLabel('Find an exercise').fill('Zercher carry');
  await page.getByRole('button', { name: 'Create it' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Name', { exact: true })).toHaveValue('Zercher carry');
  await shot(page, 'form');
  await dialog.getByRole('button', { name: 'Save exercise' }).click();
  const panel = page.getByRole('complementary', { name: 'Zercher carry' });
  await panel.getByRole('button', { name: 'Edit' }).click();
  await dialog.getByLabel('How to do it').fill('Hold the bar in the elbows.');
  await dialog.getByRole('button', { name: 'Save exercise' }).click();
  await expect(panel).toContainText('Hold the bar in the elbows.');
  await panel.getByRole('button', { name: 'Delete' }).click();
  await expect(page.locator('.row')).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.row')).toHaveCount(1);
});

test('filters and arrow keys work together', async ({ page }) => {
  await serve(page, 'coach');
  await signIn(page);
  await page.getByRole('button', { name: 'Strength' }).click();
  await page.getByLabel('Equipment').selectOption('barbell');
  await expect(page.getByText('2 exercises')).toBeVisible();
  await page.getByLabel('Find an exercise').focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('.row').nth(1)).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await expect(page.getByLabel('Find an exercise')).toBeFocused();
});

test('a coach invites, cancels and removes', async ({ page }) => {
  await serve(page, 'coach');
  await signIn(page);
  await page.getByRole('link', { name: 'Clients' }).click();
  await page.getByRole('button', { name: 'Invite' }).click();
  await page.getByLabel('Their name').fill('Elena');
  await page.getByRole('button', { name: 'Make a link' }).click();
  await expect(page.getByTestId('invite-link')).toHaveText(`http://localhost:4173/join/${'a'.repeat(64)}`);
  await shot(page, 'invite');
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByText("Hasn't joined yet")).toBeVisible();
  await shot(page, 'clients');
  await noSideScroll(page);
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByText("Hasn't joined yet")).toBeHidden();
  await page.getByRole('button', { name: 'Remove Mihai' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Remove Mihai' }).click();
  await expect(page.getByText('No clients yet')).toBeVisible();
});

test('a client joins with a link and can only look', async ({ page }) => {
  const state = await serve(page, 'client', false);
  await page.goto(`/join/${'f'.repeat(64)}`);
  await expect(page.getByRole('heading', { name: 'Hi Mihai' })).toBeVisible();
  await shot(page, 'join');
  await page.getByLabel('Email').fill('mihai@example.com');
  await page.getByLabel('Choose a password').fill('a-long-password');
  await page.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'No workout yet' })).toBeVisible();
  expect(state.joined).toHaveLength(1);
  await shot(page, 'today');
  await page.getByRole('link', { name: 'Exercises', exact: true }).click();
  await page.getByRole('button', { name: /Back Squat/ }).click();
  const panel = page.getByRole('complementary', { name: 'Back Squat' });
  await expect(panel).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Edit' })).toHaveCount(0);
  await expect(panel.getByLabel('Add a YouTube video')).toHaveCount(0);
  await page.goto('/clients');
  await expect(page.getByRole('heading', { name: 'No workout yet' })).toBeVisible();
});

test('a used link explains itself', async ({ page }) => {
  await serve(page, 'client', false);
  await page.goto(`/join/${'0'.repeat(64)}`);
  await expect(page.getByRole('heading', { name: 'This link has ended' })).toBeVisible();
});
