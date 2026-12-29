import { expect, test, type Page } from '@playwright/test';
import { serve, signIn, type State } from './server.ts';

const DAY = '2026-12-30';
const part = (more: object = {}) => ({ id: 'p1', workspace_id: 'ws-1', user_id: null, team_id: null, day: DAY, position: 1, kind: 'engine', name: 'Engine', note: '', minutes: 20, score: 'time', format: { type: 'for_time', cap: 20 }, items: [], own_day: false, archived_at: null, ...more });
const log = (more: object = {}) => ({ workspace_id: 'ws-1', part_id: 'p1', user_id: 'user-1', day: DAY, seconds: null, rounds: null, reps: null, score: null, value: null, words: null, capped: false, more: {}, done_at: `${DAY}T09:00:00Z`, ...more });
const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(600); // Lets the motion finish.
  await page.screenshot({ path: `test-results/shots/${test.info().project.name}-${name}.png` });
};
const next = (page: Page) => page.locator('.fold[data-open=true]').getByRole('button', { name: 'Save your score' });
const saved = (state: State, id = 'p1') => state.part_logs.find((l) => l.part_id === id);
const sheet = (page: Page) => page.getByRole('dialog');
const chip = (page: Page, group: string, name: string) => sheet(page).getByRole('group', { name: group }).getByRole('button', { name, exact: true });

test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date(`${DAY}T10:00:00`)); });

test('a coach chooses what counts and what else to ask for', async ({ page }) => {
  const state = await serve(page, 'coach');
  state.workout_parts.push(part({ note: 'Keep one pace' }));
  await signIn(page, `/day?day=${DAY}`);
  await page.getByRole('button', { name: 'More for Engine' }).click();
  await sheet(page).getByRole('button', { name: /^Score Time$/ }).click();
  await expect(chip(page, 'What counts', 'Time')).toHaveAttribute('aria-pressed', 'true');
  await expect(sheet(page)).toContainText('The usual score for this workout.');
  await expect(sheet(page).getByRole('button', { name: 'Less is better' })).toHaveAttribute('aria-pressed', 'true');
  await chip(page, 'What counts', 'Weight').click();
  // More weight is always better, so there is nothing to choose.
  await expect(sheet(page).getByRole('button', { name: 'Less is better' })).toHaveCount(0);
  await sheet(page).getByRole('button', { name: 'More for: What counts' }).click();
  await chip(page, 'What counts', 'Strokes or turns per minute').click();
  await sheet(page).getByRole('button', { name: 'Less is better' }).click();
  await sheet(page).getByRole('button', { name: 'More for: Also ask for' }).click();
  for (const name of ['Calories', 'Heart rate', 'How it felt', 'Words']) await chip(page, 'Also ask for', name).click();
  await expect(chip(page, 'Also ask for', 'Watts')).toBeDisabled();
  await shot(page, 'score-page');
  await sheet(page).getByRole('button', { name: 'Done', exact: true }).click();
  await expect(sheet(page).getByRole('button', { name: 'Score Strokes or turns per minute, and 4 more' })).toBeFocused();
  await sheet(page).getByRole('button', { name: 'Close' }).click();
  await expect(sheet(page)).toHaveCount(0);
  // A number of the format leaves the score alone.
  await page.getByRole('region', { name: 'Engine' }).getByRole('textbox', { name: 'Cap, min' }).fill('12');
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect.poll(() => state.workout_parts[0]).toMatchObject({ score: 'cadence', better: 'less', also: ['calories', 'heart_rate', 'feel', 'words'], format: { type: 'for_time', cap: 12 } });
});

