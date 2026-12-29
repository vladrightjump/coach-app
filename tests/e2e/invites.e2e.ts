import { expect, test, type Page } from '@playwright/test';
import { serve, signIn, type State } from './server.ts';

const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(600); // Lets the motion finish.
  await page.screenshot({ path: `test-results/shots/${test.info().project.name}-${name}.png` });
};
const noSideScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
const NOW = new Date('2026-12-30T10:00:00');
const TOKEN = 'f'.repeat(64);
const ws = { workspace_id: 'ws-1' };
const section = (offset: number, name: string) => ({ offset, kind: 'strength', name, note: '', minutes: 20, effort: 7, score: 'done', better: null, also: [], benchmark: null, format: null, items: [], versions: [] });
const program = (id: string, name: string, more = {}) => ({ id, ...ws, kind: 'program', name, level: '', length: 28, days_a_week: 4, minutes: 60, tags: [], personal: false, archived_at: null, parts: [section(0, 'Squats'), section(3, 'Row')], ...more });
/** Radu has a link, and a plan written only for him. */
function radu(state: State, more = {}) {
  state.templates.push(program('base', 'Base for HYROX'), program('radu', 'Plan for Radu', { personal: true }));
  state.invites.push({ id: 'i1', name: 'Radu', expires_at: '2027-01-11T10:00:00Z', program_id: 'radu', ...more });
}
/** Mihai opens a link with a program behind it. */
async function join(page: Page) {
  const state = await serve(page, 'client', false);
  state.asked = false;
  state.templates.push(program('base', 'Base for HYROX', { level: 'Can run 3 km' }));
  state.invites.push({ id: 'i1', name: 'Mihai', expires_at: '2027-01-11T10:00:00Z', program_id: 'base', token: TOKEN });
  const heard: string[] = [];
  page.on('response', (r) => { if (r.url().includes('/rest/')) heard.push(r.url()); });
  await page.goto(`/join/${TOKEN}`);
  await expect(page.getByRole('heading', { name: 'Hi Mihai' })).toBeVisible();
  // Whoever has the link learns nothing about the plan before they sign in.
  await expect(page.getByText(/plan|HYROX/)).toHaveCount(0);
  expect(heard.every((url) => url.includes('invite_preview'))).toBe(true);
  return state;
}
/** The questions of the coach come first, and the plan after them. */
async function answer(page: Page) {
  await expect(page.getByText('A few answers, then you start your plan.')).toBeVisible();
  await page.getByRole('button', { name: 'First race' }).click();
  await page.getByRole('button', { name: 'Monday' }).click();
  await page.getByRole('button', { name: 'These days' }).click();
  await page.getByRole('button', { name: "I don't know" }).click();
  await page.getByRole('button', { name: 'Knee' }).click();
  await page.getByRole('button', { name: 'Send to Ana' }).click();
}
const ready = (page: Page) => page.getByRole('heading', { name: 'Your plan is ready' });
const sheet = (page: Page, name: string) => page.getByRole('dialog', { name });

test.beforeEach(({ page }) => page.clock.install({ time: NOW }));

test('someone who joins with a link finds their plan and picks the first day', async ({ page }) => {
  const state = await join(page);
  await page.getByLabel('Email').fill('mihai@example.com');
  await page.getByLabel('Choose a password').fill('a-long-password');
  await page.getByRole('button', { name: 'Join', exact: true }).click();
  await answer(page);
  await expect(ready(page)).toBeVisible();
  await expect(page.getByText('Welcome, Mihai')).toBeVisible();
  await expect(page.getByText('Base for HYROX. 4 weeks, 4 days a week, 60 min. For: Can run 3 km.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Monday 4 January' })).toHaveAttribute('aria-pressed', 'true');
  await shot(page, 'plan-ready');
  await noSideScroll(page);
  await page.getByRole('button', { name: 'Start on Monday' }).click();
  await expect(ready(page)).toHaveCount(0);
  await expect(page.locator('.pile .card-top').filter({ hasText: 'Day 1 of 28, Base for HYROX' })).toBeVisible();
  await expect(page.locator('.pile .card-top')).toHaveText([/Squats/]);
  expect(state.program_starts.map((s) => s.first_day)).toEqual(['2027-01-04']);
});

test('someone who joins with Google finds their plan, also when a team has one already', async ({ page }) => {
  const state = await join(page);
  state.google = true;
  state.workout_parts.push({ id: 'all', ...ws, user_id: null, team_id: null, day: '2026-12-30', position: 1, kind: 'strength', name: 'Team engine', note: '', minutes: 20, effort: null, score: 'done', format: null, items: [], own_day: false, archived_at: null });
  await page.reload();
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await page.getByRole('button', { name: 'Join with this account' }).click();
  await answer(page);
  await expect(ready(page)).toBeVisible();
  await page.getByRole('button', { name: 'Wednesday 30 December' }).click();
  await page.getByRole('button', { name: 'Start on Wednesday' }).click();
  await expect(page.locator('.pile .card-top')).toHaveCount(2);
});

