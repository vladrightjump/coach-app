import { expect, test, type Page } from '@playwright/test';
import { withPlan, type PlanSet } from '../../src/lib/workout.ts';
import { serve, signIn, type State } from './server.ts';

const phone = () => test.info().project.name === 'phone';
const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(600); // Lets the motion finish.
  await page.screenshot({ path: `test-results/shots/${test.info().project.name}-${name}.png` });
};
const noSideScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
const NOW = new Date('2026-12-30T10:00:00');
const DAY = '2026-12-30';

type Set = PlanSet;
const BACK = { id: 'a', exercise_id: 'e1', name: 'Back Squat', sets: 3, reps: '5', pct: null, kg: null, rest: null };
const squat = (plan?: Set[], more = {}) => ({ ...(plan ? withPlan(BACK, plan) : BACK), ...more });
const part = (more = {}) => ({ id: 'p1', workspace_id: 'ws-1', user_id: null, team_id: null, day: DAY, position: 1, kind: 'strength', name: 'Squats', note: '', minutes: 20, effort: null, score: 'done', format: null, items: [squat()], own_day: false, archived_at: null, ...more });
const RAMP: Set[] = [{ reps: '5', by: 'pct', load: 60 }, { reps: '3', by: 'pct', load: 75 }, { reps: '1', by: 'rpe', load: 8 }];
const best = (state: State) => state.best_lifts.push({ workspace_id: 'ws-1', user_id: 'user-1', exercise_id: 'e1', kg: 100 });
const lifted = (state: State, kg: number) => state.set_logs.push({ workspace_id: 'ws-1', user_id: 'user-1', part_id: 'old', item_id: 'a', exercise_id: 'e1', set_no: 1, day: '2026-12-23', kg, reps: 5 });
const saved = (state: State) => state.set_logs.filter((s) => s.part_id === 'p1').sort((a, b) => Number(a.set_no) - Number(b.set_no)).map((s) => [s.set_no, s.kg, s.reps, s.planned_kg]);
const session = (page: Page) => page.getByRole('dialog', { name: 'Squats' });
const kilos = (page: Page) => session(page).getByRole('spinbutton', { name: 'kilograms' });
async function log(page: Page, n: number) {
  await session(page).getByRole('button', { name: `Log set ${n}` }).click();
  const rest = session(page).getByRole('button', { name: /^Rest/ });
  if (await rest.count()) await rest.click();
}
const card = (page: Page) => page.getByRole('region', { name: 'Squats' }).getByRole('listitem').filter({ hasText: 'Back Squat' }).first();
const items = (state: State) => state.workout_parts[0]!.items as { sets: number; reps: string; pct: number | null; kg: number | null; plan?: Set[] }[];

test.beforeEach(({ page }) => page.clock.install({ time: NOW }));

test('a client sees and logs the weight of each set, also without a signal', async ({ page }) => {
  const state = await serve(page, 'client');
  state.workout_parts.push(part({ items: [squat(RAMP)] }));
  best(state);
  lifted(state, 82.5);
  await signIn(page);
  await expect(page.getByText('5 at 60 kg, 3 at 75 kg, 1 at RPE 8, last time 82.5 kg')).toBeVisible();
  await shot(page, 'sets-today');
  await noSideScroll(page);
  await page.getByRole('button', { name: 'Log sets' }).click();
  const rows = session(page).getByRole('list', { name: 'Sets' }).getByRole('listitem');
  await expect(rows).toHaveText([/Set 1.*5 reps.*60 kg/, /Set 2.*3 reps.*75 kg/, /Set 3.*1 rep.*RPE 8/]);
  await expect(kilos(page)).toHaveValue('60');
  state.offline = true;
  await log(page, 1);
  await expect(kilos(page)).toHaveValue('75');
  await session(page).getByRole('button', { name: 'More kilograms' }).click();
  await log(page, 2);
  // How hard it feels has no weight, so it starts from the last time.
  await expect(kilos(page)).toHaveValue('82.5');
  await expect(session(page).getByText('Stop when you could do 2 more')).toBeVisible();
  await shot(page, 'sets-session');
  await noSideScroll(page);
  await log(page, 3);
  await expect(rows).toHaveText([/60 kg/, /77.5 kg/, /82.5 kg/]);
  // A finished one can be changed.
  await rows.nth(0).getByRole('button').click();
  await expect(kilos(page)).toHaveValue('60');
  await session(page).getByRole('button', { name: 'Less reps' }).click();
  await session(page).getByRole('button', { name: 'Change set 1' }).click();
  await session(page).getByRole('button', { name: 'Finish' }).click();
  await expect(page.getByRole('button', { name: /Squats.*60, 77.5, 82.5 kg/ })).toBeVisible();
  expect(saved(state)).toEqual([]);
  state.offline = false;
  await page.clock.runFor(16_000);
  await expect.poll(() => saved(state)).toEqual([[1, 60, 4, 60], [2, 77.5, 3, 75], [3, 82.5, 1, null]]);
});

