import { expect, test, type Page } from '@playwright/test';
import { serve, signIn, type State } from './server.ts';

const phone = () => test.info().project.name === 'phone';
const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(600); // Lets the motion finish.
  await page.screenshot({ path: `test-results/shots/${test.info().project.name}-${name}.png` });
};
const noSideScroll = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
// A Wednesday, so there are days before and after it in the week.
const NOW = new Date('2026-12-30T10:00:00');
const DAY = '2026-12-30';

const item = (id: string, exercise_id: string, name: string, more = {}) => ({ id, exercise_id, name, sets: null, reps: '', pct: null, kg: null, rest: null, ...more });
const part = (id: string, more = {}) => ({ id, workspace_id: 'ws-1', user_id: null, team_id: null, day: DAY, position: 1, kind: 'strength', name: id, note: '', minutes: 20, score: 'done', items: [], archived_at: null, ...more });
function plan(state: State) {
  state.workout_parts.push(
    part('p1', { kind: 'warm_up', name: 'Warm-up', minutes: 10, note: '3 rounds\n200 m easy\n10 air squats' }),
    part('p2', { position: 2, name: 'Back Squat', items: [item('a', 'e1', 'Back Squat', { sets: 3, reps: '5', pct: 80, rest: 60 })] }),
    part('p3', { position: 3, kind: 'engine', name: 'Engine', score: 'time', note: '1 km run\n50 wall balls\n1 km run', items: [item('b', 'e3', 'Wall Ball', { reps: '50' })] }),
    part('p4', { position: 4, kind: 'easy', name: 'Core', minutes: 10, note: '3 rounds, plank and sit-ups' }),
  );
  state.best_lifts.push({ workspace_id: 'ws-1', user_id: 'user-1', exercise_id: 'e1', kg: 100 });
  const before = { workspace_id: 'ws-1', user_id: 'user-1', part_id: 'old', item_id: 'a', exercise_id: 'e1', reps: 5 };
  for (const [i, kg] of [70, 72.5, 75, 77.5].entries()) state.set_logs.push({ ...before, part_id: `old${i}`, set_no: 1, day: `2026-12-${String(2 + i * 7).padStart(2, '0')}`, kg });
}

test.beforeEach(({ page }) => page.clock.install({ time: NOW }));

test('a coach writes a part with one typed line, then copies the week', async ({ page }) => {
  const state = await serve(page, 'coach');
  await signIn(page, '/plan');
  await shot(page, 'plan-empty');
  await page.getByRole('button', { name: phone() ? 'Add a part' : 'Add a part on Wednesday' }).click();
  const sheet = page.getByRole('dialog', { name: 'New part' });
  await sheet.getByRole('combobox').fill('back sqaut 5x5 80%');
  await expect(sheet.getByRole('option').first()).toContainText('5 × 5 at 80%');
  await shot(page, 'plan-type');
  await sheet.getByRole('combobox').press('Enter');
  await expect(sheet.getByLabel('Sets')).toHaveValue('5');
  await expect(sheet.getByLabel('Load', { exact: true })).toHaveValue('80');
  await sheet.getByLabel('Rest, s').fill('120');
  await sheet.getByRole('combobox').fill('zercher carry 3x40m');
  await sheet.getByRole('option', { name: /Create/ }).click();
  await expect(sheet.getByText('zercher carry', { exact: false }).first()).toBeVisible();
  await shot(page, 'plan-form');
  await sheet.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Back Squat.*5 × 5 at 80%/ })).toBeVisible();
  expect(state.workout_parts[0]).toMatchObject({ name: 'Back Squat', day: DAY, user_id: null, team_id: null, items: [{ exercise_id: 'e1', sets: 5, reps: '5', pct: 80, rest: 120 }, { sets: 3, reps: '40 m' }] });

  await page.getByRole('button', { name: 'Week after' }).click();
  await page.getByRole('button', { name: 'Copy last week here' }).click();
  await expect(page.getByRole('button', { name: /Back Squat/ })).toBeVisible();
  expect(state.workout_parts[1]).toMatchObject({ day: '2027-01-06' });
});

