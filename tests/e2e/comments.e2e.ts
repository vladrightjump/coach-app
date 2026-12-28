import { expect, test, type Page } from '@playwright/test';
import { serve, signIn, type State } from './server.ts';

const phone = () => test.info().project.name === 'phone';
const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(600); // Lets the motion finish.
  await page.screenshot({ path: `test-results/shots/${test.info().project.name}-${name}.png` });
};
const noSideScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
// A Wednesday.
const NOW = new Date('2026-12-30T12:00:00Z');
const DAY = '2026-12-30';
const ws = { workspace_id: 'ws-1' };

const item = (id: string, exercise_id: string, name: string, more = {}) => ({ id, exercise_id, name, sets: null, reps: '', pct: null, kg: null, rest: null, ...more });
const part = (id: string, more = {}) => ({ id, ...ws, user_id: null, team_id: null, day: DAY, position: 1, kind: 'strength', name: id, note: '', minutes: 20, score: 'done', items: [], archived_at: null, ...more });
const comment = (client_id: string, sender_id: string, body: string, minute: number, part_id: string | null = 'squat') => ({ id: `c${minute}`, ...ws, client_id, sender_id, body, part_id, created_at: `2026-12-30T09:${minute}:00Z` });
/** Back squats are done, core is not. */
function squats(state: State, user_id: string) {
  state.workout_parts.push(part('squat', { name: 'Back squat', items: [item('a', 'e1', 'Back Squat', { sets: 1, reps: '5', kg: 80 })] }), part('core', { kind: 'easy', name: 'Core', position: 2, note: 'Plank' }));
  const own = { ...ws, user_id, part_id: 'squat', day: DAY, done_at: '2026-12-30T09:00:00Z' };
  state.set_logs.push({ ...own, item_id: 'a', exercise_id: 'e1', set_no: 1, kg: 80, reps: 5 });
  state.part_logs.push({ ...own, seconds: null, rounds: null, reps: null });
}
const comments = (page: Page) => page.getByRole('region', { name: 'Comments' });
const news = (page: Page) => page.getByRole('link', { name: 'Messages, something new' });

test.beforeEach(({ page }) => page.clock.install({ time: NOW }));

test('a client reads a comment on today, answers it, and it is read everywhere', async ({ page }) => {
  const state = await serve(page, 'client');
  squats(state, 'user-1');
  state.messages.push(comment('user-1', 'coach', 'Great depth on the last one. Add 2.5 next week.', 20));
  await signIn(page);
  await expect(news(page)).toBeVisible();
  const card = page.locator('.card.strength');
  await expect(card).toContainText('Ana: Great depth on the last one.');
  await expect(page.locator('.card.easy')).not.toContainText('Say something');
  await shot(page, 'today-comment');
  await noSideScroll(page);
  await card.getByRole('button', { name: 'Say something about Back squat' }).click();
  await expect(comments(page).locator('.bubble')).toHaveText('Great depth on the last one. Add 2.5 next week.');
  await comments(page).getByRole('textbox', { name: 'Write to Ana' }).fill('Will do');
  await comments(page).getByRole('button', { name: 'Send' }).click();
  await expect(comments(page).locator('.own')).toContainText('Will do');
  await expect.poll(() => state.messages.find((m) => m.body === 'Will do')).toMatchObject({ client_id: 'user-1', sender_id: 'user-1', part_id: 'squat' });
  await shot(page, 'comments-sheet');
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await expect(card).toContainText('You: Will do');
  await expect(news(page)).toHaveCount(0);
  await expect.poll(() => state.message_reads.length).toBe(1);
});

test('a comment in the talk opens its session', async ({ page }) => {
  const state = await serve(page, 'client');
  squats(state, 'user-1');
  state.messages.push(comment('user-1', 'coach', 'See you on Friday', 15, null), comment('user-1', 'coach', 'Great depth', 20), comment('user-1', 'user-1', 'Thanks', 21), comment('user-1', 'coach', 'What was this?', 22, 'gone'));
  await signIn(page, '/messages');
  const about = page.getByRole('link', { name: 'Back squat, Wednesday 30 December' });
  await expect(about).toHaveCount(2);
  await expect(page.locator('.talk li').filter({ hasText: 'What was this?' })).toContainText('About a section that is no longer in the plan');
  await expect(page.locator('.talk li').filter({ hasText: 'See you on Friday' })).not.toContainText('December');
  await shot(page, 'talk-comments');
  await noSideScroll(page);
  await about.first().click();
  const session = page.getByRole('dialog', { name: 'Back squat' });
  await expect(session.getByRole('region', { name: 'Comments' })).toContainText('Great depth');
  await session.getByRole('region', { name: 'Comments' }).scrollIntoViewIfNeeded();
  await shot(page, 'session-comments');
  await session.getByRole('button', { name: 'Close' }).click();
  await expect(session).toHaveCount(0);
  await expect(page).toHaveURL(`/today?day=${DAY}`);
});

test('a comment without a signal waits, and arrives once', async ({ page }) => {
  const state = await serve(page, 'client');
  squats(state, 'user-1');
  await signIn(page);
  await page.getByRole('button', { name: /^. Back squat/ }).click();
  await page.getByRole('button', { name: 'Say something about Back squat' }).click();
  state.offline = true;
  await comments(page).getByRole('textbox').fill('The last set was hard');
  await comments(page).getByRole('button', { name: 'Send' }).click();
  await expect(comments(page).locator('.own')).toContainText('You, not sent yet');
  await expect(comments(page).locator('.own')).toContainText('The last set was hard');
  await shot(page, 'comment-waiting');
  expect(state.messages).toEqual([]);
  state.offline = false;
  await page.clock.runFor(32_000);
  await expect(comments(page).locator('.own')).not.toContainText('not sent yet');
  expect(state.messages.map((m) => [m.body, m.part_id])).toEqual([['The last set was hard', 'squat']]);
});

test('a comment leaves an older message new that was not seen', async ({ page }) => {
  const state = await serve(page, 'client');
  squats(state, 'user-1');
  state.messages.push(comment('user-1', 'coach', 'Can we move Friday?', 15, null), comment('user-1', 'coach', 'Great depth', 20));
  await signIn(page);
  await page.getByRole('button', { name: 'Say something about Back squat' }).click();
  await comments(page).getByRole('textbox').fill('Thanks');
  await comments(page).getByRole('button', { name: 'Send' }).click();
  await expect.poll(() => state.messages.length).toBe(3);
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await news(page).click();
  await expect(page.locator('.bubble').getByText('Can we move Friday?')).toBeVisible();
  await expect.poll(() => state.message_reads.length).toBe(1);
});

test('a coach sees the section above a comment and opens that day', async ({ page }) => {
  const state = await serve(page, 'coach');
  squats(state, 'user-2');
  state.messages.push(comment('user-2', 'user-2', 'The last set was hard', 20));
  await signIn(page, '/inbox');
  if (phone()) await page.getByRole('link', { name: /Mihai/ }).click();
  const about = page.getByRole('link', { name: 'Back squat, Wednesday 30 December' });
  await expect(about).toBeVisible();
  await shot(page, 'inbox-comment');
  await noSideScroll(page);
  await about.press('Enter');
  await expect(page).toHaveURL(`/day?day=${DAY}&who=user-2&part=squat`);
  await expect(page.getByRole('region', { name: 'Back squat', exact: true })).toBeVisible();
});
