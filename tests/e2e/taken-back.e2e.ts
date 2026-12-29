import { expect, test, type Page } from '@playwright/test';
import { serve, signIn, type State } from './server.ts';

const DAY = '2026-12-30';
const ws = { workspace_id: 'ws-1' };
const BACK = { id: 'a', exercise_id: 'e1', name: 'Back Squat', sets: 2, reps: '5', pct: 80, kg: null, rest: null };
const part = (more = {}) => ({ id: 'p1', ...ws, user_id: null, team_id: null, day: DAY, position: 1, kind: 'strength', name: 'Squats', note: '', minutes: 20, effort: null, score: 'done', format: null, items: [BACK], own_day: false, archived_at: null, ...more });
const log = (more = {}) => ({ ...ws, part_id: 'p1', user_id: 'user-1', day: DAY, seconds: null, rounds: null, reps: null, score: null, value: null, words: null, capped: false, more: {}, done_at: `${DAY}T09:00:00Z`, ...more });
const set = (set_no: number, more = {}) => ({ ...ws, part_id: 'p1', user_id: 'user-1', item_id: 'a', exercise_id: 'e1', set_no, day: DAY, kg: 80, reps: 5, planned_kg: 80, done_at: `${DAY}T08:0${set_no}:00Z`, ...more });
const best = (state: State, kg: number) => state.best_lifts.push({ ...ws, user_id: 'user-1', exercise_id: 'e1', kg });
const sheet = (page: Page, name = 'Squats') => page.getByRole('dialog', { name });
const card = (page: Page, name: RegExp) => page.getByRole('button', { name });
const phone = () => test.info().project.name === 'phone';

test.beforeEach(({ page }) => page.clock.install({ time: new Date(`${DAY}T10:00:00`) }));

test('a section with sets can be not done again, and an undo brings it back', async ({ page }) => {
  const state = await serve(page, 'client');
  state.workout_parts.push(part());
  state.set_logs.push(set(1), set(2));
  state.part_logs.push(log());
  await signIn(page);
  await card(page, /Squats.*80 kg/).click();
  state.offline = true;
  await page.getByRole('button', { name: 'Not done yet' }).click();
  await expect(page.getByText("Squats isn't done any more. What you logged stays.")).toBeVisible();
  await expect(card(page, /Squats.*2 of 2 sets/)).toBeVisible();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(card(page, /Squats.*80 kg.*Done/)).toBeVisible();
  // From the session too, and without a signal it is sent later.
  await page.getByRole('button', { name: 'Change what you logged' }).click();
  await sheet(page).getByRole('button', { name: 'Not done yet' }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(card(page, /Squats.*2 of 2 sets/)).toBeVisible();
  expect(state.part_logs).toHaveLength(1);
  state.offline = false;
  await page.clock.runFor(16_000);
  await expect.poll(() => [state.part_logs.length, state.set_logs.length]).toEqual([0, 2]);
});

test('a section without its last set is not done, also without a signal', async ({ page }) => {
  const state = await serve(page, 'client');
  state.workout_parts.push(part());
  state.set_logs.push(set(1), set(2));
  state.part_logs.push(log());
  await signIn(page);
  await card(page, /Squats.*80 kg/).click();
  await page.getByRole('button', { name: 'Change what you logged' }).click();
  state.offline = true;
  const undo = sheet(page).getByRole('button', { name: 'Undo the last set' });
  await undo.click();
  await expect(sheet(page).getByRole('button', { name: 'Not done yet' })).toBeVisible();
  await undo.click();
  await expect(sheet(page).getByRole('button', { name: 'Not done yet' })).toHaveCount(0);
  await sheet(page).getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('button', { name: 'Log sets' })).toBeVisible();
  await expect(card(page, /Squats.*Done/)).toHaveCount(0);
  state.offline = false;
  await page.clock.runFor(16_000);
  await expect.poll(() => [state.part_logs.length, state.set_logs.length]).toEqual([0, 0]);
});