test('sets with a time run for time, and come back with another score', async ({ page }) => {
  const state = await serve(page, 'coach');
  state.workout_parts.push(part({ name: 'Squats', kind: 'strength', score: 'done', format: null, note: 'x' }));
  await signIn(page, `/day?day=${DAY}`);
  await page.getByRole('button', { name: 'More for Squats' }).click();
  await sheet(page).getByRole('button', { name: /^Score Only that it is done/ }).click();
  await chip(page, 'What counts', 'Time').click();
  await expect(sheet(page)).toContainText('It runs for time now.');
  await chip(page, 'What counts', 'Weight').click();
  await sheet(page).getByRole('button', { name: 'Done', exact: true }).click();
  await sheet(page).getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('button', { name: /^How Squats runs/ })).toHaveText('Sets');
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect.poll(() => state.workout_parts[0]).toMatchObject({ score: 'weight', format: null });
});

test('a coach sets the usual score, and new sections start with it', async ({ page }) => {
  const state = await serve(page, 'coach');
  await signIn(page, '/you');
  await page.getByRole('button', { name: /^Usual score for one person Time or rounds/ }).click();
  await chip(page, 'For one person', 'Weight').click();
  await chip(page, 'For teams and all clients', 'Calories').click();
  await shot(page, 'usual-score');
  await sheet(page).getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('button', { name: /^Usual score for one person Weight/ })).toBeVisible();
  await expect.poll(() => state.settings[0]).toMatchObject({ usual_team: 'calories', usual_person: 'weight' });
  await page.goto(`/day?day=${DAY}&who=user-2`);
  const adds = page.getByRole('group', { name: 'Add a section' });
  await adds.getByRole('button', { name: 'Strength' }).click();
  await page.getByRole('region', { name: 'Strength' }).getByRole('button', { name: 'Add a note' }).click();
  await page.getByRole('region', { name: 'Strength' }).getByRole('textbox', { name: 'Note for Strength' }).fill('Heavy');
  await adds.getByRole('button', { name: 'Engine' }).click();
  const engine = page.getByRole('region', { name: 'Engine' });
  await engine.getByRole('button', { name: 'Add a note' }).click();
  await engine.getByRole('textbox', { name: 'Note for Engine' }).fill('Fast');
  await engine.getByRole('button', { name: /^How Engine runs/ }).click();
  await engine.getByRole('option', { name: /AMRAP/ }).click();
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect.poll(() => state.workout_parts.map((p) => [p.name, p.score])).toEqual([['Strength', 'weight'], ['Engine', 'rounds']]);
});

