import { expect, test, type Page } from '@playwright/test';
import { serve, signIn, type State } from './server.ts';

/** Two people or two pages at the same time, clocks that differ, and long histories. */
const phone = () => test.info().project.name === 'phone';
const NOW = new Date('2026-12-30T10:00:00');
const DAY = '2026-12-30';
const ws = { workspace_id: 'ws-1' };
const item = (id: string, more = {}) => ({ id, exercise_id: 'e1', name: 'Back Squat', sets: 2, reps: '5', pct: null, kg: 60, rest: null, ...more });
const part = (id: string, more = {}) => ({ id, ...ws, user_id: null, team_id: null, day: DAY, position: 1, kind: 'strength', name: id, note: '', minutes: 20, effort: null, score: 'done', format: null, items: [], own_day: false, archived_at: null, ...more });
const section = (offset: number, name: string) => ({ offset, kind: 'strength', name, note: 'As written', minutes: 20, effort: 7, score: 'done', better: null, also: [], benchmark: null, format: null, items: [], versions: [] });
const program = () => ({ id: 'base', ...ws, kind: 'program', name: 'Base', level: '', length: 14, days_a_week: null, minutes: null, tags: [], personal: false, archived_at: null, parts: [section(0, 'Squats'), section(3, 'Row')] });
const card = (page: Page, name: string) => page.locator('a.part').filter({ hasText: name });
const region = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const names = (state: State) => (state.templates[0]!.parts as { offset: number; name: string }[]).map((p) => [p.offset, p.name]);
/** What another coach saves meanwhile. */
function another(state: State, change: (parts: object[]) => object[]) {
  const t = state.templates[0]!;
  Object.assign(t, { parts: change(t.parts as object[]), edits: Number(t.edits ?? 0) + 1 });
}
/** Moved by hand, because dragTo can scroll the page between the press and the first move. */
async function drag(page: Page, name: string, day: string) {
  await card(page, name).click({ trial: true });
  const from = (await card(page, name).boundingBox())!;
  const to = (await region(page, day).boundingBox())!;
  await page.mouse.move(from.x + 20, from.y + 10);
  await page.mouse.down();
  await page.mouse.move(to.x + 20, from.y + 10, { steps: 8 });
  await page.mouse.up();
}

test.beforeEach(({ page }) => page.clock.install({ time: NOW }));

test('only what Move would move can be dragged, and dragging can be undone', async ({ page }) => {
  test.skip(phone(), 'Dragging is for a mouse');
  const state = await serve(page, 'coach');
  state.workout_parts.push(part('Shared'), part('Own', { user_id: 'user-2', position: 2 }), part('Logged', { user_id: 'user-2', position: 3 }), part('Different', { user_id: 'user-2', own_day: true, day: '2027-01-02' }));
  state.part_logs.push({ ...ws, part_id: 'Logged', user_id: 'user-2', day: DAY, seconds: null, rounds: null, reps: null });
  await signIn(page, '/plan?who=user-2');
  const dayOf = (id: string) => state.workout_parts.find((p) => p.id === id)!.day;
  await expect(card(page, 'Own')).toHaveAttribute('draggable', 'true');
  for (const name of ['Shared', 'Different']) await expect(card(page, name)).toHaveAttribute('draggable', 'false');
  await drag(page, 'Shared', 'Thursday');
  await drag(page, 'Logged', 'Thursday');
  await expect(page.getByText('Someone already logged Logged on Wednesday, so nothing moved.')).toBeVisible();
  expect([dayOf('Shared'), dayOf('Logged')]).toEqual([DAY, DAY]);
  await drag(page, 'Own', 'Thursday');
  await expect(page.getByText('Own moved to Thursday')).toBeVisible();
  expect(dayOf('Own')).toBe('2026-12-31');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(region(page, 'Wednesday').locator('a.part')).toHaveText([/Shared/, /Own/, /Logged/]);
  await expect.poll(() => dayOf('Own')).toBe(DAY);
});

