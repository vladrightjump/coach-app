import { truncateSync, writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import type { Part } from '../../src/lib/workout.ts';
import { serve, signIn, type State } from './server.ts';

const DAY = '2026-12-30';
const phone = () => test.info().project.name === 'phone';
const PICTURE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const part = (id: string, more: object = {}) => ({ id, workspace_id: 'ws-1', user_id: null, team_id: null, day: DAY, position: 1, kind: 'strength', name: 'Squats', note: '', tips: '', media: [], minutes: 20, effort: null, score: 'done', format: null, items: [{ id: 'a', exercise_id: 'e1', name: 'Back Squat', sets: 2, reps: '5', pct: null, kg: 60, rest: null }], versions: [], own_day: false, archived_at: null, ...more });
const media = (id: string, kind: 'picture' | 'video' | 'link', name: string, more: object = {}) => ({ id, workspace_id: 'ws-1', message_id: null, kind, name, url: null, type: kind === 'link' ? null : kind === 'video' ? 'video/mp4' : 'image/jpeg', size: kind === 'link' ? null : 1000, seconds: kind === 'video' ? 24 : null, path: kind === 'link' ? null : `ws-1/${id}`, arrived: true, made_by: 'user-1', created_at: '2026-12-01T00:00:00Z', ...more });
const shelf = (state: State) => state.media.push(media('m1', 'video', 'Squat depth'), media('m2', 'picture', 'Sled lanes'), media('m3', 'link', 'Damper', { url: 'https://www.concept2.com/training' }));
const saved = (state: State, id = 'p1') => state.workout_parts.find((p) => p.id === id) as unknown as Part;
const sheet = (page: Page) => page.getByRole('dialog').last();
const library = (page: Page) => page.getByRole('list', { name: 'Library' });
const picker = (page: Page) => page.getByLabel('Pictures and videos to add');
const done = (page: Page) => page.getByRole('button', { name: 'Done', exact: true });
const noSideScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date(`${DAY}T10:00:00`)); });