test('a plan without anything in it is not ready yet', async ({ page }) => {
  const state = await serve(page, 'client');
  state.templates.push(program('mine', 'Plan for Mihai', { personal: true, parts: [] }));
  state.program_starts.push({ id: 's1', ...ws, user_id: 'user-1', program_id: 'mine', first_day: null, name: null, length: null, stopped_on: null, given_at: '2026-12-29T10:00:00Z' });
  await signIn(page);
  await expect(page.getByRole('heading', { name: 'Ana is writing your first week' })).toBeVisible();
});

test('an invite carries a program', async ({ page }) => {
  const state = await serve(page, 'coach');
  state.templates.push(program('base', 'Base for HYROX'));
  await signIn(page, '/clients');
  await page.getByRole('button', { name: 'Invite' }).click();
  await sheet(page, 'Invite someone').getByLabel('Their name').fill('Radu');
  await page.getByRole('button', { name: /^Plan None yet/ }).click();
  await shot(page, 'invite-plan');
  await page.getByRole('button', { name: /^Base for HYROX/ }).click();
  await expect(page.getByLabel('Their name')).toHaveValue('Radu');
  await expect(page.getByRole('button', { name: /^Plan Base for HYROX/ })).toBeVisible();
  await shot(page, 'invite-new');
  await noSideScroll(page);
  await page.getByRole('button', { name: 'Make a link' }).click();
  await expect(page.getByRole('heading', { name: 'Send this to Radu' })).toBeVisible();
  expect(state.invites).toMatchObject([{ name: 'Radu', program_id: 'base' }]);
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('button', { name: /Radu.*Plan ready/ })).toBeVisible();
});

test('a coach invites a client into a team, and changes that while they wait', async ({ page }) => {
  const state = await serve(page, 'coach');
  state.teams.push({ id: 'team-1', ...ws, name: 'Morning', archived_at: null }, { id: 'team-2', ...ws, name: 'Evening', archived_at: null });
  await signIn(page, '/clients');
  await page.getByRole('button', { name: 'Invite' }).click();
  await page.getByLabel('Their name').fill('Radu');
  await page.getByRole('button', { name: /^Trains 1:1/ }).click();
  await shot(page, 'invite-place');
  await sheet(page, 'Invite someone').getByRole('button', { name: /^Morning/ }).click();
  await expect(page.getByLabel('Their name')).toHaveValue('Radu');
  await expect(page.getByRole('button', { name: /^Trains Morning/ })).toBeVisible();
  await noSideScroll(page);
  await page.getByRole('button', { name: 'Make a link' }).click();
  await expect(page.getByRole('heading', { name: 'Send this to Radu' })).toBeVisible();
  expect(state.invites).toMatchObject([{ name: 'Radu', team_id: 'team-1' }]);
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: /Radu Morning. Has a link/ }).click();
  const radus = sheet(page, 'Radu');
  await radus.getByRole('button', { name: /^Trains Morning/ }).click();
  await radus.getByRole('button', { name: /^1:1/ }).click();
  await expect(radus.getByRole('button', { name: /^Trains 1:1/ })).toBeVisible();
  expect(state.invites[0]!.team_id).toBeNull();
  await radus.getByRole('button', { name: 'Close' }).click();
  // From the page of one team, the invite is for that team.
  await page.getByRole('group', { name: 'Which clients' }).getByRole('button', { name: /^Teams/ }).click();
  await page.getByRole('group', { name: 'Show' }).getByRole('button', { name: 'Evening' }).click();
  await page.getByRole('button', { name: 'Invite' }).click();
  await expect(page.getByRole('button', { name: /^Trains Evening/ })).toBeVisible();
});

test('a coach writes a plan only for the person they invite', async ({ page }) => {
  const state = await serve(page, 'coach');
  await signIn(page, '/clients');
  await page.getByRole('button', { name: 'Invite' }).click();
  await page.getByLabel('Their name').fill('Radu');
  await page.getByRole('button', { name: /^Plan None yet/ }).click();
  await page.getByRole('button', { name: /^One only for them/ }).click();
  await page.getByRole('button', { name: 'Make a link' }).click();
  await shot(page, 'invite-write');
  await page.getByRole('link', { name: 'Write their plan' }).click();
  await expect(page.getByRole('heading', { name: 'Plan for Radu' })).toBeVisible();
  await expect(page.getByText('This waits for Radu, who picks the first day after joining.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Give to' })).toHaveCount(0);
  const plan = state.templates[0]!;
  expect(plan).toMatchObject({ personal: true, parts: [] });
  expect(state.invites[0]!.program_id).toBe(plan.id);
  await page.getByRole('link', { name: 'Back to clients' }).click();
  await expect(page.getByRole('button', { name: /Radu.*Plan not written yet/ })).toBeVisible();
  plan.parts = [section(0, 'Squats')];
  await page.reload();
  await expect(page.getByRole('button', { name: /Radu.*Plan ready/ })).toBeVisible();
  await page.getByText('Plan ready').scrollIntoViewIfNeeded();
  await shot(page, 'invite-list');
});

