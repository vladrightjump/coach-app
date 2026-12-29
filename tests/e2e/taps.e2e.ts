import { expect, test, type Locator, type Page } from '@playwright/test';
import { serve, signIn, type State } from './server.ts';

const DAY = '2026-12-30';
const item = (id: string, exercise_id: string, name: string, more: object = {}) => ({ id, exercise_id, name, sets: null, reps: '', pct: null, kg: null, rest: null, ...more });
const part = (id: string, more: object = {}) => ({ id, workspace_id: 'ws-1', user_id: null, team_id: null, day: DAY, position: 1, kind: 'strength', name: id, note: '', minutes: 20, score: 'done', format: null, items: [], own_day: false, archived_at: null, ...more });
/** Two taps on the same spot, as fast as a finger that bounces. */
async function tapTwice(page: Page, button: Locator) {
  await page.waitForTimeout(700); // The sheet stands still.
  const box = (await button.boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.click(x, y);
  await page.waitForTimeout(150);
  await page.mouse.click(x, y);
}

test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date(`${DAY}T10:00:00`)); });

/** A squat and a row, both with a result from before, so the next step can be saved right away. */
function tests(state: State) {
  state.workout_parts.push(part('t1', { kind: 'test', name: 'Test', items: [item('a', 'e1', 'Back Squat', { test: 'weight', reps: '1' }), item('b', 'e4', 'Plank', { test: 'hold' }), item('c', 'e3', 'Wall Ball', { test: 'reps' })] }));
  const old = { workspace_id: 'ws-1', user_id: 'user-1', part_id: 't0', day: '2026-11-02', set_no: 1, planned_kg: null, done_at: '2026-11-02T10:00:00Z' };
  state.set_logs.push({ ...old, item_id: 'a', exercise_id: 'e1', kg: 100, reps: 1, test: 'weight|1||', value: 100 }, { ...old, item_id: 'b', exercise_id: 'e4', kg: null, reps: null, test: 'hold|||', value: 60 });
}
const logged = (state: State, id: string) => state.set_logs.filter((s) => s.part_id === id).map((s) => s.item_id);

test('a second tap on Save never saves the next test', async ({ page }) => {
  const state = await serve(page, 'client');
  tests(state);
  await signIn(page, `/today?day=${DAY}`);
  await page.getByRole('button', { name: 'Save your results' }).click();
  const sheet = page.getByRole('dialog', { name: 'Test' });
  await tapTwice(page, sheet.getByRole('button', { name: 'Save 100 kg' }));
  await expect(sheet.getByRole('heading', { name: 'Plank' })).toBeVisible();
  await page.waitForTimeout(600);
  await expect.poll(() => logged(state, 't1')).toEqual(['a']);
  // One tap a moment later is meant.
  await sheet.getByRole('button', { name: 'Save 1:00' }).click();
  await expect(sheet.getByRole('heading', { name: 'Wall Ball' })).toBeVisible();
  await expect.poll(() => logged(state, 't1')).toEqual(['a', 'b']);
});

test('the keyboard saves one test after the other without waiting', async ({ page }) => {
  const state = await serve(page, 'client');
  tests(state);
  await signIn(page, `/today?day=${DAY}`);
  await page.getByRole('button', { name: 'Save your results' }).click();
  const sheet = page.getByRole('dialog', { name: 'Test' });
  await sheet.getByRole('button', { name: 'Save 100 kg' }).press('Enter');
  await sheet.getByRole('button', { name: 'Save 1:00' }).press('Enter');
  await expect(sheet.getByRole('heading', { name: 'Wall Ball' })).toBeVisible();
  await expect.poll(() => logged(state, 't1')).toEqual(['a', 'b']);
});

