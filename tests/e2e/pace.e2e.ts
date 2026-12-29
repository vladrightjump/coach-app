import { expect, test, type Page } from '@playwright/test';
import { withPlan, type From, type Item } from '../../src/lib/workout.ts';
import { serve, signIn, type State } from './server.ts';

const phone = () => test.info().project.name === 'phone';
const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(600); // Lets the motion finish.
  await page.screenshot({ path: `test-results/shots/${test.info().project.name}-${name}.png` });
};
const noSideScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
const DAY = '2026-12-30';
const ROW = 'time|2000 m||';
const MAX = 'weight|1||';
const item = (id: string, exercise_id: string, name: string, sets: number, reps: string, load?: number, from?: Partial<From>): Item => {
  const plain: Item = { id, exercise_id, name, sets, reps, pct: null, kg: null, rest: null };
  return from ? { ...withPlan(plain, Array.from({ length: sets }, () => ({ reps, by: 'record', load: load! }))), from: { exercise_id, name, key: ROW, ...from } } : plain;
};
const part = (items: Item[], more = {}) => ({ id: 'p1', workspace_id: 'ws-1', user_id: null, team_id: null, day: DAY, position: 1, kind: 'engine', name: 'Intervals', note: '', minutes: 20, effort: null, score: 'done', format: null, items, own_day: false, archived_at: null, ...more });
const record = (state: State, exercise_id: string, key: string, value: number, user_id = 'user-1') => state.records.push({ id: `r${state.records.length}`, workspace_id: 'ws-1', user_id, exercise_id, key, value, day: '2026-12-01', part_id: null, item_id: null, set_no: null, set_best: false, created_at: '2026-12-01T10:00:00Z' });
const equipped = (state: State) => {
  const more = { synonyms: [], muscles: [], instructions: '', archived_at: null };
  state.exercises.push({ id: 'row', name: 'RowErg', kind: 'engine', equipment: 'machine', measure: 'distance_time', ...more }, { id: 'pull', name: 'Pull-Up', kind: 'strength', equipment: 'pull-up bar', measure: 'reps', ...more });
};
const card = (page: Page, name: string) => page.getByRole('region', { name: 'Intervals' }).getByRole('listitem').filter({ hasText: name }).first();
const picker = (page: Page) => page.getByRole('dialog', { name: 'Count from which record?' });
const items = (state: State) => state.workout_parts[0]!.items as Item[];

test.beforeEach(({ page }) => page.clock.install({ time: new Date(`${DAY}T10:00:00`) }));

test('a coach plans a part of a record, and sees the time of each person', async ({ page }) => {
  const state = await serve(page, 'coach');
  equipped(state);
  state.workout_parts.push(part([item('a', 'row', 'RowErg', 6, '500 m'), item('b', 'e2', 'Front Squat', 3, '5')]));
  record(state, 'row', ROW, 420, 'user-2');
  record(state, 'e1', MAX, 100, 'user-2');
  await signIn(page, `/day?day=${DAY}`);
  const row = card(page, 'RowErg');
  await row.getByRole('button', { name: 'Pace of RowErg in: No pace' }).click();
  await shot(page, 'pace-menu');
  await row.getByRole('option', { name: /^% of another record/ }).click();
  await expect(picker(page).getByRole('region', { name: 'RowErg' }).getByRole('button', { name: /^2000 m for time 1 person has it/ })).toBeVisible();
  await expect(picker(page).getByRole('region', { name: 'Other records people have' })).toContainText('Back Squat, 1 rep max');
  await shot(page, 'pace-picker');
  await noSideScroll(page);
  await picker(page).getByRole('button', { name: /^2000 m for time/ }).click();
  await expect(picker(page)).toHaveCount(0);
  await row.getByRole('textbox', { name: 'Pace', exact: true }).fill('85');
  await expect(row).toContainText('Counts from RowErg, 2000 m');
  // A front squat counts from the back squat, for one set only.
  const squat = card(page, 'Front Squat');
  await squat.getByRole('button', { name: 'Set each one' }).click();
  await squat.getByRole('button', { name: /^Weight of set 3 in/ }).click();
  await squat.getByRole('option', { name: /^% of another record/ }).click();
  await picker(page).getByRole('button', { name: /^Back Squat, 1 rep max/ }).click();
  await expect(picker(page)).toHaveCount(0);
  await squat.getByRole('textbox', { name: 'Weight of set 3' }).fill('60');
  await shot(page, 'pace-cards');
  await noSideScroll(page);
  if (phone()) await page.getByRole('button', { name: 'What they see' }).click();
  const seen = phone() ? page.getByRole('dialog', { name: 'What they see' }) : page.getByRole('complementary', { name: 'What they see' });
  await expect(seen).toContainText('6 × 500 m at 85% of 2000 m row');
  await seen.getByRole('button', { name: 'Mihai', exact: true }).click();
  await expect(seen).toContainText('6 × 500 m at 2:04');
  await expect(seen.getByRole('list', { name: 'Sets of Front Squat' }).getByRole('listitem').nth(2)).toHaveText('5 reps60 kg');
  await shot(page, 'pace-seen');
  if (phone()) await seen.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect.poll(() => items(state)[0]).toMatchObject({ from: { exercise_id: 'row', name: 'RowErg', key: ROW }, plan: Array(6).fill({ reps: '500 m', by: 'record', load: 85 }) });
  expect(items(state)[1]).toMatchObject({ from: { exercise_id: 'e1', name: 'Back Squat', key: MAX }, plan: [{ by: null }, { by: null }, { by: 'record', load: 60 }] });
  // The plan of one person has their time too, and nothing of it is saved.
  await page.goto(`/plan?day=${DAY}&who=user-2`);
  await expect(page.getByRole('link', { name: /Intervals/ })).toContainText('6 × 500 m at 2:04');
  expect(JSON.stringify(state.workout_parts)).not.toContain('told');
});

