import { expect, test, type Locator, type Page } from '@playwright/test';
import type { PlanSet } from '../../src/lib/workout.ts';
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

const RAMP = [{ reps: '8', by: 'pct', load: 50, warm: true }, { reps: '5', by: 'pct', load: 80 }, { reps: '1', by: 'rpe', load: 8 }];
const item = (id: string, name: string, more = {}) => ({ id, exercise_id: name === 'Back Squat' ? 'e1' : 'e2', name, sets: 3, reps: '5', pct: null, kg: null, rest: null, ...more });
const part = (id: string, more = {}) => ({ id, workspace_id: 'ws-1', user_id: null, team_id: null, day: DAY, position: 1, kind: 'strength', name: id, note: '', minutes: 20, effort: null, score: 'done', format: null, items: [], own_day: false, archived_at: null, ...more });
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
  await more(page, 'From your library');
  await shot(page, 'templates');
  await page.getByRole('button', { name: /^Base week/ }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('checkbox', { name: 'All clients' }).click();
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

test('a coach sends sections to everyone with a label, and nobody gets them twice', async ({ page }) => {
  const state = await serve(page, 'coach');
  const ws = { workspace_id: 'ws-1' };
  week(state);
  const client = (user_id: string, name: string) => ({ user_id, name, role: 'client', level: 1, joined_at: '2026-01-02T00:00:00Z' });
  state.people.push(client('user-3', 'Elena'), client('user-4', 'Dan'), ...Array.from({ length: 8 }, (_, i) => client(`more-${i}`, `Person ${i}`)));
  state.teams.push({ id: 'team-1', ...ws, name: 'Evening', archived_at: null });
  state.team_members.push({ ...ws, team_id: 'team-1', user_id: 'user-3' });
  state.labels.push({ id: 'home', ...ws, name: 'At home' }, { id: 'race', ...ws, name: 'Race' }, { id: 'nobody', ...ws, name: 'Nobody' });
  for (const [label_id, user_id] of [['home', 'user-3'], ['home', 'user-4'], ['race', 'user-4'], ['race', 'user-2']]) state.label_people.push({ ...ws, label_id, user_id });
  await signIn(page, '/plan');
  await tick(page, 'Squats');
  await bar(page).getByRole('button', { name: 'Send to' }).click();
  const sheet = page.getByRole('dialog');
  const label = (name: string) => sheet.getByRole('group', { name: 'Labels' }).getByRole('button', { name });
  await expect(sheet.getByRole('group', { name: 'Labels' }).getByRole('button')).toHaveText(['At home, 2', 'Race, 2']);
  await label('At home').click();
  await label('Race').click();
  await expect(label('At home')).toHaveAttribute('aria-pressed', 'true');
  // Dan has both labels.
  await expect(sheet.getByRole('button', { name: 'Send to 3 people' })).toBeVisible();
  await label('Race').click();
  await expect(label('At home')).toHaveAttribute('aria-pressed', 'false');
  await label('At home').click();
  await sheet.getByRole('checkbox', { name: 'Evening' }).click();
  await expect(sheet.getByText('Elena gets it once, with Evening.')).toBeVisible();
  await shot(page, 'send-labels');
  await noSideScroll(page);
  await sheet.getByRole('button', { name: 'Send to 2 plans' }).click();
  await expect(page.getByText('Sent to Evening, Dan')).toBeVisible();
  expect(live(state).slice(3).map((p) => p.team_id ?? p.user_id).toSorted()).toEqual(['team-1', 'user-4']);
});

test('a template starts with who is open on top, and says when only its start is in the past', async ({ page }) => {
  const state = await serve(page, 'coach');
  state.people.push(...Array.from({ length: 20 }, (_, i) => ({ user_id: `more-${i}`, name: `Person ${i}`, role: 'client', level: 1, joined_at: '2026-01-02T00:00:00Z' })));
  state.templates.push({ id: 'w', workspace_id: 'ws-1', kind: 'week', name: 'Race week', length: 5, tags: [], archived_at: null, parts: [0, 4].map((offset) => ({ offset, kind: 'easy', name: 'Easy', note: '', minutes: 20, score: 'done', format: null, items: [] })) });
  await signIn(page, '/plan?who=more-15');
  await more(page, 'From your library');
  await page.getByRole('button', { name: /^Race week/ }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('checkbox').first()).toHaveAccessibleName('Person 15');
  await expect(sheet.getByRole('checkbox').first()).toBeChecked();
  await expect(sheet.getByText('Monday 28 December to Friday 1 January, which starts in the past')).toBeVisible();
  await shot(page, 'send-top');
  await sheet.getByRole('button', { name: 'Week before' }).click();
  await expect(sheet.getByText('Monday 21 December to Friday 25 December, which is in the past')).toBeVisible();
});

test('a new section without exercises is kept when something was set, and else the coach hears about it', async ({ page }) => {
  const state = await serve(page, 'coach');
  await signIn(page, `/day?day=${DAY}`);
  const adds = page.getByRole('group', { name: 'Add a section' });
  const done = () => page.getByRole('button', { name: 'Done', exact: true }).click();
  const close = async () => { if (await page.getByRole('dialog').count()) await page.keyboard.press('Escape'); };
  await adds.getByRole('button', { name: 'Cooldown' }).click();
  await close();
  await done();
  await expect(page.getByText("Cooldown was empty, so it wasn't saved")).toBeVisible();
  expect(state.workout_parts).toHaveLength(0);
  await page.goto(`/day?day=${DAY}`);
  await adds.getByRole('button', { name: 'Core' }).click();
  await close();
  await adds.getByRole('button', { name: 'Cooldown' }).click();
  await close();
  await page.getByRole('button', { name: 'More for Cooldown' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /more effort/i }).click();
  await page.keyboard.press('Escape');
  await done();
  await expect(page.getByText(/is saved for all clients\. Core was empty, so it wasn't saved/)).toBeVisible();
  expect(state.workout_parts.map((p) => [p.kind, p.effort])).toEqual([['cooldown', 1]]);
});

test('a coach types an amount without a unit, and no new exercise is made', async ({ page }) => {
  const state = await serve(page, 'coach');
  await signIn(page, `/day?day=${DAY}`);
  await page.getByRole('group', { name: 'Add a section' }).getByRole('button', { name: 'Strength' }).click();
  const field = page.getByRole('combobox', { name: 'Add an exercise' });
  if (phone()) await page.getByRole('button', { name: 'Add an exercise' }).click();
  await field.fill('30 back squats');
  await expect(page.getByRole('option').first()).toContainText('Back Squat');
  await expect(page.getByRole('option').first()).toContainText('3 × 30');
  await shot(page, 'typed-amount');
  await field.press('Enter');
  await expect(page.getByRole('region', { name: 'Strength' })).toContainText('Back Squat');
  if (phone()) await page.getByRole('button', { name: 'Add an exercise' }).click();
  await field.fill('front squat 5,3,1 @2RIR');
  await field.press('Enter');
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect.poll(() => state.workout_parts.length).toBe(1);
  expect((state.workout_parts[0]!.items as { name: string; reps: string; plan?: PlanSet[] }[]).map((i) => [i.name, i.reps, i.plan?.map((s) => `${s.reps} ${s.by} ${s.load}`)])).toEqual([['Back Squat', '30', undefined], ['Front Squat', '5-3-1', ['5 rir 2', '3 rir 2', '1 rir 2']]]);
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
  // Something is planned on Friday, so it isn't a day of rest. A light week doesn't fill the bars.
  await expect(page.getByRole('region', { name: 'Friday' })).toContainText('No effort');
  await expect(page.getByText('No effort')).toHaveCount(1);
  expect(await page.locator('.load-bar i').evaluate((el) => el.style.width)).toBe('62%');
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
  // What is copied goes along to another tab and back, and the last thing on the page stays above the bar.
  const words = page.locator('.action-bar.words');
  const tabs = page.getByRole('navigation', { name: 'Main' });
  await tabs.getByRole('link', { name: 'Library' }).click();
  await expect(page.getByText('64 exercises')).toBeVisible();
  await tabs.getByRole('link', { name: 'Plan' }).click();
  await expect(words).toBeVisible();
  if (phone()) {
    await expect(async () => {
      await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
      const [over, under, last] = await Promise.all([words, tabs, page.locator('.week > section').last()].map(async (l) => (await l.boundingBox())!));
      expect(over!.y + over!.height).toBeLessThanOrEqual(under!.y);
      expect(last!.y + last!.height).toBeLessThanOrEqual(over!.y);
    }).toPass({ timeout: 5000 });
  }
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

test('the plan folds to names and hides the load and the results, also after opening it again', async ({ page }) => {
  const state = await serve(page, 'coach');
  week(state);
  Object.assign(state.workout_parts[1]!, { score: 'time' });
  await signIn(page, '/plan');
  await expect(card(page, 'Squats')).toContainText('Back Squat');
  await expect(card(page, 'Engine').getByRole('img', { name: 'Score' })).toBeVisible();
  await expect(card(page, 'Squats').getByRole('img')).toHaveCount(0);
  await layer(page, 'Exercises');
  await layer(page, 'Results');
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
  state.workout_parts.push(part('long', { position: 3, name: 'Long', items: [item('c', 'Back Squat', { sets: 6, plan: [...RAMP, ...RAMP], reps: '8-5-1-8-5-1' })] }));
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
  await expect(card(page, 'Squats')).toBeVisible();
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
  await expect(page.getByRole('button', { name: 'Paste on Monday' })).toBeFocused();
  await page.getByRole('button', { name: 'Paste on Thursday' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByText('3 sections pasted')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Paste on Thursday' })).toBeFocused();
  await expect.poll(() => live(state).map((p) => p.day)).toEqual([DAY, DAY, '2027-01-01', '2026-12-31', '2026-12-31', '2027-01-02']);
});

test('a phone comes back from a day to the same day', async ({ page }) => {
  test.skip(!phone(), 'A laptop shows the whole week');
  const state = await serve(page, 'coach');
  week(state);
  state.workout_parts.push(...['One', 'Two', 'Three', 'Four'].map((name, i) => part(name, { name, day: '2026-12-29', position: i, note: 'Easy\nSlow\nLong\nCalm' })));
  await signIn(page, '/plan');
  // Another week starts at its top, also the first one.
  await page.getByRole('button', { name: 'Week before' }).click();
  await expect(page.getByRole('heading', { name: '21 to 27 Dec' })).toBeInViewport({ ratio: 1 });
  await page.getByRole('button', { name: 'Week after' }).click();
  await page.getByRole('link', { name: 'Write Friday' }).click();
  await page.getByRole('link', { name: 'Back to the week' }).click();
  await expect(card(page, 'Fronts')).toBeInViewport({ ratio: 1 });
  await page.getByRole('button', { name: 'Week after' }).click();
  await expect(page.getByRole('heading', { name: '4 to 10 January' })).toBeInViewport({ ratio: 1 });
});

/** Two taps before the page is drawn again. */
const twice = (el: Locator) => el.evaluate((b: HTMLElement) => { b.click(); b.click(); });

test('a double tap or a lost answer copies only once', async ({ page }) => {
  const state = await serve(page, 'coach');
  week(state);
  await signIn(page, '/plan?day=2027-01-06');
  // The connection drops after everything was saved.
  state.lost = true;
  await page.getByRole('button', { name: 'Copy last week here' }).click();
  await expect(page.locator('.toast')).toBeVisible();
  await expect(card(page, 'Fronts')).toBeVisible();
  state.lost = false;
  await more(page, 'Copy last week here');
  await expect(page.getByText('Last week is copied')).toBeVisible();
  expect(live(state)).toHaveLength(6);

  await page.getByRole('button', { name: 'Week after' }).click();
  await twice(page.getByRole('button', { name: 'Copy last week here' }));
  await expect(card(page, 'Fronts')).toBeVisible();
  expect(live(state)).toHaveLength(9);
  await tick(page, 'Fronts');
  await bar(page).getByRole('button', { name: 'Copy' }).click();
  await twice(page.getByRole('button', { name: 'Paste on Monday' }));
  await expect(page.getByText('1 section pasted')).toBeVisible();
  expect(live(state)).toHaveLength(10);
});

test('on a phone the count and Done stay at the top while ticking', async ({ page }) => {
  test.skip(!phone(), 'A laptop shows them in the bar');
  const state = await serve(page, 'coach');
  week(state);
  await page.setViewportSize({ width: 390, height: 500 });
  await signIn(page, '/plan');
  await more(page, 'Select');
  const done = page.getByRole('button', { name: 'Done' });
  await expect(done).toBeFocused();
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(150);
  await expect(done).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('heading', { level: 1 })).toBeInViewport({ ratio: 1 });
  await shot(page, 'ticking-scrolled');
});

test('shared sections stay in the shared plan, and a day that is different for one person keeps its sections', async ({ page }) => {
  const state = await serve(page, 'coach');
  week(state);
  state.own_days.push({ workspace_id: 'ws-1', user_id: 'user-2', day: '2027-01-02' });
  state.workout_parts.push(part('own', { name: 'Own', day: '2027-01-02', user_id: 'user-2', own_day: true }));
  await signIn(page, '/plan?who=user-2');
  await tick(page, 'Squats');
  for (const name of ['Move', 'Delete']) await expect(bar(page).getByRole('button', { name })).toBeDisabled();
  await expect(bar(page)).toContainText('Shared sections can be copied or sent.');
  await card(page, 'Squats').click();
  await card(page, 'Own').click();
  await bar(page).getByRole('button', { name: 'Move' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Week after' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Move here' }).click();
  await expect(page.getByRole('alert')).toContainText("Own can't move, because that day is different for one person.");
  expect(live(state).find((p) => p.id === 'own')!.day).toBe('2027-01-02');
});

test('a template saved under a name that is taken replaces it once and keeps its tags', async ({ page }) => {
  const state = await serve(page, 'coach');
  week(state);
  state.templates.push({ id: 't1', workspace_id: 'ws-1', kind: 'week', name: 'Base week', length: 7, tags: ['HYROX'], archived_at: null, parts: [{ offset: 0, kind: 'easy', name: 'Old', note: '', minutes: 10, effort: null, score: 'done', format: null, items: [] }] });
  await signIn(page, '/plan');
  await more(page, 'Save this week as a template');
  await page.getByLabel('Name').fill('base WEEK');
  await expect(page.getByText('You have one with this name.')).toBeVisible();
  await expect(page.getByLabel('Tags', { exact: true })).toHaveValue('HYROX');
  await page.getByRole('button', { name: 'Replace the template' }).click();
  await expect(page.getByText('is saved in your templates')).toBeVisible();
  expect(state.templates.map((t) => [t.id, t.tags, (t.parts as object[]).length])).toEqual([['t1', ['HYROX'], 3]]);
});

test('with many people, a day is still seen as any of them', async ({ page }) => {
  const state = await serve(page, 'coach');
  week(state);
  state.people.push(...Array.from({ length: 12 }, (_, i) => ({ user_id: `user-${i + 3}`, name: `Person ${i + 1}`, role: 'client', level: 1, joined_at: '2026-01-03T00:00:00Z' })));
  state.best_lifts.push({ workspace_id: 'ws-1', user_id: 'user-14', exercise_id: 'e1', kg: 100 });
  Object.assign((state.workout_parts[0]!.items as object[])[0]!, { pct: 80 });
  await signIn(page, `/day?day=${DAY}`);
  if (phone()) await page.getByRole('button', { name: 'What they see' }).click();
  const seen = page.getByRole(phone() ? 'dialog' : 'complementary', { name: 'What they see' });
  await expect(seen.getByRole('group', { name: 'See it as' }).getByRole('button')).toHaveCount(8);
  await seen.getByRole('button', { name: 'Find' }).click();
  const find = page.getByRole('dialog', { name: 'Find a plan' });
  await find.getByRole('searchbox').fill('person 12');
  await find.getByRole('button', { name: 'Person 12' }).click();
  await expect(find).toHaveCount(0);
  // The sheet under it stays open.
  await expect(seen.getByText('80kg')).toBeVisible();
  await shot(page, 'seen-as');
  await noSideScroll(page);
});

test('a coach says how hard a section should feel', async ({ page }) => {
  const state = await serve(page, 'coach');
  week(state);
  await signIn(page, `/day?day=${DAY}`);
  await page.getByRole('button', { name: 'More for Squats' }).click();
  const sheet = page.getByRole('dialog', { name: 'Squats settings' });
  await sheet.getByRole('button', { name: 'Less effort' }).click();
  await sheet.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'More for Engine' }).click();
  await page.getByRole('dialog').getByRole('spinbutton', { name: 'effort' }).fill('0');
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('region', { name: 'Squats' })).toContainText('20 min, effort 7');
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect.poll(() => state.workout_parts.slice(0, 2).map((p) => p.effort)).toEqual([7, null]);
});
