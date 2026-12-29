import { expect, test, type Page } from '@playwright/test';
import { serve, signIn, type State } from './server.ts';

const phone = () => test.info().project.name === 'phone';

const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(500); // Lets the motion finish.
  await page.screenshot({ path: `test-results/shots/${test.info().project.name}-${name}.png` });
};
const noSideScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
// A Wednesday.
const NOW = new Date('2026-12-30T12:00:00');
const ws = { workspace_id: 'ws-1' };
const person = (user_id: string, name: string) => ({ user_id, name, role: 'client', level: 1, joined_at: '2026-01-02T00:00:00Z' });
const at = (day: number, time: string) => new Date(`2026-12-${day}T${time}:00`).toISOString();
const wrote = (id: string, sender_id: string, sender_name: string, body: string, created_at: string, team_id = 'morning') => ({ id, ...ws, team_id, sender_id, sender_name, body, created_at });
const wroteTo = (client_id: string, sender_id: string, body: string, created_at: string) => ({ id: `m-${body}`, ...ws, client_id, sender_id, body, part_id: null, created_at });

/** A team with a chat that has something from yesterday and something from today. */
function morning(state: State, me: string, others: string[], chat = true) {
  state.now = NOW;
  state.teams.push({ id: 'morning', ...ws, name: 'Morning', archived_at: null, chat });
  for (const user_id of [me, ...others]) state.team_members.push({ ...ws, team_id: 'morning', user_id });
}
const chat = (page: Page) => page.getByRole('list', { name: 'Messages with Morning' });
const say = async (page: Page, words: string) => {
  await page.getByRole('textbox', { name: 'Write to Morning' }).fill(words);
  await page.getByRole('button', { name: 'Send' }).click();
};
const team = (page: Page) => page.getByRole('button', { name: 'Change Morning' });

test.beforeEach(({ page }) => page.clock.install({ time: NOW }));

test('a client gets a list of two with a team chat, reads it and writes in it', async ({ page }) => {
  const state = await serve(page, 'client');
  morning(state, 'user-1', ['user-3', 'user-4']);
  state.team_messages.push(wrote('t1', 'coach', 'Ana', 'Tomorrow we test the squat. Sleep well.', at(29, '19:00')), wrote('t2', 'user-3', 'Elena', 'Can I come at 8?', at(30, '08:00')));
  state.messages.push(wroteTo('user-1', 'coach', 'Great depth on the last one', at(29, '18:40')));
  await signIn(page);
  await page.getByRole('link', { name: 'Messages, something new' }).click();
  await expect(page.getByRole('heading', { name: 'Messages' })).toBeVisible();
  const talks = page.getByRole('main').getByRole('listitem');
  await expect(talks).toHaveCount(2);
  await expect(talks.nth(0)).toContainText('AnaGreat depth on the last one');
  await expect(talks.nth(1)).toContainText('Morning, Ana and 3 people');
  await expect(talks.nth(1)).toContainText('Elena: Can I come at 8?');
  await expect(talks.nth(1).getByRole('img', { name: 'New' })).toBeVisible();
  await noSideScroll(page);
  await shot(page, 'client-talks');

  await talks.nth(1).getByRole('link').click();
  await expect(page).toHaveURL('/messages?team=morning');
  await expect(page.getByText('Ana and 3 people can read this')).toBeVisible();
  await expect(chat(page).getByText('Yesterday')).toBeVisible();
  await expect(chat(page).getByText('Today')).toBeVisible();
  await expect(chat(page).getByRole('listitem').nth(1)).toContainText('ElenaCan I come at 8?');
  await say(page, 'See you there');
  await expect(chat(page).locator('.own')).toHaveText('See you there');
  await expect.poll(() => state.team_messages.find((m) => m.body === 'See you there')).toMatchObject({ team_id: 'morning', sender_id: 'user-1' });
  await expect.poll(() => state.team_reads).toMatchObject([{ team_id: 'morning', user_id: 'user-1' }]);
  // Only their own can be deleted.
  await expect(chat(page).getByRole('button', { name: /^Delete/ })).toHaveCount(1);
  await noSideScroll(page);
  await shot(page, 'client-team-chat');

  await page.getByRole('link', { name: 'Back to messages' }).click();
  await expect(talks.nth(1).getByRole('img', { name: 'New' })).toHaveCount(0);
  await expect(talks.nth(1)).toContainText('You: See you there');
  await talks.nth(0).getByRole('link').click();
  await expect(page.locator('.bubble')).toHaveText('Great depth on the last one');
  await expect(page.getByRole('textbox', { name: 'Write to Ana' })).toBeVisible();
});