test('a section that someone logged stays on its day in the day editor, and nothing else is lost', async ({ page }) => {
  const state = await serve(page, 'coach');
  state.workout_parts.push(part('Logged', { note: 'x' }), part('Other', { position: 2, note: 'x' }));
  state.part_logs.push({ ...ws, part_id: 'Logged', user_id: 'user-2', day: DAY, seconds: null, rounds: null, reps: null });
  await signIn(page, `/day?day=${DAY}`);
  const move = async (name: string) => {
    await page.getByRole('button', { name: `More for ${name}` }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Thursday', exact: true }).click();
  };
  const done = () => page.getByRole('button', { name: 'Done', exact: true }).click();
  await page.getByLabel('Note for Logged').fill('Changed');
  await move('Logged');
  await expect(page.getByText('Logged moves to Thursday')).toBeVisible();
  await done();
  await expect(page.getByText('Someone already logged Logged on Wednesday, so nothing moved. Copy it instead.')).toBeVisible();
  // Back here with its words, and Done saves them.
  await expect(page.getByText('Logged moves to Thursday')).toHaveCount(0);
  await expect(page.getByLabel('Note for Logged')).toHaveValue('Changed');
  await done();
  await expect(page.getByText('Wednesday is saved')).toBeVisible();
  expect(state.workout_parts[0]).toMatchObject({ day: DAY, note: 'Changed' });
  // A result that arrives after the app asked is caught by the database.
  await page.goto(`/day?day=${DAY}`);
  await move('Other');
  await page.route('**/rpc/save_day', (route) => { state.part_logs.push({ ...ws, part_id: 'Other', user_id: 'user-2', day: DAY, seconds: null, rounds: null, reps: null }); return route.fallback(); }, { times: 1 });
  await done();
  await expect(page.getByText('Someone already logged a section that goes to another day, so nothing is saved.')).toBeVisible();
  expect(state.workout_parts[1]).toMatchObject({ day: DAY });
});

test('a result that waited on one phone doesn\'t replace a newer one, and a slow clock can still correct', async ({ page }) => {
  const state = await serve(page, 'client');
  state.workout_parts.push(part('Run', { kind: 'engine', score: 'time' }));
  const theirs = { ...ws, part_id: 'Run', user_id: 'user-1', day: DAY, seconds: 1440, rounds: null, reps: null, done_at: new Date(NOW.getTime() + 60 * 60_000).toISOString() };
  const save = async (button: string, minutes: string) => {
    const top = page.getByRole('button', { name: /^. Run/ });
    if ((await top.getAttribute('aria-expanded')) !== 'true') await top.click();
    await page.getByRole('button', { name: button }).click();
    await page.getByRole('textbox', { name: 'minutes' }).fill(minutes);
    await page.getByRole('textbox', { name: 'seconds' }).fill('0');
    await page.getByRole('button', { name: /^Save \d/ }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  };
  await signIn(page);
  await expect(page.getByRole('button', { name: 'Save your time' })).toBeVisible();
  state.offline = true;
  await save('Save your time', '30');
  state.part_logs.push({ ...theirs });
  state.offline = false;
  await page.clock.runFor(16_000);
  await expect(page.getByRole('button', { name: /Run.*24:00/ })).toBeVisible();
  expect(state.part_logs[0]!.seconds).toBe(1440);
  // This phone is an hour behind, and it sees what it changes.
  await save('Change what you logged', '23');
  await expect.poll(() => state.part_logs[0]!.seconds).toBe(1380);
});

test('a day of a program that another coach changed meanwhile is not saved over it, and nothing typed is lost', async ({ page }) => {
  const state = await serve(page, 'coach');
  state.templates.push(program());
  await signIn(page, '/programs/base/day?day=1');
  const note = page.getByLabel('Note for Squats');
  await note.fill('Mine');
  // Even when the page reads it again by itself before the save.
  another(state, (parts) => [...parts, section(8, 'From Mia')]);
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText('Someone changed other days of this program meanwhile. Yours is still here. Tap Done to save it.')).toBeVisible();
  await expect(note).toHaveValue('Mine');
  expect(names(state)).toEqual([[0, 'Squats'], [3, 'Row'], [8, 'From Mia']]);
  another(state, (parts) => [{ ...parts[0], note: 'Hers' }, ...parts.slice(1)]);
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText('Someone changed Day 1 meanwhile. Yours is still here. Tap Done to put it in place of theirs.')).toBeVisible();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText('Day 1 is saved')).toBeVisible();
  expect(names(state)).toEqual([[0, 'Squats'], [3, 'Row'], [8, 'From Mia']]);
  expect(state.templates[0]!.parts).toMatchObject([{ note: 'Mine' }, {}, {}]);
  // Undo takes back only this, or nothing.
  another(state, (parts) => [...parts, section(9, 'Later')]);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByText("The program changed after that, so this can't be undone")).toBeVisible();
  expect(names(state).at(-1)).toEqual([9, 'Later']);
  expect(state.templates[0]!.parts).toMatchObject([{ note: 'Mine' }, {}, {}, {}]);
});