test('a coach edits, moves and deletes a part, and can undo', async ({ page }) => {
  const state = await serve(page, 'coach');
  plan(state);
  await signIn(page, '/plan');
  await shot(page, 'plan');
  await noSideScroll(page);
  await page.getByRole('button', { name: /^Core/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Edit part' });
  await sheet.getByRole('button', { name: 'Friday' }).click();
  await sheet.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  expect(state.workout_parts.find((p) => p.id === 'p4')).toMatchObject({ day: '2027-01-01' });
  await page.getByRole('button', { name: /^Engine/ }).click();
  await sheet.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Engine/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('button', { name: /^Engine/ })).toBeVisible();
});

test('a coach drags a part to another day', async ({ page }) => {
  test.skip(phone(), 'Dragging is for a mouse');
  const state = await serve(page, 'coach');
  plan(state);
  await signIn(page, '/plan');
  // Moved by hand, because dragTo can scroll the page between the press and the first move.
  const core = page.getByRole('button', { name: /^Core/ });
  await core.click({ trial: true });
  const from = (await core.boundingBox())!;
  const to = (await page.getByRole('region', { name: 'Thursday' }).boundingBox())!;
  await page.mouse.move(from.x + 20, from.y + 10);
  await page.mouse.down();
  await page.mouse.move(to.x + 20, from.y + 10, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByRole('region', { name: 'Thursday' }).getByRole('button', { name: /^Core/ })).toBeVisible();
  await expect.poll(() => state.workout_parts.find((p) => p.id === 'p4')?.day).toBe('2026-12-31');
});

test('a coach makes a team and writes for it', async ({ page }) => {
  const state = await serve(page, 'coach');
  await signIn(page, '/clients');
  await page.getByRole('button', { name: 'New team' }).click();
  await page.getByLabel('Name').fill('Morning group');
  await page.getByLabel('Mihai').check();
  await page.getByRole('button', { name: 'Save the team' }).click();
  await expect(page.getByRole('button', { name: /Morning group.*Mihai/ })).toBeVisible();
  expect(state.team_members).toEqual([expect.objectContaining({ user_id: 'user-2' })]);
  await shot(page, 'teams');
  await page.getByRole('button', { name: /Morning group/ }).click();
  await shot(page, 'team');
  await page.getByRole('link', { name: 'Write their week' }).click();
  await expect(page.getByRole('button', { name: 'Morning group' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: phone() ? 'Add a part' : 'Add a part on Wednesday' }).click();
  await expect(page.getByRole('heading', { name: 'New for Morning group' })).toBeVisible();
  await page.getByRole('combobox').fill('wall ball 5x20');
  await page.getByRole('combobox').press('Enter');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('button', { name: /Wall Ball.*5 × 20/ })).toBeVisible();
  expect(state.workout_parts[0]).toMatchObject({ team_id: state.teams[0]!.id, user_id: null });
  // Mihai is in the team, so it is in their plan too. Everyone else's plan doesn't have it.
  await page.getByRole('button', { name: 'Mihai' }).click();
  await expect(page.getByText('For Morning group')).toBeVisible();
  await page.getByRole('button', { name: 'Everyone' }).click();
  await expect(page.getByRole('button', { name: /Wall Ball/ })).toHaveCount(0);
});

test('a client logs a whole workout', async ({ page }) => {
  const state = await serve(page, 'client');
  plan(state);
  await signIn(page);
  await expect(page.getByRole('heading', { name: 'Wednesday' })).toBeVisible();
  await page.locator('.fold[data-open=true]').getByRole('button', { name: 'Mark as done' }).click();
  await expect(page.getByText('80% of your best, last time 77.5 kg')).toBeVisible();
  await shot(page, 'today');
  await noSideScroll(page);
  await page.getByRole('button', { name: 'Log sets' }).click();
  const session = page.getByRole('dialog', { name: 'Back Squat' });
  await shot(page, 'session');
  await session.getByRole('button', { name: 'Log set 1' }).click();
  await expect(session.getByRole('button', { name: /Rest 1:00/ })).toBeVisible();
  await page.clock.runFor(20_000);
  await expect(session.getByRole('button', { name: /Rest 0:40/ })).toBeVisible();
  await session.getByRole('button', { name: /Rest/ }).click();
  await session.getByRole('button', { name: 'More kilograms' }).click();
  await session.getByRole('button', { name: 'Log set 2' }).click();
  await shot(page, 'session-rest');
  await session.getByRole('button', { name: /Rest/ }).click();
  await session.getByRole('button', { name: 'Undo the last set' }).click();
  await session.getByRole('button', { name: 'Log set 2' }).click();
  await session.getByRole('button', { name: /Rest/ }).click();
  await session.getByRole('button', { name: 'Log set 3' }).click();
  await session.getByRole('button', { name: /^Set 1/ }).click();
  await session.getByRole('button', { name: 'Less reps' }).click();
  await session.getByRole('button', { name: 'Change set 1' }).click();
  await session.getByRole('button', { name: 'Finish' }).click();
  await expect(session).toHaveCount(0);
  await expect.poll(() => state.set_logs.filter((s) => s.part_id === 'p2').map((s) => [s.set_no, s.kg, s.reps]).sort()).toEqual([[1, 80, 4], [2, 82.5, 5], [3, 82.5, 5]]);

  await page.getByRole('button', { name: 'Log your time' }).click();
  await page.getByLabel('minutes').fill('16');
  await page.getByLabel('seconds').fill('18');
  await shot(page, 'time');
  await page.getByRole('button', { name: 'Save your time' }).click();
  await expect(page.getByText('16:18')).toBeVisible();
  await page.locator('.fold[data-open=true]').getByRole('button', { name: 'Mark as done' }).click();
  await page.getByRole('button', { name: /How did it go/ }).click();
  await page.getByLabel('How it felt').fill('4');
  await page.getByRole('button', { name: 'Knee' }).click();
  await page.getByLabel('Note').fill('Left knee from the third set');
  await shot(page, 'feedback');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByRole('button', { name: /How did it go.*Sent/ })).toBeVisible();
  await expect.poll(() => [state.part_logs.length, state.feedback[0]?.pain]).toEqual([4, 'Knee']);
  await shot(page, 'today-done');

  await page.getByRole('link', { name: 'Progress' }).click();
  await expect(page.getByText('12.5 kg up')).toBeVisible();
  await shot(page, 'progress');
  await noSideScroll(page);
});

