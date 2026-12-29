import { expect, test, type Locator, type Page } from '@playwright/test';
import type { Part } from '../../src/lib/workout.ts';
import { serve, signIn, type State } from './server.ts';

const DAY = '2026-12-30';
const LAST = '2026-12-23';
const phone = () => test.info().project.name === 'phone';
const item = (id: string, name: string, more: object = {}) => ({ id, exercise_id: name === 'Back Squat' ? 'e1' : 'e2', name, sets: 2, reps: '5', pct: null, kg: 60, rest: null, ...more });
const VERSIONS = [{ id: 'main', name: 'As written', about: '' }, { id: 'v1', name: 'Easier', about: 'New to barbells', items: [item('b', 'Front Squat', { kg: 30 })] }];
const part = (id: string, more: object = {}) => ({ id, workspace_id: 'ws-1', user_id: null, team_id: null, day: DAY, position: 1, kind: 'strength', name: 'Squats', note: '', minutes: 20, effort: null, score: 'done', format: null, items: [item('a', 'Back Squat')], versions: VERSIONS, own_day: false, archived_at: null, ...more });
const log = (part_id: string, more: object = {}) => ({ workspace_id: 'ws-1', part_id, user_id: 'user-1', day: DAY, seconds: null, rounds: null, reps: null, done_at: `${DAY}T09:00:00Z`, ...more });
const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(600); // Lets the motion finish.
  await page.screenshot({ path: `test-results/shots/${test.info().project.name}-${name}.png` });
};
const saved = (state: State, id = 'p1') => state.workout_parts.find((p) => p.id === id) as unknown as Part;
const sheet = (page: Page) => page.getByRole('dialog').last();
const tab = (inside: Page | Locator, name: string) => inside.getByRole('group', { name: 'Version' }).getByRole('button', { name, exact: true });
const done = (page: Page) => page.getByRole('button', { name: 'Done', exact: true });
const card = (page: Page) => page.locator('.fold[data-open=true]');
const noSideScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(new Date(`${DAY}T10:00:00`)); });

test('a coach writes a second version, and each keeps its own exercises', async ({ page }) => {
  const state = await serve(page, 'coach');
  state.workout_parts.push(part('p1', { versions: [] }));
  await signIn(page, `/day?day=${DAY}`);
  const section = page.getByRole('region', { name: 'Squats' });
  // With one version nothing is different.
  await expect(section.getByRole('group', { name: 'Version' })).toHaveCount(0);
  await page.getByRole('button', { name: 'More for Squats' }).click();
  await sheet(page).getByRole('button', { name: 'Versions Only one' }).click();
  await sheet(page).getByRole('button', { name: 'Add a version' }).click();
  await expect(sheet(page).getByRole('textbox', { name: 'Name', exact: true })).toHaveValue('Easier');
  await sheet(page).getByRole('button', { name: 'Beginner', exact: true }).click();
  await sheet(page).getByLabel('Who it is for').fill('New to barbells');
  await noSideScroll(page);
  await shot(page, 'versions-page');
  await sheet(page).getByRole('button', { name: 'Add a version' }).click();
  await expect(sheet(page).getByRole('button', { name: 'Add a version' })).toHaveCount(0);
  await sheet(page).getByRole('button', { name: 'Delete this one' }).click();
  await tab(sheet(page), 'Beginner').click();
  await done(page).last().click();
  await expect(sheet(page).getByRole('button', { name: 'Versions As written, Beginner' })).toBeFocused();
  await sheet(page).getByRole('button', { name: 'Close' }).click();
  // The day is on the version that was open in the settings.
  await expect(tab(section, 'Beginner')).toHaveAttribute('aria-pressed', 'true');
  await expect(section).toContainText('New to barbells');
  await section.getByRole('button', { name: 'Delete Back Squat' }).click();
  await expect(section.locator('.moves li')).toHaveCount(0);
  await tab(section, 'As written').click();
  await expect(section.locator('.moves li')).toHaveCount(1);
  await shot(page, 'versions-day');
  // Another way to run it is for both.
  await tab(section, 'Beginner').click();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(section.locator('.moves li')).toHaveCount(1);
  await section.getByRole('button', { name: /^How Squats runs/ }).click();
  await section.getByRole('option', { name: /^For time/ }).click();
  await done(page).first().click();
  await expect.poll(() => saved(state).versions?.map((v) => v.name)).toEqual(['As written', 'Beginner']);
  const now = saved(state);
  expect([now.items[0]!.sets, now.versions![1]!.items![0]!.sets, now.score, now.versions![1]!.about]).toEqual([null, null, 'time', 'New to barbells']);
  expect(now.versions![1]!.items![0]!.id).not.toBe('a');
});

