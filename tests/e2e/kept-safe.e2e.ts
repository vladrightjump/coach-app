// What someone wrote or filmed gets there or is said to be lost, and nobody sees or loses what belongs to someone else.
import { expect, test, type Page } from '@playwright/test';
import { serve, signIn, type State } from './server.ts';

const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(500); // Lets the motion finish.
  await page.screenshot({ path: `test-results/shots/${test.info().project.name}-${name}.png` });
};
const noSideScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
const DAY = '2026-12-30';
const ws = { workspace_id: 'ws-1' };
const LEO = { user_id: 'user-3', name: 'Leo', role: 'coach', level: 1, joined_at: '2026-06-01T00:00:00Z' };
const wrote = (sender_id: string, client_id: string, body: string, time: string) => ({ id: `m-${body}`, ...ws, client_id, sender_id, body, part_id: null, created_at: `${DAY}T${time}:00Z` });
const video = () => ({ name: 'IMG_1.MOV', mimeType: 'video/quicktime', buffer: Buffer.alloc(9_000_000, 7) });
const send = async (page: Page) => {
  await page.getByLabel('Add a picture or video').setInputFiles(video());
  await page.getByRole('button', { name: 'Send' }).click();
};
const going = (page: Page) => page.getByRole('group', { name: 'Video, not sent yet' });
/** The files this device keeps. */
const onDevice = (page: Page) => page.evaluate(() => new Promise<number>((done) => {
  const asked = indexedDB.open('to-send');
  asked.onsuccess = () => {
    const all = asked.result.transaction('files').objectStore('files').getAllKeys();
    all.onsuccess = () => { done(all.result.length); asked.result.close(); };
  };
}));
const no = { status: 403, headers: { 'access-control-allow-origin': '*' }, json: { code: '42501', message: 'new row violates row-level security policy' } };
const team = (state: State, name: string) => {
  state.teams.push({ id: 't1', ...ws, name, chat: true, archived_at: null });
  state.team_members.push({ ...ws, team_id: 't1', user_id: 'user-1' });
};

test.beforeEach(({ page }) => page.clock.install({ time: new Date(`${DAY}T12:00:00Z`) }));

test('a second coach has a name in the talk and in the inbox', async ({ page }) => {
  const state = await serve(page, 'coach');
  state.people.push(LEO);
  state.messages.push(wrote('user-2', 'user-2', 'My knee hurts', '09:00'), wrote('user-3', 'user-2', 'Skip the squats', '09:10'));
  await signIn(page, '/inbox');
  await expect(page.getByRole('link', { name: /Mihai/ })).toContainText('Leo: Skip the squats');
  await page.goto('/inbox?who=user-2');
  await expect(page.locator('.talk li')).toHaveText([/Mihai.*My knee hurts/, /Leo.*Skip the squats/]);
  await shot(page, 'talk-two-coaches');
});
test('a client reads which coach wrote', async ({ page }) => {
  const state = await serve(page, 'client');
  team(state, 'Morning');
  state.people.push(LEO);
  state.messages.push(wrote('coach', 'user-1', 'Great depth', '09:00'), wrote('user-1', 'user-1', 'Thanks', '09:05'), wrote('user-3', 'user-1', 'Rest today', '09:10'), wrote('gone', 'user-1', 'Bye', '09:20'));
  await signIn(page, '/messages');
  await expect(page.getByRole('link', { name: /^A?\s*Ana/ })).toContainText('Another coach: Bye');
  await expect(page.getByRole('link', { name: /Morning/ })).toContainText('Morning, 2 coaches and 1 person');
  await shot(page, 'client-list-two-coaches');
  await page.goto('/messages?open=coach');
  await expect(page.locator('.talk li')).toHaveText([/Ana.*Great depth/, /^Thanks$/, /Leo.*Rest today/, /Another coach.*Bye/]);
  await noSideScroll(page);
  await page.goto('/messages?team=t1');
  await expect(page.getByText('2 coaches and 1 person can read this')).toBeVisible();
});
test('the next person in another tab sees nothing of the one before', async ({ page, context }) => {
  const other = await context.newPage();
  for (const tab of [page, other]) (await serve(tab, 'coach')).messages.push(wrote('user-2', 'user-2', 'My knee hurts', '09:00'));
  await signIn(page);
  await other.goto('/inbox');
  await expect(other.getByText('My knee hurts').first()).toBeVisible();
  await page.goto('/you');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await other.getByLabel('Email').fill('leo@example.com');
  // The server answers slowly, so what is on the page comes from the device.
  await other.route('**/rest/v1/messages*', () => {});
  await other.route('**/auth/v1/token*', (route) => {
    const id = Buffer.from(JSON.stringify({ sub: 'user-3', exp: 4102444800 })).toString('base64url');
    return route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { access_token: `e30.${id}.sig`, refresh_token: 'r', token_type: 'bearer', expires_in: 360000, expires_at: 4102444800, user: { id: 'user-3', aud: 'authenticated', role: 'authenticated', email: 'leo@example.com', app_metadata: {}, user_metadata: {}, created_at: `${DAY}T00:00:00Z` } } });
  });
  await other.getByLabel('Password').fill('correct-password');
  await other.getByRole('button', { name: 'Sign in' }).click();
  await other.getByRole('navigation', { name: 'Main' }).waitFor();
  await other.waitForTimeout(500);
  await expect(other.getByText('My knee hurts')).toHaveCount(0);
});