test('without a team chat the talk with the coach opens at once', async ({ page }) => {
  const state = await serve(page, 'client');
  morning(state, 'user-1', ['user-3'], false);
  await signIn(page, '/messages');
  await expect(page.getByRole('textbox', { name: 'Write to Ana' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Back to today' })).toBeVisible();
  await page.goto('/you');
  await expect(page.getByRole('switch', { name: /team chat/ })).toHaveCount(0);
  await page.goto('/messages?team=gone');
  await expect(page.getByText("You can't open this chat")).toBeVisible();
});

test('a message to a team waits without a signal, and arrives once', async ({ page }) => {
  const state = await serve(page, 'client');
  morning(state, 'user-1', ['user-3']);
  await signIn(page, '/messages?team=morning');
  await expect(chat(page)).toContainText('Nothing written yet');
  state.offline = true;
  await say(page, 'I will be late');
  await expect(chat(page).locator('.own')).toContainText('Not sent yet');
  await shot(page, 'team-chat-waiting');
  state.offline = false;
  await page.clock.runFor(32_000);
  await expect(chat(page).locator('.own')).not.toContainText('Not sent yet');
  expect(state.team_messages.map((m) => m.body)).toEqual(['I will be late']);
});

test('a chat that is off can be read but not written in', async ({ page }) => {
  const state = await serve(page, 'client');
  morning(state, 'user-1', ['user-3'], false);
  state.team_messages.push(wrote('t1', 'coach', 'Ana', 'Sleep well.', at(29, '19:00')));
  await signIn(page, '/messages?team=morning');
  await expect(chat(page)).toContainText('Sleep well.');
  await expect(page.getByText('This chat is off')).toBeVisible();
  await expect(page.getByRole('textbox')).toHaveCount(0);
  await shot(page, 'team-chat-off');
});

test('a coach turns the chat on, and it is in the inbox', async ({ page }) => {
  const state = await serve(page, 'coach');
  morning(state, 'user-2', [], false);
  await signIn(page, '/clients');
  await team(page).click();
  const sheet = page.getByRole('dialog', { name: 'Morning' });
  const on = sheet.getByRole('switch', { name: /Team chat/ });
  await expect(on).not.toBeChecked();
  await expect(sheet).toContainText('Everyone in the team and all coaches can read it');
  await on.check();
  await shot(page, 'team-sheet-chat');
  await sheet.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await expect.poll(() => state.teams[0]!.chat).toBe(true);
  await page.getByRole('link', { name: 'Inbox' }).click();
  await page.getByRole('link', { name: /^Morning/ }).click();
  await say(page, 'Welcome');
  await expect.poll(() => state.team_messages.map((m) => m.body)).toEqual(['Welcome']);
});

test('a new team can start with a chat', async ({ page }) => {
  const state = await serve(page, 'coach');
  await signIn(page, '/clients');
  await page.getByRole('button', { name: 'New team' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Evening');
  await page.getByRole('switch', { name: /Team chat/ }).check();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => state.teams).toMatchObject([{ name: 'Evening', chat: true }]);
});

test('a coach sees what is new in a chat, who left, and deletes any message', async ({ page }) => {
  const state = await serve(page, 'coach');
  state.people.push(person('user-3', 'Elena'));
  morning(state, 'user-2', []);
  state.team_messages.push(wrote('t1', 'user-3', 'Elena', 'Bye everyone', at(29, '19:00')), wrote('t2', 'user-2', 'Mihai', 'Good luck Elena, and come back to visit us when you are in town', at(30, '09:00')));
  state.messages.push(wroteTo('user-3', 'user-3', 'Thanks for all', at(30, '08:00')));
  await signIn(page);
  await expect(page.getByLabel('2 new')).toBeVisible();
  await page.goto('/inbox?team=morning');
  await expect(chat(page).getByRole('listitem').first()).toContainText('Elena, not in the team now');
  await expect(chat(page).getByRole('listitem').nth(1)).toContainText('Mihai');
  await expect(page.getByLabel('1 new')).toHaveCount(1);
  await noSideScroll(page);
  await shot(page, 'inbox-team');
  await chat(page).getByRole('button', { name: 'Delete “Bye everyone”' }).click();
  const ask = page.getByRole('dialog', { name: 'Delete this message?' });
  await expect(ask).toContainText('Bye everyone');
  await shot(page, 'delete-message');
  await ask.getByRole('button', { name: 'Keep it' }).click();
  await expect(chat(page)).toContainText('Bye everyone');
  await chat(page).getByRole('button', { name: 'Delete “Bye everyone”' }).click();
  await ask.getByRole('button', { name: 'Delete the message' }).click();
  await expect(chat(page)).not.toContainText('Bye everyone');
  await expect.poll(() => state.team_messages.map((m) => m.id)).toEqual(['t2']);
  await page.goto('/inbox');
  await expect(page.getByRole('link', { name: /^Morning Team/ })).toBeVisible();
  await noSideScroll(page);
  await shot(page, 'inbox-list');
});

test('a coach writes to several people, each in their own talk', async ({ page }) => {
  const state = await serve(page, 'coach');
  state.people.push(person('user-3', 'Elena'), person('user-4', 'Dan'));
  state.messages.push({ id: 'q1', workspace_id: 'ws-1', client_id: 'user-2', sender_id: 'user-2', body: 'My knee hurts. Squats today?', part_id: null, created_at: '2026-12-30T07:00:00Z' });
  await signIn(page, '/clients');
  if (phone()) await page.getByRole('button', { name: 'More', exact: true }).click();
  await page.getByRole(phone() ? 'menuitem' : 'button', { name: 'Select' }).click();
  const bar = page.getByRole('region', { name: 'Ticked people' });
  await expect(bar.getByRole('button', { name: 'Write to' })).toBeDisabled();
  for (const name of ['Mihai', 'Dan']) await page.getByRole('checkbox', { name: new RegExp(name) }).click();
  await bar.getByRole('button', { name: 'Write to' }).click();
  const sheet = page.getByRole('dialog', { name: 'Write to 2 people' });
  await expect(sheet).toContainText(/(Mihai, Dan|Dan, Mihai)/);
  await expect(sheet).toContainText('Nobody sees who else got it');
  await sheet.getByRole('textbox', { name: 'Message' }).fill('The gym is closed on Friday');
  await noSideScroll(page);
  await shot(page, 'write-to-many');
  await sheet.getByRole('button', { name: 'Send to 2 people' }).click();
  await expect(page.getByText('Sent to 2 people')).toBeVisible();
  await expect(bar).toHaveCount(0);
  await expect.poll(() => state.messages.filter((m) => m.to_many).map((m) => [m.client_id, m.body]).sort()).toEqual([['user-2', 'The gym is closed on Friday'], ['user-4', 'The gym is closed on Friday']]);
  // The question of Mihai still waits for its own answer.
  await page.goto('/inbox');
  await expect(page.getByRole('heading', { name: 'One to answer' })).toBeVisible();
});

test('notices for team chats have their own switch, off at first', async ({ page }) => {
  const state = await serve(page, 'client');
  morning(state, 'user-1', []);
  await signIn(page, '/you');
  const own = page.getByRole('switch', { name: 'Tell me when someone writes in a team chat' });
  await expect(own).not.toBeChecked();
  await shot(page, 'you-team-notes');
});

test('the inbox says when only a chat has something new, and keeps its title when it fails to load', async ({ page }) => {
  const state = await serve(page, 'coach');
  morning(state, 'user-2', []);
  state.team_messages.push(wrote('t1', 'user-2', 'Mihai', 'Who comes at 7?', at(30, '09:00')));
  // Beside the list a laptop opens a talk, and Mihai has the first place.
  state.messages.push(wroteTo('user-2', 'user-1', 'See you', at(30, '10:00')));
  await signIn(page, '/inbox');
  await expect(page.getByRole('heading', { name: 'New messages' })).toBeVisible();
  await page.getByRole('link', { name: /^Morning Team/ }).click();
  await expect(chat(page)).toContainText('Who comes at 7?');
  await expect(page.getByLabel('1 new')).toHaveCount(0);
  await page.goto('/inbox');
  await expect(page.getByRole('heading', { name: 'Everyone has an answer' })).toBeVisible();
  await page.route(/rest\/v1\/teams\b/, (route) => route.fulfill({ status: 403, json: { code: '42501', message: 'no' }, headers: { 'access-control-allow-origin': '*' } }));
  await page.goto('/inbox');
  await page.clock.runFor(60_000);
  await expect(page.getByRole('heading', { name: "This didn't load" })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('heading', { name: 'Inbox' })).toBeVisible();
});
