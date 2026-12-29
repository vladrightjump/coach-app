import { expect, test, type Page } from '@playwright/test';
import { serve, signIn, type State } from './server.ts';

const phone = () => test.info().project.name === 'phone';
const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(600); // Lets the motion finish.
  await page.screenshot({ path: `test-results/shots/${test.info().project.name}-${name}.png` });
};
const noSideScroll = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
// A Wednesday, so there are days before and after it in the week.
const NOW = new Date('2026-12-30T10:00:00');
const DAY = '2026-12-30';

const item = (id: string, exercise_id: string, name: string, more = {}) => ({ id, exercise_id, name, sets: null, reps: '', pct: null, kg: null, rest: null, ...more });
const part = (id: string, more = {}) => ({ id, workspace_id: 'ws-1', user_id: null, team_id: null, day: DAY, position: 1, kind: 'strength', name: id, note: '', minutes: 20, score: 'done', items: [], archived_at: null, ...more });
function plan(state: State) {
  state.workout_parts.push(
    part('p1', { kind: 'warm_up', name: 'Warm-up', minutes: 10, note: '3 rounds\n200 m easy\n10 air squats' }),
    part('p2', { position: 2, name: 'Back Squat', items: [item('a', 'e1', 'Back Squat', { sets: 3, reps: '5', pct: 80, rest: 60 })] }),
    part('p3', { position: 3, kind: 'engine', name: 'Engine', score: 'time', note: '1 km run\n50 wall balls\n1 km run', items: [item('b', 'e3', 'Wall Ball', { reps: '50' })] }),
    part('p4', { position: 4, kind: 'easy', name: 'Core', minutes: 10, note: '3 rounds, plank and sit-ups' }),
  );
  state.best_lifts.push({ workspace_id: 'ws-1', user_id: 'user-1', exercise_id: 'e1', kg: 100 });
  const before = { workspace_id: 'ws-1', user_id: 'user-1', part_id: 'old', item_id: 'a', exercise_id: 'e1', reps: 5 };
  for (const [i, kg] of [70, 72.5, 75, 77.5].entries()) state.set_logs.push({ ...before, part_id: `old${i}`, set_no: 1, day: `2026-12-${String(2 + i * 7).padStart(2, '0')}`, kg });
}

test.beforeEach(({ page }) => page.clock.install({ time: NOW }));

const section = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
/** Phones look for an exercise in a sheet, laptops right in the section. */
async function find(page: Page, name: string) {
  if (phone()) await section(page, name).getByRole('button', { name: 'Add an exercise' }).click();
  const box = page.getByRole('combobox', { name: 'Add an exercise' });
  await expect(box).toBeFocused();
  return box;
}
const card = (page: Page, name: string | RegExp) => page.locator('a.part').filter({ hasText: name });

test('a coach writes several exercises in one section, then copies the week', async ({ page }) => {
  const state = await serve(page, 'coach');
  await signIn(page, '/plan');
  await shot(page, 'plan-empty');
  await page.getByRole('link', { name: 'Write Wednesday' }).click();
  await shot(page, 'day-empty');
  await page.getByRole('button', { name: 'Strength' }).click();
  const strength = section(page, 'Strength');
  if (phone()) {
    await find(page, 'Strength');
    await expect(page.getByRole('option', { name: /Front Squat/ })).toBeVisible();
    await shot(page, 'day-find');
    await page.getByRole('button', { name: 'Close' }).click();
  }
  let add = await find(page, 'Strength');
  await add.fill('back sqaut 5x5 80%');
  await expect(page.getByRole('option').first()).toContainText('5 × 5 at 80%');
  await shot(page, 'day-type');
  await add.press('Enter');
  // A laptop is ready for the next one at once.
  if (!phone()) await expect(add).toHaveValue('');
  else await expect(page.getByRole('dialog')).toHaveCount(0);
  add = await find(page, 'Strength');
  await add.fill('zercher carry 3x40m');
  await page.getByRole('option', { name: /Create/ }).click();
  // Everything about an exercise is on its card, without a tap.
  const squat = strength.getByRole('listitem').filter({ hasText: 'Back Squat' });
  await expect(squat.getByLabel('Sets')).toHaveValue('5');
  await expect(squat.getByRole('textbox', { name: 'Reps' })).toHaveValue('5');
  await expect(squat.getByRole('textbox', { name: /^Weight/ })).toHaveValue('80');
  await expect(squat.getByRole('button', { name: 'Delete Back Squat' })).toBeVisible();
  await squat.getByRole('button', { name: 'Weight of Back Squat in' }).click();
  await squat.getByRole('option', { name: 'Kilograms' }).click();
  await squat.getByRole('textbox', { name: /^Weight/ }).fill('60');
  await squat.getByRole('button', { name: 'Weight of Back Squat in' }).click();
  await squat.getByRole('option', { name: '% of best' }).click();
  await squat.getByRole('textbox', { name: /^Weight/ }).fill('75');
  await squat.getByLabel('Rest, s').fill('120');
  await expect(strength.getByRole('listitem')).toHaveCount(2);
  await shot(page, 'day-row');
  await noSideScroll(page);
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText('Wednesday is saved for all clients')).toBeVisible();
  await expect(card(page, 'Strength')).toContainText('5 × 5 at 75%');
  expect(state.workout_parts).toHaveLength(1);
  expect(state.workout_parts[0]).toMatchObject({ name: 'Strength', day: DAY, user_id: null, team_id: null, items: [{ exercise_id: 'e1', sets: 5, reps: '5', pct: 75, rest: 120 }, { sets: 3, reps: '40 m' }] });

  await page.getByRole('button', { name: 'Week after' }).click();
  await page.getByRole('button', { name: 'Copy last week here' }).click();
  await expect(card(page, 'Back Squat')).toBeVisible();
  expect(state.workout_parts[1]).toMatchObject({ day: '2027-01-06' });
});

