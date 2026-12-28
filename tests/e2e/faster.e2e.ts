import { expect, test, type Page } from '@playwright/test';
import { serve, signIn, type State } from './server.ts';

const phone = () => test.info().project.name === 'phone';
const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(600); // Lets the motion finish.
  await page.screenshot({ path: `test-results/shots/${test.info().project.name}-${name}.png` });
};
const noSideScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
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
/** Starts ticking: a held section on a phone, a button on a laptop. */
async function tick(page: Page, name: string) {
  if (!phone()) await page.getByRole('button', { name: 'Select' }).click();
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
  expect(await page.locator('a.part').evaluateAll((all) => all.map((el) => [el.getClientRects().length, el.clientWidth === el.parentElement!.clientWidth]))).toEqual(Array.from({ length: phone() ? 2 : 3 }, () => [1, true]));
  await shot(page, 'plan');
});

test('a coach saves a week as a template, gives it to someone and takes it back', async ({ page }) => {
  const state = await serve(page, 'coach');
  week(state);
  await signIn(page, '/plan');
  await page.getByRole('button', { name: 'Templates' }).click();
  await page.getByRole('button', { name: 'Save this week as a template' }).click();
  await page.getByLabel('Name').fill('Base week');
  await page.getByRole('button', { name: 'Save the template' }).click();
  await expect(page.getByText('Base week is saved in your templates')).toBeVisible();
  expect((state.templates[0]!.parts as { offset: number }[]).map((p) => p.offset)).toEqual([2, 2, 4]);
  await page.getByRole('button', { name: 'Templates', exact: true }).click();
  await shot(page, 'templates');
  await page.getByRole('button', { name: /^Base week/ }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('button', { name: 'Everyone' }).click();
  await sheet.getByRole('button', { name: 'Mihai' }).click();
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
  await shot(page, 'ticked');
  await noSideScroll(page);
  await bar(page).getByRole('button', { name: 'Copy to' }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('button', { name: 'Everyone' }).click();
  await sheet.getByRole('button', { name: 'Mihai' }).click();
  await sheet.getByRole('button', { name: 'Me' }).click();
  state.offline = true;
  await sheet.getByRole('button', { name: 'Add to 2 plans' }).click();
  await expect(sheet.getByRole('alert')).toBeVisible();
  state.offline = false;
  await sheet.getByRole('button', { name: 'Add to 2 plans' }).click();
  await expect(page.getByText('Added for you, Mihai').or(page.getByText('Added for Mihai, you'))).toBeVisible();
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
  await page.getByRole('button', { name: 'Month' }).click();
  await expect(page).toHaveURL(/view=month/);
  await expect(page.getByRole('heading', { name: 'December 2026' })).toBeVisible();
  await shot(page, 'month');
  await noSideScroll(page);
  await page.getByRole('button', { name: 'Month after' }).click();
  await expect(page.getByRole('heading', { name: 'January 2027' })).toBeVisible();
});