test('a coach fills the library with files and links, and hears why a file is refused', async ({ page }) => {
  const state = await serve(page, 'coach');
  await signIn(page, '/media');
  await expect(page.getByRole('heading', { name: 'No pictures or videos yet' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Media', exact: true })).toBeInViewport();
  await page.getByRole('button', { name: 'New picture or video' }).click();
  await picker(page).setInputFiles({ name: 'notes.pdf', mimeType: 'application/pdf', buffer: Buffer.from('x') });
  await expect(sheet(page).getByRole('alert')).toContainText('notes.pdfPick a picture, or a video in MP4, MOV or WebM.');
  const large = test.info().outputPath('long.mp4');
  writeFileSync(large, '');
  truncateSync(large, 51 * 1024 * 1024);
  await picker(page).setInputFiles(large);
  await expect(sheet(page).getByRole('alert')).toContainText('larger than 50 MB');
  expect(state.media).toHaveLength(0);

  await picker(page).setInputFiles({ name: 'Sled_lanes.png', mimeType: 'image/png', buffer: PICTURE });
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(library(page).getByRole('button', { name: /Sled lanes/ })).toBeVisible();
  expect(state.media[0]).toMatchObject({ name: 'Sled lanes', kind: 'picture', type: 'image/jpeg', arrived: true });

  await page.getByRole('button', { name: 'New picture or video' }).click();
  await sheet(page).getByLabel('Or paste a link').fill('javascript:alert(1)');
  await sheet(page).getByRole('button', { name: 'Add the link' }).click();
  await expect(sheet(page).getByRole('alert')).toContainText('start with https');
  await sheet(page).getByLabel('Or paste a link').fill('www.concept2.com/training');
  await sheet(page).getByLabel('Name', { exact: true }).fill('Damper');
  await sheet(page).getByLabel('Name', { exact: true }).press('Enter');
  await expect(library(page).getByRole('button', { name: /Damper/ })).toContainText('concept2.com');
  await noSideScroll(page);

  await page.getByRole('button', { name: 'Links', exact: true }).click();
  await expect(library(page).getByRole('listitem')).toHaveCount(1);
  await page.getByLabel('Find a picture or video').fill('sled');
  await page.getByRole('button', { name: 'Show all pictures and videos' }).click();
  await expect(library(page).getByRole('listitem')).toHaveCount(2);
});

test('an upload that stops says so, and goes on or goes away', async ({ page }) => {
  const state = await serve(page, 'coach');
  const cut = /upload\/resumable\/./;
  await signIn(page, '/media');
  await page.route(cut, (route) => route.abort());
  await page.getByRole('button', { name: 'New picture or video' }).click();
  await picker(page).setInputFiles({ name: 'Lunge.mp4', mimeType: 'video/mp4', buffer: Buffer.alloc(2_000_000) });
  const upload = page.getByRole('group', { name: 'Upload of Lunge' });
  await expect(upload).toContainText('Stopped. It goes on when there is a connection.');
  await expect(upload.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
  await page.unroute(cut);
  await upload.getByRole('button', { name: 'Try again' }).click();
  await expect(library(page).getByRole('button', { name: /Lunge/ })).toBeVisible();
  expect(state.media[0]).toMatchObject({ arrived: true });

  await page.route(cut, (route) => route.fulfill({ status: 413, headers: { 'access-control-allow-origin': '*' } }));
  await page.getByRole('button', { name: 'New picture or video' }).click();
  await picker(page).setInputFiles({ name: 'Odd.mp4', mimeType: 'video/mp4', buffer: Buffer.alloc(1000) });
  const odd = page.getByRole('group', { name: 'Upload of Odd' });
  await expect(odd).toContainText('up to 50 MB');
  await odd.getByRole('button', { name: 'Remove' }).click();
  await expect(odd).toHaveCount(0);
  await expect.poll(() => state.media.length).toBe(1);
});

test('one item has its name, and says where it is used before it is deleted', async ({ page }) => {
  const state = await serve(page, 'coach');
  shelf(state);
  state.workout_parts.push(part('p1', { media: ['m1', 'm2'] }));
  await signIn(page, '/media');
  await library(page).getByRole('button', { name: /Squat depth/ }).click();
  await expect(sheet(page).locator('video')).toHaveAttribute('src', /sign\/media\/ws-1\/m1/);
  await expect(sheet(page)).toContainText('Squats on Wednesday 30 December, for all clients');
  await sheet(page).getByLabel('Name').fill('Deep squat');
  await sheet(page).getByRole('button', { name: 'Save' }).click();
  await expect(sheet(page).getByRole('heading', { name: 'Deep squat' })).toBeVisible();
  await sheet(page).getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(sheet(page)).toContainText('It is used in 1 place');
  await sheet(page).getByRole('button', { name: 'Keep it' }).click();
  expect(state.media).toHaveLength(3);
  await sheet(page).getByRole('button', { name: 'Delete', exact: true }).click();
  await sheet(page).getByRole('button', { name: 'Delete it everywhere' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(library(page).getByRole('button', { name: /Deep squat/ })).toHaveCount(0);
  expect(saved(state).media).toEqual(['m2']);
});

test('a coach writes tips with styles and adds media to a section, and a copy keeps them', async ({ page }) => {
  const state = await serve(page, 'coach');
  shelf(state);
  state.workout_parts.push(part('p1'));
  await signIn(page, `/day?day=${DAY}`);
  await page.getByRole('button', { name: 'More for Squats' }).click();
  await sheet(page).getByRole('button', { name: 'Tips for them None' }).click();
  const box = sheet(page).getByRole('textbox', { name: 'Tips for them' });
  await expect(sheet(page).getByRole('group', { name: 'Text style' })).toHaveCount(0);
  await box.fill('Stay low');
  await box.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(5, 8));
  await sheet(page).getByRole('button', { name: 'Bold' }).click();
  await expect(box).toHaveValue('Stay **low**');
  await expect(box).toBeFocused();
  await sheet(page).getByRole('button', { name: 'Italic' }).click();
  await expect(box).toHaveValue('Stay **_low_**');
  await sheet(page).getByRole('button', { name: 'Line' }).click();
  await page.keyboard.type('Watch this');
  await box.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(el.value.length - 4, el.value.length));
  await sheet(page).getByRole('button', { name: 'Link', exact: true }).click();
  await sheet(page).getByLabel('Address of the link').fill('http://a.b');
  await page.keyboard.press('Enter');
  await expect(sheet(page).getByRole('alert')).toContainText('https');
  await sheet(page).getByLabel('Address of the link').fill('example.com/v');
  await page.keyboard.press('Enter');
  await expect(box).toHaveValue('Stay **_low_**\n---\nWatch [this](https://example.com/v)');
  await noSideScroll(page);
  await done(page).last().click();
  await expect(sheet(page).getByRole('button', { name: 'Tips for them Stay low' })).toBeFocused();

  await sheet(page).getByRole('button', { name: 'Pictures and videos None' }).click();
  await sheet(page).getByRole('button', { name: 'Choose or add' }).click();
  await sheet(page).getByRole('checkbox', { name: /Squat depth/ }).click();
  await sheet(page).getByRole('checkbox', { name: /Damper/ }).click();
  await sheet(page).getByRole('button', { name: 'Add new' }).click();
  await picker(page).setInputFiles({ name: 'Box.png', mimeType: 'image/png', buffer: PICTURE });
  await expect(sheet(page).getByRole('checkbox', { name: /Box/ })).toBeChecked();
  await done(page).last().click();
  await sheet(page).getByRole('button', { name: 'Move Damper up' }).click();
  await sheet(page).getByRole('button', { name: 'Take Box out' }).click();
  await done(page).last().click();
  await expect(sheet(page).getByRole('button', { name: 'Pictures and videos 2' })).toBeVisible();
  await sheet(page).getByRole('button', { name: /^Copy to/ }).click();

  if (phone()) await page.getByRole('button', { name: 'What they see' }).click();
  const seen = page.locator('.pile.still');
  await expect(seen.getByRole('region', { name: 'Tips' })).toContainText('Tips');
  await expect(seen.locator('strong em')).toHaveText('low');
  await expect(seen.getByRole('link', { name: /Damper/ })).toBeVisible();
  if (phone()) await sheet(page).getByRole('button', { name: 'Close' }).click();
  await done(page).click();
  await expect(page).toHaveURL(/\/plan/);
  await expect(page.locator('.part').first().getByRole('img', { name: 'Tips' })).toBeVisible();
  const both = state.workout_parts as unknown as Part[];
  expect(both.map((p) => [p.day, p.media, p.tips])).toEqual([DAY, '2026-12-31'].map((d) => [d, ['m3', 'm1'], 'Stay **_low_**\n---\nWatch [this](https://example.com/v)']));
});

test('a client sees tips and media before the start, large and safe', async ({ page }) => {
  const state = await serve(page, 'client');
  shelf(state);
  state.workout_parts.push(part('p1', { tips: '**Slow** down. <img src=x onerror=alert(1)> [x](javascript:alert(1)) [good](https://example.com/)', media: ['m2', 'm1', 'm3'], note: 'Old note\nsecond line' }));
  await signIn(page, '/today');
  const card = page.locator('.card.strength');
  await expect(card.getByRole('img', { name: 'Tips' })).toBeVisible();
  await expect(card.getByRole('img', { name: 'Pictures and videos' })).toBeVisible();
  await expect(card).toContainText('Old note\nsecond line');
  await card.getByRole('button', { name: 'Start' }).click();
  // On a small screen too, what to do is there in full and the button stays in reach.
  if (phone()) await page.setViewportSize({ width: 360, height: 640 });
  await expect(sheet(page).getByText('second line')).toBeInViewport({ ratio: 1 });
  await expect(sheet(page).getByRole('button', { name: 'Start' })).toBeInViewport({ ratio: 1 });
  const tips = sheet(page).getByRole('region', { name: 'Tips' });
  await expect(tips.locator('strong')).toHaveText('Slow');
  await expect(tips).toContainText('<img src=x onerror=alert(1)> [x](javascript:alert(1))');
  await expect(tips.locator('img')).toHaveCount(0);
  await expect(tips.getByRole('link')).toHaveCount(1);
  for (const link of [tips.getByRole('link', { name: 'good' }), sheet(page).getByRole('link', { name: /Damper/ })]) {
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', /noopener/);
  }
  await noSideScroll(page);
  await sheet(page).getByRole('button', { name: /Sled lanes/ }).click();
  await expect(sheet(page).getByRole('img', { name: 'Sled lanes' })).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(sheet(page).getByRole('heading', { name: 'Squat depth' })).toBeVisible();
  const video = sheet(page).locator('video');
  await video.evaluate((v: HTMLVideoElement) => { v.muted = true; return v.play(); });
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(0);
  await sheet(page).getByRole('button', { name: 'Close' }).click();
  await sheet(page).getByRole('button', { name: 'Start' }).click();
  await expect(sheet(page).getByRole('button', { name: 'Log set 1' })).toBeVisible();
  await sheet(page).getByRole('button', { name: 'See the tips, pictures and videos' }).click();
  await expect(tips).toBeVisible();
});

test('a section can be only something to look at', async ({ page }) => {
  const state = await serve(page, 'client');
  shelf(state);
  state.workout_parts.push(part('p1', { kind: 'cooldown', name: 'Hips', items: [], media: ['m1'] }));
  await signIn(page, '/today');
  await page.locator('.card.cooldown').getByRole('button', { name: 'Start' }).click();
  await expect(sheet(page).getByRole('button', { name: /Squat depth/ })).toBeVisible();
  await sheet(page).getByRole('button', { name: 'Mark as done' }).click();
  await expect.poll(() => state.part_logs.length).toBe(1);
  // The library itself is only for coaches.
  await page.goto('/media');
  await expect(page).toHaveURL(/\/today/);
});