test('a coach moves, deletes and orders exercises, and can undo', async ({ page }) => {
  const state = await serve(page, 'coach');
  plan(state);
  (state.workout_parts[1]!.items as object[]).push(item('c', 'e2', 'Front Squat', { sets: 3, reps: '8' }));
  await signIn(page, '/plan');
  await shot(page, 'plan');
  await noSideScroll(page);
  // Saved earlier with the name of its first exercise, and shown as the section it is.
  await card(page, 'Strength').click();
  const strength = section(page, 'Strength');
  await expect(strength.getByRole('listitem')).toHaveText([/^.1 Back Squat/, /^.2 Front Squat/]);
  await strength.getByRole('button', { name: 'Move Front Squat up' }).click();
  await expect(strength.getByRole('listitem')).toHaveText([/^.1 Front Squat/, /^.2 Back Squat/]);
  await strength.getByRole('button', { name: 'Delete Back Squat' }).click();
  await expect(strength.getByRole('listitem')).toHaveCount(1);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(strength.getByRole('listitem')).toHaveText([/^.1 Front Squat/, /^.2 Back Squat/]);
  // Nothing is saved before Done.
  expect(state.workout_parts[1]!.items).toMatchObject([{ id: 'a' }, { id: 'c' }]);
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText('Wednesday is saved for all clients')).toBeVisible();
  expect(state.workout_parts[1]).toMatchObject({ name: 'Strength', items: [{ id: 'c' }, { id: 'a' }] });
});

test('a coach changes, moves, copies and empties sections', async ({ page }) => {
  const state = await serve(page, 'coach');
  plan(state);
  await signIn(page, `/day?day=${DAY}`);
  const more = (name: string) => page.getByRole('button', { name: `More for ${name}` }).click();
  const sheet = page.getByRole('dialog');
  await more('Core');
  await shot(page, 'day-settings');
  await sheet.getByRole('button', { name: 'Friday' }).click();
  await expect(page.getByText('Core moves to Friday')).toBeVisible();
  await more('Warm-up');
  await sheet.getByRole('button', { name: 'Copy to Thursday' }).click();
  await expect(page.getByText('Warm-up is copied to Thursday')).toBeVisible();
  await expect(sheet).toHaveCount(0);
  const balls = section(page, 'Engine').getByRole('listitem').filter({ hasText: 'Wall Ball' });
  await expect(balls.getByRole('textbox', { name: 'Reps' })).toHaveValue('50');
  await expect(balls.getByRole('button', { name: 'Weight of Wall Ball in: % of best' })).toBeVisible();
  const unit = balls.getByRole('button', { name: /^Count Wall Ball in/ });
  const menu = balls.getByRole('listbox');
  await unit.click();
  await shot(page, 'day-unit');
  const [field, box] = [(await unit.boundingBox())!, (await menu.boundingBox())!];
  expect(Math.min(Math.abs(box.y - field.y - field.height), Math.abs(field.y - box.y - box.height))).toBeLessThan(8);
  await page.getByRole('heading', { name: 'Engine' }).click();
  await expect(menu).toHaveCount(0);
  await unit.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Escape');
  await expect(unit).toBeFocused();
  await expect(unit).toHaveText('reps');
  await unit.click();
  await menu.getByRole('option', { name: 'Minutes' }).click();
  await expect(menu).toHaveCount(0);
  await balls.getByRole('textbox', { name: 'Minutes' }).fill('2');
  await more('Engine');
  await sheet.getByLabel('Name').fill('Race pace');
  // For a keyboard: it shows once the focus is on it. A finger drags the section.
  await sheet.getByRole('button', { name: 'Move up' }).press('Enter');
  await expect(page.locator('.sections > section h2')).toHaveText(['A Warm-up', 'B Race pace', 'C Strength']);
  await section(page, 'Strength').getByRole('button', { name: 'Delete Back Squat' }).click();
  await expect(sheet).toHaveCount(0);
  await shot(page, 'day-away');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText('Wednesday is saved for all clients')).toBeVisible();
  const of = (id: string) => state.workout_parts.find((p) => p.id === id)!;
  expect(of('p4')).toMatchObject({ day: '2027-01-01', name: 'Core' });
  expect(of('p3')).toMatchObject({ name: 'Race pace', position: 2, items: [{ name: 'Wall Ball', reps: '2 min' }] });
  expect(of('p2').archived_at).not.toBeNull();
  const copied = () => state.workout_parts.find((p) => p.day === '2026-12-31')!;
  expect(copied()).toMatchObject({ name: 'Warm-up', note: '3 rounds\n200 m easy\n10 air squats' });
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => [of('p4').day, of('p3').name, of('p3').position, of('p2').archived_at, Boolean(copied().archived_at)]).toEqual([DAY, 'Engine', 3, null, true]);
});