test('a client says their body weight once and then sees kilograms, also without a signal', async ({ page }) => {
  const state = await serve(page, 'client');
  state.workout_parts.push(part({ items: [squat([{ reps: '8', by: 'body', load: 50 }, { reps: '5', by: 'body', load: 75 }])] }));
  await signIn(page);
  await expect(page.getByText('8 at 50% of body weight')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Add your body weight/ })).toBeVisible();
  await page.getByRole('button', { name: 'Log sets' }).click();
  state.offline = true;
  await session(page).getByRole('button', { name: /^Add your body weight/ }).click();
  const weigh = page.getByRole('dialog', { name: 'Your body weight' });
  await weigh.getByRole('spinbutton', { name: 'kilograms' }).fill('80');
  await weigh.getByRole('button', { name: 'Save' }).click();
  await expect(weigh).toHaveCount(0);
  await expect(kilos(page)).toHaveValue('40');
  await expect(session(page).getByRole('button', { name: /^Add your body weight/ })).toHaveCount(0);
  await log(page, 1);
  await expect(kilos(page)).toHaveValue('60');
  expect(state.intake).toEqual([]);
  state.offline = false;
  await page.clock.runFor(16_000);
  await expect.poll(() => [state.intake[0]?.body_kg, saved(state)]).toEqual([80, [[1, 40, 8, 40]]]);
  await page.reload();
  await expect(page.getByText('8 at 40 kg, 5 at 60 kg')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Add your body weight/ })).toHaveCount(0);
});

test('a set the coach takes away leaves the ones logged before it', async ({ page }) => {
  const state = await serve(page, 'client');
  best(state);
  // There were four. The third is gone, and what was logged as the fourth has no set any more.
  state.workout_parts.push(part({ items: [squat(RAMP)] }));
  for (const [set_no, kg] of [[1, 62.5], [2, 75], [4, 90]]) state.set_logs.push({ workspace_id: 'ws-1', user_id: 'user-1', part_id: 'p1', item_id: 'a', exercise_id: 'e1', set_no, day: DAY, kg, reps: 5, planned_kg: null });
  await signIn(page);
  await page.getByRole('button', { name: 'Continue' }).click();
  const rows = session(page).getByRole('list', { name: 'Sets' }).getByRole('listitem');
  await expect(rows).toHaveText([/62.5 kg/, /75 kg/, /RPE 8/]);
  await expect(session(page).getByRole('button', { name: 'Log set 3' })).toBeVisible();
  await session(page).getByRole('button', { name: 'Undo the last set' }).click();
  await expect(session(page).getByRole('button', { name: 'Log set 2' })).toBeVisible();
  await expect.poll(() => saved(state).map(([n]) => n)).toEqual([1, 4]);
});

test('twelve sets fit on a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  const state = await serve(page, 'client');
  best(state);
  state.workout_parts.push(part({ items: [squat(Array.from({ length: 12 }, (_, i) => ({ reps: '5', by: 'pct' as const, load: 40 + i * 5, ...(i < 2 ? { warm: true } : {}) })))] }));
  await signIn(page);
  await noSideScroll(page);
  await page.getByRole('button', { name: 'Log sets' }).click();
  await expect(session(page).getByRole('list', { name: 'Sets' })).toContainText('Warm-up');
  await expect(session(page).getByRole('button', { name: 'Log set 1' })).toBeInViewport({ ratio: 1 });
  for (let n = 1; n <= 9; n++) await log(page, n);
  await expect(session(page).locator('[aria-current=step]')).toBeInViewport({ ratio: 0.9 });
  await shot(page, 'sets-twelve');
  await noSideScroll(page);
});