test('a phone without room says to keep the app open, and later that the video was lost', async ({ page }) => {
  await page.addInitScript(() => { IDBObjectStore.prototype.put = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
  const state = await serve(page, 'client');
  await signIn(page, '/messages');
  await page.route('**/upload/resumable**', (route) => route.abort());
  await send(page);
  await expect(going(page)).toContainText('Keep the app open until this is sent');
  await noSideScroll(page);
  await shot(page, 'media-no-room');
  state.media.forEach((m) => { m.created_at = `${DAY}T11:50:00Z`; });
  await page.reload();
  await expect(page.getByText('Video is on its way')).toBeVisible();
  state.media.forEach((m) => { m.created_at = `${DAY}T10:30:00Z`; });
  await page.reload();
  await expect(page.getByText("Video. It didn't arrive. Send it again.")).toBeVisible();
  await shot(page, 'media-lost');
});
test('a file goes away with a message the server refused', async ({ page }) => {
  await serve(page, 'client');
  await signIn(page, '/messages');
  for (const table of ['messages', 'media']) await page.route(`**/rest/v1/${table}*`, (route) => (route.request().method() === 'POST' ? route.fulfill(no) : route.fallback()));
  await send(page);
  await expect(page.getByText("Something you sent wasn't saved")).toBeVisible();
  await expect.poll(() => onDevice(page)).toBe(0);
  await expect(going(page)).toHaveCount(0);
});
test('signing out asks first when something is not sent, and then deletes it', async ({ page }) => {
  const state = await serve(page, 'client');
  await signIn(page, '/messages');
  await page.route('**/upload/resumable**', (route) => route.abort());
  await send(page);
  await expect(going(page)).toContainText('Waiting for a signal');
  await expect.poll(() => onDevice(page)).toBe(1);
  await page.goto('/you');
  await page.getByRole('button', { name: 'Sign out' }).click();
  const ask = page.getByRole('dialog', { name: 'Not everything is sent yet' });
  await shot(page, 'sign-out-unsent');
  await ask.getByRole('button', { name: 'Stay' }).click();
  await expect(ask).toHaveCount(0);
  expect(await onDevice(page)).toBe(1);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await ask.getByRole('button', { name: 'Sign out and delete it' }).click();
  await expect(page.getByLabel('Email')).toBeVisible();
  expect([await onDevice(page), state.media]).toEqual([0, []]);
});
test('signing out asks for words that wait for a signal too', async ({ page }) => {
  const state = await serve(page, 'client');
  await signIn(page, '/messages');
  await expect(page.getByRole('textbox')).toBeVisible();
  state.offline = true;
  await page.getByRole('textbox').fill('My knee hurts');
  await page.getByRole('button', { name: 'Send' }).click();
  await page.getByRole('link', { name: 'Back to today' }).click();
  await page.getByRole('link', { name: /^You/ }).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.getByRole('dialog', { name: 'Not everything is sent yet' }).getByRole('button', { name: 'Sign out and delete it' }).click();
  await expect(page.getByLabel('Email')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('outbox:user-1'))).toBe('[]');
});
test('a coach who is removed is told so while the app is open', async ({ page }) => {
  const state = await serve(page, 'coach');
  await signIn(page, '/clients');
  await expect(page.getByText('Mihai').first()).toBeVisible();
  Object.assign(state, { member: false, people: [] });
  await page.clock.runFor(3.5 * 60_000);
  await expect(page.getByRole('heading', { name: "You're not in a group yet" })).toBeVisible();
});
test('a coach who is removed is told so at the first save that is refused', async ({ page }) => {
  const state = await serve(page, 'coach');
  await signIn(page, '/clients');
  await page.getByRole('button', { name: 'New team' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Evening');
  await page.route('**/rest/v1/teams*', (route) => (route.request().method() === 'POST' ? route.fulfill(no) : route.fallback()));
  state.member = false;
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('heading', { name: "You're not in a group yet" })).toBeVisible();
});

test('a video whose address ended goes on with the new one', async ({ page }) => {
  const state = await serve(page, 'coach');
  state.media.push({ id: 'v1', ...ws, message_id: null, kind: 'video', name: 'Wall ball', url: null, path: 'ws-1/v1', type: 'video/mp4', size: 1, seconds: 2, arrived: true, made_by: 'user-1', created_at: `${DAY}T09:00:00Z` });
  let [asked, ended] = [0, false];
  await page.route('**/object/sign/media', (route) => route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: [{ path: 'ws-1/v1', signedURL: `/object/sign/media/ws-1/v1?token=t${++asked}`, error: null }] }));
  await page.route('**/object/sign/media/**', (route) => (ended && route.request().url().endsWith('t1') ? route.fulfill({ status: 400, body: 'expired' }) : route.fallback()));
  await signIn(page, '/media?open=v1');
  const player = page.locator('dialog video');
  await expect.poll(() => player.evaluate((v: HTMLVideoElement) => v.videoWidth)).toBeGreaterThan(0);
  for (let i = 0; i < 4; i++) { await page.clock.runFor(15 * 60_000); await page.waitForTimeout(100); }
  expect(asked).toBeGreaterThan(1);
  await expect(player).toHaveAttribute('src', /t1$/);
  ended = true;
  // The browser asks for a part it doesn't have yet, and is told no.
  await player.evaluate((v: HTMLVideoElement) => { v.currentTime = 1; v.dispatchEvent(new Event('error')); });
  await expect(player).toHaveAttribute('src', /t2$/);
  await expect.poll(() => player.evaluate((v: HTMLVideoElement) => v.currentTime)).toBe(1);
});
test('long names stay on the page of a team chat', async ({ page }) => {
  const state = await serve(page, 'client');
  team(state, 'T'.repeat(60));
  state.team_messages.push({ id: 'a', ...ws, team_id: 't1', sender_id: 'u9', sender_name: 'N'.repeat(80), body: 'Hi', created_at: `${DAY}T09:00:00Z` });
  await signIn(page, '/messages');
  await expect(page.getByText('TTT').first()).toBeVisible();
  await noSideScroll(page);
  await page.goto('/messages?team=t1');
  await expect(page.locator('.bubble')).toBeVisible();
  await noSideScroll(page);
  await shot(page, 'team-chat-long');
});
test('printing says that some sections are hidden from people', async ({ page }) => {
  const state = await serve(page, 'coach');
  const part = { id: 'p1', ...ws, user_id: null, team_id: null, day: DAY, position: 1, kind: 'strength', name: 'Squat', note: '', minutes: 20, score: 'done', archived_at: null, items: [], versions: [], format: null };
  state.workout_parts.push(part, { ...part, id: 'p2', position: 2, name: 'Surprise', visible_from: '2027-01-01T18:00:00Z' });
  await signIn(page, '/plan');
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await expect(page.getByRole('menuitem', { name: 'Print this week' })).toContainText("Also what people don't see yet");
  await shot(page, 'print-hidden');
});
test('a client who opens a link for a coach reads what to do', async ({ page }) => {
  await serve(page, 'client');
  await signIn(page, `/join/${'c'.repeat(64)}`);
  await expect(page.getByText('If you already train here, join with another email.')).toBeVisible();
  await page.route('**/rpc/accept_invite', (route) => route.fulfill({ status: 400, headers: { 'access-control-allow-origin': '*' }, json: { code: 'P0001', message: 'already_member' } }));
  await page.getByRole('button', { name: 'Join with this account' }).click();
  await expect(page.getByRole('alert')).toContainText("a client can't become a coach with it");
  await noSideScroll(page);
  await shot(page, 'join-client-as-coach');
  await page.getByRole('button', { name: 'Use another account' }).click();
  await expect(page.getByLabel('Choose a password')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});
test('every font is a file, because the security headers block one inside the styles', async ({ page }) => {
  await page.goto('/');
  const styles = await page.evaluate(async () => (await Promise.all([...document.querySelectorAll<HTMLLinkElement>('link[rel=stylesheet]')].map(async (l) => (await fetch(l.href)).text()))).join(''));
  expect([styles.includes('@font-face'), styles.includes('data:font')]).toEqual([true, false]);
});
