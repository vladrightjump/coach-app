import { expect, test, type Page } from '@playwright/test';
import { serve, signIn, type State } from './server.ts';

const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(600); // Lets the motion finish.
  await page.screenshot({ path: `test-results/shots/${test.info().project.name}-${name}.png` });
};
// Not against innerWidth, because a phone makes that wider when something sticks out.
const noSideScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
// A Wednesday, so there are days before and after it in the week.
const NOW = new Date('2026-12-30T10:00:00');
const DAY = '2026-12-30';
const ws = { workspace_id: 'ws-1' };

const item = (id: string) => ({ id, exercise_id: 'e1', name: 'Back Squat', sets: 4, reps: '5', pct: 75, kg: null, rest: null });
const section = (offset: number, name: string, more = {}) => ({ offset, kind: 'strength', name, note: '', minutes: 20, effort: 7, score: 'done', better: null, also: [], benchmark: null, format: null, items: [item('a')], versions: [], ...more });
const program = (id: string, name: string, more = {}) => ({ id, ...ws, kind: 'program', name, level: 'Can run 3 km', length: 28, days_a_week: 2, minutes: 60, tags: [], personal: false, archived_at: null, parts: [section(0, 'Squats'), section(3, 'Row', { kind: 'engine' }), section(7, 'Heavy squats'), section(27, 'Test day')], ...more });
const start = (id: string, user_id: string, more = {}) => ({ id, ...ws, user_id, program_id: 'base', first_day: null, name: null, length: null, stopped_on: null, given_at: '2026-12-29T10:00:00Z', ...more });
const part = (id: string, day: string, more = {}) => ({ id, ...ws, user_id: null, team_id: null, day, position: 1, kind: 'strength', name: id, note: '', minutes: 20, effort: null, score: 'done', format: null, items: [], own_day: false, archived_at: null, ...more });
/** Two programs, and Mihai is on day 8 of the first. */
function fill(state: State) {
  state.templates.push(program('base', 'Base for HYROX'), program('old', 'After a break', { archived_at: '2026-12-01T00:00:00Z', level: '', length: 14 }));
  state.program_starts.push(start('s1', 'user-2', { first_day: '2026-12-23', name: 'Base for HYROX', length: 28 }));
  for (const [id, day] of [['Squats', '2026-12-23'], ['Heavy squats', DAY], ['Test day', '2027-01-19']] as const) state.workout_parts.push(part(id, day, { user_id: 'user-2', start_id: 's1' }));
}
const days = (state: State, id = 'base') => (state.templates.find((t) => t.id === id)!.parts as { offset: number; name: string }[]).map((p) => [p.offset, p.name]);
const card = (page: Page, name: string) => page.locator('a.part').filter({ hasText: name });
const day = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
async function more(page: Page, name: string) {
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await page.getByRole('menuitem', { name }).click();
}

test.beforeEach(({ page }) => page.clock.install({ time: NOW }));

test('programs are listed with who is on them, and archived ones behind a chip', async ({ page }) => {
  const state = await serve(page, 'coach');
  await signIn(page, '/programs');
  await expect(page.getByRole('heading', { name: 'No programs yet' })).toBeVisible();
  fill(state);
  state.templates.push(program('theirs', 'Plan for Radu', { personal: true }));
  await page.reload();
  const row = page.locator('.programs .row');
  await expect(row).toHaveText(/Base for HYROX4 weeks, 2 days a week, 60 minCan run 3 kmMihai$/);
  await shot(page, 'programs');
  await noSideScroll(page);
  await page.getByRole('button', { name: 'Archived' }).click();
  await expect(row).toHaveText(/After a break2 weeks.*Nobody yet$/);
  await row.click();
  await more(page, 'Use it again');
  await expect(page.getByText('After a break is in use again')).toBeVisible();
  expect(state.templates[1]!.archived_at).toBeNull();
  await page.getByRole('link', { name: 'Back to programs' }).click();
  await page.getByRole('searchbox', { name: 'Find a program' }).fill('hyrox');
  await expect(row).toHaveCount(1);
  await page.getByRole('searchbox').fill('zzz');
  await expect(page.getByRole('heading', { name: 'No program fits' })).toBeVisible();
  await page.getByRole('button', { name: 'Show all programs' }).click();
  await expect(row).not.toHaveCount(0);
});