test('a client picks a version, logs it, and is asked before sets go away', async ({ page }) => {
  const state = await serve(page, 'client');
  state.workout_parts.push(part('p1'), part('p2', { day: '2026-12-31' }));
  await signIn(page, '/today');
  await expect(card(page)).toContainText('As written');
  await card(page).getByRole('button', { name: 'Log sets' }).click();
  await expect(tab(sheet(page), 'As written')).toHaveAttribute('aria-pressed', 'true');
  await tab(sheet(page), 'Easier').click();
  await expect(sheet(page)).toContainText('New to barbells');
  await expect(sheet(page)).toContainText('Front Squat');
  await noSideScroll(page);
  await shot(page, 'session-start');
  await sheet(page).getByRole('button', { name: 'Start', exact: true }).click();
  await page.waitForTimeout(450); // A tap in the same place right after counts as the same one.
  await sheet(page).getByRole('button', { name: 'Log set 1' }).click();
  await expect.poll(() => state.set_logs.map((s) => s.item_id)).toEqual(['b']);
  await shot(page, 'session-version');
  // No keeps the sets.
  await sheet(page).getByRole('button', { name: 'Easier. Change version' }).click();
  await tab(sheet(page), 'As written').click();
  await sheet(page).getByRole('button', { name: 'Change to As written' }).click();
  await expect(sheet(page)).toContainText('You logged 1 set of Easier.');
  await shot(page, 'session-change');
  await sheet(page).getByRole('button', { name: 'Keep my sets' }).click();
  await expect(tab(sheet(page), 'Easier')).toHaveAttribute('aria-pressed', 'true');
  expect(state.set_logs).toHaveLength(1);
  await sheet(page).getByRole('button', { name: 'Continue', exact: true }).click();
  await page.waitForTimeout(450);
  await sheet(page).getByRole('button', { name: 'Log set 2' }).click();
  await sheet(page).getByRole('button', { name: 'Finish', exact: true }).click();
  await expect.poll(() => state.part_logs[0]).toMatchObject({ part_id: 'p1', version: 'v1', version_name: 'Easier' });
  await expect(page.locator('.card-top').first()).toContainText('30 kg');
  // Tomorrow it is offered again.
  await page.goto('/today?day=2026-12-31');
  await expect(card(page)).toContainText('Easier');
  await expect(card(page)).toContainText('Front Squat');
});

test('changing the version takes the sets away after a yes', async ({ page }) => {
  const state = await serve(page, 'client');
  state.workout_parts.push(part('p1'));
  state.part_logs.push(log('p1', { version: 'v1', version_name: 'Easier' }));
  state.set_logs.push({ ...log('p1'), item_id: 'b', exercise_id: 'e2', set_no: 1, kg: 30, reps: 5, planned_kg: 30 });
  await signIn(page, '/today');
  await page.locator('.card-top').first().click();
  await card(page).getByRole('button', { name: 'Change what you logged' }).click();
  await sheet(page).getByRole('button', { name: 'Easier. Change version' }).click();
  await tab(sheet(page), 'As written').click();
  await sheet(page).getByRole('button', { name: 'Change to As written' }).click();
  await sheet(page).getByRole('button', { name: 'Change', exact: true }).click();
  await expect(sheet(page).getByRole('heading', { name: 'Back Squat' })).toBeVisible();
  await expect.poll(() => [state.set_logs.length, state.part_logs.length]).toEqual([0, 0]);
  await sheet(page).getByRole('button', { name: 'Log set 1' }).click();
  await expect.poll(() => state.set_logs.map((s) => s.item_id)).toEqual(['a']);
});

