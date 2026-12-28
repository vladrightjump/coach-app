import { expect, test, type Page } from '@playwright/test';
import { serve, signIn, type State } from './server.ts';

const phone = () => test.info().project.name === 'phone';
const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(600); // Lets the motion finish.
  await page.screenshot({ path: `test-results/shots/${test.info().project.name}-${name}.png` });
};
// Not against innerWidth, because a phone makes that wider when something sticks out.
const noSideScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
// A Wednesday, so there are days before and after it in the week.
const NOW = new Date('2026-12-30T10:00:00');
const DAY = '2026-12-30';

const item = (id: string, name: string, more = {}) => ({ id, exercise_id: name === 'Back Squat' ? 'e1' : 'e2', name, sets: 3, reps: '5', pct: null, kg: null, rest: null, ...more });
const part = (id: string, more = {}) => ({ id, workspace_id: 'ws-1', user_id: null, team_id: null, day: DAY, position: 1, kind: 'strength', name: id, note: '', minutes: 20, effort: null, score: 'done', format: null, items: [], own_day: false, archived_at: null, ...more });
const RAMP = [{ reps: '8', by: 'pct', load: 50, warm: true }, { reps: '5', by: 'pct', load: 80 }, { reps: '1', by: 'rpe', load: 8 }];
function week(state: State) {
  state.workout_parts.push(
    part('p1', { name: 'Squats', effort: 8, items: [item('a', 'Back Squat')] }),
    part('p2', { position: 2, kind: 'engine', name: 'Engine', effort: 5, minutes: 30, note: 'Run' }),
    part('p3', { day: '2027-01-01', name: 'Fronts', items: [item('b', 'Front Squat')] }),
  );
}
const live = (state: State) => state.workout_parts.filter((p) => !p.archived_at);
const card = (page: Page, name: string) => page.locator('a.part').filter({ hasText: name });
/** Something from the More menu of the plan, which is a sheet on a phone. */
async function more(page: Page, name: string) {
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await page.getByRole('menuitem', { name }).click();
}
/** Week or month: beside the title on a laptop, in the More sheet on a phone. */
async function view(page: Page, name: 'Week' | 'Month') {
  if (phone()) await page.getByRole('button', { name: 'More', exact: true }).click();
  await page.getByRole('button', { name, exact: true }).click();
}
/** Turns a layer of the plan on or off, and closes the menu. */
async function layer(page: Page, name: string) {
  await page.getByRole('button', { name: phone() ? 'More' : 'Show', exact: true }).click();
  await page.getByRole('menuitemcheckbox', { name }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
}
/** Starts ticking: a held section on a phone, the menu on a laptop. */
async function tick(page: Page, name: string) {
  if (!phone()) await more(page, 'Select');
  else {
    await card(page, name).dispatchEvent('pointerdown', { pointerType: 'touch', bubbles: true });
    await page.clock.runFor(500);
    await card(page, name).dispatchEvent('pointerup', { pointerType: 'touch', bubbles: true });
    await card(page, name).dispatchEvent('click');
    return;
  }
  await card(page, name).click();
}
const bar = (page: Page) => page.getByRole('region', { name: 'Ticked sections' });

test.beforeEach(({ page }) => page.clock.install({ time: NOW }));

test('a coach gives each set its own weight', async ({ page }) => {
  const state = await serve(page, 'coach');
  week(state);
  await signIn(page, `/day?day=${DAY}`);
  const row = page.getByRole('region', { name: 'Squats' }).getByRole('listitem').filter({ hasText: 'Back Squat' }).first();
  await row.getByRole('button', { name: 'Set each one' }).click();
  await expect(row.getByLabel(/^Reps of set/)).toHaveCount(3);
  await row.getByRole('button', { name: 'Set 1 is a warm-up' }).click();
  for (const [n, pct] of [[1, 50], [2, 70], [3, 80]] as const) {
    await row.getByRole('button', { name: `Weight of set ${n} in` }).click();
    await page.getByRole('option', { name: '% of best' }).or(page.getByRole('menuitemradio', { name: '% of best' })).first().click();
    await row.getByRole('textbox', { name: `Weight of set ${n}`, exact: true }).fill(String(pct));
  }
  await row.getByLabel('Reps of set 3').fill('3');
  await row.getByRole('button', { name: 'Add a set' }).click();
  await shot(page, 'each-set');
  await noSideScroll(page);
  await row.getByRole('button', { name: 'Delete set 4' }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect.poll(() => (state.workout_parts[0]!.items as { plan?: unknown }[])[0]!.plan).toEqual([{ reps: '5', by: 'pct', load: 50, warm: true }, { reps: '5', by: 'pct', load: 70 }, { reps: '3', by: 'pct', load: 80 }]);
});

test('a client sees and logs the weight of each set', async ({ page }) => {
  const state = await serve(page, 'client');
  state.workout_parts.push(part('p1', { name: 'Squats', effort: 8, items: [item('a', 'Back Squat', { plan: RAMP, reps: '8-5-1' })] }));
  state.best_lifts.push({ workspace_id: 'ws-1', user_id: 'user-1', exercise_id: 'e1', kg: 100 });
  await signIn(page);
  await shot(page, 'each-set-today');
  await noSideScroll(page);
  await page.goto('/workout/p1');
  await shot(page, 'each-set-session');
  await noSideScroll(page);
});

test('the sections of a day are whole cards in the plan', async ({ page }) => {
  const state = await serve(page, 'coach');
  week(state);
  await signIn(page, '/plan');
  await expect(card(page, 'Engine')).toBeVisible();
  // The color is one box as wide as its place, not a strip per line.
  expect(await page.locator('a.part').evaluateAll((all) => all.map((el) => [el.getClientRects().length, el.clientWidth === el.parentElement!.clientWidth]))).toEqual([[1, true], [1, true], [1, true]]);
  await shot(page, 'plan');
});

test('a coach saves a week as a template, gives it to someone and takes it back', async ({ page }) => {
  const state = await serve(page, 'coach');
  week(state);
  await signIn(page, '/plan');
  await more(page, 'Save this week as a template');
  await page.getByLabel('Name').fill('Base week');
  await page.getByRole('button', { name: 'Save the template' }).click();
  await expect(page.getByText('Base week is saved in your templates')).toBeVisible();
  expect((state.templates[0]!.parts as { offset: number }[]).map((p) => p.offset)).toEqual([2, 2, 4]);
  await more(page, 'Add a template');
  await shot(page, 'templates');
  await page.getByRole('button', { name: /^Base week/ }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('checkbox', { name: 'Everyone' }).click();
  await sheet.getByRole('checkbox', { name: 'Mihai' }).click();
  await sheet.getByRole('button', { name: 'Week after' }).click();
  await shot(page, 'send');
  await sheet.getByRole('button', { name: 'Add to the plan' }).click();
  await expect(page.getByText('Added for Mihai')).toBeVisible();
  expect(live(state).filter((p) => p.user_id === 'user-2').map((p) => p.day)).toEqual(['2027-01-06', '2027-01-06', '2027-01-08']);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => live(state)).toHaveLength(3);
});

test('a coach ticks sections and copies them to two people, and a lost connection makes no doubles', async ({ page }) => {
  const state = await serve(page, 'coach');
  week(state);
  await signIn(page, '/plan');
  await tick(page, 'Squats');
  await card(page, 'Engine').click();
  await expect(bar(page)).toContainText('2 sections');
  if (phone()) await expect(page.getByRole('heading', { level: 1 })).toHaveText('2 sections');
  await shot(page, 'ticked');
  await noSideScroll(page);
  await bar(page).getByRole('button', { name: 'Send to' }).click();
  const sheet = page.getByRole('dialog');
  await shot(page, 'send-people');
  await sheet.getByRole('checkbox', { name: 'Mihai' }).click();
  await sheet.getByRole('checkbox', { name: 'Me' }).click();
  state.offline = true;
  await sheet.getByRole('button', { name: 'Send to 2 people' }).click();
  await expect(sheet.getByRole('alert')).toBeVisible();
  state.offline = false;
  await sheet.getByRole('button', { name: 'Send to 2 people' }).click();
  await expect(page.getByText('Sent to you, Mihai')).toBeVisible();
  expect(live(state)).toHaveLength(7);
  await expect(bar(page)).toHaveCount(0);
});

test('a coach deletes ticked sections and gets them back, and logged ones stay where they are', async ({ page }) => {
  const state = await serve(page, 'coach');
  week(state);
  state.part_logs.push({ workspace_id: 'ws-1', part_id: 'p1', user_id: 'user-2', day: DAY, done_at: `${DAY}T08:00:00Z` });
  await signIn(page, '/plan');
  await tick(page, 'Engine');
  await bar(page).getByRole('button', { name: 'Delete' }).click();
  await expect.poll(() => live(state)).toHaveLength(2);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => live(state)).toHaveLength(3);
  await expect(card(page, 'Engine')).toBeVisible();

  await tick(page, 'Squats');
  await card(page, 'Engine').click();
  const move = async () => {
    await bar(page).getByRole('button', { name: 'Move' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Week after' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Move here' }).click();
  };
  await move();
  await expect(page.getByRole('alert')).toContainText('Squats on Wednesday');
  expect(live(state).filter((p) => p.day === DAY)).toHaveLength(2);
  await page.getByRole('button', { name: 'Close' }).click();
  await card(page, 'Squats').click();
  await move();
  await expect(page.getByText('1 section moved')).toBeVisible();
  expect(live(state).find((p) => p.id === 'p2')!.day).toBe('2027-01-06');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => live(state).find((p) => p.id === 'p2')!.day).toBe(DAY);
});