test('a link that ended leaves the plan with the coach, who puts it on a new one', async ({ page }) => {
  const state = await serve(page, 'coach');
  radu(state, { expires_at: '2026-12-29T10:00:00Z' });
  await signIn(page, '/clients');
  await page.getByRole('button', { name: /Radu Their link has ended. Plan ready/ }).click();
  await expect(sheet(page, 'Radu').getByRole('link', { name: 'Open their plan' })).toBeVisible();
  await shot(page, 'invite-waiting');
  await page.getByRole('button', { name: 'Make a new link' }).click();
  await expect(page.getByTestId('invite-link')).toBeVisible();
  expect(state.invites).toMatchObject([{ id: 'i1', program_id: 'radu' }]);
  expect(state.templates[1]!.archived_at).toBeNull();
});

test('a plan written only for them goes away after a question', async ({ page }) => {
  const state = await serve(page, 'coach');
  radu(state);
  await signIn(page, '/clients');
  await page.getByRole('button', { name: /Radu.*Plan ready/ }).click();
  const radus = sheet(page, 'Radu');
  // Another plan takes its place.
  await radus.getByRole('button', { name: /^Plan One only for them/ }).click();
  await radus.getByRole('button', { name: /^Base for HYROX/ }).click();
  await expect(radus.getByText("What you wrote only for Radu goes away. You can't undo this.")).toBeVisible();
  await radus.getByRole('button', { name: 'Keep it' }).click();
  expect(state.invites[0]!.program_id).toBe('radu');
  await radus.getByRole('button', { name: 'Cancel the invite' }).click();
  await expect(radus.getByRole('heading', { name: 'Cancel the invite?' })).toBeVisible();
  await shot(page, 'invite-cancel');
  await radus.getByRole('button', { name: 'Keep it' }).click();
  expect(state.invites).toHaveLength(1);
  await radus.getByRole('button', { name: 'Cancel the invite' }).click();
  await radus.getByRole('button', { name: 'Cancel the invite' }).click();
  await expect(page.getByText("Radu's invite is cancelled")).toBeVisible();
  await expect(page.getByText('Not joined yet')).toHaveCount(0);
  expect(state.templates[1]!.archived_at).not.toBeNull();
});

test('a program from the library stays when the invite is cancelled, so nothing is asked', async ({ page }) => {
  const state = await serve(page, 'coach');
  radu(state, { program_id: 'base' });
  await signIn(page, '/clients');
  await page.getByRole('button', { name: /Radu.*Plan ready/ }).click();
  await page.getByRole('button', { name: /^Plan Base for HYROX/ }).click();
  await page.getByRole('button', { name: /^None yet/ }).click();
  await expect(page.getByRole('button', { name: /^Plan None yet/ })).toBeVisible();
  expect(state.invites[0]!.program_id).toBeNull();
  await page.getByRole('button', { name: 'Cancel the invite' }).click();
  await expect(page.getByText("Radu's invite is cancelled")).toBeVisible();
  expect(state.templates[0]!.archived_at).toBeNull();
});

test('the first screen of a new client is readable in the dark and on a small phone', async ({ page }) => {
  const state = await serve(page, 'client');
  state.templates.push(program('mine', 'Strength twice a week and long runs until the race in the mountains', { personal: true }));
  state.program_starts.push({ id: 's1', ...ws, user_id: 'user-1', program_id: 'mine', first_day: null, name: null, length: null, stopped_on: null, given_at: '2026-12-29T10:00:00Z' });
  await page.emulateMedia({ colorScheme: 'dark' });
  if (test.info().project.name === 'phone') await page.setViewportSize({ width: 360, height: 640 });
  await signIn(page);
  await expect(ready(page)).toBeVisible();
  await page.getByRole('button', { name: 'Start on Monday' }).scrollIntoViewIfNeeded();
  await shot(page, 'plan-ready-dark');
  await noSideScroll(page);
  // The words are dark on the yellow of the card in both themes.
  const back = (el: Element, at?: string) => getComputedStyle(el, at).backgroundColor;
  const yellow = test.info().project.name === 'phone' ? await page.locator('.plan-ready').evaluate(back, '::before') : await page.locator('.plan-ready > section').evaluate(back);
  expect(yellow).toMatch(/^rgb\(2\d\d, 2\d\d, /);
});