test('a section marked as done from today keeps the version they did the last time', async ({ page }) => {
  const state = await serve(page, 'client');
  const easy = (reps: string) => [VERSIONS[0], { ...VERSIONS[1], items: [item(`b${reps}`, 'Plank', { sets: null, kg: null, reps })] }];
  const plank = { kind: 'easy', name: 'Planks', items: [item('a', 'Plank', { sets: null, kg: null, reps: '60 s' })] };
  state.workout_parts.push(part('old', { ...plank, day: LAST, versions: easy('20 s') }), part('p1', { ...plank, versions: easy('30 s') }), part('p2', { ...plank, name: 'Other', position: 2, versions: easy('10 s') }));
  state.part_logs.push(log('old', { day: LAST, version: 'v1', version_name: 'Easier' }));
  await signIn(page, '/today');
  await expect(card(page)).toContainText('30 s');
  await card(page).getByRole('button', { name: 'Mark as done' }).click();
  await expect.poll(() => state.part_logs.find((l) => l.part_id === 'p1')).toMatchObject({ version: 'v1', version_name: 'Easier' });
  // Another one can be chosen, also without anything to log.
  await expect(card(page)).toContainText('As written');
  await card(page).getByRole('button', { name: 'Another version' }).click();
  await tab(sheet(page), 'Easier').click();
  await sheet(page).getByRole('button', { name: 'Start', exact: true }).click();
  await page.waitForTimeout(450); // A tap in the same place right after counts as the same one.
  await sheet(page).getByRole('button', { name: 'Mark as done' }).click();
  await expect.poll(() => state.part_logs.find((l) => l.part_id === 'p2')).toMatchObject({ version: 'v1', version_name: 'Easier' });
});

test('a coach reads results by version, also of one that is gone', async ({ page }) => {
  const state = await serve(page, 'coach');
  state.people.push({ user_id: 'user-3', name: 'Elena', role: 'client', level: 1, joined_at: '2026-01-02T00:00:00Z' });
  const timed = { name: 'Engine', kind: 'engine', score: 'time', format: { type: 'for_time' } };
  state.workout_parts.push(part('p1'), part('p2', { ...timed, position: 2 }), part('p3', { position: 3, name: 'Gone', versions: [] }));
  const easy = { version: 'v1', version_name: 'Easier' };
  for (const id of ['p1', 'p3']) state.part_logs.push(log(id, { user_id: 'user-2', ...easy }));
  for (const [id, item_id] of [['p1', 'b'], ['p3', 'gone']]) state.set_logs.push({ ...log(id!), user_id: 'user-2', item_id, exercise_id: 'e2', set_no: 1, kg: 32, reps: 5, planned_kg: 30 });
  state.part_logs.push(log('p2', { user_id: 'user-2', seconds: 600, ...easy }), log('p2', { user_id: 'user-3', seconds: 700 }));
  await signIn(page, `/plan?who=user-2&day=${DAY}`);
  const day = page.locator('.week').getByRole('region', { name: 'Wednesday', exact: true });
  await expect(day.getByRole('link', { name: /Squats/ })).toContainText('32 kg');
  await expect(day.getByRole('link', { name: /Squats/ })).toContainText('Front Squat');
  await expect(day.getByRole('link', { name: /Gone/ })).toContainText('32 kg');
  await shot(page, 'versions-plan');
  // The page of everyone: a best for each version.
  await page.goto(`/plan?day=${DAY}`);
  await page.getByRole('button', { name: 'See results', exact: true }).click();
  const beside = phone() ? page.locator('dialog.side-sheet') : page.getByRole('complementary');
  await expect(beside).toContainText('Best 10:00, Mihai, Easier');
  await expect(beside).toContainText('Best 11:40, Elena, As written');
  await beside.getByRole('button', { name: /Gone/ }).click();
  await sheet(page).getByRole('button', { name: /Mihai/ }).click();
  await expect(sheet(page)).toContainText('Version: Easier');
  await expect(sheet(page).getByRole('table', { name: 'Front Squat' })).toContainText('5 × 32 kg');
});

