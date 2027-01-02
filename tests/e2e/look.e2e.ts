import { expect, test, type Page } from '@playwright/test';
import { serve, signIn } from './server.ts';

const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(600); // Lets the motion finish.
  await page.screenshot({ path: `test-results/shots/${test.info().project.name}-${name}.png` });
};
const ICON = '00000000-0000-4000-8000-000000000001';
const LOOK = { name: 'Ana Strength', color: 'blue', icon: ICON };
/** What the page tells a phone that puts it on the home screen. */
const tags = (page: Page) => page.evaluate(() => {
  const of = (name: string, key: string) => document.head.querySelector(name)!.getAttribute(key);
  return { title: document.title, name: of('meta[name="apple-mobile-web-app-title"]', 'content'), manifest: of('link[rel="manifest"]', 'href'), icon: of('link[rel="apple-touch-icon"]', 'href') };
});
const OWN = { title: 'Ana Strength', name: 'Ana Strength', manifest: '/phone/ws-1/app.webmanifest', icon: `/phone/ws-1/${ICON}/180.png` };
const USUAL = { title: 'Coach App', name: 'Coach App', manifest: '/manifest.webmanifest', icon: '/icon-180.png' };

test('a coach gives the group a name and an icon, and the files for the home screen have them', async ({ page }) => {
  const state = await serve(page, 'coach');
  await signIn(page, '/you');
  expect(await tags(page)).toEqual(USUAL);
  await page.getByRole('button', { name: /Name and icon/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Name and icon' });
  await expect(sheet.getByLabel('Name', { exact: false }).first()).toHaveValue("Ana's coaching");
  await sheet.getByRole('textbox').fill(' Ana Strength ');
  await sheet.getByRole('radio', { name: 'Blue' }).check();
  await shot(page, 'look');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByRole('button', { name: /Name and icon/ })).toContainText('Ana Strength');
  expect(state.group).toMatchObject({ name: 'Ana Strength', color: 'blue' });
  expect(await tags(page)).toEqual({ ...OWN, icon: `/phone/ws-1/${state.group.icon}/180.png` });

  // The pictures are as large as the file says, and filled to the edge with the color, because phones cut the corners.
  const made = await page.evaluate(async () => {
    const file = await (await fetch(document.querySelector<HTMLLinkElement>('link[rel="manifest"]')!.href)).json() as { name: string; icons: { src: string; sizes: string }[] };
    const icons = await Promise.all(file.icons.map(async ({ src, sizes }) => {
      const img = await createImageBitmap(await (await fetch(src)).blob());
      const canvas = new OffscreenCanvas(img.width, img.height);
      const pen = canvas.getContext('2d')!;
      pen.drawImage(img, 0, 0);
      const all = pen.getImageData(0, 0, img.width, img.height).data;
      let dark = 0;
      for (let i = 0; i < all.length; i += 4) if (all[i]! < 60) dark++;
      return { right: `${img.width}x${img.height}` === sizes, corner: Array.from(all.subarray(0, 4)), letters: dark > 0 };
    }));
    return { name: file.name, icons };
  });
  expect(made).toEqual({ name: 'Ana Strength', icons: Array.from({ length: 3 }, () => ({ right: true, corner: [207, 224, 255, 255], letters: true })) });
});

test('the name and the icon are there while the page loads, and go away with the group that has none', async ({ page }) => {
  const state = await serve(page, 'client');
  state.group = { ...LOOK };
  await signIn(page, '/today');
  await expect.poll(() => tags(page)).toEqual(OWN);
  // Before the app itself runs, which is when a phone may read them.
  await page.route('**/assets/*.js', (route) => route.abort());
  await page.reload();
  expect(await tags(page)).toEqual(OWN);
  await page.unroute('**/assets/*.js');
  state.group = { name: 'Two', color: null, icon: null };
  await page.reload();
  await expect.poll(() => tags(page)).toEqual(USUAL);
});

test('an invite shows the icon of the group', async ({ page }) => {
  const state = await serve(page, 'client', false);
  state.group = { ...LOOK };
  state.files.set(`phone/ws-1/${ICON}/180.png`, { type: 'image/svg+xml', size: 1, got: 1, bytes: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180"><rect width="180" height="180" fill="#cfe0ff"/></svg>') });
  await page.goto(`/join/${'f'.repeat(64)}`);
  await expect(page.getByText("You're joining Ana Strength.")).toBeVisible();
  await expect.poll(() => page.locator('.gate img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(180);
  await expect.poll(() => tags(page)).toEqual(OWN);
  await shot(page, 'look-join');
  // A link that ended doesn't take the name away from someone who has it.
  await page.goto(`/join/${'0'.repeat(64)}`);
  await expect(page.getByRole('heading', { name: 'This link has ended' })).toBeVisible();
  expect(await tags(page)).toEqual(OWN);
});

test.describe('on an iPhone', () => {
  test.use({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1' });
  test('the page loads once more with a new name, and never while someone is in the app', async ({ page }) => {
    const state = await serve(page, 'client');
    state.group = { ...LOOK };
    await page.clock.install();
    let loads = 0;
    page.on('load', () => loads++);
    // Once to open it, and once more for the name after signing in.
    await signIn(page);
    await expect.poll(() => loads).toBe(2);
    await page.goto('/you');
    await expect(page.getByRole('heading', { name: 'Keep Ana Strength on your home screen' })).toBeVisible();
    expect(await tags(page)).toEqual(OWN);
    const before = loads;
    // The coach changes the name while the app is open, and the app asks again every few minutes.
    state.group.name = 'Ana Power';
    await page.clock.fastForward(6 * 60_000);
    await expect.poll(async () => (await tags(page)).title).toBe('Ana Power');
    expect(loads).toBe(before);
    await shot(page, 'look-install');
  });
});