test('a coach writes sets as one line, opens them into rows and closes them again', async ({ page }) => {
  const state = await serve(page, 'coach');
  state.workout_parts.push(part());
  await signIn(page, `/day?day=${DAY}`);
  const row = card(page);
  const reps = row.getByRole('textbox', { name: 'Reps', exact: true });
  await reps.fill('5@60% 3@75% 1@RPE8');
  await reps.press('Enter');
  await expect(row.getByRole('textbox', { name: /^Reps of set/ })).toHaveCount(3);
  await expect(row.getByRole('button', { name: 'Weight of set 3 in: RPE' })).toBeVisible();
  // The same words are read in the search.
  if (phone()) await page.getByRole('region', { name: 'Squats' }).getByRole('button', { name: 'Add an exercise' }).click();
  const search = page.getByRole('combobox', { name: 'Add an exercise' });
  await search.fill('front squat 5@60% 3@75% 1@RPE8');
  await expect(page.getByRole('option').first()).toContainText('5 at 60%, 3 at 75%, 1 at RPE 8');
  await search.press('Enter');
  await expect(page.getByRole('region', { name: 'Squats' }).getByRole('list', { name: 'Sets of Front Squat' }).getByRole('listitem')).toHaveCount(3);
  await shot(page, 'sets-coach');
  await noSideScroll(page);
  if (phone()) await page.getByRole('button', { name: 'What they see' }).click();
  const seen = phone() ? page.getByRole('dialog', { name: 'What they see' }) : page.getByRole('complementary', { name: 'What they see' });
  await expect(seen.getByRole('list', { name: 'Sets of Back Squat' }).getByRole('listitem')).toHaveText([/5 reps.*60%/, /3 reps.*75%/, /1 rep.*RPE 8/]);
  await shot(page, 'sets-seen');
  if (phone()) await seen.getByRole('button', { name: 'Close' }).click();

  await row.getByRole('button', { name: 'All the same' }).click();
  await expect(row.getByRole('textbox', { name: 'Sets' })).toHaveValue('3');
  await expect(row.getByRole('textbox', { name: 'Weight' })).toHaveValue('60');
  await row.getByRole('textbox', { name: 'Sets' }).fill('4');
  const by = row.getByRole('button', { name: /^Weight of Back Squat in/ });
  await by.click();
  await shot(page, 'sets-menu');
  await expect(row.getByRole('option')).toHaveText([/% of best/, /% of another record/, /Kilograms/, /RPE/, /RIR/, /% of body weight/, /No weight/]);
  await row.getByRole('option', { name: /^RPE/ }).click();
  await row.getByRole('textbox', { name: 'Weight' }).fill('7,5');
  // How hard it feels also fits on one line.
  await expect(row.getByRole('button', { name: 'Set each one' })).toBeVisible();
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect.poll(() => items(state)[0]).toMatchObject({ sets: 4, reps: '5', pct: null, kg: null, plan: Array.from({ length: 4 }, () => ({ reps: '5', by: 'rpe', load: 7.5 })) });
  expect(items(state)[1]).toMatchObject({ plan: RAMP });
});

test('the settings of a section are short, with a page for the score', async ({ page }) => {
  const state = await serve(page, 'coach');
  state.workout_parts.push(part({ kind: 'engine', name: 'Row', score: 'time', items: [squat(undefined, { sets: null })] }), part({ id: 'p2', position: 2 }));
  await signIn(page, `/day?day=${DAY}`);
  await page.getByRole('button', { name: 'More for Row' }).click();
  const sheet = page.getByRole('dialog', { name: 'Row settings' });
  await shot(page, 'section-settings');
  await sheet.getByRole('button', { name: /^Score Time/ }).click();
  await sheet.getByRole('button', { name: 'Rounds and reps' }).click();
  await shot(page, 'section-score');
  await sheet.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(sheet.getByRole('button', { name: /^Score Rounds and reps/ })).toBeFocused();
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toHaveCount(0);
  // It stays when a number of the format changes, and goes back to the usual one with another format.
  await page.getByRole('region', { name: 'Row' }).getByRole('textbox', { name: 'Cap, min' }).fill('12');
  // Sets are logged one by one, and nothing is asked for all of it.
  await page.getByRole('button', { name: 'More for Squats' }).click();
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Score Only that it is done' })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect.poll(() => state.workout_parts.find((p) => p.id === 'p1')).toMatchObject({ score: 'rounds', format: { type: 'for_time', cap: 12 } });
});

