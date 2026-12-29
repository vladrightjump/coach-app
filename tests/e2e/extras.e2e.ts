import { expect, test, type Page } from '@playwright/test';
import { serve, signIn, type State } from './server.ts';

const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(600); // Lets the motion finish.
  await page.screenshot({ path: `test-results/shots/${test.info().project.name}-${name}.png` });
};
const noSideScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
const NOW = new Date('2026-12-30T10:00:00');
const ws = { workspace_id: 'ws-1' };
const MAIN = { id: 'main', name: 'As written', about: '' };
let n = 0;
const item = (name: string, reps: string, more = {}) => ({ id: `i${n++}`, exercise_id: 'e1', name, sets: null, reps, pct: null, kg: null, rest: null, ...more });
const section = (day: string, position: number, name: string, items: object[], more = {}) => ({ id: `p${n++}`, ...ws, user_id: null, team_id: null, day, position, kind: 'strength', name, note: '', minutes: 20, effort: 7, score: 'done', format: null, items, versions: [], own_day: false, archived_at: null, ...more });
const choose = async (page: Page, name: string) => { await page.getByRole('button', { name: 'More', exact: true }).click(); await page.getByRole('menuitem', { name }).click(); };
/** Notes each time the page asks to print, because a browser under test shows no window for it. */
const countPrints = (page: Page) => page.addInitScript(() => { Object.assign(window, { prints: 0, print: () => { (window as unknown as { prints: number }).prints++; } }); });
const paper = (page: Page) => page.locator('.print-week');
const pagesIn = (pdf: Buffer) => pdf.toString('latin1').match(/\/Type\s*\/Page\b(?!s)/g)?.length;
/** What sticks out of its column on paper. */
const cut = (page: Page) => page.evaluate(() => [...document.querySelectorAll('.print-week :is(td, section, p, h2, h3)')].filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent));

test.beforeEach(({ page }) => page.clock.install({ time: NOW }));