test('one section is for two teams, and a change is for both', async ({ page }) => {
  const state = await serve(page, 'coach');
  for (const [id, name] of [['t1', 'Morning'], ['t2', 'Evening']]) state.teams.push({ id, workspace_id: 'ws-1', name, archived_at: null });
  state.team_members.push({ workspace_id: 'ws-1', team_id: 't1', user_id: 'user-2' }, { workspace_id: 'ws-1', team_id: 't2', user_id: 'user-2' });
  state.workout_parts.push(part('p1', { team_id: 't1', versions: [], day: LAST }), part('p2', { name: 'For all', versions: [], day: LAST, position: 2 }), part('p3', { name: 'Own', team_id: 't2', versions: [], day: LAST, position: 3 }));
  await signIn(page, `/day?day=${LAST}&who=t1`);
  await page.getByRole('button', { name: 'More for Squats' }).click();
  await sheet(page).getByRole('button', { name: 'Also for Only Morning' }).click();
  await expect(sheet(page).getByRole('switch', { name: 'Morning' })).toBeDisabled();
  await sheet(page).getByRole('switch', { name: 'Evening' }).check();
  await expect(sheet(page)).toContainText('1 person');
  await shot(page, 'also-for');
  await done(page).last().click();
  await sheet(page).getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('region', { name: 'Squats' })).toContainText('Also for Evening');
  await done(page).first().click();
  await expect.poll(() => saved(state).also_teams).toEqual(['t2']);
  // The other team has it now, with a mark, and can change it.
  await page.goto(`/plan?day=${LAST}&who=t2`);
  const squats = page.locator('.week').getByRole('link', { name: /Squats/ });
  await expect(squats).toContainText('Also for Morning');
  await expect(squats.getByRole('img', { name: 'For several teams' })).toBeVisible();
  await shot(page, 'also-for-plan');
  await squats.click();
  await page.getByRole('button', { name: 'More for Squats' }).click();
  await sheet(page).getByLabel('Name', { exact: true }).fill('Heavy squats');
  await sheet(page).getByRole('button', { name: 'Close' }).click();
  await done(page).first().click();
  await expect.poll(() => saved(state).name).toBe('Heavy squats');
  await page.goto(`/plan?day=${LAST}&who=t1`);
  await expect(page.locator('.week').getByRole('link', { name: /Heavy squats/ })).toBeVisible();
  // Someone in both teams has it once.
  await page.goto(`/plan?day=${LAST}&who=user-2`);
  await expect(page.locator('.week').getByRole('link', { name: /Heavy squats/ })).toHaveCount(1);
  // The plan it was written in brings it to the next week for both, and the other one leaves it out.
  const copyLast = async (who: string) => {
    await page.goto(`/plan?day=${DAY}&who=${who}`);
    await page.getByRole('button', { name: phone() ? 'More' : /^More/, exact: phone() }).first().click();
    await page.getByRole('menuitem', { name: 'Copy last week here' }).click();
  };
  await copyLast('t1');
  await expect(page.getByText('Last week is copied')).toBeVisible();
  await copyLast('t2');
  await expect(page.getByText('Last week is copied, without what Morning shares')).toBeVisible();
  await expect.poll(() => state.workout_parts.filter((p) => p.day === DAY).map((p) => [p.name, p.team_id, p.also_teams])).toEqual([['Heavy squats', 't1', ['t2']], ['Own', 't2', undefined]]);
  // Taking a team out keeps the section in the first one.
  await page.goto(`/day?day=${LAST}&who=t1`);
  await page.getByRole('button', { name: 'More for Heavy squats' }).click();
  await sheet(page).getByRole('button', { name: 'Also for Evening' }).click();
  await sheet(page).getByRole('switch', { name: 'Evening' }).uncheck();
  await done(page).last().click();
  await sheet(page).getByRole('button', { name: 'Close' }).click();
  await done(page).first().click();
  await expect.poll(() => saved(state).also_teams).toEqual([]);
  await page.goto(`/plan?day=${LAST}&who=t2`);
  await expect(page.locator('.week').getByRole('link', { name: /Own/ })).toBeVisible();
  await expect(page.locator('.week').getByRole('link', { name: /Heavy squats/ })).toHaveCount(0);
});

test('someone finishes without the main score', async ({ page }) => {
  const state = await serve(page, 'client');
  state.workout_parts.push(part('p1', { versions: [], kind: 'engine', name: 'Easy run', score: 'heart_rate', also: ['feel'], items: [] }));
  await signIn(page, '/today');
  await card(page).getByRole('button', { name: 'Save your score' }).click();
  await sheet(page).getByRole('group', { name: 'How it felt' }).getByRole('button', { name: /Hard/ }).click();
  await shot(page, 'finish-without');
  await sheet(page).getByRole('button', { name: 'Finish without it' }).click();
  await expect.poll(() => state.part_logs[0]).toMatchObject({ part_id: 'p1', score: null, value: null, seconds: null, more: { feel: 4 } });
  await expect(page.locator('.card-top').first()).toContainText('Done');
});
