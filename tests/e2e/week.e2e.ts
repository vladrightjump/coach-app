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
const SUNDAY = '2027-01-03T18:00:00';

const item = (id: string, exercise_id: string, name: string, more = {}) => ({ id, exercise_id, name, sets: null, reps: '', pct: null, kg: null, rest: null, ...more });
const part = (id: string, day: string, more = {}) => ({ id, workspace_id: 'ws-1', user_id: null, team_id: null, day, position: 1, kind: 'strength', name: id, note: '', minutes: null, effort: null, score: 'done', format: null, items: [], own_day: false, archived_at: null, ...more });
const squat = (more = {}) => item('a', 'e1', 'Back Squat', { sets: 2, reps: '5', pct: 80, rest: 60, ...more });
const log = { workspace_id: 'ws-1', user_id: 'user-1' };
function plan(state: State) {
  state.workout_parts.push(
    part('Warm-up', '2026-12-28', { kind: 'warm_up', minutes: 10, note: '3 rounds, easy' }),
    part('Squats', '2026-12-28', { position: 2, items: [squat()] }),
    part('Intervals', '2026-12-28', { position: 3, kind: 'engine', score: 'time', format: { type: 'for_time', rounds: 4, cap: null }, items: [item('b', 'e3', 'Wall Ball', { reps: '25', kg: 9 })] }),
    part('Easy run', DAY, { kind: 'easy', minutes: 40, note: 'Slow enough to talk' }),
    part('Heavy squats', DAY, { position: 2, items: [squat()] }),
    part('Core', '2027-01-01', { kind: 'easy', items: [item('c', 'e4', 'Plank', { sets: 3, reps: '45 s' })] }),
  );
  state.best_lifts.push({ ...log, exercise_id: 'e1', kg: 100 });
  for (const [part_id, more] of [['Warm-up', {}], ['Squats', {}], ['Intervals', { seconds: 1880 }]] as const) state.part_logs.push({ ...log, part_id, day: '2026-12-28', seconds: null, rounds: null, reps: null, ...more });
  for (const [i, kg] of [82.5, 80].entries()) state.set_logs.push({ ...log, part_id: 'Squats', item_id: 'a', exercise_id: 'e1', set_no: i + 1, day: '2026-12-28', kg, reps: 5 });
}
/** Next week is written, and people see it on Sunday evening. */
const later = (state: State) => {
  state.now = NOW;
  state.workout_parts.push(part('Next squats', '2027-01-04', { items: [squat()], visible_from: new Date(SUNDAY).toISOString() }));
};
const day = (page: Page, name: string) => page.getByRole('region', { name, exact: true });

test.beforeEach(({ page }) => page.clock.install({ time: NOW }));