test('a coach drags a part to another day', async ({ page }) => {
  test.skip(phone(), 'Dragging is for a mouse');
  const state = await serve(page, 'coach');
  plan(state);
  await signIn(page, '/plan');
  // Moved by hand, because dragTo can scroll the page between the press and the first move.
  const core = card(page, 'Core');
  await core.click({ trial: true });
  const from = (await core.boundingBox())!;
  const to = (await page.getByRole('region', { name: 'Thursday' }).boundingBox())!;
  await page.mouse.move(from.x + 20, from.y + 10);
  await page.mouse.down();
  await page.mouse.move(to.x + 20, from.y + 10, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByRole('region', { name: 'Thursday' }).getByRole('link', { name: /^. Core/ })).toBeVisible();
  await expect.poll(() => state.workout_parts.find((p) => p.id === 'p4')?.day).toBe('2026-12-31');
});

test('a coach makes a team and writes for it', async ({ page }) => {
  const state = await serve(page, 'coach');
  await signIn(page, '/clients');
  await page.getByRole('button', { name: 'New team' }).click();
  await page.getByLabel('Name').fill('Morning group');
  await page.getByRole('switch', { name: 'Mihai' }).check();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Change Morning group' })).toBeVisible();
  expect(state.team_members).toEqual([expect.objectContaining({ user_id: 'user-2' })]);
  await shot(page, 'teams');
  await page.getByRole('button', { name: 'Change Morning group' }).click();
  await shot(page, 'team');
  await page.getByRole('link', { name: 'Write their week' }).click();
  await expect(page.getByRole('button', { name: 'Morning group' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('link', { name: 'Write Wednesday' }).click();
  await expect(page.getByRole('heading', { name: 'Wednesday, Morning group' })).toBeVisible();
  await page.getByRole('button', { name: 'Engine' }).click();
  const add = await find(page, 'Engine');
  await add.fill('wall ball 5x20');
  await add.press('Enter');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(card(page, /Wall Ball.*5 × 20/)).toBeVisible();
  expect(state.workout_parts[0]).toMatchObject({ team_id: state.teams[0]!.id, user_id: null });
  // Mihai is in the team, so it is in their plan too. Everyone else's plan doesn't have it.
  await page.getByRole('button', { name: 'Mihai' }).click();
  await expect(card(page, /Wall Ball.*For Morning group/)).toBeVisible();
  await page.getByRole('button', { name: 'All clients' }).click();
  await expect(card(page, 'Wall Ball')).toHaveCount(0);
});

test('a coach picks how a section runs and adds a ready-made workout', async ({ page }) => {
  const state = await serve(page, 'coach');
  plan(state);
  await signIn(page, `/day?day=${DAY}`);
  const strength = section(page, 'Strength');
  const squat = strength.getByRole('listitem').filter({ hasText: 'Back Squat' });
  const run = async (name: string, to: string) => {
    await page.getByRole('button', { name: `How ${name} runs` }).click();
    await page.getByRole('option', { name: to }).click();
  };
  // A timed part from before formats is For time.
  await expect(page.getByRole('button', { name: 'How Engine runs: For time' })).toBeVisible();
  await page.getByRole('button', { name: 'How Strength runs' }).click();
  await shot(page, 'format-menu');
  await page.getByRole('option', { name: 'EMOM' }).click();
  await expect(squat.getByRole('textbox', { name: 'Sets' })).toHaveCount(0);
  await run('Strength', 'Sets');
  await expect(squat.getByRole('textbox', { name: 'Sets' })).toHaveValue('3');
  await expect(squat.getByRole('textbox', { name: 'Rest, s' })).toHaveValue('60');
  // The clock says how much in a Tabata, so only the weight is left.
  await run('Strength', 'Tabata');
  await expect(squat.getByRole('textbox')).toHaveCount(1);
  await expect(squat.getByRole('textbox', { name: 'Weight' })).toHaveValue('80');
  await run('Strength', 'EMOM');
  await strength.getByRole('textbox', { name: 'Every, min' }).fill('2');
  await strength.getByRole('textbox', { name: 'Total, min' }).fill('16');
  await run('Engine', 'AMRAP');
  await section(page, 'Engine').getByRole('textbox', { name: 'Minutes' }).fill('15');
  await shot(page, 'format');
  await noSideScroll(page);
  await page.getByRole('button', { name: 'From your library' }).click();
  await shot(page, 'ready');
  await page.getByRole('dialog').getByRole('button', { name: /Karen/ }).click();
  const karen = section(page, 'Karen');
  await expect(karen.getByRole('textbox', { name: 'Reps' })).toHaveValue('150');
  await shot(page, 'ready-added');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText('Wednesday is saved for all clients')).toBeVisible();
  const of = (id: string) => state.workout_parts.find((p) => p.id === id)!;
  expect(of('p2')).toMatchObject({ score: 'done', minutes: 16, format: { type: 'emom', every: 2, minutes: 16 }, items: [{ sets: null, rest: null, pct: 80 }] });
  expect(of('p3')).toMatchObject({ score: 'rounds', minutes: 15, format: { type: 'amrap', minutes: 15 } });
  expect(state.workout_parts.find((p) => p.name === 'Karen')).toMatchObject({ kind: 'engine', score: 'time', format: { type: 'for_time' }, items: [{ name: 'Wall Ball', reps: '150', kg: 9 }] });
  await expect(card(page, 'Every 2 min for 16 min')).toBeVisible();
  await shot(page, 'plan-formats');
});

test('a coach drags sections up and down', async ({ page }) => {
  const state = await serve(page, 'coach');
  plan(state);
  await signIn(page, `/day?day=${DAY}`);
  const names = page.locator('.sections > section h2');
  await expect(names).toHaveCount(4);
  const before = await names.allTextContents();
  const handle = page.getByRole('button', { name: /^Move Core/ });
  await handle.scrollIntoViewIfNeeded();
  const at = (await handle.boundingBox())!;
  const [x, y] = [at.x + at.width / 2, at.y + at.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 10);
  // All fold to one line, and the one that is held stays under the finger.
  await expect(section(page, 'Strength').getByRole('list')).toBeHidden();
  await expect.poll(async () => { const b = (await handle.boundingBox())!; return Math.round(b.y + b.height / 2 - (y - 10)); }).toBe(0);
  const first = (await section(page, 'Warm-up').boundingBox())!;
  await page.mouse.move(x, first.y + 20, { steps: 4 });
  await shot(page, 'day-drag');
  await page.mouse.up();
  await expect(names.first()).toHaveText('A Core');
  await expect(section(page, 'Strength').getByRole('list')).toBeVisible();
  // Escape puts it back, and the arrow keys move it too.
  await handle.focus();
  await page.keyboard.press('ArrowDown');
  await expect(names.nth(1)).toHaveText('B Core');
  await expect(handle).toBeFocused();
  for (let i = 2; i < before.length; i++) await page.keyboard.press('ArrowDown');
  await expect(names).toHaveText(before);
  await handle.scrollIntoViewIfNeeded();
  const b = (await handle.boundingBox())!;
  await page.mouse.move(b.x + 10, b.y + 10);
  await page.mouse.down();
  await page.mouse.move(b.x + 10, b.y - 90, { steps: 3 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(section(page, 'Strength').getByRole('list')).toBeVisible();
  await expect(names).toHaveText(before);
});

test('a coach writes tests, one by one and as one workout', async ({ page }) => {
  const state = await serve(page, 'coach');
  await signIn(page, `/day?day=${DAY}`);
  const add = page.getByRole('group', { name: 'Add a section' });
  await add.getByRole('button', { name: 'Test' }).click();
  if (await page.getByRole('dialog').count()) await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await section(page, 'Test').getByRole('button', { name: 'Pick a fitness test' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /^1 rep max/ }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const squat = section(page, 'Test').getByRole('listitem').filter({ hasText: 'Back Squat' });
  await expect(squat.getByRole('button', { name: /^What counts in Back Squat/ })).toHaveText('Heaviest weight');
  await squat.getByRole('textbox', { name: 'Reps' }).fill('3');
  await shot(page, 'day-test');
  await add.getByRole('button', { name: 'Test' }).click();
  if (await page.getByRole('dialog').count()) await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await page.locator('.sections > section').nth(1).getByRole('button', { name: 'Pick a fitness test' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /^HYROX fitness test/ }).click();
  await expect(page.getByRole('heading', { name: 'B HYROX fitness test' })).toBeVisible();
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.getByText(/is saved for all clients/)).toBeVisible();
  const [one, whole] = state.workout_parts.toSorted((a, b) => Number(a.position) - Number(b.position));
  expect(one).toMatchObject({ kind: 'test', format: null, items: [{ name: 'Back Squat', test: 'weight', reps: '3' }] });
  expect(whole).toMatchObject({ kind: 'test', score: 'time', format: { type: 'for_time' }, items: [{ name: 'Wall Ball', reps: '100', kg: 6 }] });
});

test('a client saves test results and sees what changed', async ({ page }) => {
  const state = await serve(page, 'client');
  const base = { workspace_id: 'ws-1', user_id: null, team_id: null, kind: 'test', name: 'Test', note: '', minutes: 20, score: 'done', format: null, own_day: false, archived_at: null };
  const item = (id: string, name: string, exercise_id: string, test: string, reps: string) => ({ id, name, exercise_id, sets: null, reps, pct: null, kg: null, rest: null, test });
  state.workout_parts.push({ ...base, id: 't1', day: DAY, position: 1, items: [item('a', 'Back Squat', 'e1', 'weight', '1'), item('b', 'Plank', 'e4', 'hold', '')] });
  const old = { workspace_id: 'ws-1', user_id: 'user-1', part_id: 't0', day: '2026-11-02', set_no: 1, planned_kg: null, done_at: '2026-11-02T10:00:00Z' };
  state.set_logs.push({ ...old, item_id: 'a', exercise_id: 'e1', kg: 100, reps: 1, test: 'weight|1||', value: 100 }, { ...old, item_id: 'b', exercise_id: 'e4', kg: null, reps: null, test: 'hold|||', value: 60 });
  state.best_lifts.push({ workspace_id: 'ws-1', user_id: 'user-1', exercise_id: 'e1', kg: 100, updated_at: '2026-11-02T10:00:00Z' });
  state.records.push({ id: 'r0', workspace_id: 'ws-1', user_id: 'user-1', part_id: 't0', item_id: 'b', set_no: 1, exercise_id: 'e4', key: 'hold|||', value: 60, day: '2026-11-02', set_best: false, created_at: '2026-11-02T10:00:00Z' });
  await signIn(page, `/today?day=${DAY}`);
  await expect(page.getByText('1 rep max, last time 100 kg')).toBeVisible();
  await page.getByRole('button', { name: 'Save your results' }).click();
  await page.getByRole('button', { name: 'More kilograms' }).click();
  await page.getByRole('button', { name: 'Save 102.5 kg' }).click();
  await expect(page.getByText('102.5 kg is your new best in Back Squat')).toBeVisible();
  await expect.poll(() => state.best_lifts[0]!.kg).toBe(102.5);
  // A typing mistake doesn't stay their best.
  await page.getByRole('button', { name: /Back Squat/ }).last().click();
  await page.getByRole('button', { name: 'Remove this result' }).click();
  await expect.poll(() => state.best_lifts[0]!.kg).toBe(100);
  await page.getByRole('button', { name: 'Save 102.5 kg' }).click();
  await expect.poll(() => state.best_lifts[0]!.kg).toBe(102.5);
  await page.getByRole('textbox', { name: 'minutes' }).fill('1');
  await page.getByRole('textbox', { name: 'seconds' }).fill('15');
  await page.getByRole('button', { name: 'Save 1:15' }).click();
  await expect(page.getByText('2 results')).toBeVisible();
  await expect.poll(() => state.set_logs.filter((s) => s.part_id === 't1').map((s) => [s.test, s.value, s.kg])).toEqual([['weight|1||', 102.5, 102.5], ['hold|||', 75, null]]);
  await page.goto('/progress');
  const records = page.getByRole('region', { name: 'Records' });
  await expect(records.getByRole('listitem').filter({ hasText: 'Back Squat' })).toContainText('2.5 kg up');
  await expect(records.getByRole('listitem').filter({ hasText: 'Plank' })).toContainText('15 s longer');
  await shot(page, 'progress-tests');
});

test('a client logs the rounds of an AMRAP', async ({ page }) => {
  const state = await serve(page, 'client');
  state.workout_parts.push(part('p1', { kind: 'engine', name: 'Engine', score: 'rounds', format: { type: 'amrap', minutes: 12 }, note: 'Keep one pace', items: [item('b', 'e3', 'Wall Ball', { reps: '15', kg: 9 })] }));
  await signIn(page);
  await expect(page.getByText('As many rounds as possible')).toBeVisible();
  await shot(page, 'today-amrap');
  await page.getByRole('button', { name: 'Save your rounds' }).click();
  const session = page.getByRole('dialog', { name: 'Engine' });
  await expect(session.getByText('15 reps at 9 kg')).toBeVisible();
  await session.getByRole('textbox', { name: 'full rounds' }).fill('7');
  await session.getByRole('textbox', { name: 'extra reps' }).fill('12');
  await shot(page, 'rounds');
  await session.getByRole('button', { name: 'Save 7 rounds + 12' }).click();
  await expect(page.getByRole('button', { name: /Engine.*7 rounds \+ 12/ })).toBeVisible();
  await expect.poll(() => state.part_logs[0]).toMatchObject({ seconds: null, rounds: 7, reps: 12 });
});

test('a client logs a whole workout', async ({ page }) => {
  const state = await serve(page, 'client');
  plan(state);
  await signIn(page);
  await expect(page.getByRole('heading', { name: 'Wednesday' })).toBeVisible();
  await page.locator('.fold[data-open=true]').getByRole('button', { name: 'Mark as done' }).click();
  await expect(page.getByText('80% of your best, last time 77.5 kg')).toBeVisible();
  await shot(page, 'today');
  await noSideScroll(page);
  await page.getByRole('button', { name: 'Log sets' }).click();
  const session = page.getByRole('dialog', { name: 'Strength' });
  await shot(page, 'session');
  await session.getByRole('button', { name: 'Log set 1' }).click();
  await expect(session.getByRole('button', { name: /Rest 1:00/ })).toBeVisible();
  await page.clock.runFor(20_000);
  await expect(session.getByRole('button', { name: /Rest 0:40/ })).toBeVisible();
  await session.getByRole('button', { name: /Rest/ }).click();
  await session.getByRole('button', { name: 'More kilograms' }).click();
  await session.getByRole('button', { name: 'Log set 2' }).click();
  await shot(page, 'session-rest');
  await session.getByRole('button', { name: /Rest/ }).click();
  await session.getByRole('button', { name: 'Undo the last set' }).click();
  await session.getByRole('button', { name: 'Log set 2' }).click();
  await session.getByRole('button', { name: /Rest/ }).click();
  await session.getByRole('button', { name: 'Log set 3' }).click();
  await session.getByRole('button', { name: /^Set 1/ }).click();
  await session.getByRole('button', { name: 'Less reps' }).click();
  await session.getByRole('button', { name: 'Change set 1' }).click();
  await session.getByRole('button', { name: 'Finish' }).click();
  await expect(session).toHaveCount(0);
  await expect.poll(() => state.set_logs.filter((s) => s.part_id === 'p2').map((s) => [s.set_no, s.kg, s.reps]).sort()).toEqual([[1, 80, 4], [2, 82.5, 5], [3, 82.5, 5]]);

  await page.getByRole('button', { name: 'Save your time' }).click();
  await page.getByRole('textbox', { name: 'minutes' }).fill('16');
  await page.getByRole('textbox', { name: 'seconds' }).fill('17');
  await page.getByRole('button', { name: 'More seconds' }).click();
  await shot(page, 'time');
  await page.getByRole('button', { name: 'Save 16:18' }).click();
  await expect(page.getByRole('button', { name: /Engine.*16:18/ })).toBeVisible();
  await page.locator('.fold[data-open=true]').getByRole('button', { name: 'Mark as done' }).click();
  await page.getByRole('button', { name: /How did it go/ }).click();
  await page.getByLabel('How it felt').fill('4');
  await page.getByRole('button', { name: 'Knee' }).click();
  await page.getByLabel('Note for Ana').fill('Left knee from the third set');
  await shot(page, 'feedback');
  await page.getByRole('button', { name: 'Send to Ana' }).click();
  await expect(page.getByRole('button', { name: /Ana has your note.*Hard/ })).toBeVisible();
  await expect.poll(() => [state.part_logs.length, state.feedback[0]?.pain]).toEqual([4, 'Knee']);
  await shot(page, 'today-done');

  await page.getByRole('link', { name: 'Progress' }).click();
  await expect(page.getByText('12.5 kg up')).toBeVisible();
  await shot(page, 'progress');
  await noSideScroll(page);
});

test('a workout that opens low on a phone stands above the tabs, which have their names', async ({ page }) => {
  const state = await serve(page, 'client');
  plan(state);
  state.workout_parts.push(part('p5', { position: 5, name: 'Press', items: [item('e', 'e1', 'Back Squat', { sets: 3, reps: '5' }), item('f', 'e3', 'Wall Ball', { reps: '20' })] }));
  await signIn(page);
  for (const name of ['Today', 'Group', 'Progress']) await expect(page.getByRole('link', { name }).getByText(name)).toBeInViewport();
  await page.getByRole('button', { name: /^E Press/ }).click();
  const button = page.locator('.fold[data-open=true]').getByRole('button', { name: 'Log sets' });
  const bar = page.getByRole('navigation', { name: 'Main' });
  const free = async () => { const [b, tabs] = [(await button.boundingBox())!, (await bar.boundingBox())!]; return phone() ? tabs.y - (b.y + b.height) : page.viewportSize()!.height - (b.y + b.height); };
  await expect.poll(free).toBeGreaterThanOrEqual(0);
  await expect(page.getByRole('button', { name: 'E1 Back Squat' })).toBeInViewport();
  await shot(page, 'low-card');
});

test('sets logged without a connection are kept and sent later', async ({ page }) => {
  const state = await serve(page, 'client');
  plan(state);
  await signIn(page);
  await page.getByRole('button', { name: /^. Strength/ }).click();
  await page.getByRole('button', { name: 'Log sets' }).click();
  state.offline = true;
  await page.getByRole('button', { name: 'Log set 1' }).click();
  await expect(page.getByRole('button', { name: /Rest/ })).toBeVisible();
  await page.clock.runFor(16_000);
  expect(state.set_logs.filter((s) => s.part_id === 'p2')).toHaveLength(0);
  state.offline = false;
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Wednesday' })).toBeVisible();
  await page.clock.runFor(16_000);
  await expect.poll(() => state.set_logs.filter((s) => s.part_id === 'p2').length).toBe(1);
  await page.getByRole('button', { name: /^. Strength/ }).click();
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();
});

test('a coach sees what a client did and how it felt', async ({ page }) => {
  const state = await serve(page, 'coach');
  plan(state);
  // Without a next week the coach would have to write one.
  state.workout_parts.push(part('next', { day: '2027-01-04' }));
  const own = { workspace_id: 'ws-1', user_id: 'user-2', day: DAY };
  state.part_logs.push({ ...own, part_id: 'p2', seconds: null }, { ...own, part_id: 'p3', seconds: 978 });
  for (const n of [1, 2, 3]) state.set_logs.push({ ...own, part_id: 'p2', item_id: 'a', exercise_id: 'e1', set_no: n, kg: 60, reps: 5 });
  state.feedback.push({ ...own, feel: 4, energy: 2, pain: 'Knee', note: 'Left knee from the third set', sent_at: NOW.toISOString() });
  await signIn(page, '/clients');
  await expect(page.getByRole('heading', { name: 'One person needs you' })).toBeVisible();
  await expect(page.getByText('Knee pain')).toBeVisible();
  await expect(page.getByText('1 of 1')).toBeVisible();
  await shot(page, 'clients-need');
  await noSideScroll(page);
  if (!phone()) {
    await page.getByRole('button', { name: 'Skip it this week' }).click();
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Everyone is on plan' })).toBeVisible();
    await expect.poll(() => state.messages[0]).toMatchObject({ body: 'Skip it this week', client_id: 'user-2', sender_id: 'user-1' });
  }
  await page.getByRole('link', { name: phone() ? /Mihai/ : 'Open page' }).click();
  const did = page.getByRole('button', { name: /Planned .*60 kg/ });
  await did.click();
  await expect(page.getByRole('dialog').getByRole('cell', { name: '5 × 60 kg' })).toHaveCount(3);
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('16:18')).toBeVisible();
  await expect(page.getByText('Left knee from the third set')).toBeVisible();
  await shot(page, 'client');
  await noSideScroll(page);
  await page.getByRole('button', { name: 'Add their first record' }).click();
  await page.getByRole('combobox').fill('front squat');
  await page.getByRole('option', { name: /Front Squat/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'More kilograms' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Save 62.5 kg' }).click();
  await expect(page.getByRole('button', { name: /Front Squat.*62.5 kg/ })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByLabel(/Your notes/).fill('Old knee injury');
  await page.getByLabel(/Your notes/).blur();
  await expect(page.getByText('Your note is saved')).toBeVisible();
  await page.getByRole('button', { name: '2', exact: true }).click();
  await expect.poll(() => [state.coach_notes[0]?.note, state.people[1]!.level]).toEqual(['Old knee injury', 2]);
});

test('a coach changes a day for one person and goes back', async ({ page }) => {
  const state = await serve(page, 'coach');
  plan(state);
  state.best_lifts.push({ workspace_id: 'ws-1', user_id: 'user-2', exercise_id: 'e1', kg: 70 });
  await signIn(page, `/day?day=${DAY}&who=user-2`);
  await expect(page.getByRole('heading', { name: 'Wednesday, only Mihai' })).toBeVisible();
  await shot(page, 'day');
  await noSideScroll(page);
  await section(page, 'Strength').getByRole('textbox', { name: /^Weight/ }).fill('60');
  if (phone()) await page.getByRole('button', { name: 'What they see' }).click();
  const seen = page.getByRole(phone() ? 'dialog' : 'complementary', { name: 'What they see' });
  await expect(seen.getByText('3 × 5 at 42.5 kg')).toBeVisible();
  await shot(page, 'day-preview');
  if (phone()) await seen.getByRole('button', { name: 'Close' }).click();
  // Leaving asks first.
  await page.getByRole('link', { name: 'Back to the week' }).click();
  await page.getByRole('button', { name: 'Keep writing' }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText('Wednesday is saved for Mihai')).toBeVisible();
  await expect(page).toHaveURL(/plan/);
  await expect(page.getByText('Wednesday is different from the shared plan.')).toBeVisible();
  await expect(card(page, 'Back Squat')).toHaveCount(1);
  expect(state.own_days).toHaveLength(1);
  expect(state.workout_parts.find((p) => p.id === 'p2')).toMatchObject({ items: [{ pct: 80 }] });
  expect(state.workout_parts.filter((p) => p.own_day).map((p) => p.name)).toEqual(['Warm-up', 'Strength', 'Engine', 'Core']);
  await page.goto(`/day?day=${DAY}&who=user-2`);
  await page.getByRole('button', { name: 'Back to the shared day' }).click();
  await expect(page.getByText('Wednesday is the shared day again for Mihai')).toBeVisible();
  await expect(page.getByText('different from the shared plan')).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByText('Wednesday is different from the shared plan.')).toBeVisible();
  // A part added now belongs to that day, and undo takes only that part away.
  await page.goto(`/day?day=${DAY}&who=user-2`);
  await page.getByRole('button', { name: 'Engine', exact: true }).click();
  await section(page, 'Engine').last().getByRole('button', { name: 'Add a note' }).click();
  await page.getByLabel('Note for Engine').last().fill('Easy bike');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText('Wednesday is saved for Mihai')).toBeVisible();
  const added = () => state.workout_parts.find((p) => p.note === 'Easy bike')!;
  expect(added()).toMatchObject({ own_day: true, archived_at: null });
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => added().archived_at).not.toBeNull();
  expect(state.workout_parts.filter((p) => p.own_day && !p.archived_at)).toHaveLength(4);
});

test('a coach writes a whole day for everyone and undoes it', async ({ page }) => {
  const state = await serve(page, 'coach');
  await signIn(page, `/day?day=${DAY}`);
  await page.getByRole('button', { name: 'Strength' }).click();
  const add = await find(page, 'Strength');
  await add.fill('back squat 5x5 80%');
  await add.press('Enter');
  await page.getByRole('button', { name: 'Cooldown', exact: true }).click();
  await section(page, 'Cooldown').getByRole('button', { name: 'Add a note' }).click();
  await page.getByLabel('Note for Cooldown').fill('10 min walk');
  // A section without anything in it isn't saved.
  await page.getByRole('button', { name: 'Engine', exact: true }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page).toHaveURL(/plan/);
  await expect(card(page, 'Back Squat')).toBeVisible();
  expect(state.workout_parts.map((p) => [p.name, p.position])).toEqual([['Strength', 1], ['Cooldown', 2]]);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(card(page, 'Back Squat')).toHaveCount(0);
});

test('a client answers the questions, then says hello', async ({ page }) => {
  const state = await serve(page, 'client');
  state.asked = false;
  await page.goto('/');
  await page.getByLabel('Email').fill('ana@example.com');
  await page.getByLabel('Password').fill('correct-password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Ana invited you' })).toBeVisible();
  await page.getByRole('button', { name: 'First race' }).click();
  await page.getByRole('button', { name: 'Monday' }).click();
  await page.getByRole('button', { name: 'Friday' }).click();
  await shot(page, 'questions');
  await noSideScroll(page);
  await page.getByRole('button', { name: 'These days' }).click();
  await page.getByRole('button', { name: 'More kilograms' }).click();
  await page.getByRole('button', { name: "That's it" }).click();
  await page.getByRole('button', { name: 'Knee' }).click();
  await page.getByRole('button', { name: 'Send to Ana' }).click();
  await expect(page.getByRole('heading', { name: 'Ana is writing your first week' })).toBeVisible();
  await shot(page, 'waiting');
  await expect.poll(() => [state.intake[0], state.best_lifts[0]]).toMatchObject([{ goal: 'First race', days: [1, 5], hurts: 'Knee' }, { exercise_id: 'e1', kg: 62.5 }]);
  await page.getByRole('link', { name: 'Say hello to Ana' }).click();
  await page.getByRole('textbox', { name: 'Write to Ana' }).fill('Hello!');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByText('Hello!')).toBeVisible();
  await expect.poll(() => state.messages.length).toBe(1);
  await shot(page, 'messages');
});

