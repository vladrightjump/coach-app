import { expect, test } from '@playwright/test';
import { serve, signIn } from './server.ts';

// A Wednesday, so there are days before and after it in the week.
const DAY = '2026-12-30';
const TOMORROW = '2026-12-31';
const item = (id: string, exercise_id: string, name: string) => ({ id, exercise_id, name, sets: null, reps: '10', pct: null, kg: null, rest: null });
const part = (id: string, more: object = {}) => ({ id, workspace_id: 'ws-1', user_id: null, team_id: null, day: DAY, position: 1, kind: 'strength', name: id, note: '', minutes: 20, score: 'done', format: null, items: [], own_day: false, archived_at: null, ...more });

test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date(`${DAY}T10:00:00`)); });

test('a day asks how it went once it has come or is trained early, and its week checks it off', async ({ page }) => {
  const state = await serve(page, 'client');
  state.workout_parts.push(part('p1', { kind: 'warm_up' }), part('p2', { position: 2 }), part('p3', { day: TOMORROW }));
  await signIn(page, '/today');
  const markDone = page.locator('.fold[data-open=true]').getByRole('button', { name: 'Mark as done' });
  const asks = page.getByRole('button', { name: /How did it go/ });
  await expect(asks).toBeVisible();
  await markDone.click();
  await expect(page.getByRole('button', { name: 'Wednesday 30 December', exact: true })).toBeVisible();
  await markDone.click();
  await expect(page.getByRole('button', { name: 'Wednesday 30 December, done' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'All done. How did it go?' })).toBeVisible();

  await page.getByRole('button', { name: 'Thursday 31 December' }).click();
  await expect(markDone).toBeVisible();
  await expect(asks).toHaveCount(0);
  await markDone.click();
  await expect(asks).toBeVisible();
});

test('the app says there is no connection when there is none, not while it is sending', async ({ page }) => {
  const state = await serve(page, 'client');
  state.workout_parts.push(part('p1'), part('p2', { position: 2 }));
  await signIn(page, '/today');
  let answer = () => {};
  const answered = new Promise<void>((ok) => { answer = ok; });
  await page.route('**/rest/v1/part_logs**', async (route) => { if (route.request().method() === 'POST') await answered; return route.fallback(); });
  const markDone = page.locator('.fold[data-open=true]').getByRole('button', { name: 'Mark as done' });
  const notice = page.getByText('No connection');
  await markDone.click();
  await expect(page.getByRole('button', { name: 'Not done yet' })).toHaveCount(1);
  await expect(notice).toHaveCount(0);
  answer();
  await expect.poll(() => state.part_logs.length).toBe(1);
  state.offline = true;
  await markDone.click();
  await expect(notice).toBeVisible();
  state.offline = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(notice).toHaveCount(0);
  expect(state.part_logs).toHaveLength(2);
});

test('a rest day leads to the next workout', async ({ page }) => {
  const state = await serve(page, 'client');
  state.workout_parts.push(part('p1', { day: TOMORROW }));
  await signIn(page, '/today');
  await page.getByRole('button', { name: 'See Thursday' }).press('Enter');
  await expect(page.getByRole('button', { name: 'Thursday 31 December' })).toBeFocused();
  await expect(page.getByRole('heading', { name: 'Thursday' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Mark as done' })).toBeVisible();
});

test('an exercise without a video says so and leads to the coach', async ({ page }) => {
  const state = await serve(page, 'client');
  state.workout_parts.push(part('p1', { items: [item('a', 'e1', 'Back Squat'), item('b', 'e2', 'Front Squat')] }));
  await signIn(page, '/today');
  await page.getByRole('button', { name: 'Back Squat', exact: false }).last().click();
  await expect(page.getByRole('dialog').getByRole('button', { name: /^Play/ })).toBeVisible();
  await expect(page.getByText("There's no video for this one yet.")).toHaveCount(0);
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Front Squat', exact: false }).last().click();
  await expect(page.getByText("There's no video for this one yet.")).toBeVisible();
  await page.getByRole('link', { name: 'Ask Ana how to do it' }).click();
  await expect(page.getByLabel('Write to Ana')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