test('sets logged without a connection are kept and sent later', async ({ page }) => {
  const state = await serve(page, 'client');
  plan(state);
  await signIn(page);
  await page.getByRole('button', { name: /^Back Squat/ }).first().click();
  await page.getByRole('button', { name: 'Log sets' }).click();
  state.offline = true;
  await page.getByRole('button', { name: 'Log set 1' }).click();
  await expect(page.getByRole('button', { name: /Rest/ })).toBeVisible();
  await page.clock.runFor(16_000);
  expect(state.set_logs.filter((s) => s.part_id === 'p2')).toHaveLength(0);
  state.offline = false;
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Wednesday' })).toBeVisible();
  await page.clock.runFor(16_000);
  await expect.poll(() => state.set_logs.filter((s) => s.part_id === 'p2').length).toBe(1);
  await page.getByRole('button', { name: /^Back Squat/ }).first().click();
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();
});

test('a coach sees what a client did and how it felt', async ({ page }) => {
  const state = await serve(page, 'coach');
  plan(state);
  const own = { workspace_id: 'ws-1', user_id: 'user-2', day: DAY };
  state.part_logs.push({ ...own, part_id: 'p2', seconds: null }, { ...own, part_id: 'p3', seconds: 978 });
  for (const n of [1, 2, 3]) state.set_logs.push({ ...own, part_id: 'p2', item_id: 'a', exercise_id: 'e1', set_no: n, kg: 60, reps: 5 });
  state.feedback.push({ ...own, feel: 4, energy: 2, pain: 'Knee', note: 'Left knee from the third set' });
  await signIn(page, '/clients');
  await expect(page.getByText('Trained 1 of 1 days this week')).toBeVisible();
  await expect(page.getByText('Pain: knee')).toBeVisible();
  await page.getByRole('link', { name: /Mihai/ }).click();
  await expect(page.getByText('60 × 5, 60 × 5, 60 × 5')).toBeVisible();
  await expect(page.getByText('16:18')).toBeVisible();
  await expect(page.getByText('Left knee from the third set')).toBeVisible();
  await shot(page, 'client');
  await noSideScroll(page);
  await page.getByRole('button', { name: 'Add a lift' }).click();
  await page.getByRole('combobox').fill('front squat');
  await page.getByRole('option', { name: /Front Squat/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'More kilograms' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('button', { name: /Front Squat 62.5 kg/ })).toBeVisible();
});
