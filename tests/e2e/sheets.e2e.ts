import { expect, test, type Page } from '@playwright/test';
import { serve, signIn } from './server.ts';

/** A tap in the corner, on what lies behind every sheet. */
const outside = (page: Page) => page.mouse.click(3, 3);

test('a stray tap outside closes a sheet, but not once something was typed in it', async ({ page }) => {
  await serve(page, 'coach');
  const typedStays = async (box: string, words: string) => {
    const sheet = page.getByRole('dialog');
    await sheet.getByLabel(box, { exact: true }).fill(words);
    await outside(page);
    await page.waitForTimeout(400);
    await expect(sheet.getByLabel(box, { exact: true })).toHaveValue(words);
    await sheet.getByRole('button', { name: 'Close' }).click();
    await expect(sheet).toHaveCount(0);
  };
  await signIn(page, '/programs');
  await page.getByRole('button', { name: 'New program' }).click();
  await outside(page);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'New program' }).click();
  await typedStays('Name', 'Base');
  await page.goto('/clients');
  await page.getByRole('button', { name: 'Invite' }).first().click();
  await typedStays('Their name', 'Elena');
  await page.goto('/clients/user-2');
  await page.getByRole('button', { name: 'Add their first record' }).click();
  await typedStays('Which exercise?', 'Back sq');
});

test('focus goes back to what was tapped, also where a tap gives a button no focus', async ({ page }) => {
  await serve(page, 'coach');
  // As in Safari.
  await page.addInitScript(() => addEventListener('mousedown', (e) => { if ((e.target as Element).closest('button')) { e.preventDefault(); (document.activeElement as HTMLElement | null)?.blur(); } }, true));
  await signIn(page, '/programs');
  const button = page.getByRole('button', { name: 'New program' });
  await button.click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(button).toBeFocused();
});
