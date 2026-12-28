import { expect, test, type Locator, type Page } from '@playwright/test';
import { serve, signIn, type State } from './server.ts';

const phone = () => test.info().project.name === 'phone';
const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(600); // Lets the motion finish.
  await page.screenshot({ path: `test-results/shots/${test.info().project.name}-${name}.png` });
};
const noSideScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
// A Wednesday, so there are days before and after it in the week.
const NOW = new Date('2026-12-30T10:00:00');
const MONDAY = '2026-12-28';
const DAY = '2026-12-30';
const FRIDAY = '2027-01-01';

const item = (id: string, exercise_id: string, name: string, more = {}) => ({ id, exercise_id, name, sets: null, reps: '', pct: null, kg: null, rest: null, ...more });
const part = (id: string, day: string, more = {}) => ({ id, workspace_id: 'ws-1', user_id: null, team_id: null, day, position: 1, kind: 'strength', name: id, note: '', minutes: null, effort: null, score: 'done', format: null, items: [], own_day: false, archived_at: null, ...more });
const squat = item('a', 'e1', 'Back Squat', { sets: 4, reps: '5', pct: 80, rest: 60 });
const ws = { workspace_id: 'ws-1' };
const did = (state: State, part_id: string, day: string, user_id: string, more = {}) => state.part_logs.push({ ...ws, part_id, day, user_id, seconds: null, rounds: null, reps: null, ...more });
const lifted = (state: State, part_id: string, day: string, user_id: string, ...kgs: number[]) => kgs.forEach((kg, i) => state.set_logs.push({ ...ws, part_id, item_id: 'a', exercise_id: 'e1', user_id, day, set_no: i + 1, kg, reps: 5, planned_kg: 80 }));
const person = (id: string, name: string, role = 'client') => ({ user_id: id, name, role, level: 1, joined_at: '2026-01-02T00:00:00Z' });

/** Ana coaches Mihai, Elena, Dan, Ion and Maria. */
function group(state: State) {
  state.people.push(person('user-3', 'Elena'), person('user-4', 'Dan'), person('user-5', 'Ion'), person('user-6', 'Maria'));
  state.workout_parts.push(
    part('Warm-up', MONDAY, { kind: 'warm_up' }),
    part('Squats', MONDAY, { position: 2, items: [squat] }),
    part('Intervals', MONDAY, { position: 3, kind: 'engine', score: 'time', also: ['heart_rate', 'words'] }),
    part('Heavy squats', DAY, { items: [squat] }),
    part('Core', FRIDAY, { kind: 'easy' }),
  );
  state.best_lifts.push({ ...ws, user_id: 'user-2', exercise_id: 'e1', kg: 100 });
  lifted(state, 'Squats', MONDAY, 'user-2', 82.5, 82.5, 82.5, 80);
  for (const who of ['user-2', 'user-3', 'user-4']) did(state, 'Squats', MONDAY, who);
  did(state, 'Intervals', MONDAY, 'user-2', { seconds: 1880, more: { heart_rate: 168, words: 'Legs were heavy' } });
  did(state, 'Intervals', MONDAY, 'user-3', { seconds: 1755 });
  lifted(state, 'Heavy squats', DAY, 'user-2', 80, 80);
  state.feedback.push({ ...ws, user_id: 'user-2', day: MONDAY, feel: 5, energy: 3, pain: 'Knee', note: 'The last set was hard', sent_at: NOW.toISOString() }, { ...ws, user_id: 'user-3', day: MONDAY, feel: 3, energy: 3, pain: '', note: '', sent_at: NOW.toISOString() });
}
const day = (page: Page, name: string) => page.locator('.week').getByRole('region', { name, exact: true });
const card = (page: Page, on: string, name: string) => day(page, on).getByRole('link', { name: new RegExp(name) });
/** Opens what stands beside the plan: a button on a laptop, a line in More on a phone. */
async function look(page: Page, name: string): Promise<Locator> {
  if (phone()) {
    await page.getByRole('button', { name: 'More', exact: true }).click();
    await page.getByRole('menuitem', { name }).click();
    return page.locator('dialog.side-sheet');
  }
  await page.getByRole('button', { name, exact: true }).click();
  return page.getByRole('complementary');
}
const section = (inside: Locator, name: string) => inside.getByRole('button', { name: new RegExp(name) });