test('a coach sees the load of the week and the whole month', async ({ page }) => {
  const state = await serve(page, 'coach');
  week(state);
  state.workout_parts.push(part('old', { day: '2026-12-23', name: 'Old', effort: 5 }));
  await signIn(page, '/plan');
  await expect(page.getByText('310', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('210% more than the week before')).toBeVisible();
  await shot(page, 'load');
  await view(page, 'Month');
  await expect(page).toHaveURL(/view=month/);
  await expect(page.getByRole('heading', { name: 'December 2026' })).toBeVisible();
  await shot(page, 'month');
  await noSideScroll(page);
  await page.getByRole('button', { name: 'Month after' }).click();
  await expect(page.getByRole('heading', { name: 'January 2027' })).toBeVisible();
});

test('a coach copies two days and pastes them on another day of someone else', async ({ page }) => {
  const state = await serve(page, 'coach');
  week(state);
  await signIn(page, '/plan');
  await tick(page, 'Squats');
  // The first tap finishes the day, the head of the other day takes all of it.
  await card(page, 'Engine').click();
  await page.getByRole('checkbox', { name: 'Tick Friday', exact: true }).click();
  await expect(bar(page)).toContainText('3 sections, 2 days');
  await bar(page).getByRole('button', { name: 'Copy' }).click();
  await expect(page.getByText('3 sections copied')).toBeVisible();
  await page.getByRole('button', { name: 'Mihai' }).click();
  await page.getByRole('button', { name: 'Week after' }).click();
  await expect(page.getByRole('button', { name: /^Paste on/ })).toHaveCount(7);
  await shot(page, 'paste');
  await noSideScroll(page);
  // The connection drops, and pasting again doesn't leave two of them.
  state.offline = true;
  await page.getByRole('button', { name: 'Paste on Tuesday' }).click();
  await expect(page.locator('.toast')).toBeVisible();
  state.offline = false;
  await page.getByRole('button', { name: 'Paste on Tuesday' }).click();
  await expect(page.getByText('3 sections pasted')).toBeVisible();
  expect(live(state).filter((p) => p.user_id === 'user-2').map((p) => p.day)).toEqual(['2027-01-05', '2027-01-05', '2027-01-07']);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => live(state)).toHaveLength(3);
  await view(page, 'Month');
  await expect(page.getByRole('button', { name: /^Paste on/ })).toHaveCount(35);
  await shot(page, 'paste-month');
  await noSideScroll(page);
  await page.getByRole('button', { name: 'Clear' }).click();
  await expect(page.getByRole('button', { name: /^Paste on/ })).toHaveCount(0);
});