test('a second tap on Log set stays in the exercise', async ({ page }) => {
  const state = await serve(page, 'client');
  const sets = { sets: 3, reps: '5', kg: 40, rest: 60 };
  state.workout_parts.push(part('p1', { name: 'Lifts', items: [item('a', 'e1', 'Back Squat', sets), item('b', 'e3', 'Wall Ball', sets)] }));
  await signIn(page, `/today?day=${DAY}`);
  await page.getByRole('button', { name: 'Log sets' }).click();
  const sheet = page.getByRole('dialog', { name: 'Lifts' });
  const log = sheet.getByRole('button', { name: 'Log set 1' });
  await page.waitForTimeout(700);
  const before = (await log.boundingBox())!;
  await tapTwice(page, log);
  await expect(sheet.getByRole('heading', { name: 'Back Squat' })).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Skip to the next exercise' })).toBeVisible();
  // It stays under the finger, whatever it says.
  const after = (await sheet.getByRole('button', { name: /^(Rest|Log set 2)/ }).boundingBox())!;
  expect(Math.abs(after.y - before.y)).toBeLessThan(1);
  // On the last exercise it doesn't close the session either.
  await sheet.getByRole('button', { name: /Wall Ball/ }).click();
  await tapTwice(page, sheet.getByRole('button', { name: 'Log set 1' }));
  await page.waitForTimeout(500);
  await expect(sheet.getByRole('heading', { name: 'Wall Ball' })).toBeVisible();
  await expect.poll(() => logged(state, 'p1')).toEqual(['a', 'b']);
});

test('the exercise they are at shows in the row of exercises', async ({ page }) => {
  const state = await serve(page, 'client');
  const names = ['Back Squat', 'Wall Ball', 'Plank'];
  state.workout_parts.push(part('p1', { name: 'Long', items: Array.from({ length: 9 }, (_, i) => item(`i${i}`, ['e1', 'e3', 'e4'][i % 3]!, names[i % 3]!, { sets: 3, reps: '8', kg: 20 })) }));
  await signIn(page, `/today?day=${DAY}`);
  await page.getByRole('button', { name: 'Log sets' }).click();
  const sheet = page.getByRole('dialog', { name: 'Long' });
  const now = sheet.getByRole('group', { name: 'Exercise' }).locator('[aria-pressed=true]');
  for (const mark of ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7']) {
    await expect(now).toContainText(mark);
    await expect(now).toBeInViewport({ ratio: 1 });
    await page.waitForTimeout(600);
    await sheet.getByRole('button', { name: 'Log set 1' }).click();
    await sheet.getByRole('button', { name: 'Skip to the next exercise' }).click();
  }
});

test('without a connection every tab says so, and what was read before still shows', async ({ page, context }) => {
  const state = await serve(page, 'client');
  state.workout_parts.push(part('p1', { kind: 'engine', name: 'Engine', score: 'time', format: { type: 'for_time', rounds: null, cap: null } }));
  await signIn(page, `/today?day=${DAY}`);
  await expect(page.getByRole('button', { name: 'Save your time' })).toBeVisible();
  const tab = (name: string) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name });
  const offline = page.getByRole('status').filter({ hasText: 'No connection' });
  await context.setOffline(true);
  await tab('Group').click();
  await expect(page.getByRole('heading', { name: 'Group' })).toBeVisible();
  await expect(offline).toBeVisible();
  await tab('Progress').click();
  await expect(page.getByRole('heading', { name: 'Progress' })).toBeVisible();
  await tab('Today').click();
  await expect(page.getByRole('button', { name: 'Save your time' })).toBeVisible();
  await page.getByRole('button', { name: 'Week before' }).click();
  await expect(offline).toBeVisible();
  // It comes by itself.
  await context.setOffline(false);
  await tab('Group').click();
  await expect(page.getByRole('heading', { name: 'Engine' })).toBeVisible();
  await expect(page.getByText('No times yet')).toBeVisible();
  await tab('Today').click();
  await context.setOffline(true);
  await tab('Group').click();
  await expect(page.getByRole('heading', { name: 'Engine' })).toBeVisible();
  await expect(page.getByText('No times yet')).toBeVisible();
});

test('an invite starts in the name, and a space does not close it', async ({ page }) => {
  await serve(page, 'coach');
  await signIn(page, '/clients');
  await page.getByRole('button', { name: /^Invite/ }).first().click();
  const name = page.getByRole('dialog').getByLabel('Their name');
  await expect(name).toBeFocused();
  await page.keyboard.type('Ana Maria');
  await expect(name).toHaveValue('Ana Maria');
});
