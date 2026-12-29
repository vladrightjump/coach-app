import { expect, test, type Page } from '@playwright/test';
import { serve, signIn, type State } from './server.ts';

const phone = () => test.info().project.name === 'phone';
const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(600); // Lets the motion finish.
  await page.screenshot({ path: `test-results/shots/${test.info().project.name}-${name}.png` });
};
const noSideScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
// A Wednesday. The next Sunday is 3 January.
const NOW = new Date('2026-12-30T10:00:00');
const SUNDAY = new Date('2027-01-03T18:00:00').toISOString();

const part = (id: string, day: string, more = {}) => ({ id, workspace_id: 'ws-1', user_id: null, team_id: null, day, position: 1, kind: 'strength', name: id, note: '', minutes: 20, effort: null, score: 'done', format: null, items: [], own_day: false, archived_at: null, visible_from: null, ...more });
const rule = (more = {}) => ({ id: 'r1', workspace_id: 'ws-1', user_id: null, team_id: null, mode: 'week', days_ahead: null, weekday: 7, hour: 18, ...more });
const rules = (state: State) => state.publish_rules.map(({ user_id, team_id, mode, days_ahead, weekday, hour }) => ({ user_id, team_id, mode, days_ahead, weekday, hour }));
const card = (page: Page, name: string) => page.locator('a.part').filter({ hasText: name });
const day = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const sheet = (page: Page) => page.getByRole('dialog', { name: 'When they see it' });
async function open(page: Page) {
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await page.getByRole('menuitem', { name: /^When they see it/ }).click();
}
async function pick(page: Page, label: string, option: string) {
  await sheet(page).getByRole('button', { name: new RegExp(`^${label}:`) }).click();
  await sheet(page).getByRole('option', { name: option, exact: true }).click();
}

test.beforeEach(({ page }) => page.clock.install({ time: NOW }));