test('a coach prints the week of one person with their own weights, versions and tips', async ({ page }) => {
  await countPrints(page);
  const state = await serve(page, 'coach');
  state.best_lifts.push({ ...ws, user_id: 'user-2', exercise_id: 'e1', kg: 100, updated_at: '2026-12-01T10:00:00Z' });
  state.records.push({ id: 'r1', ...ws, user_id: 'user-2', exercise_id: 'x1', key: 'time|2000 m||', value: 480, day: '2026-12-01', part_id: null, item_id: null, set_no: null, set_best: false, created_at: '2026-12-01T10:00:00Z' });
  const row = item('Row', '500 m', { exercise_id: 'x1', sets: 1, from: { exercise_id: 'x1', name: 'RowErg', key: 'time|2000 m||' }, plan: [{ reps: '500 m', by: 'record', load: 100 }] });
  state.workout_parts.push(
    section('2026-12-28', 1, 'Squats', [item('Back Squat', '5', { sets: 4, pct: 80 })], { tips: 'Sit **between** your heels' }),
    section('2026-12-28', 2, 'Engine', [row], { kind: 'engine', versions: [MAIN, { id: 'easier', name: 'Easier', about: '', items: [item('Bike', '12 cal')] }] }),
    section('2027-01-03', 1, 'For Leo only', [], { user_id: 'user-9' }),
  );
  await signIn(page, '/plan?who=user-2');
  await choose(page, 'Print this week');
  await expect.poll(() => page.evaluate(() => (window as unknown as { prints: number }).prints)).toBe(1);
  await expect(paper(page).locator('h1')).toHaveText('Mihai');
  await expect(paper(page)).toContainText('28 December to 3 January');
  await expect(paper(page).locator('tr:nth-child(2) > th')).toHaveText(['Mon 28', 'Tue 29', 'Wed 30', 'Thu 31', 'Fri 1', 'Sat 2', 'Sun 3']);
  await expect(paper(page).locator('section')).toHaveText([/A Squats.*Back Squat 4\s×\s5 at 80\skg.*Tips: Sit between your heels/, /B Engine.*As written.*Row 500\sm at 2:00.*Easier.*Bike 12\scal/]);
  // On the screen nothing changed.
  await expect(paper(page)).not.toBeInViewport();
  await noSideScroll(page);
  const pdf = await page.pdf({ preferCSSPageSize: true, path: `test-results/shots/${test.info().project.name}-week.pdf` });
  expect(pagesIn(pdf)).toBe(1);
  // Another week is not on that page.
  await page.getByRole('button', { name: 'Week after' }).click();
  await expect(paper(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await expect(page.getByRole('menuitem', { name: 'Training phases' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Print this week' })).toHaveCount(0);
});

test('a full week prints on two pages, with nothing cut off', async ({ page }) => {
  await countPrints(page);
  const state = await serve(page, 'coach');
  const long = 'Single-Arm-Overhead-Kettlebell-Walking-Lunge';
  for (let d = 0; d < 7; d++) {
    const day = new Date(Date.UTC(2026, 11, 28 + d)).toISOString().slice(0, 10);
    for (let p = 1; p <= 6; p++) state.workout_parts.push(section(day, p, `Section ${p}`, Array.from({ length: 5 }, (_, i) => item(i === 2 ? long : `Exercise ${i}`, '8-10', { sets: 4, kg: 22.5 })), { note: 'Rest two minutes.\nStay easy.', tips: 'Breathe out on the way up.', kind: ['warm_up', 'strength', 'engine', 'easy', 'cooldown', 'test'][p - 1] }));
  }
  await signIn(page, '/plan');
  await choose(page, 'Print this week');
  await expect(paper(page).locator('h1')).toHaveText('All clients');
  await expect(paper(page).locator('section')).toHaveCount(42);
  await page.emulateMedia({ media: 'print' });
  expect(await cut(page)).toEqual([]);
  const pdf = await page.pdf({ preferCSSPageSize: true, path: `test-results/shots/${test.info().project.name}-full-week.pdf` });
  expect(pagesIn(pdf)).toBe(2);
});

/** Leo coaches here too, and Sofia has a link. */
const more = (state: State) => {
  state.people.push({ user_id: 'user-9', name: 'Leo', role: 'coach', level: 1, joined_at: '2026-03-01T00:00:00Z' });
  state.invites.push({ id: 'i-sofia', name: 'Sofia', role: 'coach', expires_at: '2027-01-08T10:00:00Z', program_id: null }, { id: 'i-radu', name: 'Radu', expires_at: '2027-01-08T10:00:00Z', program_id: null });
};
const coaches = (page: Page) => page.locator('.coaches');

test('a coach invites another coach, and hears first what they will see', async ({ page, baseURL }) => {
  const state = await serve(page, 'coach');
  await signIn(page, '/you');
  await page.getByRole('button', { name: 'Invite a coach' }).click();
  const sheet = page.getByRole('dialog', { name: 'Invite a coach' });
  await expect(sheet.getByText(/They see every client/)).toBeVisible();
  expect(state.invites).toHaveLength(0);
  await shot(page, 'invite-coach');
  await sheet.getByLabel('Their name').fill('Sofia');
  await sheet.getByRole('button', { name: 'Make a link' }).click();
  await expect(sheet.getByRole('heading', { name: 'Send this to Sofia' })).toBeVisible();
  await expect(sheet.getByTestId('invite-link')).toHaveText(`${baseURL}/join/${'a'.repeat(64)}`);
  expect(state.invites).toMatchObject([{ name: 'Sofia', role: 'coach', program_id: null }]);
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(coaches(page).getByRole('button', { name: /Sofia/ })).toBeVisible();
});

test('a coach renews and cancels the invite of a coach, who is not among the clients', async ({ page }) => {
  const state = await serve(page, 'coach');
  more(state);
  await signIn(page, '/clients');
  await expect(page.getByRole('button', { name: /Radu/ })).toBeVisible();
  await expect(page.getByText('Sofia')).toHaveCount(0);
  await page.getByRole('link', { name: 'You', exact: true }).click();
  await expect(coaches(page).getByText('Radu')).toHaveCount(0);
  await coaches(page).getByRole('button', { name: /Sofia.*Has a link until 8 January/ }).click();
  await page.getByRole('button', { name: 'Make a new link' }).click();
  await expect(page.getByTestId('invite-link')).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  await coaches(page).getByRole('button', { name: /Sofia/ }).click();
  await page.getByRole('button', { name: 'Cancel the invite' }).click();
  await expect(coaches(page).getByText('Sofia')).toHaveCount(0);
  expect(state.invites.map((i) => i.name)).toEqual(['Radu']);
});

test('a coach removes another one after a question, and never the first', async ({ page }) => {
  const state = await serve(page, 'coach');
  more(state);
  await signIn(page, '/you');
  await expect(coaches(page).getByRole('listitem').first()).toHaveText(/Ana \(you\).*First coach/);
  await expect(coaches(page).getByRole('button', { name: /Ana/ })).toHaveCount(0);
  await coaches(page).scrollIntoViewIfNeeded();
  await shot(page, 'coaches');
  await noSideScroll(page);
  await coaches(page).getByRole('button', { name: /Leo/ }).click();
  await expect(page.getByRole('heading', { name: 'Remove Leo?' })).toBeVisible();
  expect(state.people.map((p) => p.name)).toContain('Leo');
  await page.getByRole('button', { name: 'Remove Leo' }).click();
  await expect(coaches(page).getByText('Leo')).toHaveCount(0);
  expect(state.people.map((p) => p.name)).toEqual(['Ana', 'Mihai']);
});

test('someone who joins as a coach reads what they get', async ({ page }) => {
  await serve(page, 'coach', false);
  await page.goto(`/join/${'c'.repeat(64)}`);
  await expect(page.getByRole('heading', { name: 'Hi Leo' })).toBeVisible();
  await expect(page.getByText("You're joining Ana's coaching as a coach. You'll see every client")).toBeVisible();
  await expect(page.getByText('Your coach will see')).toHaveCount(0);
  await shot(page, 'join-coach');
});

test('a new coach has three first steps, which go away when they are done', async ({ page }) => {
  const state = await serve(page, 'coach');
  state.people.splice(1);
  await signIn(page, '/plan');
  const steps = page.getByRole('region', { name: 'Three first steps' });
  await expect(steps.getByRole('listitem')).toHaveText([/Write a day/, /Invite someone/, /They join/]);
  await shot(page, 'first-steps-plan');
  await noSideScroll(page);
  await steps.getByRole('link', { name: 'Write a day' }).click();
  await expect(page).toHaveURL(/\/day\?day=2026-12-30/);
  state.workout_parts.push(section('2026-12-30', 1, 'Core', [item('Plank', '45 s')]));
  await page.goto('/clients');
  await expect(steps.getByRole('listitem').first()).toHaveText(/Write a day, done/);
  await shot(page, 'first-steps-clients');
  await steps.getByRole('button', { name: 'Invite someone' }).click();
  await page.getByLabel('Their name').fill('Radu');
  await page.getByRole('button', { name: 'Make a link' }).click();
  await expect(page.getByTestId('invite-link')).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(steps.getByRole('listitem').nth(1)).toHaveText(/Invite someone, done/);
  state.people.push({ user_id: 'user-3', name: 'Radu', role: 'client', level: 1, joined_at: '2026-12-30T10:00:00Z' });
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Teams' })).toBeVisible();
  await expect(steps).toHaveCount(0);
});

test('the page of a day says what the phase wants from it', async ({ page }) => {
  const state = await serve(page, 'coach');
  state.phases.push({ id: 'ph', ...ws, user_id: 'user-2', team_id: null, name: 'Build', first_day: '2026-12-28', last_day: '2027-01-24', weekly_load: null, focus: { 3: ['run', 'core'] } });
  await signIn(page, '/day?day=2026-12-30&who=user-2');
  await expect(page.getByText('Focus: run, core')).toBeVisible();
  await shot(page, 'day-focus');
  await page.goto('/day?day=2026-12-30');
  await expect(page.getByRole('heading', { name: 'Wednesday', exact: true })).toBeVisible();
  await expect(page.getByText('Focus:')).toHaveCount(0);
});