test('a day stays open when another coach makes the program shorter', async ({ page }) => {
  const state = await serve(page, 'coach');
  state.templates.push(program());
  await signIn(page, '/programs/base/day?day=10');
  await page.getByRole('button', { name: 'Strength', exact: true }).click();
  await region(page, 'Strength').getByRole('button', { name: 'Add a note' }).click();
  await page.getByLabel('Note for Strength').fill('Mine');
  another(state, (parts) => parts);
  state.templates[0]!.length = 7;
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText('Yours is still here.')).toBeVisible();
  await expect(page.getByLabel('Note for Strength')).toHaveValue('Mine');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText('Day 10 is saved')).toBeVisible();
  expect(state.templates[0]).toMatchObject({ length: 14 });
});

test('deleting in an old copy of a program changes nothing and shows the new one', async ({ page }) => {
  const state = await serve(page, 'coach');
  state.templates.push(program());
  await signIn(page, '/programs/base');
  const remove = async (name: string) => {
    await page.getByRole('button', { name: 'More', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Select' }).click();
    await card(page, name).click();
    await page.getByRole('region', { name: 'Ticked sections' }).getByRole('button', { name: 'Delete' }).click();
  };
  await expect(card(page, 'Squats')).toBeVisible();
  another(state, (parts) => [...parts, section(4, 'From Mia')]);
  await remove('Squats');
  await expect(page.getByText('This program changed in the meantime, so nothing was saved.')).toBeVisible();
  await expect(card(page, 'From Mia')).toBeVisible();
  expect(names(state)).toHaveLength(3);
  // Two quick changes of the same coach are fine, and the last Undo takes back only the last one.
  await remove('Squats');
  await expect(card(page, 'Squats')).toHaveCount(0);
  await remove('Row');
  await expect.poll(() => names(state)).toEqual([[4, 'From Mia']]);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => names(state)).toEqual([[3, 'Row'], [4, 'From Mia']]);
});

test('a program that was saved while the answer got lost is not saved twice', async ({ page }) => {
  const state = await serve(page, 'coach');
  state.templates.push(program());
  await signIn(page, '/programs/base/day?day=1');
  await page.getByLabel('Note for Squats').fill('Mine');
  let lost = true;
  await page.route('https://*.supabase.co/rest/v1/templates?*', async (route) => {
    if (route.request().method() !== 'PATCH' || !lost) return route.fallback();
    lost = false;
    another(state, () => (route.request().postDataJSON() as { parts: object[] }).parts);
    await route.abort('internetdisconnected');
  });
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText("That didn't work.")).toBeVisible();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText('Day 1 is saved')).toBeVisible();
  expect(state.templates[0]).toMatchObject({ edits: 1, parts: [{ note: 'Mine' }, {}] });
});

test('an open workout stays open when Sunday becomes Monday', async ({ page }) => {
  await page.clock.setSystemTime(new Date('2027-01-03T23:55:00'));
  const state = await serve(page, 'client');
  state.workout_parts.push(part('squat', { day: '2027-01-03', name: 'Squats', items: [item('a')] }), part('next', { day: '2027-01-04', name: 'Next' }));
  await signIn(page);
  await page.getByRole('button', { name: 'Log sets' }).click();
  const session = page.getByRole('dialog', { name: 'Squats' });
  await session.getByRole('button', { name: 'Log set 1' }).click();
  await page.clock.fastForward(10 * 60_000);
  await session.getByRole('button', { name: 'Log set 2' }).click();
  await session.getByRole('button', { name: 'Finish' }).click();
  await expect(session).toHaveCount(0);
  expect(state.set_logs.map((s) => s.day)).toEqual(['2027-01-03', '2027-01-03']);
  // Nothing is open any more, so it is Monday.
  await expect(page.getByRole('heading', { name: 'Monday' })).toBeVisible();
});