test('a coach finds templates and known workouts in one list', async ({ page }) => {
  const state = await serve(page, 'coach');
  state.workout_parts.push(part());
  const { id: _, workspace_id: __, user_id: ___, team_id: ____, day: _____, archived_at: ______, ...loose } = part({ name: 'Heavy squats' });
  state.templates.push({ id: 't1', workspace_id: 'ws-1', kind: 'section', name: 'Heavy squats', length: 1, tags: [], archived_at: null, parts: [{ ...loose, offset: 0 }] });
  await signIn(page, `/day?day=${DAY}`);
  const open = () => page.getByRole('group', { name: 'Add a section' }).getByRole('button', { name: 'From your library' }).click();
  await open();
  const sheet = page.getByRole('dialog', { name: 'From your library' });
  await expect(sheet.getByRole('button', { name: /^Heavy squats/ })).toBeVisible();
  await expect(sheet.getByRole('button', { name: /^Karen/ })).toBeVisible();
  await shot(page, 'library-sheet');
  await sheet.getByRole('button', { name: 'CrossFit', exact: true }).click();
  await expect(sheet.getByRole('button', { name: /^Heavy squats/ })).toHaveCount(0);
  await sheet.getByRole('button', { name: 'All', exact: true }).click();
  await sheet.getByRole('searchbox').fill('back squat');
  await expect(sheet.getByRole('button', { name: /^Karen/ })).toHaveCount(0);
  await sheet.getByRole('button', { name: /^Heavy squats/ }).click();
  await expect(page.getByRole('heading', { name: 'B Heavy squats' })).toBeVisible();
  await open();
  await sheet.getByRole('button', { name: 'Save this day as a template' }).click();
  await expect(page.getByRole('dialog', { name: 'Save the day as a template' })).toBeVisible();
});

test('sets typed into the box keep their unit and their number, and long lists of sets stay one line', async ({ page }) => {
  const state = await serve(page, 'coach');
  state.exercises.push({ ...state.exercises[0]!, id: 'row', name: 'Row', kind: 'engine', equipment: 'machine', synonyms: [], measure: 'distance_time' });
  state.workout_parts.push(part({ items: [squat(undefined, { sets: 4 }), { ...squat(), id: 'b', exercise_id: 'row', name: 'Row', sets: 3, reps: '250 m' }] }));
  await signIn(page, `/day?day=${DAY}`);
  const row = page.getByRole('region', { name: 'Squats' }).getByRole('listitem').filter({ hasText: 'Row' }).first();
  await row.getByRole('textbox', { name: 'Meters' }).fill('4x500');
  await row.getByRole('textbox', { name: 'Meters' }).press('Enter');
  await expect(row.getByRole('textbox', { name: 'Sets' })).toHaveValue('4');
  await expect(row.getByRole('textbox', { name: 'Meters' })).toHaveValue('500');
  const reps = card(page).getByRole('textbox', { name: 'Reps', exact: true });
  await reps.fill('5@RPE8');
  await reps.press('Enter');
  await expect(card(page).getByRole('textbox', { name: 'Sets' })).toHaveValue('4');
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect.poll(() => items(state)[1]).toMatchObject({ sets: 4, reps: '500 m' });
  expect(items(state)[0]).toMatchObject({ sets: 4, plan: Array.from({ length: 4 }, () => ({ reps: '5', by: 'rpe', load: 8 })) });
});

test('more than twelve sets are never cut, and a plan an older app changed is not shown', async ({ page }) => {
  const state = await serve(page, 'coach');
  state.workout_parts.push(part({ items: [squat(undefined, { sets: 12 }), squat(RAMP, { id: 'b', name: 'Front Squat', reps: '5', pct: 70 })] }));
  await signIn(page, `/day?day=${DAY}`);
  await expect(page.getByRole('region', { name: 'Squats' }).getByRole('listitem').filter({ hasText: 'Front Squat' }).first().getByRole('textbox', { name: 'Weight' })).toHaveValue('70');
  await expect(card(page).getByRole('button', { name: 'Set each one' })).toBeVisible();
  await card(page).getByRole('textbox', { name: 'Sets' }).fill('20');
  await expect(card(page).getByRole('button', { name: 'Set each one' })).toHaveCount(0);
  await card(page).getByRole('button', { name: /^Weight of Back Squat in/ }).click();
  await expect(card(page).getByRole('option')).toHaveText([/% of best/, /Kilograms/, /No weight/]);
});
