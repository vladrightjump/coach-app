import { expect, test, type Page } from '@playwright/test';
import { serve, signIn } from './server.ts';

const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(500); // Lets the motion finish.
  await page.screenshot({ path: `test-results/shots/${test.info().project.name}-${name}.png` });
};
/** The open exercise: a sheet on phones, a panel on desktop. */
const detail = (page: Page, name: string) =>
  page.getByRole(test.info().project.name === 'phone' ? 'dialog' : 'complementary', { name, exact: true });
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
  await signIn(page, '/exercises');
  await expect(page.getByText('64 exercises')).toBeVisible();
  await shot(page, 'library');
  await noSideScroll(page);
  await page.getByLabel('Find an exercise').fill('genuflexiuni');
  await expect(page.locator('.row')).toHaveCount(1);
  await page.getByLabel('Find an exercise').press('Enter');
  if (test.info().project.name === 'phone') await page.locator('.row').click();
  const panel = detail(page, 'Back Squat');
  await expect(panel).toContainText('Move with control');
  await page.waitForTimeout(600);
  await shot(page, 'exercise');
  await panel.getByRole('button', { name: 'Play How to back squat' }).click();
  await expect(panel.locator('iframe')).toHaveAttribute('src', /youtube-nocookie\.com\/embed\/aaaaaaaaaaa/);

  await panel.getByLabel('Add a YouTube video').fill('not a link');
  await panel.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(panel.getByRole('alert')).toContainText('Copy the link');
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
  await signIn(page, '/exercises');
  await page.getByLabel('Find an exercise').fill('Zercher carry');
  await page.getByRole('button', { name: 'Create “Zercher carry”' }).click();
  const dialog = page.getByRole('dialog', { name: /(New|Edit) exercise/ });
  await expect(dialog.getByLabel('Name', { exact: true })).toHaveValue('Zercher carry');
  await dialog.getByText('Engine').click();
  await shot(page, 'form');
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  const panel = detail(page, 'Zercher carry');
  await panel.getByRole('button', { name: 'Edit' }).click();
  await dialog.getByLabel('How to do it').fill('Hold the bar in the elbows.');
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(panel).toContainText('Hold the bar in the elbows.');
  await panel.getByRole('button', { name: 'Delete' }).click();
  await expect(page.locator('.row')).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.row')).toHaveCount(1);
});

test('filters and arrow keys work together', async ({ page }) => {
  await serve(page, 'coach');
  await signIn(page, '/exercises');
  await page.getByRole('button', { name: 'Strength' }).click();
  await page.getByLabel('Equipment').selectOption('barbell');
  await expect(page.getByText('2 exercises')).toBeVisible();
  const all = page.getByRole('button', { name: 'All', exact: true });
  await expect(all).toHaveAttribute('aria-pressed', 'false');
  await page.getByLabel('Find an exercise').fill('zzz');
  await expect(page.getByRole('heading', { name: 'No exercise fits' })).toBeVisible();
  await page.getByRole('button', { name: 'Show all exercises' }).click();
  await expect(all).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('Find an exercise')).toHaveValue('');
  await page.getByRole('button', { name: 'Strength' }).click();
  await page.getByLabel('Equipment').selectOption('barbell');
  await page.getByLabel('Find an exercise').focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('.row').nth(1)).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await expect(page.getByLabel('Find an exercise')).toBeFocused();
});

test('a coach invites, cancels and removes', async ({ page, baseURL }) => {
  await serve(page, 'coach');
  await signIn(page, '/exercises');
  await page.getByRole('link', { name: 'Clients' }).click();
  await page.getByRole('button', { name: 'Invite' }).click();
  await page.getByLabel('Their name').fill('Elena');
  await page.getByRole('button', { name: 'Make a link' }).click();
  await expect(page.getByTestId('invite-link')).toHaveText(`${baseURL}/join/${'a'.repeat(64)}`);
  await shot(page, 'invite');
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await shot(page, 'clients');
  await noSideScroll(page);
  await page.getByRole('button', { name: /Elena/ }).click();
  await page.getByRole('button', { name: 'Make a new link' }).click();
  await expect(page.getByTestId('invite-link')).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: /Elena/ }).click();
  await page.getByRole('button', { name: 'Cancel the invite' }).click();
  await expect(page.getByText("Not joined yet")).toBeHidden();
  await page.getByRole('link', { name: test.info().project.name === 'phone' ? /Mihai/ : 'Open page' }).click();
  await page.getByRole('button', { name: 'Remove Mihai' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Remove Mihai' }).click();
  await expect(page.getByRole('heading', { name: 'Three first steps' })).toBeVisible();
});

