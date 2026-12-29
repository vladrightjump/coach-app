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
const ws = { workspace_id: 'ws-1' };
const part = (id: string, day: string, more = {}) => ({ id, ...ws, user_id: null, team_id: null, also_teams: [], day, position: 1, kind: 'strength', name: id, note: '', minutes: 60, effort: 5, score: 'done', format: null, items: [], versions: [], own_day: false, archived_at: null, ...more });
const phase = (id: string, more = {}) => ({ id, ...ws, user_id: null, team_id: 'team-1', name: 'Build', first_day: '2026-12-21', last_day: '2027-01-17', weekly_load: 1500, focus: { 1: ['strength'], 3: ['run', 'core'] }, ...more });

/** Mihai is in the team Morning. */
function group(state: State, me = 'user-2') {
  state.teams.push({ id: 'team-1', ...ws, name: 'Morning', archived_at: null });
  state.team_members.push({ ...ws, team_id: 'team-1', user_id: me });
  state.workout_parts.push(part('Squats', '2026-12-28'), part('Bench', '2026-12-30'));
}
const more = async (page: Page, name: string) => {
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await page.getByRole('menuitem', { name }).click();
};
const sheet = (page: Page) => page.getByRole('dialog', { name: 'Training phases' });
const day = (page: Page, name: string) => page.locator('.week').getByRole('region', { name, exact: true });

test.beforeEach(({ page }) => page.clock.install({ time: NOW }));

