import { expect, test, type Page } from '@playwright/test';
import { serve, signIn, type State } from './server.ts';

const phone = () => test.info().project.name === 'phone';
const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(500); // Lets the motion finish.
  await page.screenshot({ path: `test-results/shots/${test.info().project.name}-${name}.png` });
};
const noSideScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
// A Wednesday.
const DAY = '2026-12-30';
const ws = { workspace_id: 'ws-1' };
/** Back squats are done. */
function squats(state: State, user_id: string) {
  state.workout_parts.push({ id: 'squat', ...ws, user_id: null, team_id: null, day: DAY, position: 1, kind: 'strength', name: 'Back squat', note: '', minutes: 20, score: 'done', archived_at: null, items: [{ id: 'a', exercise_id: 'e1', name: 'Back Squat', sets: 1, reps: '5', pct: null, kg: 80, rest: null }] });
  const own = { ...ws, user_id, part_id: 'squat', day: DAY, done_at: `${DAY}T09:00:00Z` };
  state.set_logs.push({ ...own, item_id: 'a', exercise_id: 'e1', set_no: 1, kg: 80, reps: 5 });
  state.part_logs.push({ ...own, seconds: null, rounds: null, reps: null });
}
/** What Mihai sent with his back squat. */
function lift(state: State) {
  squats(state, 'user-2');
  state.messages.push({ id: 'm1', ...ws, client_id: 'user-2', sender_id: 'user-2', body: 'The last set was hard', part_id: 'squat', created_at: `${DAY}T09:20:00Z` });
  state.media.push({ id: 'v1', ...ws, message_id: 'm1', kind: 'video', name: '', url: null, path: 'ws-1/v1', type: 'video/quicktime', size: 18_000_000, seconds: 18, arrived: true, made_by: 'user-2', created_at: `${DAY}T09:20:00Z` });
}
const picture = async (page: Page) => {
  const url = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [800, 600];
    const pen = canvas.getContext('2d')!;
    pen.fillStyle = '#4a78dd';
    pen.fillRect(0, 0, 800, 600);
    pen.fillStyle = '#ffeaa6';
    pen.fillRect(300, 150, 200, 300);
    return canvas.toDataURL('image/png');
  });
  return { name: 'rack.png', mimeType: 'image/png', buffer: Buffer.from(url.split(',')[1]!, 'base64') };
};
const video = (size = 9_000_000) => ({ name: 'IMG_1.MOV', mimeType: 'video/quicktime', buffer: Buffer.alloc(size, 7) });
const file = (page: Page) => page.getByLabel('Add a picture or video');
const comments = (page: Page) => page.getByRole('region', { name: 'Comments' });

test.beforeEach(({ page }) => page.clock.install({ time: new Date(`${DAY}T12:00:00Z`) }));

test('a client sends a picture with a comment, opens it large and deletes it', async ({ page }) => {
  const state = await serve(page, 'client');
  squats(state, 'user-1');
  // Pictures on the page never use a blob: address, which the published app blocks.
  await signIn(page);
  await page.getByRole('button', { name: /^. Back squat/ }).click();
  await page.getByRole('button', { name: 'Say something about Back squat' }).click();
  await file(page).setInputFiles(await picture(page));
  await expect(comments(page).locator('.on-its-way img')).toHaveAttribute('src', /^data:image\/jpeg/);
  await comments(page).getByRole('textbox').fill('Is this high enough?');
  await shot(page, 'media-picked');
  await noSideScroll(page);
  await comments(page).getByRole('button', { name: 'Send' }).click();
  await expect(comments(page).locator('.own')).toContainText('Is this high enough?');
  await expect.poll(() => state.media).toMatchObject([{ kind: 'picture', type: 'image/jpeg', arrived: true, made_by: 'user-1' }]);
  expect(state.messages).toMatchObject([{ body: 'Is this high enough?', part_id: 'squat' }]);
  expect(state.media[0]!.message_id).toBe(state.messages[0]!.id);

  await comments(page).getByRole('button', { name: 'Open Picture' }).click();
  await expect(page.getByRole('dialog', { name: 'Picture' }).getByRole('img', { name: 'Picture' })).toBeVisible();
  await page.getByRole('dialog', { name: 'Picture' }).getByRole('button', { name: 'Close' }).click();
  await comments(page).getByRole('button', { name: 'Delete the picture' }).click();
  await page.getByRole('dialog', { name: 'Delete this picture?' }).getByRole('button', { name: 'Delete the picture' }).click();
  await expect(comments(page).getByRole('button', { name: 'Open Picture' })).toHaveCount(0);
  await expect(comments(page)).toContainText('Is this high enough?');
  expect(state.media).toEqual([]);
});

test('a video waits for a signal and goes on where it stopped', async ({ page }) => {
  const state = await serve(page, 'client');
  await signIn(page, '/messages');
  let pieces = 0;
  let broken = true;
  await page.route('**/upload/resumable/**', (route) => {
    if (route.request().method() !== 'PATCH') return broken ? route.abort() : route.fallback();
    pieces += 1;
    return broken && pieces > 1 ? route.abort() : route.fallback();
  });
  await file(page).setInputFiles(video());
  await expect(page.locator('.write .on-its-way')).toContainText('Video');
  await page.getByRole('button', { name: 'Send' }).click();
  // The words are there already: for a file alone the app writes one itself, and the page doesn't repeat it.
  await expect.poll(() => state.messages.map((m) => m.body)).toEqual(['Video']);
  const going = page.getByRole('group', { name: 'Video, not sent yet' });
  await expect(going).toContainText('Waiting for a signal, 6 of 9 MB sent');
  await expect(going.getByRole('progressbar')).toBeVisible();
  await expect(page.locator('.bubble')).toHaveCount(0);
  await noSideScroll(page);
  await shot(page, 'media-waiting');
  broken = false;
  await going.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('button', { name: 'Open Video' })).toBeVisible();
  await expect(going).toHaveCount(0);
  expect(state.media).toMatchObject([{ kind: 'video', arrived: true }]);
  expect(state.messages).toHaveLength(1);
});