test('a set reads again only this week, and a score the group', async ({ page }) => {
  const state = await serve(page, 'client');
  state.workout_parts.push(part('squat', { name: 'Squats', items: [item('a')] }), part('run', { name: 'Run', kind: 'engine', score: 'time', position: 2 }));
  state.set_logs.push({ ...ws, part_id: 'old', user_id: 'user-1', item_id: 'a', set_no: 1, exercise_id: 'e1', day: '2026-02-02', kg: 50, reps: 5 });
  await signIn(page);
  await page.getByRole('link', { name: 'Group' }).click();
  await expect(page.getByRole('heading', { name: 'No results yet' })).toBeVisible();
  await page.getByRole('link', { name: 'Today' }).click();
  await expect(page.getByText('last time 50 kg')).toHaveCount(0); // The plan says how heavy.
  const read: string[] = [];
  page.on('request', (r) => { const url = new URL(r.url()); if (r.method() === 'GET' && url.pathname.startsWith('/rest/v1/')) read.push(`${url.pathname.slice(9)} ${url.searchParams.getAll('day').join(' ')}`.trim()); });
  await page.getByRole('button', { name: 'Log sets' }).click();
  await page.getByRole('button', { name: 'Log set 1' }).click();
  await expect.poll(() => read).toEqual(['set_logs gte.2026-12-28']);
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: /^. Run/ }).click();
  await page.getByRole('button', { name: 'Save your time' }).click();
  await page.getByRole('textbox', { name: 'minutes' }).fill('16');
  await page.getByRole('button', { name: 'Save 16:00' }).click();
  await page.getByRole('button', { name: /^. Run/ }).click();
  await page.getByRole('link', { name: 'See the group' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: '16:00' })).toContainText('(you)');
});

test('a plan shows up on a phone whose clock is fast', async ({ page }) => {
  const state = await serve(page, 'client');
  // It is 9:55 for the server, and the plan shows up at 10:00.
  state.now = new Date(NOW.getTime() - 5 * 60_000);
  state.workout_parts.push(part('Squats', { visible_from: NOW.toISOString() }));
  await signIn(page, '/today');
  await expect(page.getByRole('heading', { name: /shows? up/ })).toBeVisible();
  await page.clock.runFor(5_000);
  await expect(page.getByText('Squats')).toHaveCount(0);
  let asked = 0;
  page.on('request', (r) => { if (r.url().includes('next_plan')) asked++; });
  await page.clock.runFor(20_000);
  expect(asked).toBeLessThan(4);
  state.now = new Date(NOW.getTime() + 1_000);
  // Its own question can still be on the way when the time jumps, so it gets more than one turn.
  await expect(async () => { await page.clock.runFor(16_000); await expect(page.getByText('Squats')).toBeVisible({ timeout: 700 }); }).toPass({ timeout: 10_000 });
});

const said = (n: number, client_id: string, body: string, part_id: string | null = null) => ({ id: `m${client_id}${n}`, ...ws, client_id, sender_id: client_id, body, part_id, created_at: new Date(NOW.getTime() - 100_000_000 - n * 60_000).toISOString() });
/** Eva wrote so much that what Mihai said is not among the latest messages. */
function loud(state: State) {
  state.people.push({ user_id: 'user-3', name: 'Eva', role: 'client', level: 1, joined_at: '2026-01-03T00:00:00Z' });
  state.workout_parts.push(part('squat', { name: 'Squats', user_id: 'user-2', items: [item('a')] }));
  state.part_logs.push({ ...ws, part_id: 'squat', user_id: 'user-2', day: DAY, seconds: null, rounds: null, reps: null });
  state.messages.push(...Array.from({ length: 1000 }, (_, n) => said(n, 'user-3', `Eva ${n}`)), ...Array.from({ length: 150 }, (_, n) => said(2000 + n, 'user-2', `Mihai ${n}`, n === 140 ? 'squat' : null)));
}
test('an older talk and older comments are there, a page at a time', async ({ page }) => {
  const state = await serve(page, 'coach');
  loud(state);
  await signIn(page, '/inbox?who=user-2');
  const talk = page.getByRole('list', { name: 'Messages with Mihai' });
  await expect(talk.getByText('Mihai 0', { exact: true })).toBeVisible();
  await expect(talk.getByText('Mihai 99', { exact: true })).toHaveCount(1);
  await expect(talk.getByText('Mihai 100', { exact: true })).toHaveCount(0);
  if (!phone()) await expect(page.getByText('Nothing lately')).toBeVisible(); // On a phone the talk covers the list.
  await page.getByRole('button', { name: 'Show older' }).click();
  await expect(talk.getByText('Mihai 149', { exact: true })).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Show older' })).toHaveCount(0);
  await expect(talk.locator('.bubble').first()).toHaveText('Mihai 149');
  await expect(talk.locator('.bubble').last()).toHaveText('Mihai 0');
  // Without a signal a new one still shows, last, and arrives later.
  state.offline = true;
  await page.getByLabel('Write to Mihai').fill('Hello');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(talk.locator('.bubble').last()).toHaveText('Hello');
  await expect(talk.locator('.bubble').first()).toHaveText('Mihai 149');
  state.offline = false;
  await page.clock.runFor(16_000);
  await expect.poll(() => state.messages.filter((m) => m.body === 'Hello').length).toBe(1);
  await expect(talk.locator('.bubble').last()).toHaveText('Hello');
  await page.goto('/clients/user-2');
  await page.getByRole('button', { name: /Squats/ }).click();
  await expect(page.getByRole('region', { name: 'Comments' }).getByText('Mihai 140')).toBeVisible();
});

