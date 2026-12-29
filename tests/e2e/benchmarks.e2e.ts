import { expect, test, type Page } from '@playwright/test';
import { serve, signIn, type State } from './server.ts';

const phone = () => test.info().project.name === 'phone';
const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(600); // Lets the motion finish.
  await page.screenshot({ path: `test-results/shots/${test.info().project.name}-${name}.png` });
};
const noSideScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
const dark = (page: Page, on = true) => page.emulateMedia({ colorScheme: on ? 'dark' : 'light' });
const DAY = '2026-12-30';
const FOR_TIME = { type: 'for_time', rounds: null, cap: 20 };
const part = (id: string, more = {}) => ({ id, workspace_id: 'ws-1', user_id: null, team_id: null, day: DAY, position: 1, kind: 'engine', name: 'Engine', note: '1 km run\n50 wall balls', minutes: 20, effort: null, score: 'time', better: null, also: [], benchmark: null, format: FOR_TIME, items: [], versions: [], own_day: false, archived_at: null, ...more });
const did = (state: State, part_id: string, user_id: string, result: object) => {
  const day = String(state.workout_parts.find((p) => p.id === part_id)!.day);
  state.part_logs.push({ workspace_id: 'ws-1', part_id, user_id, day, done_at: `${day}T18:00:00Z`, seconds: null, rounds: null, reps: null, score: null, value: null, words: null, capped: false, more: {}, version: 'main', version_name: null, ...result });
};
/** Mihai is the one who signs in as a client. */
const group = (state: State, first: string) => {
  const names = [first, 'Andrei', 'Elena', 'Dan', 'Sofia'];
  state.people = names.map((name, i) => ({ user_id: `user-${i + 1}`, name, role: name === 'Ana' ? 'coach' : 'client', level: 1, joined_at: '2026-01-01T00:00:00Z' }));
};
const place = (page: Page, n: number) => page.locator('.places li').nth(n);
const lib = (page: Page) => page.getByRole('navigation', { name: 'Library' });
const detail = (page: Page, name: string) => page.getByRole(phone() ? 'dialog' : 'complementary', { name, exact: true });
const row = (page: Page, name: string) => page.locator('.template-row').filter({ hasText: name });

test.beforeEach(({ page }) => page.clock.install({ time: new Date(`${DAY}T10:00:00`) }));

test('a ranking says what counts, shares places for ties, and puts the stopped ones last', async ({ page }) => {
  const state = await serve(page, 'client');
  group(state, 'Mihai');
  state.teams.push({ id: 't1', workspace_id: 'ws-1', name: 'Morning', archived_at: null }, { id: 't2', workspace_id: 'ws-1', name: 'Evening', archived_at: null });
  state.team_members.push({ workspace_id: 'ws-1', team_id: 't1', user_id: 'user-1' });
  state.workout_parts.push(part('old', { name: 'Run and wall balls', day: '2026-12-16', team_id: 't1' }), part('p1', { name: 'Run and wall balls', team_id: 't1', also_teams: ['t2'] }));
  did(state, 'old', 'user-1', { seconds: 1004 });
  did(state, 'p1', 'user-1', { seconds: 978 });
  did(state, 'p1', 'user-2', { seconds: 952 });
  did(state, 'p1', 'user-3', { seconds: 978 });
  did(state, 'p1', 'user-4', { seconds: 1031 });
  did(state, 'p1', 'user-5', { rounds: 3, reps: 10, capped: true });
  state.cheers.push({ part_id: 'p1', user_id: 'user-2', from_id: 'user-3' });
  await signIn(page, '/group');
  await expect(page.getByText('Today. Time, less is better.')).toBeVisible();
  await expect(place(page, 0)).toContainText('Andrei');
  // Elena and Mihai have the same time.
  await expect(place(page, 1)).toContainText(/^2.*Elena.*16:18/);
  await expect(place(page, 2)).toContainText(/^2.*\(you\)26 s faster.*16:18/);
  await expect(place(page, 3)).toContainText(/^4.*Dan/);
  await expect(place(page, 4)).toContainText(/^5.*SofiaStopped at 20:00.*3 rounds \+ 10/);
  await shot(page, 'ranking');
  await noSideScroll(page);
  await dark(page);
  await shot(page, 'ranking-dark');
  await page.getByRole('button', { name: 'Most improved' }).click();
  await expect(place(page, 0)).toContainText('(you)26 s faster');
  await page.getByRole('button', { name: /^Cheer for Andrei/ }).click();
  await expect(page.getByRole('button', { name: 'Cheer for Andrei, 2 so far' })).toHaveAttribute('aria-pressed', 'true');
});