test('a coach shows a week at a time, and hidden days say when', async ({ page }) => {
  const state = await serve(page, 'coach');
  state.now = NOW;
  state.workout_parts.push(part('This week', '2026-12-31'), part('Monday', '2027-01-04', {}), part('Wednesday', '2027-01-06'));
  // Hidden by an older rule. What people see already would stay visible.
  state.workout_parts.slice(1).forEach((p) => { p.visible_from = new Date('2027-01-03T08:00:00').toISOString(); });
  await signIn(page, '/plan');
  await open(page);
  await expect(sheet(page).getByRole('button', { name: /^At once/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(sheet(page)).toContainText('For all clients. A team or a person can have their own.');
  await expect(sheet(page).getByRole('button', { name: 'Use the usual' })).toHaveCount(0);
  await sheet(page).getByRole('button', { name: /^A week at a time/ }).click();
  await expect(sheet(page)).toContainText('Next week shows up on Sunday at 18:00.');
  await pick(page, 'Day', 'Friday');
  await expect(sheet(page)).toContainText('Next week shows up on Friday at 18:00.');
  await pick(page, 'Hour', '07:00');
  await pick(page, 'Day', 'Tuesday');
  await expect(sheet(page)).toContainText('Next week shows up at once, because Tuesday at 07:00 is over. The week after shows up on Tuesday at 07:00.');
  await pick(page, 'Day', 'Sunday');
  await pick(page, 'Hour', '18:00');
  await shot(page, 'when');
  await noSideScroll(page);
  await sheet(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(sheet(page)).toHaveCount(0);
  expect(rules(state)).toEqual([{ user_id: null, team_id: null, mode: 'week', days_ahead: null, weekday: 7, hour: 18 }]);
  await expect(page.getByText(/^They see/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Week after' }).click();
  await expect(day(page, 'Monday')).toContainText('They see it on Sunday at 18:00');
  await expect(day(page, 'Tuesday')).not.toContainText('They see');
  await expect(card(page, 'Wednesday')).toHaveAttribute('data-later', 'true');
  await shot(page, 'hidden-week');
  await noSideScroll(page);
  await page.goto('/plan?view=month&day=2027-01-04');
  await expect(page.getByRole('link', { name: /^Monday 4 January: Monday. They see it on Sunday at 18:00/ })).toBeVisible();
  await shot(page, 'hidden-month');
});

test('one person gets their own rule, and later the usual one again', async ({ page }) => {
  const state = await serve(page, 'coach');
  state.now = NOW;
  state.publish_rules.push(rule());
  state.workout_parts.push(part('Shared', '2027-01-04', { visible_from: SUNDAY }), part('For Mihai', '2027-01-08', { user_id: 'user-2', visible_from: SUNDAY }));
  await signIn(page, '/plan?who=user-2&day=2027-01-04');
  await open(page);
  // Nothing of their own yet, so it starts with what counts now.
  await expect(sheet(page)).toContainText('Now the usual one counts: the whole week on Sunday, 18:00.');
  await expect(sheet(page)).toContainText('Only for sections you write for Mihai. Shared sections follow the rule of their team or of all clients.');
  await expect(sheet(page).getByRole('button', { name: /^A week at a time/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(sheet(page).getByRole('button', { name: 'Use the usual' })).toHaveCount(0);
  await sheet(page).getByRole('button', { name: /^Some days ahead/ }).click();
  await sheet(page).getByRole('button', { name: 'More days ahead' }).click();
  await expect(sheet(page)).toContainText('Saturday 2 January shows up today at 18:00.');
  await shot(page, 'when-person');
  await sheet(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(day(page, 'Friday')).toContainText('They see it on Tuesday at 18:00');
  await expect(day(page, 'Monday')).toContainText('They see it on Sunday at 18:00');
  expect(rules(state)[1]).toEqual({ user_id: 'user-2', team_id: null, mode: 'days_ahead', days_ahead: 3, weekday: null, hour: 18 });
  await open(page);
  await sheet(page).getByRole('button', { name: 'Use the usual' }).click();
  await expect(sheet(page)).toHaveCount(0);
  expect(rules(state)).toHaveLength(1);
  await expect(day(page, 'Friday')).toContainText('They see it on Sunday at 18:00');
});

test('a day can show up on the day itself, at an hour', async ({ page }) => {
  const state = await serve(page, 'coach');
  state.now = NOW;
  await signIn(page, '/plan');
  await open(page);
  await sheet(page).getByRole('button', { name: /^On the day itself/ }).click();
  await expect(sheet(page).getByRole('button', { name: 'More days ahead' })).toHaveCount(0);
  await expect(sheet(page)).toContainText('Thursday 31 December shows up tomorrow at 06:00.');
  await pick(page, 'Hour', '20:00');
  await expect(sheet(page)).toContainText('Wednesday 30 December shows up today at 20:00.');
  await noSideScroll(page);
  await shot(page, 'when-same-day');
  await sheet(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(sheet(page)).toHaveCount(0);
  expect(rules(state)).toEqual([{ user_id: null, team_id: null, mode: 'days_ahead', days_ahead: 0, weekday: null, hour: 20 }]);
  await open(page);
  await expect(sheet(page).getByRole('button', { name: /^On the day itself/ })).toHaveAttribute('aria-pressed', 'true');
});

test('a rule that was not saved says so and stays open', async ({ page }) => {
  const state = await serve(page, 'coach');
  await signIn(page, '/plan');
  await open(page);
  await sheet(page).getByRole('button', { name: /^Some days ahead/ }).click();
  state.offline = true;
  await sheet(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(sheet(page).getByRole('alert')).toBeVisible();
  state.offline = false;
  await sheet(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(sheet(page)).toHaveCount(0);
  expect(rules(state)[0]).toMatchObject({ mode: 'days_ahead', days_ahead: 2, weekday: null });
});

test('a hidden day can be shown now, without the shared sections of others', async ({ page }) => {
  const state = await serve(page, 'coach');
  state.now = NOW;
  state.workout_parts.push(part('Shared', '2027-01-04', { visible_from: SUNDAY }), part('For Mihai', '2027-01-04', { user_id: 'user-2', position: 2, visible_from: SUNDAY }), part('Later', '2027-01-05', { visible_from: SUNDAY }));
  await signIn(page, '/day?day=2027-01-04&who=user-2');
  await expect(page.getByText('They see it on Sunday at 18:00').first()).toBeVisible();
  await shot(page, 'day-hidden');
  await noSideScroll(page);
  await page.getByRole('button', { name: 'Show it now' }).click();
  await expect(page.getByText('What you wrote for Mihai is visible now')).toBeVisible();
  expect(state.workout_parts.map((p) => p.visible_from === SUNDAY)).toEqual([true, false, true]);
  // The shared one still waits, and is shown in its own plan.
  await expect(page.getByText('They see all of it on Sunday at 18:00')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Show it now' })).toHaveCount(0);
  await page.goto('/day?day=2027-01-04');
  await page.getByRole('button', { name: 'Show it now' }).click();
  await expect(page.getByText(/^They see/)).toHaveCount(0);
  expect(state.workout_parts.map((p) => p.visible_from === SUNDAY)).toEqual([false, false, true]);
});

test('the usual rule is also in You, for the coach only', async ({ page }) => {
  const state = await serve(page, 'coach');
  state.now = NOW;
  state.publish_rules.push(rule());
  await signIn(page, '/you');
  const line = page.getByRole('button', { name: /^When clients see plans/ });
  await expect(line).toContainText('A week at a time');
  expect(await line.locator('.cut').evaluate((el) => el.scrollWidth <= el.clientWidth), 'the value is cut').toBe(true);
  await shot(page, 'you-rule');
  await noSideScroll(page);
  await line.click();
  await sheet(page).getByRole('button', { name: /^At once/ }).click();
  await expect(sheet(page)).toContainText('People see a day as soon as you save it.');
  await sheet(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(line).toContainText('At once');
  await expect(line).toBeFocused();
  expect(rules(state)).toEqual([{ user_id: null, team_id: null, mode: 'at_once', days_ahead: null, weekday: null, hour: null }]);
});

test('the rule works by keyboard', async ({ page }) => {
  test.skip(phone(), 'Keys are for a laptop');
  const state = await serve(page, 'coach');
  await signIn(page, '/plan');
  await expect(page.getByRole('button', { name: 'More', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'More', exact: true }).focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('End');
  await page.keyboard.press('ArrowUp');
  await expect(page.getByRole('menuitem', { name: /^When they see it/ })).toBeFocused();
  await page.keyboard.press('Enter');
  await sheet(page).getByRole('button', { name: /^A week at a time/ }).focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('Tab');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Home');
  await page.keyboard.press('Enter');
  await expect(sheet(page).getByRole('button', { name: 'Day: Monday' })).toBeFocused();
  await sheet(page).getByRole('button', { name: 'Save', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(sheet(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'More', exact: true })).toBeFocused();
  expect(rules(state)[0]).toMatchObject({ mode: 'week', weekday: 1, hour: 18 });
});