test.beforeEach(({ page }) => page.clock.install({ time: NOW }));

test('the plan of one person says how each section went', async ({ page }) => {
  const state = await serve(page, 'coach');
  group(state);
  await signIn(page, '/plan?who=user-2');
  await expect(card(page, 'Monday', 'Squats')).toContainText('82.5, 82.5, 82.5, 80 kg');
  await expect(card(page, 'Monday', 'Intervals')).toContainText('31:20');
  await expect(card(page, 'Monday', 'Warm-up')).toContainText('Not done');
  await expect(card(page, 'Wednesday', 'Heavy squats')).toContainText('2 of 4 sets');
  await expect(card(page, 'Friday', 'Core')).not.toContainText('Not done');
  await expect(card(page, 'Friday', 'Core').locator('.went')).toHaveCount(0);
  await noSideScroll(page);
  await shot(page, 'plan-went');
  // It is a layer like the others.
  await page.getByRole('button', { name: phone() ? 'More' : 'Show', exact: true }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Results' }).click();
  await page.keyboard.press('Escape');
  await expect(page.locator('.week .went')).toHaveCount(0);
  await page.reload();
  await expect(card(page, 'Monday', 'Squats')).toBeVisible();
  await expect(page.locator('.week .went')).toHaveCount(0);
});

test('a team and everyone are counted, without people who have their own day', async ({ page }) => {
  const state = await serve(page, 'coach');
  group(state);
  state.teams.push({ id: 'team-1', ...ws, name: 'Morning', archived_at: null });
  for (const user_id of ['user-2', 'user-3', 'user-6']) state.team_members.push({ ...ws, team_id: 'team-1', user_id });
  // The result of a section that was deleted since counts nowhere.
  state.workout_parts.push(part('Deleted', MONDAY, { position: 9, archived_at: NOW.toISOString() }));
  did(state, 'Deleted', MONDAY, 'user-2');
  const asked: string[] = [];
  page.on('request', (r) => { if (/set_logs|part_logs/.test(r.url()) && r.method() === 'GET') asked.push(decodeURIComponent(r.url())); });
  await signIn(page, '/plan');
  await expect(card(page, 'Monday', 'Squats')).toContainText('3 of 5');
  await expect(card(page, 'Monday', 'Warm-up')).toContainText('0 of 5');
  await expect(card(page, 'Friday', 'Core').locator('.went')).toHaveCount(0);
  await expect(page.getByText('Deleted')).toHaveCount(0);
  // Only the week on the screen is read, and the sets of a whole group aren't.
  expect(asked.length).toBeGreaterThan(0);
  expect(asked.every((u) => u.includes('part_logs') && u.includes(`day=gte.${MONDAY}`) && u.includes('day=lte.2027-01-03'))).toBe(true);

  await page.getByRole('button', { name: 'Morning' }).click();
  await expect(card(page, 'Monday', 'Squats')).toContainText('2 of 3');
  // Maria's Monday is only for her.
  state.own_days.push({ ...ws, user_id: 'user-6', day: MONDAY });
  state.workout_parts.push(part('Knee care', MONDAY, { kind: 'easy', user_id: 'user-6', own_day: true }));
  await page.reload();
  await expect(card(page, 'Monday', 'Squats')).toContainText('2 of 2');

  const panel = await look(page, 'See results');
  await expect(panel.getByRole('heading', { name: 'Morning' })).toBeVisible();
  await expect(panel.getByRole('group')).toHaveCount(0);
  await expect(section(panel, 'Intervals')).toContainText('Best 29:15, Elena');
  await expect(panel.getByText('Friday')).toHaveCount(0);
  await expect(panel.getByText('Hard, energy okay on average')).toBeVisible();
  await shot(page, 'beside-team');
  await section(panel, 'B Squats').click();
  const sheet = page.getByRole('dialog', { name: 'B Squats' });
  await expect(sheet.getByText('Monday 28 December. 2 of 2 finished')).toBeVisible();
  await expect(sheet.getByText('Maria has a different plan that day.')).toBeVisible();
  await expect(sheet.getByRole('button', { name: /Mihai|Elena/ })).toHaveCount(2);
});

test('a coach reads this week beside the next one, and opens what was lifted', async ({ page }) => {
  const state = await serve(page, 'coach');
  group(state);
  await signIn(page, '/plan?who=user-2&day=2027-01-06');
  await expect(page.getByRole('heading', { name: '4 to 10 January' })).toBeVisible();
  const panel = await look(page, 'See Mihai');
  await expect(panel.getByText('This week, 28 Dec to 3 Jan')).toBeVisible();
  await expect(panel.getByRole('heading', { level: 3 })).toHaveText(['Today, Wednesday', 'Monday']);
  await expect(section(panel, 'Heavy squats')).toContainText('Planned 80 kg, lifted 80 kg');
  await expect(section(panel, 'Heavy squats')).toContainText('2 of 4 sets');
  await expect(section(panel, 'Intervals')).toContainText('Heart rate 168 bpm, Legs were heavy');
  await expect(panel.getByText('Pain: knee')).toBeVisible();
  await noSideScroll(page);
  await shot(page, 'beside-person');

  await section(panel, 'B Squats').press('Enter');
  const sheet = page.getByRole('dialog', { name: 'B Squats' });
  await expect(sheet.getByText('Mihai, Monday 28 December')).toBeVisible();
  await expect(sheet.getByRole('row')).toHaveText(['SetPlannedLifted', '15 × 80 kg5 × 82.5 kg', '25 × 80 kg5 × 82.5 kg', '35 × 80 kg5 × 82.5 kg', '45 × 80 kg5 × 80 kg']);
  await expect(sheet.getByText('The last set was hard')).toBeVisible();
  await shot(page, 'result-person');
  // Back shows everyone, the ones who finished first.
  await sheet.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(sheet.locator('.row')).toHaveText([/Mihai.*80 kg/, /Elena.*Done/, /Dan.*Done/, /Ion.*Not done/, /Maria.*Not done/]);
  await expect(sheet.locator('.row', { hasText: 'Mihai' })).toBeFocused();
  await sheet.locator('.row', { hasText: 'Ion' }).click();
  await expect(sheet.getByText('Ion, Monday 28 December')).toBeVisible();
  await expect(sheet.locator('.went-one > .went')).toHaveText('Not done');
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(section(panel, 'B Squats')).toBeFocused();

  // The panel stays while another person is picked, and a coach has only results.
  await panel.getByRole('button', { name: 'Notes', exact: true }).click();
  await expect(section(panel, 'B Squats')).toHaveCount(0);
  await panel.getByRole('button', { name: 'Close' }).click();
  await expect(panel).toHaveCount(0);
  await page.getByRole('button', { name: 'Me', exact: true }).click();
  const own = await look(page, 'See results');
  await expect(own.getByRole('heading', { name: 'Me' })).toBeVisible();
  await expect(own.getByRole('group')).toHaveCount(0);
  await expect(section(own, 'Squats').first()).toContainText('Not done');
});

test('with several lifts the lines have the numbers and the result is only Done', async ({ page }) => {
  const state = await serve(page, 'coach');
  group(state);
  state.workout_parts.push(part('Pair', MONDAY, { position: 4, items: [squat, { ...squat, id: 'b', exercise_id: 'e3', name: 'Wall Ball' }] }));
  lifted(state, 'Pair', MONDAY, 'user-2', 57.5);
  state.set_logs.push({ ...ws, part_id: 'Pair', item_id: 'b', exercise_id: 'e3', user_id: 'user-2', day: MONDAY, set_no: 1, kg: 62.5, reps: 5, planned_kg: 60 });
  did(state, 'Pair', MONDAY, 'user-2');
  await signIn(page, '/plan?who=user-2');
  const pair = section(await look(page, 'See Mihai'), 'Pair');
  await expect(pair).toContainText('Back Squat: planned 80 kg, lifted 57.5 kg');
  await expect(pair).toContainText('Wall Ball: planned 60 kg, lifted 62.5 kg');
  await expect(pair.locator('.went')).toHaveText('Done');
});

test('the page of a client says the same about the week', async ({ page }) => {
  const state = await serve(page, 'coach');
  group(state);
  await signIn(page, '/clients/user-2');
  const main = page.getByRole('main');
  await expect(section(main, 'B Squats')).toContainText('82.5, 82.5, 82.5, 80 kg');
  await expect(section(main, 'Heavy squats')).toContainText('2 of 4 sets');
  await expect(section(main, 'A Warm-up')).toContainText('Not done');
  await section(main, 'Intervals').click();
  const sheet = page.getByRole('dialog', { name: 'C Intervals' });
  await expect(sheet.locator('.went-one > .went')).toContainText('31:20');
  await expect(sheet.getByText('Heart rate 168 bpm')).toBeVisible();
  // Someone deletes the section meanwhile. What was opened can still be read.
  state.workout_parts.find((p) => p.id === 'Intervals')!.archived_at = NOW.toISOString();
  await page.clock.runFor(31_000);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(sheet.locator('.went-one > .went')).toContainText('31:20');
});

test('nothing is guessed while results load or fail, and nobody has results in a new week', async ({ page }) => {
  const state = await serve(page, 'coach');
  group(state);
  let broken = true;
  await page.route(/rest\/v1\/part_logs/, (r) => (broken ? r.fulfill({ status: 400, json: { message: 'no' }, headers: { 'access-control-allow-origin': '*' } }) : r.fallback()));
  await signIn(page, '/plan?who=user-2');
  await expect(card(page, 'Monday', 'Squats')).toBeVisible();
  await expect(page.locator('.week .went')).toHaveCount(0);
  // It is asked for a few more times first.
  await expect.poll(async () => { await page.clock.runFor(5_000); return page.getByText("The results didn't load.").count(); }, { timeout: 15_000 }).toBe(1);
  await shot(page, 'plan-went-failed');
  broken = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(card(page, 'Monday', 'Squats')).toContainText('80 kg');
  state.workout_parts = state.workout_parts.filter((p) => p.day === FRIDAY);
  await page.reload();
  const panel = await look(page, 'See Mihai');
  await expect(panel.getByText('The last set was hard')).toBeVisible();
  state.feedback = [];
  // It is still open after that.
  await page.reload();
  await expect(panel.getByText('No results yet.')).toBeVisible();
});

test('what stands beside the plan is still there after a look at a day', async ({ page }) => {
  test.skip(phone(), 'A phone has a sheet, which is closed before a day opens.');
  const state = await serve(page, 'coach');
  group(state);
  await signIn(page, '/plan?who=user-2');
  await page.getByRole('button', { name: 'See Mihai' }).click();
  const beside = page.getByRole('complementary');
  await beside.getByRole('button', { name: 'Notes' }).click();
  const notes = beside.getByRole('button', { name: 'Notes' });
  await expect(notes).toHaveAttribute('aria-pressed', 'true');
  await day(page, 'Monday').getByRole('link', { name: 'Open Monday' }).click();
  await page.getByRole('link', { name: 'Back to the week' }).click();
  await expect(notes).toHaveAttribute('aria-pressed', 'true');
  await day(page, 'Monday').getByRole('link', { name: 'Open Monday' }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(notes).toHaveAttribute('aria-pressed', 'true');
  // Closed, it stays closed.
  await beside.getByRole('button', { name: 'Close' }).click();
  await expect(beside).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'See Mihai' })).toBeFocused();
  await day(page, 'Monday').getByRole('link', { name: 'Open Monday' }).click();
  await page.getByRole('link', { name: 'Back to the week' }).click();
  await expect(day(page, 'Monday')).toBeVisible();
  await expect(beside).toHaveCount(0);
});

test('thirty people with long names fit', async ({ page }) => {
  const state = await serve(page, 'coach');
  group(state);
  state.people.push(...Array.from({ length: 25 }, (_, i) => person(`p${i}`, i % 5 ? `Person ${i}` : `Alexandrina-Constantinescu Popescu-Tăriceanu ${i}`)));
  did(state, 'Squats', MONDAY, 'p5');
  await page.setViewportSize({ width: phone() ? 360 : 901, height: 760 });
  await signIn(page, '/plan');
  await expect(card(page, 'Monday', 'Squats')).toContainText('4 of 30');
  const panel = await look(page, 'See results');
  await expect(section(panel, 'B Squats')).toContainText('4 of 30');
  await noSideScroll(page);
  await shot(page, 'beside-thirty');
  await section(panel, 'B Squats').click();
  const sheet = page.getByRole('dialog', { name: 'B Squats' });
  await expect(sheet.locator('.row')).toHaveCount(30);
  await expect(sheet.locator('.row').nth(3)).toContainText(/Alexandrina.*5.*Done/);
  await noSideScroll(page);
  await shot(page, 'result-thirty');
});