test('a coach writes a program by its day numbers', async ({ page }) => {
  const state = await serve(page, 'coach');
  await signIn(page, '/programs');
  await page.getByRole('button', { name: 'New program' }).click();
  const form = page.getByRole('dialog', { name: 'New program' });
  await form.getByLabel('Name', { exact: true }).fill('First pull-up');
  await form.getByLabel('Who it is for').fill('Beginner');
  await form.getByRole('button', { name: 'Less weeks' }).click();
  await form.getByRole('spinbutton', { name: 'days a week' }).fill('3');
  await shot(page, 'program-new');
  await form.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByRole('heading', { name: 'First pull-up' })).toBeVisible();
  await expect(page.getByText('Week 1 of 3')).toBeVisible();
  // Nobody can be given a program without a section.
  await expect(page.getByRole('button', { name: 'Give to' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Write Day 2' }).click();
  await expect(page.getByRole('heading', { name: 'Day 2', exact: true })).toBeVisible();
  await expect(page.getByText('First pull-up, week 1 of 3.')).toBeVisible();
  await page.getByRole('button', { name: 'Strength', exact: true }).click();
  const strength = page.getByRole('region', { name: 'Strength' });
  await strength.getByRole('button', { name: 'Add a note' }).click();
  await strength.getByLabel('Note for Strength').fill('Five slow pull-ups');
  await page.getByRole('button', { name: 'More for Strength' }).click();
  await page.getByRole('button', { name: 'Copy to Day 3' }).click();
  await expect(page.getByText('Strength is copied to Day 3')).toBeVisible();
  await shot(page, 'program-day');
  await noSideScroll(page);
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText('Day 2 is saved')).toBeVisible();
  await expect(day(page, 'Day 2').locator('a.part')).toContainText('Five slow pull-ups');
  await expect(day(page, 'Day 3').locator('a.part')).toHaveCount(1);
  expect(state.templates[0]).toMatchObject({ kind: 'program', length: 21, level: 'Beginner', days_a_week: 3, minutes: null });
  expect(days(state, String(state.templates[0]!.id))).toEqual([[1, 'Strength'], [2, 'Strength']]);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => days(state, String(state.templates[0]!.id))).toEqual([]);
});

test('sections of a program are copied, pasted, moved and deleted', async ({ page }) => {
  const state = await serve(page, 'coach');
  fill(state);
  await signIn(page, '/programs/base?day=8');
  await expect(page.getByText('Week 2 of 4')).toBeVisible();
  await expect(page.getByText('Mihai is on it. Changes are for people who start later.')).toBeVisible();
  await expect(day(page, 'Day 14')).toBeVisible();
  await shot(page, 'program-week');
  await noSideScroll(page);
  const bar = page.getByRole('region', { name: 'Ticked sections' });
  const tick = async (name: string) => {
    await more(page, 'Select');
    await card(page, name).click();
  };
  await tick('Heavy squats');
  await bar.getByRole('button', { name: 'Copy' }).click();
  await page.getByRole('button', { name: 'Paste on Day 10' }).click();
  await expect(page.getByText('1 section pasted')).toBeVisible();
  await expect.poll(() => days(state)).toEqual([[0, 'Squats'], [3, 'Row'], [7, 'Heavy squats'], [9, 'Heavy squats'], [27, 'Test day']]);
  await page.getByRole('button', { name: 'Clear' }).click();
  await page.getByRole('button', { name: 'Week before' }).click();
  await tick('Row');
  await bar.getByRole('button', { name: 'Move' }).click();
  const move = page.getByRole('dialog', { name: 'Move 1 section' });
  await move.getByRole('button', { name: 'Week after' }).click();
  await move.getByRole('button', { name: 'Day 9' }).click();
  await move.getByRole('button', { name: 'Move here' }).click();
  await expect.poll(() => days(state)).toEqual([[0, 'Squats'], [7, 'Heavy squats'], [8, 'Row'], [9, 'Heavy squats'], [27, 'Test day']]);
  await expect(card(page, 'Row')).toHaveCount(0);
  await tick('Squats');
  await bar.getByRole('button', { name: 'Delete' }).click();
  await expect.poll(() => days(state).length).toBe(4);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => days(state).length).toBe(5);
  // Nobody's plan changed with it.
  expect(state.workout_parts).toHaveLength(3);
});

