import { expect, test, type Page } from '@playwright/test';
import { serve, signIn } from './server.ts';

const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(500); // Lets the motion finish.
  await page.screenshot({ path: `test-results/shots/${test.info().project.name}-${name}.png` });
};

test('a coach makes a new password link for a client', async ({ page }) => {
  await serve(page, 'coach');
  await signIn(page, '/clients/user-2');
  await page.getByRole('button', { name: 'New password link' }).scrollIntoViewIfNeeded();
  await shot(page, 'password-account');
  await page.getByRole('button', { name: 'New password link' }).click();
  await page.getByRole('button', { name: 'Make a link' }).click();
  await expect(page.getByTestId('invite-link')).toHaveText(`http://localhost:4173/reset/${'b'.repeat(64)}`);
  await shot(page, 'password-link');
});

test('a client chooses a new password with the link', async ({ page }) => {
  const state = await serve(page, 'client');
  await page.goto(`/reset/${'b'.repeat(64)}`);
  await expect(page.getByLabel('Your email')).toHaveValue('mihai@example.com');
  await shot(page, 'password-new');
  await page.getByLabel('New password').fill('a-brand-new-password');
  await page.getByRole('button', { name: 'Save and sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Ana is writing your first week' })).toBeVisible();
  expect(state.resets).toEqual([{ token: 'b'.repeat(64), password: 'a-brand-new-password' }]);
});

test('a used new password link explains itself', async ({ page }) => {
  await serve(page, 'client');
  await page.goto(`/reset/${'0'.repeat(64)}`);
  await expect(page.getByRole('heading', { name: 'This link has ended' })).toBeVisible();
});

test('someone changes their own password', async ({ page }) => {
  const state = await serve(page, 'coach');
  await signIn(page, '/you');
  await page.getByRole('button', { name: 'Change password' }).click();
  await page.getByLabel('Current password').fill('wrong-password');
  await page.getByLabel('New password').fill('a-brand-new-password');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('alert')).toContainText("isn't right");
  expect(state.password).toBe('correct-password');
  await shot(page, 'password-change');
  await page.getByLabel('Current password').fill('correct-password');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Your password is changed')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(state.password).toBe('a-brand-new-password');
});