test('a coach names the weeks of a team, and takes it back', async ({ page }) => {
  const state = await serve(page, 'coach');
  group(state);
  await signIn(page, '/plan?who=team-1');
  await more(page, 'Training phases');
  await sheet(page).getByRole('button', { name: 'Add a phase' }).click();
  await sheet(page).getByRole('button', { name: 'Build', exact: true }).click();
  await expect(sheet(page).getByLabel('Name', { exact: true })).toHaveValue('Build');
  // The shown week, for four weeks.
  await expect(sheet(page).getByLabel('First day')).toHaveValue('2026-12-28');
  await expect(sheet(page)).toContainText('The last day is Sunday 24 January.');
  await sheet(page).getByRole('button', { name: 'Less weeks' }).click();
  await expect(sheet(page)).toContainText('The last day is Sunday 17 January.');
  await sheet(page).getByLabel('Load to aim for').fill('1500');
  await sheet(page).getByLabel('Monday').fill('strength');
  await sheet(page).getByLabel('Wednesday').fill('a, b, c, d');
  await expect(sheet(page).getByRole('alert')).toContainText('Wednesday can have up to 3 words');
  await expect(sheet(page).getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await sheet(page).getByLabel('Wednesday').fill('run, core');
  await noSideScroll(page);
  await shot(page, 'phase-form');
  await sheet(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(sheet(page).getByRole('button', { name: /^Build/ })).toContainText('28 Dec to 17 Jan, now in week 1 of 3');
  await expect(sheet(page).getByRole('button', { name: 'Add a phase' })).toBeFocused();
  expect(state.phases).toMatchObject([{ user_id: null, team_id: 'team-1', name: 'Build', first_day: '2026-12-28', last_day: '2027-01-17', weekly_load: 1500, focus: { 1: ['strength'], 3: ['run', 'core'] } }]);
  await shot(page, 'phase-list');

  // A change of the name and of nothing else.
  await sheet(page).getByRole('button', { name: /^Build/ }).click();
  await expect(sheet(page).getByLabel('Wednesday')).toHaveValue('run, core');
  await sheet(page).getByLabel('Name', { exact: true }).fill('Race build');
  await sheet(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(sheet(page).getByRole('button', { name: /^Race build/ })).toBeFocused();
  expect(state.phases).toHaveLength(1);

  const parts = structuredClone(state.workout_parts);
  await sheet(page).getByRole('button', { name: /^Race build/ }).click();
  await sheet(page).getByRole('button', { name: 'Delete the phase' }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(page.locator('.phase-line')).toHaveCount(0);
  expect(state.phases).toHaveLength(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.phase-line')).toContainText('Race build');
  expect(state.phases).toMatchObject([{ name: 'Race build', focus: { 1: ['strength'], 3: ['run', 'core'] } }]);
  expect(state.workout_parts).toEqual(parts);
});

test('two phases on the same days are refused with the reason', async ({ page }) => {
  const state = await serve(page, 'coach');
  group(state);
  state.phases.push(phase('phase-1'));
  await signIn(page, '/plan?who=team-1');
  await more(page, 'Training phases');
  await sheet(page).getByRole('button', { name: 'Add a phase' }).click();
  // The next one starts after the last.
  await expect(sheet(page).getByLabel('First day')).toHaveValue('2027-01-18');
  await sheet(page).getByLabel('Name', { exact: true }).fill('Taper');
  await sheet(page).getByLabel('First day').fill('2027-01-11');
  await expect(sheet(page).getByRole('alert')).toHaveText('Build is on from 21 December to 17 January, so these days are taken. Pick other days, or change Build first.');
  await expect(sheet(page).getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await shot(page, 'phase-taken');
  await sheet(page).getByLabel('First day').fill('2027-01-18');
  // Another coach was faster.
  state.phases.push(phase('phase-2', { name: 'Peak', first_day: '2027-01-18', last_day: '2027-01-24' }));
  await sheet(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(sheet(page).getByRole('alert')).toContainText('Peak is on from 18 January');
  await expect(sheet(page).getByLabel('Name', { exact: true })).toHaveValue('Taper');
  expect(state.phases).toHaveLength(2);
});

test('everyone together has no phase, and the sheet says why', async ({ page }) => {
  const state = await serve(page, 'coach');
  group(state);
  state.phases.push(phase('phase-1'));
  await signIn(page, '/plan');
  await expect(day(page, 'Monday')).toBeVisible();
  await expect(page.locator('.phase-line')).toHaveCount(0);
  await more(page, 'Training phases');
  await expect(sheet(page)).toContainText('A phase is for a team or for one person');
  await expect(sheet(page).getByRole('button', { name: 'Add a phase' })).toHaveCount(0);
});

test('the week and the month of a person show the phase of the team, or their own', async ({ page }) => {
  const state = await serve(page, 'coach');
  group(state);
  state.phases.push(phase('phase-1'), phase('own', { user_id: 'user-2', team_id: null, name: 'Taper', first_day: '2027-01-07', last_day: '2027-01-17', weekly_load: 400, focus: { 4: ['easy run'] } }));
  state.intake.push({ ...ws, user_id: 'user-2', goal: 'HYROX Bucharest', goal_day: '2027-03-03', days: [], slots: [], hurts: '', equipment: [] });
  await signIn(page, '/plan?who=user-2');
  const line = page.locator('.phase-line');
  await expect(line).toContainText(phone() ? 'Build, week 2 of 4' : 'Build Week 2 of 4');
  await expect(line).toContainText('9 weeks to HYROX Bucharest');
  await expect(day(page, 'Monday')).toContainText('Focus: strength');
  await expect(day(page, 'Wednesday')).toContainText('Focus: run, core');
  await expect(page.locator('.load-line')).toHaveText('Load 600 of 1500');
  await noSideScroll(page);
  await shot(page, 'phase-week');

  await page.getByRole('button', { name: 'Week after' }).click();
  await expect(line.locator('p')).toHaveText([/^Build.*week 3 of 4.* until Wednesday/i, /^Taper.*week 1 of 2.* from Thursday/i]);
  await expect(day(page, 'Thursday')).toContainText('Focus: easy run');
  if (!phone()) {
    // Each stands over its own days.
    const at = async (d: string) => (await day(page, d).boundingBox())!;
    const [build, taper] = [(await line.locator('p').nth(0).boundingBox())!, (await line.locator('p').nth(1).boundingBox())!];
    expect(build.x).toBeGreaterThanOrEqual((await at('Monday')).x);
    expect(build.x + build.width).toBeLessThanOrEqual((await at('Thursday')).x);
    expect(taper.x).toBeGreaterThanOrEqual((await at('Thursday')).x);
  }
  await shot(page, 'phase-week-two');

  await page.goto('/plan?who=user-2&view=month&day=2026-12-30');
  const weeks = page.locator('.month-week');
  await expect(weeks.nth(5)).toContainText(phone() ? 'Build, week 2 of 4' : 'Build Week 2 of 4');
  await expect(weeks.nth(5)).toContainText('of 1500');
  await expect(weeks.nth(1).locator('.phase-line')).toHaveCount(0);
  await noSideScroll(page);
  await shot(page, 'phase-month');
});

test('a client sees the phase and what the day is for, and never the load to aim for', async ({ page }) => {
  const state = await serve(page, 'client');
  group(state, 'user-1');
  state.phases.push(phase('phase-1'), phase('other', { team_id: 'team-9', name: 'Secret' }));
  state.intake.push({ ...ws, user_id: 'user-1', goal: 'HYROX Bucharest', goal_day: '2027-03-03', days: [], slots: [], hurts: '', equipment: [] });
  await signIn(page, '/today');
  const line = page.locator('.own-phase');
  await expect(line).toHaveText('Build, week 2 of 4 Focus: run, core 9 weeks to HYROX Bucharest');
  await expect(page.locator('body')).not.toContainText('1500');
  await shot(page, 'phase-today');
  await page.getByRole('button', { name: /^Monday/ }).click();
  await expect(line).toHaveText('Build, week 2 of 4 Focus: strength 9 weeks to HYROX Bucharest');
  if (phone()) return;
  await page.getByRole('button', { name: 'Week', exact: true }).click();
  await expect(line).toHaveText(/Build, week 2 of 4\s+9 weeks to HYROX Bucharest/);
  await expect(page.locator('.own-week').getByRole('region', { name: 'Wednesday' })).toContainText('Focus: run, core');
  await expect(page.locator('body')).not.toContainText('1500');
  await shot(page, 'phase-own-week');
});

test('without a phase nothing is said about one', async ({ page }) => {
  const state = await serve(page, 'client');
  group(state, 'user-1');
  await signIn(page, '/today');
  await expect(page.getByRole('button', { name: /Bench/ }).first()).toBeVisible();
  await expect(page.locator('.own-phase')).toHaveCount(0);
});