test('another exercise can be found by name and distance, and taking the percent away forgets the record', async ({ page }) => {
  const state = await serve(page, 'coach');
  equipped(state);
  state.workout_parts.push(part([item('a', 'pull', 'Pull-Up', 3, '8')]));
  await signIn(page, `/day?day=${DAY}`);
  const pull = card(page, 'Pull-Up');
  const choose = async (name: RegExp) => { await pull.getByRole('button', { name: /^Weight of Pull-Up in/ }).click(); await pull.getByRole('option', { name }).click(); };
  await choose(/^% of another record/);
  await picker(page).getByRole('combobox', { name: 'Another exercise or distance' }).fill('row 3000 m');
  await page.keyboard.press('Enter');
  await expect(pull).toContainText('Counts from RowErg, 3000 m');
  // Chosen again, it asks again. The record says how many reps.
  await choose(/^% of another record/);
  await picker(page).getByRole('button', { name: /^Max reps Nobody/ }).click();
  await expect(pull.getByRole('textbox', { name: 'Reps' })).toHaveValue('');
  await choose(/^Kilograms/);
  await expect(pull).not.toContainText('Counts from');
  await pull.getByRole('textbox', { name: 'Weight', exact: true }).fill('10');
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect.poll(() => items(state)[0]).toMatchObject({ kg: 10 });
  expect(items(state)[0]!.from).toBeUndefined();
});

test('a client is asked for a missing record, and sees the time it makes', async ({ page }) => {
  const state = await serve(page, 'client');
  equipped(state);
  state.workout_parts.push(part([item('a', 'row', 'RowErg', 6, '500 m', 85, {}), item('b', 'row', 'RowErg', 1, '2000 m', 80, {})]));
  await signIn(page);
  await expect(page.getByText('6 × 500 m at 85% of 2000 m row')).toBeVisible();
  await shot(page, 'pace-missing');
  await page.getByRole('button', { name: 'What is your best 2000 m row?' }).first().click();
  const ask = page.getByRole('dialog', { name: 'What is your best 2000 m row?' });
  await ask.getByRole('textbox', { name: 'minutes' }).fill('7');
  await ask.getByRole('textbox', { name: 'seconds' }).fill('00');
  await expect(ask).toContainText('500 m today2:04');
  await shot(page, 'pace-ask');
  await noSideScroll(page);
  state.offline = true;
  await ask.getByRole('button', { name: 'Save 7:00' }).click();
  await expect(page.getByText('6 × 500 m at 2:04, 85% of your best 2000 m row')).toBeVisible();
  await expect(page.getByText('2000 m at 8:45, 2:11 per 500 m')).toBeVisible();
  await expect(page.getByRole('button', { name: /^What is your best/ })).toHaveCount(0);
  await shot(page, 'pace-today');
  state.offline = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect.poll(() => state.records).toMatchObject([{ exercise_id: 'row', key: ROW, value: 420, day: DAY }]);
  if (phone()) return;
  await page.goto('/today?view=week');
  await expect(page.getByRole('button', { name: /Intervals/ })).toContainText('6 × 500 m at 2:04');
  await page.getByRole('button', { name: /Intervals/ }).click();
  await expect(page.getByRole('dialog', { name: 'Intervals' })).toContainText('2000 m at 8:45, 2:11 per 500 m');
});

test('sets that count from a record are logged with their own weight and reps', async ({ page }) => {
  const state = await serve(page, 'client');
  equipped(state);
  state.workout_parts.push(part([item('a', 'e2', 'Front Squat', 2, '5', 60, { exercise_id: 'e1', name: 'Back Squat', key: MAX }), item('b', 'pull', 'Pull-Up', 2, '', 60, { key: 'reps|||' })], { kind: 'strength' }));
  record(state, 'pull', 'reps|||', 25);
  await signIn(page);
  await page.getByRole('button', { name: 'Log sets' }).click();
  const session = page.getByRole('dialog', { name: 'Intervals' });
  await session.getByRole('button', { name: 'What is your best back squat?' }).click();
  const ask = page.getByRole('dialog', { name: 'What is your best back squat?' });
  await ask.getByRole('spinbutton', { name: 'kilograms' }).fill('100');
  await expect(ask).toContainText('5 reps today60 kg');
  await ask.getByRole('button', { name: 'Save 100 kg' }).click();
  await expect(session).toContainText('60% of your best back squat');
  await expect(session.getByRole('spinbutton', { name: 'kilograms' })).toHaveValue('60');
  await shot(page, 'pace-session');
  await session.getByRole('button', { name: 'Log set 1' }).click();
  await session.getByRole('button', { name: /Pull-Up/ }).click();
  await expect(session.getByRole('spinbutton', { name: 'kilograms' })).toHaveCount(0);
  await expect(session.getByRole('spinbutton', { name: 'reps' })).toHaveValue('15');
  await session.getByRole('button', { name: 'Log set 1' }).click();
  await expect.poll(() => state.set_logs.map((s) => [s.item_id, s.kg, s.reps, s.planned_kg])).toEqual([['a', 60, 5, 60], ['b', null, 15, null]]);
});