test('a coach ticks a whole week in the month, copies it, moves it and keeps it as a template', async ({ page }) => {
  const state = await serve(page, 'coach');
  week(state);
  state.workout_parts.push(...['Four', 'Five', 'Six'].map((name, i) => part(name, { name, position: 3 + i })), part('there', { day: '2027-02-10', name: 'There' }));
  await signIn(page, '/plan?view=month&day=2026-12-30');
  const box = page.getByRole('checkbox', { name: 'Tick the week 28 Dec to 3 Jan' });
  if (!phone()) await expect(page.getByText('2 more')).toBeVisible();
  await expect(page.getByRole('checkbox', { name: /^Tick the week/ })).toHaveCount(1);
  await box.click();
  await expect(bar(page)).toContainText('1 week, 6 sections');
  await shot(page, 'month-ticked');
  await noSideScroll(page);
  await bar(page).getByRole('button', { name: 'Save' }).click();
  await page.getByLabel('Name').fill('Hard week');
  await page.getByRole('button', { name: 'Save the template' }).click();
  await expect.poll(() => state.templates.map((t) => [t.kind, (t.parts as { offset: number }[])[0]!.offset])).toEqual([['week', 2]]);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await bar(page).getByRole('button', { name: 'Copy' }).click();
  // A week starts on its Monday, so its days stay where they are in the week.
  await page.getByRole('button', { name: 'Paste on Monday 7 December' }).click();
  await expect(page.getByText('6 sections pasted')).toBeVisible();
  expect(live(state).filter((p) => p.day === '2026-12-09')).toHaveLength(5);
  await page.getByRole('button', { name: 'Clear' }).click();

  await box.click();
  await bar(page).getByRole('button', { name: 'Move' }).click();
  for (let i = 0; i < 6; i++) await page.getByRole('dialog').getByRole('button', { name: 'Week after' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Move here' }).click();
  await expect(page.getByText('6 sections moved')).toBeVisible();
  // They come after what is there, also on a day that wasn't on the screen.
  expect(live(state).filter((p) => p.day === '2027-02-10').map((p) => p.position)).toEqual([2, 3, 4, 5, 6, 1]);
});

test('the plan folds to names and hides the load, also after opening it again', async ({ page }) => {
  const state = await serve(page, 'coach');
  week(state);
  Object.assign(state.workout_parts[1]!, { score: 'time' });
  await signIn(page, '/plan');
  await expect(card(page, 'Squats')).toContainText('Back Squat');
  await expect(card(page, 'Engine').getByRole('img', { name: 'Score' })).toBeVisible();
  await expect(card(page, 'Squats').getByRole('img')).toHaveCount(0);
  await layer(page, 'Exercises');
  await layer(page, 'Load');
  for (const again of [false, true]) {
    if (again) await page.reload();
    await expect(card(page, 'Squats')).toHaveText('A Squats');
    await expect(card(page, 'Engine')).toHaveText('B Engine');
    await expect(page.getByText('310', { exact: true })).toHaveCount(0);
  }
  await shot(page, 'names');
  await layer(page, 'Exercises');
  await expect(card(page, 'Squats')).toContainText('Back Squat');
});

test('with many people the plan stays calm, and the others are found by name', async ({ page }) => {
  const state = await serve(page, 'coach');
  week(state);
  const names = ['Elena', 'Dan', 'Ioana Alexandra Constantinescu-Popescu', 'Radu', 'Sofia', 'Vlad', 'Zoe', 'Andrei', 'Bianca', 'Cristi'];
  state.people.push(...names.map((name, i) => ({ user_id: `user-${i + 3}`, name, role: 'client', level: 1, joined_at: '2026-01-03T00:00:00Z' })));
  await signIn(page, '/plan');
  const row = page.getByRole('group', { name: 'Show the plan for' });
  await expect(row.getByRole('button')).toHaveCount(8);
  await expect(row.getByRole('button').last()).toHaveText('Find');
  await row.getByRole('button', { name: 'Find' }).click();
  await expect(page.getByRole('searchbox')).toBeFocused();
  await shot(page, 'find');
  await noSideScroll(page);
  await page.getByRole('searchbox').fill('zo');
  await page.getByRole('dialog').getByRole('button', { name: 'Zoe' }).click();
  await expect(page).toHaveURL(/who=user-9/);
  // Someone who isn't among the first seven has a chip while they are chosen.
  const zoe = row.getByRole('button', { name: 'Zoe' });
  await expect(zoe).toHaveAttribute('aria-pressed', 'true');
  await expect(zoe).toBeInViewport({ ratio: 1 });
  await expect(row.getByRole('button')).toHaveCount(9);
  await shot(page, 'found');
});

test('the title, the people and the first section fit on a small phone', async ({ page }) => {
  test.skip(!phone(), 'Only about phones');
  const state = await serve(page, 'coach');
  week(state);
  state.workout_parts.push(part('long', { position: 3, name: 'Long', items: [item('c', 'Back Squat', { plan: [...RAMP, ...RAMP], reps: '8-5-1-8-5-1' })] }));
  await page.setViewportSize({ width: 360, height: 640 });
  await signIn(page, '/plan');
  await expect(card(page, 'Squats')).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('heading', { name: '28 Dec to 3 Jan' })).toBeInViewport({ ratio: 1 });
  await noSideScroll(page);
  await shot(page, 'small');
});

test('the whole plan works by keyboard', async ({ page }) => {
  test.skip(phone(), 'Keys are for a laptop');
  const state = await serve(page, 'coach');
  week(state);
  await signIn(page, '/plan');
  await page.getByRole('button', { name: 'More', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menuitem', { name: 'Select' })).toBeFocused();
  await page.keyboard.press('Enter');
  await page.getByRole('checkbox', { name: 'Tick Wednesday', exact: true }).focus();
  await page.keyboard.press('Space');
  await expect(bar(page)).toContainText('2 sections');
  await card(page, 'Fronts').focus();
  await page.keyboard.press('Enter');
  await expect(bar(page)).toContainText('3 sections, 2 days');
  await bar(page).getByRole('button', { name: 'Copy' }).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Paste on Thursday' }).focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => live(state).map((p) => p.day)).toEqual([DAY, DAY, '2027-01-01', '2026-12-31', '2026-12-31', '2027-01-02']);
});

test('a phone comes back from a day to the same day', async ({ page }) => {
  test.skip(!phone(), 'A laptop shows the whole week');
  const state = await serve(page, 'coach');
  week(state);
  state.workout_parts.push(...['One', 'Two', 'Three', 'Four'].map((name, i) => part(name, { name, day: '2026-12-29', position: i, note: 'Easy\nSlow\nLong\nCalm' })));
  await signIn(page, '/plan');
  await page.getByRole('link', { name: 'Write Friday' }).click();
  await page.getByRole('link', { name: 'Back to the week' }).click();
  await expect(card(page, 'Fronts')).toBeInViewport({ ratio: 1 });
  await page.getByRole('button', { name: 'Week after' }).click();
  await expect(page.getByRole('heading', { name: '4 to 10 January' })).toBeInViewport({ ratio: 1 });
});