const talk = (state: State) => {
  const m = (id: string, sender_id: string, body: string, at: string) => ({ id, workspace_id: 'ws-1', client_id: 'user-2', sender_id, body, created_at: at });
  state.messages.push(m('m2', 'user-2', 'Yes, all good. Stairs are fine again.', '2026-12-29T18:10:00Z'), m('m1', 'user-1', 'Knee feels better today?', '2026-12-29T18:00:00Z'));
};
test('a coach answers from the inbox', async ({ page }) => {
  const state = await serve(page, 'coach');
  talk(state);
  await signIn(page, '/plan');
  await expect(page.getByLabel('1 new')).toBeVisible();
  await page.getByRole('link', { name: /Inbox/ }).click();
  await expect(page.getByRole('heading', { name: 'One to answer' })).toBeVisible();
  await shot(page, 'inbox');
  if (phone()) await page.getByRole('link', { name: /Mihai/ }).click();
  await expect(page.locator('.bubble').getByText('Stairs are fine')).toBeVisible();
  await page.getByRole('textbox', { name: 'Write to Mihai' }).fill('Great. Stay at 80 kg today, even if it feels light.');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.locator('.own .bubble').getByText('Stay at 80 kg')).toBeVisible();
  await shot(page, 'inbox-talk');
  await noSideScroll(page);
  await expect(page.getByLabel('1 new')).toHaveCount(0);
  await expect.poll(() => state.message_reads.length).toBe(1);
});