test('a file that can not be sent says why, and nothing goes', async ({ page }) => {
  const state = await serve(page, 'client');
  await signIn(page, '/messages');
  await page.getByRole('textbox').fill('Look');
  await file(page).setInputFiles({ name: 'plan.pdf', mimeType: 'application/pdf', buffer: Buffer.from('x') });
  await expect(page.getByRole('alert')).toHaveText('Pick a picture, or a video in MP4, MOV or WebM.');
  await file(page).setInputFiles({ name: 'broken.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('x') });
  await expect(page.getByRole('alert')).toContainText("This picture can't be opened here");
  await shot(page, 'media-refused');
  await expect(page.getByRole('textbox')).toHaveValue('Look');
  expect(state.messages).toEqual([]);
});

test('a video the server refuses can be tried again or removed', async ({ page }) => {
  const state = await serve(page, 'client');
  await signIn(page, '/messages');
  await page.route('**/upload/resumable', (route) => route.fulfill({ status: 400, headers: { 'access-control-allow-origin': '*' }, body: 'no' }));
  await file(page).setInputFiles(video());
  await page.getByRole('button', { name: 'Send' }).click();
  const going = page.getByRole('group', { name: 'Video, not sent yet' });
  await expect(going).toContainText("It wasn't accepted");
  await expect(going.getByRole('button', { name: 'Try again' })).toBeVisible();
  await shot(page, 'media-not-accepted');
  await going.getByRole('button', { name: 'Remove the video' }).click();
  await expect(going).toHaveCount(0);
  await expect.poll(() => state.media).toEqual([]);
});

test('a client adds a video to how it went', async ({ page }) => {
  const state = await serve(page, 'client');
  squats(state, 'user-1');
  await signIn(page);
  await page.getByRole('button', { name: /How did it go/ }).click();
  const sheet = page.getByRole('dialog', { name: 'How did it go?' });
  await sheet.getByLabel('Picture or video').setInputFiles(video(3_000_000));
  await expect(sheet.getByRole('button', { name: 'Back squat' })).toHaveAttribute('aria-pressed', 'true');
  await noSideScroll(page);
  await sheet.getByRole('button', { name: 'Send to Ana' }).scrollIntoViewIfNeeded();
  await shot(page, 'feedback-media');
  await sheet.getByRole('button', { name: 'Send to Ana' }).click();
  await expect(page.getByText('Ana gets the video in your talk')).toBeVisible();
  await expect.poll(() => state.media).toMatchObject([{ kind: 'video', arrived: true }]);
  expect(state.messages).toMatchObject([{ body: 'Video', part_id: 'squat', client_id: 'user-1' }]);
  expect(state.feedback).toHaveLength(1);
});

test('a coach opens a video large beside the result and in the talk', async ({ page }) => {
  const state = await serve(page, 'coach');
  lift(state);
  await signIn(page, '/clients/user-2');
  await page.getByRole('main').getByRole('button', { name: /Back squat/ }).click();
  const thumb = comments(page).getByRole('button', { name: 'Open Video, 0:18' });
  await thumb.scrollIntoViewIfNeeded();
  await shot(page, 'result-media');
  await thumb.click();
  const large = page.getByRole('dialog', { name: 'Video' });
  await expect(large.locator('video')).toBeVisible();
  await expect.poll(() => large.locator('video').evaluate((v) => (v as HTMLVideoElement).videoWidth)).toBeGreaterThan(0);
  await shot(page, 'media-large');
  await page.goto('/inbox?who=user-2');
  await expect(page.locator('.talk').getByRole('button', { name: 'Open Video, 0:18' })).toBeVisible();
  if (phone()) await noSideScroll(page);
  await shot(page, 'inbox-media');
});

test('a video this browser can not play can be saved, and a coach can delete it', async ({ page }) => {
  const state = await serve(page, 'coach');
  lift(state);
  state.files.set('ws-1/v1', { type: 'video/quicktime', size: 4, got: 4, bytes: Buffer.from('nope') });
  await signIn(page, '/inbox?who=user-2');
  await page.getByRole('button', { name: 'Open Video, 0:18' }).click();
  const large = page.getByRole('dialog', { name: 'Video' });
  await expect(large.getByRole('link', { name: 'Save the video' })).toHaveAttribute('href', /download=Video\.mov/);
  await shot(page, 'media-cant-play');
  await large.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Delete the video' }).click();
  await page.getByRole('dialog', { name: 'Delete this video?' }).getByRole('button', { name: 'Delete the video' }).click();
  await expect(page.getByRole('button', { name: 'Open Video, 0:18' })).toHaveCount(0);
  expect(state.media).toEqual([]);
  await expect(page.locator('.bubble').getByText('The last set was hard')).toBeVisible();
});