test('a client joins with a link and can only look', async ({ page }) => {
  const state = await serve(page, 'client', false);
  await page.goto(`/join/${'f'.repeat(64)}`);
  await expect(page.getByRole('heading', { name: 'Hi Mihai' })).toBeVisible();
  await shot(page, 'join');
  await page.getByLabel('Email').fill('mihai@example.com');
  await page.getByLabel('Choose a password').fill('a-long-password');
  await page.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Ana is writing your first week' })).toBeVisible();
  expect(state.joined).toHaveLength(1);
  await page.getByRole('link', { name: 'You', exact: true }).click();
  await page.getByRole('link', { name: 'All exercises and videos' }).click();
  await page.getByRole('button', { name: /Back Squat/ }).click();
  const panel = detail(page, 'Back Squat');
  await expect(panel).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Edit' })).toHaveCount(0);
  await expect(panel.getByLabel('Add a YouTube video')).toHaveCount(0);
  await page.goto('/clients');
  await expect(page.getByRole('heading', { name: 'Ana is writing your first week' })).toBeVisible();
});

test('a used link explains itself', async ({ page }) => {
  await serve(page, 'client', false);
  await page.goto(`/join/${'0'.repeat(64)}`);
  await expect(page.getByRole('heading', { name: 'This link has ended' })).toBeVisible();
});

test('the back button closes an exercise and keeps the place in the list', async ({ page }) => {
  await serve(page, 'coach');
  await signIn(page, '/exercises');
  await page.getByRole('button', { name: /Drill 30/ }).click();
  await expect(detail(page, 'Drill 30')).toBeVisible();
  const at = await page.evaluate(() => scrollY);
  await page.goBack();
  await expect(detail(page, 'Drill 30')).toHaveCount(0);
  await expect(page).toHaveURL('/exercises');
  expect(await page.evaluate(() => scrollY)).toBe(at);
  await page.getByRole('button', { name: /Drill 31/ }).click();
  await detail(page, 'Drill 31').getByRole('button', { name: 'Close' }).click();
  await expect(detail(page, 'Drill 31')).toHaveCount(0);
  await expect(page).toHaveURL('/exercises');
  await page.goto('/exercises?open=e1');
  await detail(page, 'Back Squat').getByRole('button', { name: 'Close' }).click();
  await expect(page).toHaveURL('/exercises');
});

test('a copied link is added with one tap', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await serve(page, 'coach');
  await signIn(page, '/exercises');
  await page.goto('/exercises?open=e3');
  const panel = detail(page, 'Wall Ball');
  await expect(panel).toBeVisible();
  await page.evaluate(() => navigator.clipboard.writeText('https://www.youtube.com/watch?v=ccccccccccc'));
  await panel.getByRole('button', { name: 'Paste' }).click();
  await expect(panel.getByText('Video ccccccccccc')).toBeVisible();
});

test('a swipe down closes the sheet, a short one does not', async ({ page }) => {
  test.skip(test.info().project.name !== 'phone', 'Sheets are for phones');
  await serve(page, 'coach');
  await signIn(page, '/exercises');
  await page.getByLabel('Find an exercise').fill('wall balls');
  await page.getByRole('button', { name: /Wall Ball/ }).click();
  const sheet = detail(page, 'Wall Ball');
  await page.waitForTimeout(500);
  const swipe = async (by: number) => {
    const box = (await sheet.getByRole('heading', { name: 'Wall Ball' }).boundingBox())!;
    await page.mouse.move(box.x + 20, box.y + 10);
    await page.mouse.down();
    await page.mouse.move(box.x + 20, box.y + 10 + by, { steps: 8 });
    await page.waitForTimeout(200);
    await page.mouse.up();
  };
  await swipe(25);
  await expect(sheet).toBeVisible();
  await page.waitForTimeout(400);
  await swipe(220);
  await expect(sheet).toHaveCount(0);
  await expect(page).toHaveURL('/exercises');
});

test('the You page signs out, in the dark too', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await serve(page, 'coach');
  await signIn(page, '/exercises');
  await expect(page.getByText('64 exercises')).toBeVisible();
  await page.waitForTimeout(500);
  await shot(page, 'dark');
  await page.getByRole('link', { name: 'You' }).click();
  await page.waitForTimeout(500);
  await shot(page, 'you');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
});