test('without a signal an old result says that its comments are missing, and a new one can be written', async ({ page }) => {
  const state = await serve(page, 'coach');
  loud(state);
  await signIn(page, '/clients/user-2');
  await expect(page.getByRole('button', { name: /Squats/ })).toBeVisible();
  await page.waitForTimeout(500);
  await page.route('https://*.supabase.co/rest/v1/messages?*part_id=eq*', (route) => route.abort('internetdisconnected'));
  await page.getByRole('button', { name: /Squats/ }).click();
  const comments = page.getByRole('region', { name: 'Comments' });
  await expect(async () => {
    await page.clock.runFor(2_000); // It tries again a few times first.
    await expect(comments.getByText("Older messages didn't load.")).toBeVisible({ timeout: 200 });
  }).toPass({ timeout: 15_000 });
  await comments.getByLabel('Write to Mihai').fill('Good');
  await comments.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(comments.locator('.bubble')).toHaveText('Good');
});

test('after someone is removed, what they were part of is read again', async ({ page }) => {
  const state = await serve(page, 'coach');
  state.teams.push({ id: 't1', ...ws, name: 'Morning', chat: false, archived_at: null });
  state.team_members.push({ ...ws, team_id: 't1', user_id: 'user-2' });
  await signIn(page, '/clients/user-2');
  await page.getByRole('button', { name: 'Remove Mihai' }).click();
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Remove Mihai' })).toBeVisible();
  await page.waitForTimeout(500);
  const read = new Set<string>();
  page.on('request', (r) => { if (r.method() !== 'OPTIONS') read.add(new URL(r.url()).pathname.replace('/rest/v1/', '')); });
  await page.getByRole('dialog').getByRole('button', { name: 'Remove Mihai' }).click();
  await expect(page.getByText('Mihai is removed')).toBeVisible();
  await expect.poll(() => [...read]).toEqual(expect.arrayContaining(['teams', 'team_members']));
});

test('the plan button of a person skips shared days that are different for them', async ({ page }) => {
  const state = await serve(page, 'coach');
  state.workout_parts.push(part('Shared', { day: '2026-12-31' }), part('Own', { day: '2027-01-02', user_id: 'user-2' }));
  state.own_days.push({ ...ws, user_id: 'user-2', day: '2026-12-31' });
  await signIn(page, '/clients/user-2');
  await expect(page.getByRole('link', { name: 'Change the plan' })).toHaveAttribute('href', /day=2027-01-02/);
});

test('copying last week says what an archived team shares', async ({ page }) => {
  const state = await serve(page, 'coach');
  state.teams.push({ id: 't1', ...ws, name: 'Morning', chat: false, archived_at: null }, { id: 't2', ...ws, name: 'Evening', chat: false, archived_at: '2026-12-01T00:00:00Z' });
  state.workout_parts.push(part('Squats', { day: '2026-12-22', team_id: 't1' }), part('Row', { day: '2026-12-23', team_id: 't2', also_teams: ['t1'] }));
  await signIn(page, '/plan?who=t1');
  await page.getByRole('button', { name: 'Copy last week here' }).click();
  await expect(page.getByText('Last week is copied, without what a team you archived shares')).toBeVisible();
});

test('a client is asked only about plans that can be theirs', async ({ page }) => {
  const state = await serve(page, 'client');
  state.workout_parts.push(part('Squats'));
  const asked = page.waitForRequest((r) => r.url().includes('/workout_parts') && r.url().includes('limit=1') && !r.url().includes('day='));
  await signIn(page);
  expect(new URL((await asked).url()).searchParams.get('or')).toBe('(user_id.is.null,user_id.eq.user-1)');
});