test('a client saves everything in one form, corrects it, and sees the last time', async ({ page }) => {
  const state = await serve(page, 'client');
  state.workout_parts.push(part({ id: 'p0', day: '2026-12-02', name: 'long ROW' }), part({ name: 'Long row', also: ['calories', 'heart_rate', 'feel', 'words'] }));
  state.part_logs.push(log({ part_id: 'p0', day: '2026-12-02', seconds: 1004 }));
  await signIn(page);
  await page.getByRole('button', { name: 'Save your time' }).click();
  await expect(sheet(page)).toContainText('Last time 16:44');
  // Shown, and never typed in for them.
  await expect(sheet(page).getByRole('textbox', { name: 'minutes' })).toHaveValue('');
  await expect(sheet(page).getByRole('button', { name: 'Save your time' })).toBeDisabled();
  await sheet(page).getByRole('textbox', { name: 'minutes' }).fill('16');
  // Running out of time changes the time, so it is right under it. Saving is in reach before the end of the form.
  const top = async (name: string) => (await sheet(page).getByRole(name === 'Calories' ? 'textbox' : 'checkbox', { name }).boundingBox())!.y;
  expect(await top('I ran out of time')).toBeLessThan(await top('Calories'));
  await sheet(page).evaluate((d) => { d.scrollTop = 0; });
  await expect(sheet(page).getByRole('button', { name: 'Save 16:00' })).toBeInViewport({ ratio: 1 });
  await sheet(page).getByRole('textbox', { name: 'seconds' }).fill('18');
  await sheet(page).getByRole('textbox', { name: 'Calories' }).fill('212');
  await sheet(page).getByRole('textbox', { name: 'Heart rate' }).fill('5');
  await expect(sheet(page).getByRole('alert')).toHaveText('Use a number from 20 to 250.');
  await expect(sheet(page).getByRole('button', { name: 'Save 16:18' })).toBeDisabled();
  await sheet(page).getByRole('textbox', { name: 'Heart rate' }).fill('168');
  await sheet(page).getByRole('button', { name: /Hard/ }).click();
  await sheet(page).getByRole('textbox', { name: 'In your words' }).fill('Good pace');
  await shot(page, 'score-form');
  expect(await page.evaluate(() => document.querySelector('dialog')!.scrollWidth - document.querySelector('dialog')!.clientWidth)).toBeLessThanOrEqual(0);
  await sheet(page).getByRole('button', { name: 'Save 16:18' }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect.poll(() => saved(state)).toMatchObject({ seconds: 978, capped: false, more: { calories: 212, heart_rate: 168, feel: 4, words: 'Good pace' } });
  await page.getByRole('button', { name: /Long row.*16:18/ }).click();
  await page.getByRole('button', { name: 'Change what you logged' }).click();
  await expect(sheet(page).getByRole('textbox', { name: 'Calories' })).toHaveValue('212');
  await sheet(page).getByRole('textbox', { name: 'Calories' }).fill('');
  await sheet(page).getByRole('checkbox', { name: 'I ran out of time' }).click();
  await expect(sheet(page)).toContainText('Stopped at 20:00. You come after everyone who finished.');
  await expect(sheet(page).getByRole('button', { name: 'Save your rounds' })).toBeDisabled();
  await sheet(page).getByRole('textbox', { name: 'full rounds' }).fill('3');
  await sheet(page).getByRole('textbox', { name: 'extra reps' }).fill('10');
  await shot(page, 'score-out');
  await sheet(page).getByRole('button', { name: 'Save 3 rounds + 10' }).click();
  await expect.poll(() => saved(state)).toMatchObject({ seconds: null, rounds: 3, reps: 10, capped: true, more: { heart_rate: 168, feel: 4, words: 'Good pace' } });
  expect(saved(state)!.more).not.toHaveProperty('calories');
  await page.getByRole('button', { name: /Long row.*3 rounds \+ 10/ }).click();
  await page.getByRole('button', { name: 'Change what you logged' }).click();
  await expect(sheet(page).getByRole('checkbox', { name: 'I ran out of time' })).toBeChecked();
  await expect(sheet(page).getByRole('textbox', { name: 'full rounds' })).toHaveValue('3');
});

const KINDS = [
  ['weight', 'kilograms', '82,5', 'Save 82.5 kg', { score: 'weight', value: 82.5 }],
  ['reps', 'reps', '144', 'Save 144 reps', { score: 'reps', value: 144 }],
  ['calories', 'calories', '212', 'Save 212 cal', { score: 'calories', value: 212 }],
  ['meters', 'meters', '5000', 'Save 5000 m', { score: 'meters', value: 5000 }],
  ['centimeters', 'centimeters', '45,5', 'Save 45.5 cm', { score: 'centimeters', value: 45.5 }],
  ['watts', 'watts', '210', 'Save 210 W', { score: 'watts', value: 210 }],
  ['cadence', 'strokes or turns per minute', '28', 'Save 28 per min', { score: 'cadence', value: 28 }],
  ['heart_rate', 'heart rate', '168', 'Save 168 bpm', { score: 'heart_rate', value: 168 }],
] as const;
test('two workouts that are only called after their kind are never compared', async ({ page }) => {
  const state = await serve(page, 'client');
  state.workout_parts.push(part({ id: 'p0', day: '2026-12-02' }), part({ note: 'Another workout' }));
  state.part_logs.push(log({ part_id: 'p0', day: '2026-12-02', seconds: 1004 }));
  await signIn(page);
  await page.getByRole('button', { name: 'Save your time' }).click();
  await expect(sheet(page)).toContainText('Minutes and seconds');
  await page.waitForTimeout(500);
  await expect(sheet(page)).not.toContainText('Last time');
  await expect(sheet(page).getByRole('textbox', { name: 'minutes' })).toHaveValue('');
});

test('every other kind saves and shows on the card', async ({ page }) => {
  const state = await serve(page, 'client');
  KINDS.forEach(([score], i) => state.workout_parts.push(part({ id: score, position: i, name: `Work ${score}`, score, format: null })));
  state.workout_parts.push(part({ id: 'feel', position: 20, name: 'Work feel', score: 'feel', format: null }), part({ id: 'words', position: 21, name: 'Work words', score: 'words', format: null }));
  await signIn(page);
  for (const [score, label, typed, button, row] of KINDS) {
    await next(page).click();
    await sheet(page).getByRole('spinbutton', { name: label }).fill(typed.replace(',', '.'));
    if (score === 'weight') await shot(page, 'score-weight');
    await sheet(page).getByRole('button', { name: button }).click();
    await expect(sheet(page)).toHaveCount(0);
    await expect.poll(() => saved(state, score)).toMatchObject({ seconds: null, rounds: null, ...row });
    await expect(page.getByRole('button', { name: new RegExp(`Work ${score}.*${button.slice(5)}`) })).toBeVisible();
  }
  await next(page).click();
  await expect(sheet(page).getByRole('button', { name: 'Save your score' })).toBeDisabled();
  await sheet(page).getByRole('button', { name: /All out/ }).click();
  await shot(page, 'score-feel');
  await sheet(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('button', { name: /Work feel.*All out/ })).toBeVisible();
  await next(page).click();
  await sheet(page).getByRole('textbox', { name: 'In your words' }).fill('Legs were heavy, and the last round took much longer than the rest');
  await sheet(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('button', { name: /Work words.*Legs were heavy/ })).toBeVisible();
  await expect.poll(() => [saved(state, 'feel'), saved(state, 'words')]).toMatchObject([{ score: 'feel', value: 5 }, { score: 'words', value: null }]);
  await shot(page, 'score-cards');
});

test('an older result stays readable when the coach asks for something else', async ({ page }) => {
  const state = await serve(page, 'client');
  state.workout_parts.push(part({ score: 'calories', format: null }));
  state.part_logs.push(log({ seconds: 978 }));
  await signIn(page);
  await page.getByRole('button', { name: /Engine.*16:18/ }).click();
  await page.getByRole('button', { name: 'Change what you logged' }).click();
  await expect(sheet(page)).toContainText('You saved 16:18 before. Saving again replaces it.');
  await sheet(page).getByRole('spinbutton', { name: 'calories' }).fill('212');
  await sheet(page).getByRole('button', { name: 'Save 212 cal' }).click();
  await expect.poll(() => saved(state)).toMatchObject({ seconds: null, score: 'calories', value: 212 });
});

test('a score is kept without a connection and sent later', async ({ page }) => {
  const state = await serve(page, 'client');
  state.workout_parts.push(part({ score: 'watts', format: { type: 'emom', every: 1, minutes: 10 }, also: ['feel'] }), part({ id: 'p2', name: 'Core', position: 2, score: 'done', format: null, also: ['heart_rate'] }));
  await signIn(page);
  await expect(next(page)).toBeVisible();
  state.offline = true;
  await next(page).click();
  await sheet(page).getByRole('spinbutton', { name: 'watts' }).fill('210');
  await sheet(page).getByRole('button', { name: /About right/ }).click();
  await sheet(page).getByRole('button', { name: 'Save 210 W' }).click();
  await expect(page.getByRole('button', { name: /Engine.*210 W/ })).toBeVisible();
  expect(saved(state)).toBeUndefined();
  state.offline = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect.poll(() => saved(state)).toMatchObject({ score: 'watts', value: 210, more: { feel: 3 } });
  // Only done or not, with something beside it.
  await next(page).click();
  await sheet(page).getByRole('textbox', { name: 'Heart rate' }).fill('120');
  await sheet(page).getByRole('button', { name: 'Mark as done' }).click();
  await expect.poll(() => saved(state, 'p2')).toMatchObject({ value: null, more: { heart_rate: 120 } });
});