test('an open talk stays when someone else moves to the top', async ({ page }) => {
  const state = await serve(page, 'coach');
  talk(state);
  state.people.push({ user_id: 'user-3', name: 'Sofia', role: 'client', level: 1, joined_at: '2026-01-03T00:00:00Z' });
  state.messages.push({ id: 'm3', workspace_id: 'ws-1', client_id: 'user-3', sender_id: 'user-3', body: 'Can I swap the run?', created_at: '2026-12-29T10:00:00Z' });
  await signIn(page, '/inbox');
  await expect(page.getByRole('heading', { name: 'Two to answer' })).toBeVisible();
  if (phone()) await page.getByRole('link', { name: /Mihai/ }).click();
  const box = page.getByRole('textbox', { name: 'Write to Mihai' });
  await box.fill('Great');
  await box.press('Enter');
  if (phone()) await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.locator('.own .bubble').getByText('Great')).toBeVisible();
  if (!phone()) await expect(page.getByRole('heading', { name: 'One to answer' })).toBeVisible();
  await expect(box).toBeVisible();
});

test('a client sees the group, cheers and hides', async ({ page }) => {
  const state = await serve(page, 'client');
  plan(state);
  const names = ['Mihai', 'Andrei', 'Elena', 'Dan'];
  state.people = names.map((name, i) => ({ user_id: `user-${i + 1}`, name, role: 'client', level: 2, joined_at: '2026-01-01T00:00:00Z' }));
  // Only a workout with its own name is compared with the last time.
  state.workout_parts.find((p) => p.id === 'p3')!.name = 'Long row';
  state.workout_parts.push(part('before', { kind: 'engine', name: 'Long row', score: 'time', day: '2026-12-16' }));
  const did = (part_id: string, day: string, who: number, seconds: number) => state.part_logs.push({ workspace_id: 'ws-1', part_id, day, user_id: `user-${who}`, seconds, rounds: null, reps: null });
  for (const [who, seconds] of [[1, 1025], [2, 956], [3, 992]] as const) did('before', '2026-12-16', who, seconds);
  for (const [who, seconds] of [[1, 978], [2, 952], [3, 1004], [4, 1031]] as const) did('p3', DAY, who, seconds);
  state.cheers.push(...['user-3', 'user-4'].map((from_id) => ({ part_id: 'p3', user_id: 'user-2', from_id })));
  await signIn(page, '/group');
  await expect(page.getByRole('heading', { name: 'Long row' })).toBeVisible();
  await expect(page.locator('.places li').first()).toContainText('Andrei');
  await shot(page, 'group');
  await noSideScroll(page);
  await page.getByRole('button', { name: 'Most improved' }).click();
  await expect(page.locator('.places li').first()).toContainText('(you)');
  await expect(page.getByText('47 s faster')).toBeVisible();
  await page.getByRole('button', { name: /Cheer for Andrei/ }).click();
  await expect(page.getByRole('button', { name: 'Cheer for Andrei, 3 so far' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('link', { name: 'You', exact: true }).click();
  await page.getByRole('button', { name: 'lb', exact: true }).click();
  await expect(page.getByRole('button', { name: /Back Squat 220.5 lb/ })).toBeVisible();
  await page.getByLabel(/Hide my results/).click();
  await expect(page.getByLabel(/Hide my results/)).toBeChecked();
  await shot(page, 'client-you');
  await noSideScroll(page);
  await expect.poll(() => state.settings[0]).toMatchObject({ unit: 'lb', hidden: true });
  await page.getByRole('button', { name: 'Stop training with Ana' }).click();
  await expect(page.getByRole('dialog')).toContainText('Ana keeps the results');
  await shot(page, 'stop');
});