test('a template goes on a day of a program, and a week that is too long makes it longer', async ({ page }) => {
  const state = await serve(page, 'coach');
  fill(state);
  state.templates.push({ id: 'w', ...ws, kind: 'week', name: 'Race week', length: 7, tags: [], archived_at: null, parts: [section(0, 'Easy'), section(6, 'Race')] });
  await signIn(page, '/programs/base?day=22');
  await more(page, 'From your library');
  await page.getByRole('button', { name: /Race week/ }).click();
  const add = page.getByRole('dialog', { name: 'Add Race week' });
  await expect(add.getByRole('button', { name: 'Day 22' })).toHaveAttribute('aria-pressed', 'true');
  await add.getByRole('button', { name: 'Day 24' }).click();
  await add.getByRole('button', { name: 'Add to the program' }).click();
  await expect(page.getByText('Race week is added. The program is 5 weeks now')).toBeVisible();
  expect(days(state)).toEqual([[0, 'Squats'], [3, 'Row'], [7, 'Heavy squats'], [23, 'Easy'], [27, 'Test day'], [29, 'Race']]);
  await more(page, 'Name and length');
  const form = page.getByRole('dialog', { name: 'Name and length' });
  await form.getByRole('button', { name: 'Less weeks' }).click();
  await expect(form.getByText('1 section comes after the last day.')).toBeVisible();
  await expect(form.getByRole('button', { name: 'Save' })).toBeDisabled();
});

test('a change that is refused goes back on the screen', async ({ page }) => {
  const state = await serve(page, 'coach');
  fill(state);
  await signIn(page, '/programs/base');
  await more(page, 'Select');
  await card(page, 'Squats').click();
  state.offline = true;
  await page.getByRole('region', { name: 'Ticked sections' }).getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText("That didn't work.")).toBeVisible();
  await expect(card(page, 'Squats')).toBeVisible();
  expect(days(state)).toHaveLength(4);
});

test('a week of the plan becomes a program', async ({ page }) => {
  const state = await serve(page, 'coach');
  state.workout_parts.push(part('Engine', DAY));
  await signIn(page, '/plan');
  await more(page, 'Make a program from this week');
  const form = page.getByRole('dialog', { name: 'Make a program' });
  await form.getByLabel('Name', { exact: true }).fill('From the plan');
  await form.getByRole('button', { name: 'Make the program' }).click();
  await expect(day(page, 'Day 3').locator('a.part')).toContainText('Engine');
  expect(days(state, String(state.templates[0]!.id))).toEqual([[2, 'Engine']]);
});

test('a coach gives a program to a label and on a date', async ({ page }) => {
  const state = await serve(page, 'coach');
  fill(state);
  state.people.push(...['Dan', 'Eva'].map((name, i) => ({ user_id: `user-${i + 3}`, name, role: 'client', level: 1, joined_at: '2026-01-03T00:00:00Z' })));
  state.labels.push({ id: 'home', ...ws, name: 'At home' });
  for (const user_id of ['user-3', 'user-4']) state.label_people.push({ ...ws, label_id: 'home', user_id });
  await signIn(page, '/programs/base');
  await page.getByRole('button', { name: 'Give to', exact: true }).click();
  const give = page.getByRole('dialog', { name: 'Give Base for HYROX to' });
  await expect(give.getByRole('checkbox', { name: /Mihai/ })).toContainText('Has it now. Day 8 of 28');
  await expect(give.getByRole('button', { name: 'Give', exact: true })).toBeDisabled();
  await give.getByRole('button', { name: 'At home, 2' }).click();
  await shot(page, 'program-give');
  await noSideScroll(page);
  await give.getByRole('button', { name: 'Give to 2 people' }).click();
  await expect(page.getByText('2 people can start Base for HYROX now')).toBeVisible();
  await expect(page.getByText("Mihai is on it. Changes are for people who start later. Dan and Eva haven't started yet.")).toBeVisible();
  await page.getByRole('button', { name: 'Give to', exact: true }).click();
  await give.getByRole('checkbox', { name: /Eva/ }).click();
  await give.getByRole('button', { name: 'On a date' }).click();
  await give.getByRole('button', { name: 'Week after' }).click();
  await give.getByRole('button', { name: 'Monday 4 January' }).click();
  await expect(give.getByText('Day 1 is on Monday 4 January. The last day is Sunday 31 January.')).toBeVisible();
  await shot(page, 'program-give-date');
  await give.getByRole('button', { name: 'Give to 1 person' }).click();
  await expect(page.getByText('Base for HYROX starts on 4 January for 1 person')).toBeVisible();
  // The one that waited is the one that starts.
  expect(state.program_starts.filter((s) => s.user_id === 'user-4').map((s) => s.first_day)).toEqual(['2027-01-04']);
  expect(state.workout_parts.filter((p) => p.user_id === 'user-4').map((p) => p.day)).toEqual(['2027-01-04', '2027-01-07', '2027-01-11', '2027-01-31']);
});

