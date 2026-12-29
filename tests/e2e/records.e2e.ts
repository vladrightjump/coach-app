import { expect, test, type Page } from '@playwright/test';
import { addDays, dayMonth, today } from '../../src/lib/days.ts';
import { serve, signIn, type State } from './server.ts';

const phone = () => test.info().project.name === 'phone';
const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(600); // Lets the motion finish.
  await page.screenshot({ path: `test-results/shots/${test.info().project.name}-${name}.png` });
};
const noSideScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
const MAX = 'weight|1||';
const DAY = today();
const ago = (days: number) => addDays(DAY, -days);
let n = 0;
const add = (state: State, exercise_id: string, key: string, value: number, day: string, more = {}) =>
  void state.records.push({ id: `r${n++}`, workspace_id: 'ws-1', user_id: 'user-1', exercise_id, key, value, day, part_id: null, item_id: null, set_no: null, set_best: false, created_at: `${day}T08:00:00Z`, ...more });
const best = (state: State, kg: number, user_id = 'user-1') => void state.best_lifts.push({ workspace_id: 'ws-1', user_id, exercise_id: 'e1', kg, updated_at: `${ago(30)}T08:00:00Z` });
const row = (state: State) => state.exercises.push({ ...state.exercises[0], id: 'row', name: 'RowErg', synonyms: ['Rower'], kind: 'engine', equipment: 'machine', measure: 'distance_time' });
const records = (page: Page) => page.getByRole('region', { name: 'Records' });