test('a time is taken back only after a question', async ({ page }) => {
  const state = await serve(page, 'client');
  state.workout_parts.push(part({ name: 'Engine', kind: 'engine', score: 'time', items: [] }));
  state.part_logs.push(log({ seconds: 978 }));
  await signIn(page);
  await card(page, /Engine.*16:18/).click();
  await page.getByRole('button', { name: 'Change what you logged' }).click();
  await sheet(page, 'Engine').getByRole('button', { name: 'Not done yet' }).click();
  const ask = sheet(page, 'Take back your result?');
  await expect(ask).toContainText("16:18 goes away with the cheers for it, and Engine isn't done any more.");
  await ask.getByRole('button', { name: 'Keep my result' }).click();
  await expect(ask).toHaveCount(0);
  await expect(sheet(page, 'Engine')).toBeVisible();
  expect(state.part_logs).toHaveLength(1);
  await sheet(page, 'Engine').getByRole('button', { name: 'Not done yet' }).click();
  await ask.getByRole('button', { name: 'Take it back' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Save your time' })).toBeVisible();
  await expect.poll(() => state.part_logs.length).toBe(0);
});

test('a swipe keeps the sheet open once a score or a comment is typed', async ({ page }) => {
  test.skip(!phone(), 'Only phones close a sheet with a swipe');
  const state = await serve(page, 'client');
  state.workout_parts.push(part({ name: 'Engine', kind: 'engine', score: 'time', items: [] }));
  state.part_logs.push(log({ seconds: 978 }));
  await signIn(page);
  await card(page, /Engine.*16:18/).click();
  const open = sheet(page, 'Engine');
  const change = page.getByRole('button', { name: 'Change what you logged' });
  const swipe = async () => {
    await open.evaluate(async (d) => { d.scrollTop = 0; await Promise.all(d.getAnimations().map((a) => { a.finish(); return a.finished; })); });
    const box = (await open.getByRole('heading', { name: 'Engine' }).boundingBox())!;
    await page.mouse.move(box.x + 20, box.y + 5);
    await page.mouse.down();
    for (let y = 20; y <= 260; y += 40) await page.mouse.move(box.x + 20, box.y + y);
    await page.mouse.up();
    await page.clock.runFor(500);
  };
  await change.click();
  await open.getByRole('textbox', { name: 'minutes' }).fill('15');
  await swipe();
  await expect(open.getByRole('textbox', { name: 'minutes' })).toHaveValue('15');
  await open.getByRole('button', { name: 'Close' }).click();
  await expect(open).toHaveCount(0);
  await change.click();
  await open.getByPlaceholder('Write to Ana').fill('My legs');
  await swipe();
  await expect(open.getByPlaceholder('Write to Ana')).toHaveValue('My legs');
  // Nothing is lost once it is sent.
  await open.getByRole('button', { name: /^Send/ }).click();
  await expect(open.getByPlaceholder('Write to Ana')).toHaveValue('');
  await swipe();
  await expect(open).toHaveCount(0);
});

test('a new best changes only what comes after it', async ({ page }) => {
  const state = await serve(page, 'client');
  best(state, 120);
  state.workout_parts.push(part(), part({ id: 'p2', position: 2, name: 'More squats' }));
  state.set_logs.push(set(1), set(2));
  state.part_logs.push(log());
  await signIn(page);
  await expect(page.getByText('2 × 5 at 95 kg, 80% of your best')).toBeVisible();
  await card(page, /^A\s?Squats/).click();
  await expect(page.getByText('2 × 5 at 80 kg, 80% of your best')).toBeVisible();
  await page.getByRole('button', { name: 'Change what you logged' }).click();
  await expect(sheet(page).getByText('2 × 5 at 80 kg, 80% of your best')).toBeVisible();
});

for (const [width, height] of [[390, 664], [375, 553]] as const) test(`the button for a set stays in its place at ${width} by ${height}`, async ({ page }) => {
  test.skip(!phone(), 'Phones only');
  await page.setViewportSize({ width, height });
  const state = await serve(page, 'client');
  best(state, 100);
  const plan = [60, 70, 80, 85].map((load) => ({ reps: '5', by: 'pct', load }));
  state.workout_parts.push(part({ items: [{ ...BACK, sets: 3 }, { ...BACK, id: 'b', name: 'Front Squat', sets: 4, reps: '5', pct: null, plan }] }));
  await signIn(page);
  await page.getByRole('button', { name: 'Log sets' }).click();
  const main = sheet(page).locator('.log');
  const place = async () => { await page.clock.runFor(800); await expect(main).toBeInViewport({ ratio: 1 }); return (await main.boundingBox())!; };
  await place();
  const before = await place();
  await main.click();
  await expect(sheet(page).getByRole('button', { name: 'Skip to the next exercise' })).toBeInViewport({ ratio: 1 });
  expect(await place()).toEqual(before);
  await sheet(page).getByRole('button', { name: 'Skip to the next exercise' }).click();
  expect(await place()).toEqual(before);
  await main.click();
  expect(await place()).toEqual(before);
  await expect(sheet(page).locator('[aria-current=step]')).toBeInViewport({ ratio: 0.8 });
});

test('the day after is tomorrow only today', async ({ page }) => {
  const state = await serve(page, 'client');
  for (const [i, day] of ['2026-12-28', '2026-12-29', DAY, '2026-12-31'].entries()) {
    state.workout_parts.push(part({ id: `d${i}`, day, name: `Work ${i}` }));
    state.part_logs.push(log({ part_id: `d${i}`, day }));
  }
  await signIn(page);
  await expect(page.getByText('Tomorrow: Work 3')).toBeVisible();
  await page.goto('/today?day=2026-12-28');
  await expect(page.getByText('Tuesday: Work 1')).toBeVisible();
});

test('a client finds the way back from the exercises, and an empty one says so', async ({ page }) => {
  const state = await serve(page, 'client');
  state.exercises.find((e) => e.name === 'Plank')!.instructions = '';
  await signIn(page, '/exercises');
  await page.getByRole('searchbox', { name: 'Find an exercise' }).fill('plank');
  await page.locator('.rows .row').first().click();
  if (phone()) expect((await page.getByRole('dialog').boundingBox())!.height).toBeLessThan(400);
  await expect(page.getByText('There is no video and no note for this exercise yet.')).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('link', { name: 'Back to you' }).click();
  await expect(page.getByRole('heading', { name: 'You', exact: true })).toBeVisible();
});

test('someone new finds the way back from "I already have an account"', async ({ page }) => {
  const state = await serve(page, 'client', false);
  state.invites.push({ id: 'i1', name: 'Mihai', expires_at: '2027-01-11T10:00:00Z', token: 'f'.repeat(64) });
  await page.goto(`/join/${'f'.repeat(64)}`);
  await page.getByRole('button', { name: 'I already have an account' }).click();
  await expect(page.getByLabel('Choose a password')).toHaveCount(0);
  await page.getByRole('button', { name: "I'm new here" }).click();
  await expect(page.getByLabel('Choose a password')).toBeVisible();
});