test('the plan of a person says which day of the program it is, and the coach stops it', async ({ page }) => {
  const state = await serve(page, 'coach');
  fill(state);
  state.templates.push(program('two', 'First pull-up'));
  state.program_starts.push(start('s2', 'user-2', { program_id: 'two' }));
  state.part_logs.push({ ...ws, part_id: 'Squats', user_id: 'user-2', day: '2026-12-23', seconds: null, rounds: null, reps: null });
  await signIn(page, '/plan?who=user-2');
  await expect(card(page, 'Heavy squats')).toContainText('Day 8 of 28');
  await page.goto('/clients/user-2');
  const running = page.getByRole('region', { name: 'Base for HYROX' });
  await expect(running).toContainText('Day 8 of 28');
  await running.scrollIntoViewIfNeeded();
  await shot(page, 'client-program');
  await noSideScroll(page);
  await page.getByRole('region', { name: 'First pull-up' }).getByRole('button', { name: 'Take it back' }).click();
  await page.getByRole('dialog', { name: 'Take back First pull-up?' }).getByRole('button', { name: 'Take it back' }).click();
  await expect(page.getByText('First pull-up is taken back')).toBeVisible();
  expect(state.program_starts).toHaveLength(1);
  await running.getByRole('button', { name: 'Stop the program' }).click();
  const ask = page.getByRole('dialog', { name: 'Stop Base for HYROX?' });
  await expect(ask).toContainText('Day 8 and the days after it go away, except what Mihai already did.');
  await shot(page, 'program-stop');
  await ask.getByRole('button', { name: 'Keep it' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(state.program_starts[0]!.stopped_on).toBeNull();
  await running.getByRole('button', { name: 'Stop the program' }).click();
  await ask.getByRole('button', { name: 'Stop the program' }).click();
  await expect(page.getByText('Base for HYROX. Stopped on day 8')).toBeVisible();
  expect(state.workout_parts.filter((p) => !p.archived_at).map((p) => p.name)).toEqual(['Squats']);
});

test('a client starts a program they were given, and sees two at once', async ({ page }) => {
  const state = await serve(page, 'client');
  state.templates.push(program('base', 'Base for HYROX'), program('two', 'First pull-up', { level: '', length: 42 }));
  state.program_starts.push(start('s1', 'user-1'), start('s2', 'user-1', { program_id: 'two', first_day: '2026-12-28', name: 'First pull-up', length: 42 }));
  state.workout_parts.push(part('Pull', DAY, { user_id: 'user-1', start_id: 's2' }), part('Team engine', DAY));
  await signIn(page);
  const onCard = (name: string) => page.locator('.pile .card-top').filter({ hasText: name });
  await expect(onCard('Pull')).toContainText('Day 3 of 42, First pull-up');
  await expect(onCard('Team engine')).not.toContainText('Day ');
  const given = page.getByRole('region', { name: 'Base for HYROX' });
  await expect(given).toContainText('4 weeks, 2 days a week, 60 min. For: Can run 3 km.');
  await shot(page, 'program-ready');
  await noSideScroll(page);
  // The same first day as on the welcome screen.
  await expect(given.getByRole('button', { name: 'Start on Monday' })).toBeVisible();
  // Another day is in a sheet, and a day that is over can't be picked.
  await given.getByRole('button', { name: 'Another day' }).click();
  const sheet = page.getByRole('dialog', { name: 'Your first day' });
  await sheet.getByRole('button', { name: 'Week before' }).click();
  await expect(sheet.getByRole('button', { name: 'Monday 28 December' })).toHaveAttribute('aria-pressed', 'true');
  await expect(sheet.getByRole('button', { name: 'Choose this day' })).toBeDisabled();
  await sheet.getByRole('button', { name: 'Saturday 2 January' }).click();
  await sheet.getByRole('button', { name: 'Choose this day' }).click();
  await expect(given.getByRole('button', { name: 'Start on Saturday 2 January' })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await given.getByRole('button', { name: 'Wednesday 30 December' }).click();
  await given.getByRole('button', { name: 'Start on Wednesday' }).click();
  await expect(onCard('Squats')).toContainText('Day 1 of 28, Base for HYROX');
  await expect(onCard('Pull')).toContainText('Day 3 of 42, First pull-up');
  await expect(given).toHaveCount(0);
  await expect(page.getByText('Day 1 is on Wednesday 30 December')).toBeVisible();
  await expect(page.locator('.pile .card-top')).toHaveText([/Pull/, /Team engine/, /Squats/]);
  await shot(page, 'two-programs');
  // On a day without a section of theirs they stand under the workouts.
  await page.getByRole('button', { name: 'Friday 1 January' }).click();
  await expect(page.locator('.program-lines li')).toHaveText(['Day 3 of 28, Base for HYROX', 'Day 5 of 42, First pull-up']);
  await page.getByRole('button', { name: 'Wednesday 30 December' }).click();
  await noSideScroll(page);
});