test('a client sees records in groups, opens a lift and reads the plates', async ({ page }) => {
  const state = await serve(page, 'client');
  row(state);
  state.exercises.find((e) => e.id === 'e4')!.measure = 'time';
  best(state, 100);
  add(state, 'e1', MAX, 97.5, ago(40));
  add(state, 'e1', MAX, 100, DAY);
  add(state, 'row', 'time|2000 m||', 492, ago(30));
  add(state, 'e4', 'hold|||', 60, ago(60));
  add(state, 'e4', 'hold|||', 75, ago(30));
  await signIn(page, '/progress');
  await expect(records(page).getByRole('heading', { level: 3 })).toHaveText(['Lifts', 'Running and ergs', 'Gymnastics']);
  await expect(records(page).getByRole('button', { name: /Back Squat/ })).toContainText(/New this week.*100 kg.*2.5 kg up/);
  await expect(records(page).getByRole('button', { name: /Plank/ })).toContainText('15 s longer');
  await expect(page.getByRole('searchbox')).toHaveCount(0);
  await shot(page, 'records');
  await noSideScroll(page);

  await records(page).getByRole('button', { name: /Back Squat/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Back Squat' });
  await expect(sheet.getByText(`2.5 kg up since ${dayMonth(ago(40))}`)).toBeVisible();
  await sheet.getByRole('button', { name: new RegExp(`${dayMonth(ago(40))}, 97.5 kg`) }).first().click();
  await expect(sheet.getByRole('img', { name: '25, 5 and 2.5 kg on each side' })).toBeVisible();
  await sheet.getByRole('radio', { name: '50% 50 kg' }).check();
  await expect(sheet.getByRole('img', { name: '15 kg on each side' })).toBeVisible();
  await sheet.getByRole('button', { name: '15 kg', exact: true }).click();
  await expect(sheet.getByRole('img', { name: '15 and 2.5 kg on each side' })).toBeVisible();
  await shot(page, 'record');
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);

  await records(page).getByRole('button', { name: /RowErg, 2000 m/ }).click();
  const time = page.getByRole('dialog', { name: 'RowErg, 2000 m' });
  await expect(time.getByText(`One result so far, ${dayMonth(ago(30))}`)).toBeVisible();
  await expect(time.locator('.bars')).toHaveCount(0);
  await expect(time.getByRole('row', { name: '80% 2:34 10:15' })).toBeVisible();
  await shot(page, 'record-row');
});

test('a wrong result is deleted, also without a signal, and the best goes back', async ({ page }) => {
  const state = await serve(page, 'client');
  best(state, 100);
  add(state, 'e1', MAX, 100, ago(30));
  add(state, 'e1', MAX, 200, ago(1));
  state.best_lifts[0]!.kg = 200;
  await signIn(page, '/progress');
  await records(page).getByRole('button', { name: /Back Squat/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Back Squat' });
  await expect(sheet.getByRole('heading', { name: 'Percent of the best, 200 kg' })).toBeVisible();
  state.offline = true;
  await sheet.getByRole('button', { name: /Delete 200 kg/ }).click();
  await sheet.getByRole('button', { name: 'Keep it' }).click();
  await expect(sheet.getByRole('button', { name: /Delete 200 kg/ })).toBeFocused();
  await page.keyboard.press('Enter');
  await sheet.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(sheet.getByRole('heading', { name: 'Percent of the best, 100 kg' })).toBeVisible();
  expect(state.best_lifts[0]!.kg).toBe(200);
  // One more result with its day, also kept on the phone.
  await sheet.getByRole('button', { name: 'Add a result' }).click();
  await sheet.getByRole('button', { name: 'More kilograms' }).click();
  await sheet.getByLabel('Day').fill(addDays(DAY, 1));
  await sheet.getByRole('button', { name: 'Save 102.5 kg' }).click();
  await expect(sheet.getByRole('alert')).toHaveText('Pick today or an earlier day.');
  await sheet.getByLabel('Day').fill(ago(3));
  await sheet.getByRole('button', { name: 'Save 102.5 kg' }).click();
  await expect(sheet.getByRole('heading', { name: 'Percent of the best, 102.5 kg' })).toBeVisible();
  state.offline = false;
  await page.evaluate(() => dispatchEvent(new Event('online')));
  await expect.poll(() => [state.best_lifts[0]!.kg, ...state.records.map((r) => [r.value, r.day])]).toEqual([102.5, [100, ago(30)], [102.5, ago(3)]]);
});

test('someone without records adds the first one, and deletes it again', async ({ page }) => {
  const state = await serve(page, 'client');
  row(state);
  await signIn(page, '/progress');
  await page.getByRole('button', { name: 'Add your first record' }).click();
  const sheet = page.getByRole('dialog', { name: 'Add a record' });
  await sheet.getByRole('combobox').fill('rower 5 km');
  await sheet.getByRole('option', { name: /RowErg/ }).click();
  await sheet.getByRole('textbox', { name: 'minutes' }).fill('21');
  await sheet.getByRole('textbox', { name: 'seconds' }).fill('30');
  await shot(page, 'record-add');
  await sheet.getByRole('button', { name: 'Save 21:30' }).click();
  await expect(records(page).getByRole('button', { name: /RowErg, 5000 m/ })).toContainText('21:30');
  await expect.poll(() => state.records[0]).toMatchObject({ user_id: 'user-1', exercise_id: 'row', key: 'time|5000 m||', value: 1290, day: DAY });
  await records(page).getByRole('button', { name: /RowErg/ }).click();
  await page.getByRole('button', { name: /Delete 21:30/ }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Add your first record' })).toBeVisible();
  await expect.poll(() => state.records).toEqual([]);
});

test('a long list of records can be searched', async ({ page }) => {
  const state = await serve(page, 'client');
  row(state);
  for (let i = 0; i < 11; i++) add(state, `x${i}`, MAX, 40 + i, ago(20));
  add(state, 'row', 'time|2000 m||', 492, ago(30));
  await signIn(page, '/progress');
  await page.getByRole('searchbox', { name: 'Search records' }).fill('rower 2000');
  await expect(records(page).getByRole('listitem')).toHaveCount(1);
  await expect(records(page).getByRole('button', { name: /RowErg/ })).toBeVisible();
  await page.getByRole('searchbox').fill('swim');
  await expect(page.getByRole('heading', { name: 'No record fits' })).toBeVisible();
});

test('a test that is corrected or removed offline gives the right best, and its record can go too', async ({ page }) => {
  const state = await serve(page, 'client');
  best(state, 100);
  const item = { id: 'a', name: 'Back Squat', exercise_id: 'e1', sets: null, reps: '1', pct: null, kg: null, rest: null, test: 'weight' };
  state.workout_parts.push({ id: 't1', workspace_id: 'ws-1', user_id: null, team_id: null, day: DAY, position: 1, kind: 'test', name: 'Test', note: '', minutes: 20, score: 'done', format: null, own_day: false, archived_at: null, items: [item, { ...item, id: 'b', name: 'Plank', exercise_id: 'e4', reps: '', test: 'hold' }] });
  await signIn(page, '/today');
  const loaded = page.waitForResponse((r) => r.url().includes('/rest/v1/records?'));
  await page.getByRole('button', { name: 'Save your results' }).click();
  await loaded;
  state.offline = true;
  await page.getByRole('spinbutton', { name: 'kilograms' }).fill('120');
  await page.getByRole('button', { name: 'Save 120 kg' }).click();
  await expect(page.getByText('120 kg is your new best in Back Squat')).toBeVisible();
  await page.getByRole('button', { name: /Back Squat/ }).last().click();
  await page.getByRole('spinbutton', { name: 'kilograms' }).fill('95');
  await page.getByRole('button', { name: 'Save 95 kg' }).click();
  await expect(page.getByText('Your best in Back Squat is 100 kg again')).toBeVisible();
  await page.getByRole('button', { name: /Back Squat/ }).last().click();
  await page.getByRole('spinbutton', { name: 'kilograms' }).fill('110');
  await page.getByRole('button', { name: 'Save 110 kg' }).click();
  await expect(page.getByText('110 kg is your new best in Back Squat')).toBeVisible();
  // The record of that test goes before it was ever sent. What they did in the workout stays.
  await page.keyboard.press('Escape');
  await page.getByRole('link', { name: 'Progress' }).click();
  await records(page).getByRole('button', { name: /Back Squat/ }).click();
  await page.getByRole('button', { name: /Delete 110 kg/ }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Percent of the best, 100 kg' })).toBeVisible();
  state.offline = false;
  await page.evaluate(() => dispatchEvent(new Event('online')));
  await expect.poll(() => [state.set_logs[0]?.value, state.best_lifts[0]!.kg, state.records.map((r) => r.value)]).toEqual([110, 100, [100]]);
});

test('the coach sees and changes the records of a client', async ({ page }) => {
  const state = await serve(page, 'coach');
  best(state, 70, 'user-2');
  await signIn(page, '/clients/user-2');
  await expect(page.getByRole('heading', { name: 'Best lifts' })).toHaveCount(0);
  await records(page).getByRole('button', { name: /Back Squat/ }).click();
  await page.getByRole('button', { name: 'Add a result' }).click();
  await page.getByRole('button', { name: 'More kilograms' }).click();
  await page.getByRole('button', { name: 'Save 72.5 kg' }).click();
  await expect(page.getByRole('heading', { name: 'Percent of the best, 72.5 kg' })).toBeVisible();
  await expect.poll(() => state.records.at(-1)).toMatchObject({ user_id: 'user-2', value: 72.5, day: DAY });
  await page.keyboard.press('Escape');
  await expect(records(page).getByRole('button', { name: /Back Squat/ })).toContainText('2.5 kg up');
  await shot(page, 'client-records');
  await noSideScroll(page);
  if (phone()) await page.setViewportSize({ width: 360, height: 740 });
  await noSideScroll(page);
});