test('every version has its own ranking, and any score opens one from the workout', async ({ page }) => {
  const state = await serve(page, 'client');
  group(state, 'Mihai');
  const versions = [{ id: 'main', name: 'As written', about: '' }, { id: 'easier', name: 'Easier', about: '', items: [] }, { id: 'hard', name: 'Hardest', about: '', items: [] }];
  state.workout_parts.push(part('p1', { score: 'rounds', name: 'Cindy', format: { type: 'amrap', minutes: 20 }, versions }), part('p2', { score: 'feel', name: 'Walk', position: 2, format: null }));
  did(state, 'p1', 'user-1', { rounds: 12, reps: 3, version: 'easier', version_name: 'Easier' });
  did(state, 'p1', 'user-2', { rounds: 14, reps: 0, version: 'easier', version_name: 'Easier' });
  did(state, 'p1', 'user-3', { rounds: 11, reps: 0 });
  await signIn(page, '/today');
  const card = page.getByRole('button', { name: /Cindy/ });
  if ((await card.getAttribute('aria-expanded')) === 'false') await card.click();
  await page.getByRole('link', { name: 'See the group' }).click();
  await expect(page.getByText('Rounds and reps, more is better')).toBeVisible();
  // It starts with the version they did.
  const tabs = page.getByRole('group', { name: 'Version' });
  await expect(tabs.getByRole('button', { name: 'Easier' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.places li')).toHaveCount(2);
  await expect(place(page, 0)).toContainText(/^1.*Andrei.*14 rounds/);
  await shot(page, 'ranking-versions');
  await noSideScroll(page);
  await tabs.getByRole('button', { name: 'As written' }).click();
  await expect(page.locator('.places li')).toHaveCount(1);
  await expect(place(page, 0)).toContainText('Elena');
  await tabs.getByRole('button', { name: 'Hardest' }).click();
  await expect(page.getByRole('heading', { name: 'No results yet' })).toBeVisible();
});

const CHIPPER = '11111111-1111-4111-8111-111111111111';
function benchmarks(state: State) {
  group(state, 'Ana');
  const linked = { name: 'Friday chipper', benchmark: CHIPPER };
  state.workout_parts.push(part('b1', { ...linked, day: '2026-12-02' }), part('b2', { ...linked, day: '2026-12-28' }), part('x', { name: 'Engine', position: 2 }));
  const { offset: _none, ...rest } = { offset: 0, ...linked };
  state.templates.push({ id: CHIPPER, workspace_id: 'ws-1', kind: 'benchmark', name: 'Friday chipper', length: 1, tags: ['Endurance'], archived_at: null, parts: [{ offset: 0, kind: 'engine', note: '50 cal row\n50 wall balls', minutes: 35, effort: null, score: 'time', better: null, also: [], format: FOR_TIME, items: [], versions: [], ...rest }] });
  did(state, 'b1', 'user-2', { seconds: 1600 });
  did(state, 'b2', 'user-2', { seconds: 1660 });
  did(state, 'b2', 'user-3', { seconds: 1750 });
  did(state, 'b2', 'user-4', { seconds: 1200, version: 'easier', version_name: 'Easier' });
}

test('a coach finds a benchmark, sees everyone in it, and adds it to a plan', async ({ page }) => {
  const state = await serve(page, 'coach');
  benchmarks(state);
  await signIn(page, '/templates');
  await lib(page).getByRole('link', { name: 'Benchmarks' }).click();
  // The own ones come first.
  await expect(page.locator('.template-row').first()).toContainText('Friday chipper');
  await expect(row(page, 'Friday chipper')).toContainText('Yours, for time');
  await expect(row(page, 'Friday chipper')).toContainText('3 did it');
  await expect(row(page, 'Cindy')).toContainText('Nobody yet');
  await shot(page, 'benchmarks');
  await noSideScroll(page);
  await page.getByRole('searchbox', { name: 'Find a benchmark' }).fill('cind');
  await expect(page.locator('.template-row')).toHaveCount(1);
  await page.getByRole('searchbox', { name: 'Find a benchmark' }).fill('');
  await page.getByRole('button', { name: 'Yours', exact: true }).click();
  await expect(page.locator('.template-row')).toHaveCount(1);
  await row(page, 'Friday chipper').click();
  const open = detail(page, 'Friday chipper');
  const written = open.getByRole('region', { name: 'As written' });
  await expect(written.getByRole('listitem').first()).toContainText(/Andrei.*2 December.*26:40.*last 27:40/);
  await expect(written.getByRole('listitem')).toHaveCount(2);
  // Another version is never compared with this one.
  await expect(open.getByRole('region', { name: 'Easier' }).getByRole('listitem')).toHaveCount(1);
  await shot(page, 'benchmark');
  await dark(page);
  await shot(page, 'benchmark-dark');
  await dark(page, false);
  await noSideScroll(page);
  await open.getByRole('button', { name: 'Add to the plan' }).click();
  const send = page.getByRole('dialog', { name: 'Add Friday chipper' });
  await send.getByRole('checkbox', { name: 'All clients' }).click();
  await send.getByRole('button', { name: 'Add to the plan' }).click();
  await expect.poll(() => state.workout_parts.at(-1)).toMatchObject({ name: 'Friday chipper', benchmark: CHIPPER, day: DAY });
});

test('a coach renames a benchmark, deletes it and takes that back', async ({ page }) => {
  const state = await serve(page, 'coach');
  benchmarks(state);
  await signIn(page, `/benchmarks?open=${CHIPPER}`);
  await detail(page, 'Friday chipper').getByRole('button', { name: 'Name and tags' }).click();
  const edit = page.getByRole('dialog', { name: 'Name and tags' });
  await edit.getByLabel('Name', { exact: true }).fill('Cindy');
  await expect(edit.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await edit.getByLabel('Name', { exact: true }).fill('Big chipper');
  await edit.getByRole('button', { name: 'Save', exact: true }).click();
  await detail(page, 'Big chipper').getByRole('button', { name: 'Delete' }).click();
  await expect(row(page, 'Big chipper')).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(row(page, 'Big chipper')).toBeVisible();
  // What people did stays with it under the new name.
  await expect(row(page, 'Big chipper')).toContainText('3 did it');
});

test('a coach saves a section as a benchmark, and its results count from then on', async ({ page }) => {
  const state = await serve(page, 'coach');
  group(state, 'Ana');
  state.workout_parts.push(part('p1', { name: 'Saturday grind' }));
  did(state, 'p1', 'user-2', { seconds: 1000 });
  await signIn(page, `/day?day=${DAY}`);
  await page.getByRole('region', { name: 'Saturday grind' }).getByRole('button', { name: 'More for Saturday grind' }).click();
  await page.getByRole('button', { name: 'Save as a benchmark' }).click();
  const sheet = page.getByRole('dialog', { name: 'Save as a benchmark' });
  await expect(sheet.getByLabel('Name', { exact: true })).toHaveValue('Saturday grind');
  await sheet.getByRole('textbox', { name: 'Tags' }).fill('Team');
  await shot(page, 'benchmark-save');
  await sheet.getByRole('button', { name: 'Save the benchmark' }).click();
  await expect(sheet).toHaveCount(0);
  expect(state.templates[0]).toMatchObject({ kind: 'benchmark', name: 'Saturday grind', tags: ['Team'] });
  await expect.poll(() => state.workout_parts[0]!.benchmark).toBe(state.templates[0]!.id);
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  // Nothing on the day waits to be saved.
  await page.getByRole('link', { name: 'Back to the week' }).click();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Library' }).click();
  await lib(page).getByRole('link', { name: 'Benchmarks' }).click();
  await expect(row(page, 'Saturday grind')).toContainText('1 did it');
});

test('a coach adds benchmarks to a day from the library', async ({ page }) => {
  const state = await serve(page, 'coach');
  benchmarks(state);
  await signIn(page, '/day?day=2026-12-31');
  for (const name of ['Friday chipper', 'Cindy']) {
    await page.getByRole('button', { name: 'From your library' }).click();
    await page.getByRole('dialog', { name: 'From your library' }).getByRole('button', { name }).click();
  }
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect.poll(() => state.workout_parts.filter((p) => p.day === '2026-12-31').map((p) => p.benchmark)).toEqual([CHIPPER, 'Cindy']);
});

test('a client sees benchmarks and whole tests among the records', async ({ page }) => {
  const state = await serve(page, 'client');
  benchmarks(state);
  group(state, 'Mihai');
  did(state, 'b1', 'user-1', { seconds: 1700 });
  did(state, 'b2', 'user-1', { seconds: 1670 });
  state.workout_parts.push(part('t', { kind: 'test', name: 'HYROX fitness test', day: '2026-12-10' }));
  did(state, 't', 'user-1', { seconds: 2090 });
  await signIn(page, '/progress');
  const records = page.getByRole('region', { name: 'Records' });
  await expect(records.getByRole('heading', { name: 'Benchmarks' })).toBeVisible();
  await expect(records.getByRole('button', { name: /Friday chipper/ })).toContainText(/New this week.*27:50.*30 s faster/);
  await expect(records.getByRole('button', { name: /HYROX fitness test/ })).toContainText('34:50');
  await shot(page, 'benchmark-records');
  await records.getByRole('button', { name: /Friday chipper/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Friday chipper' });
  await expect(sheet.getByRole('listitem')).toHaveCount(2);
  await expect(sheet).toContainText('30 s faster since 2 December');
  await shot(page, 'benchmark-record');
  await noSideScroll(page);
});