test('a client sees the whole week with their own weights and results', async ({ page }) => {
  test.skip(phone(), 'Phones keep the day');
  const state = await serve(page, 'client');
  plan(state);
  // Friday is different for them.
  state.own_days.push({ workspace_id: 'ws-1', user_id: 'user-1', day: '2027-01-01' });
  state.workout_parts.push(part('Knee care', '2027-01-01', { kind: 'warm_up', user_id: 'user-1', own_day: true }), part('For Dan', DAY, { user_id: 'user-9' }));
  await signIn(page);
  await expect(page.getByText('80% of your best')).toHaveCount(0);
  await page.getByRole('button', { name: 'Week', exact: true }).click();
  await expect(page).toHaveURL(/view=week/);
  await expect(page.getByRole('heading', { name: '28 Dec to 3 Jan' })).toBeVisible();
  await expect(day(page, 'Monday').getByRole('button')).toHaveText([/Warm-up.*Done$/, /Squats.*Back Squat2 × 5 at 80 kg.*82.5, 80 kg/, /Intervals.*For time, 4 rounds.*31:20/]);
  await expect(day(page, 'Wednesday').getByRole('button')).toHaveText([/Easy run.*40 min.*Slow enough to talk$/, /Heavy squats.*2 × 5 at 80 kg$/]);
  await expect(day(page, 'Wednesday').getByRole('heading')).toHaveAttribute('aria-current', 'date');
  await expect(day(page, 'Thursday')).toContainText('Rest');
  await expect(day(page, 'Friday').getByRole('button')).toHaveText([/Knee care/]);
  // Nothing in it changes the plan.
  await expect(page.locator('main [draggable=true], main [role=checkbox]')).toHaveCount(0);
  await shot(page, 'client-week');
  await noSideScroll(page);
  await page.emulateMedia({ colorScheme: 'dark' });
  await shot(page, 'client-week-dark');
  await page.setViewportSize({ width: 901, height: 700 });
  await shot(page, 'client-week-narrow');
  await noSideScroll(page);

  await page.getByRole('button', { name: 'Week after' }).click();
  await expect(page.getByRole('heading', { name: '4 to 10 January' })).toBeVisible();
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  await page.getByRole('button', { name: 'Day', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Wednesday' })).toBeVisible();
  await page.getByRole('button', { name: /Heavy squats/ }).click();
  await expect(page.getByText('2 × 5, 80% of your best')).toBeVisible();
  await expect(page.locator('.kg').filter({ hasText: '80kg' })).toBeVisible();
});

test('a client logs from the week by keyboard, and sees it before it was sent', async ({ page }) => {
  test.skip(phone(), 'Phones keep the day');
  const state = await serve(page, 'client');
  plan(state);
  await signIn(page, '/today?view=week');
  const squats = day(page, 'Wednesday').getByRole('button', { name: /Heavy squats/ });
  await expect(squats).toBeVisible();
  state.offline = true;
  await squats.press('Enter');
  const session = page.getByRole('dialog', { name: 'Heavy squats' });
  await session.getByRole('button', { name: 'Log set 1' }).click();
  await session.getByRole('button', { name: 'Close' }).click();
  await expect(squats).toContainText('1 of 2 sets');
  await squats.click();
  await session.getByRole('button', { name: 'Log set 2' }).click();
  await session.getByRole('button', { name: 'Finish' }).click();
  await expect(squats).toHaveText(/80 kg.*80 kg$/);
  // A section without sets or a score is only done or not.
  const run = day(page, 'Wednesday').getByRole('button', { name: /Easy run/ });
  await run.click();
  const easy = page.getByRole('dialog', { name: 'Easy run' });
  await expect(easy.getByText('Slow enough to talk')).toBeVisible();
  await shot(page, 'session-done-only');
  await easy.getByRole('button', { name: 'Mark as done' }).click();
  await expect(run).toHaveText(/Done$/);
  await shot(page, 'client-week-offline');
  await run.click();
  await easy.getByRole('button', { name: 'Not done yet' }).click();
  await expect(run).not.toHaveText(/Done$/);
  expect(state.part_logs).toHaveLength(3);
  // The day says the same.
  await page.getByRole('button', { name: 'Day', exact: true }).click();
  await expect(page.getByRole('button', { name: /Heavy squats.*80 kg/ })).toBeVisible();
  state.offline = false;
  await page.clock.runFor(16_000);
  await expect.poll(() => state.part_logs.length).toBe(4);
});

test('phones keep the day', async ({ page }) => {
  test.skip(!phone(), 'Laptops have the week');
  const state = await serve(page, 'client');
  plan(state);
  await signIn(page, '/today?view=week');
  await expect(page.getByRole('heading', { name: 'Wednesday' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Week', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Monday 28 December' }).click();
  await expect(page.getByRole('button', { name: /Squats.*82.5, 80 kg/ })).toBeVisible();
  await page.setViewportSize({ width: 360, height: 740 });
  await shot(page, 'today-results');
  await noSideScroll(page);
});

test('a client reads when next week shows up, and then it is there', async ({ page }) => {
  const state = await serve(page, 'client');
  state.workout_parts.push(part('Last squats', '2026-12-21', { items: [squat()] }));
  later(state);
  await signIn(page, '/today');
  await expect(page.getByRole('heading', { name: 'Next week shows up on Sunday at 18:00' })).toBeVisible();
  await expect(page.getByText('Rest day')).toHaveCount(0);
  await shot(page, 'nothing-yet');
  await noSideScroll(page);
  if (!phone()) {
    await page.getByRole('button', { name: 'Week', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Next week shows up on Sunday at 18:00' })).toBeVisible();
    await shot(page, 'nothing-yet-week');
    await page.getByRole('button', { name: 'Day', exact: true }).click();
  }
  await page.getByRole('button', { name: 'See last week' }).click();
  await expect(page.getByText('Last squats')).toBeVisible();
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  await page.getByRole('button', { name: 'Week after' }).click();
  await page.getByRole('button', { name: 'Monday 4 January' }).click();
  await expect(page.getByRole('heading', { name: 'Next week shows up on Sunday at 18:00' })).toBeVisible();
  // The app stays open until the plan is there.
  state.now = new Date(SUNDAY);
  await page.clock.fastForward(Date.parse(SUNDAY) - NOW.getTime() + 5_000);
  await expect(page.getByText('Next squats')).toBeVisible();
  await expect(page.getByText(/shows up on/)).toHaveCount(0);
});

test('a rest day before a hidden week, and days that show up one by one', async ({ page }) => {
  const state = await serve(page, 'client');
  plan(state);
  later(state);
  await signIn(page, '/today?day=2027-01-02');
  await expect(page.getByRole('heading', { name: 'Rest day' })).toBeVisible();
  await expect(page.getByText('Nothing planned. Next week shows up on Sunday at 18:00.')).toBeVisible();
  // Friday is hidden, so the empty days from today on don't say rest.
  state.workout_parts.find((p) => p.id === 'Core')!.visible_from = '2026-12-31T16:00:00.000Z';
  await page.reload();
  await expect(page.getByRole('heading', { name: /^More of this week shows up tomorrow at/ })).toBeVisible();
  await page.getByRole('button', { name: 'Tuesday 29 December' }).click();
  await expect(page.getByRole('heading', { name: 'Rest day' })).toBeVisible();
  if (phone()) return;
  await page.getByRole('button', { name: 'Week', exact: true }).click();
  await expect(page.getByText(/^More of this week shows up tomorrow at/)).toBeVisible();
  await expect(day(page, 'Tuesday')).toContainText('Rest');
  await expect(day(page, 'Friday')).toContainText('Not shown yet');
  await shot(page, 'week-hidden-days');
});

test('someone new reads when their first plan shows up', async ({ page }) => {
  const state = await serve(page, 'client');
  later(state);
  await signIn(page, '/today');
  await expect(page.getByRole('heading', { name: 'Your first workouts show up on Sunday at 18:00' })).toBeVisible();
  await shot(page, 'first-plan');
});

test('a coach has their own week too', async ({ page }) => {
  test.skip(phone(), 'Phones keep the day');
  const state = await serve(page, 'coach');
  plan(state);
  later(state);
  await signIn(page, '/today?view=week');
  await expect(day(page, 'Monday').getByRole('button', { name: /Squats.*82.5, 80 kg/ })).toBeVisible();
  await expect(page.getByText(/shows up/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Week after' }).click();
  await expect(day(page, 'Monday').getByRole('button', { name: /Next squats/ })).toBeVisible();
});
