import { expect, test, type Page } from '@playwright/test';
import { serve, signIn, type State } from './server.ts';

const phone = () => test.info().project.name === 'phone';
const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(500); // Lets the motion finish.
  await page.screenshot({ path: `test-results/shots/${test.info().project.name}-${name}.png` });
};
const noSideScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
// A Wednesday.
const NOW = new Date('2026-12-30T10:00:00');
const TODAY = '2026-12-30';
const ws = { workspace_id: 'ws-1' };
const LONG = 'Maximiliana-Alexandrina Constantinescu-Brâncoveanu';

const client = (id: string, name: string) => ({ user_id: id, name, role: 'client', level: 1, joined_at: '2026-01-02T00:00:00Z' });
const part = (id: string, day: string, more = {}) => ({ id, ...ws, user_id: null, team_id: null, day, position: 1, kind: 'easy', name: id, note: '', minutes: 20, score: 'done', items: [], archived_at: null, ...more });
const said = (user_id: string, day: string, feel: number, more = {}) => ({ ...ws, user_id, day, feel, energy: 2, pain: '', note: '', sent_at: `${day}T09:00:00Z`, ...more });

/** Mihai trains until Friday, Elena for the last time today, and Dan until 20 January. */
function group(state: State) {
  state.now = NOW;
  state.people.push(client('user-3', 'Elena'), client('user-4', 'Dan'));
  state.workout_parts.push(part('a', '2027-01-01', { user_id: 'user-2' }), part('b', TODAY, { user_id: 'user-3' }), part('c', '2027-01-20', { user_id: 'user-4' }));
  state.feedback.push(said('user-2', '2026-12-28', 4, { pain: 'Knee', note: 'From the third set' }), said('user-2', '2026-12-25', 1), said('user-2', '2026-12-09', 5), said('user-3', '2026-12-28', 2));
  // Answered, so only the plan that runs out needs the coach.
  state.messages.push({ id: 'm1', ...ws, client_id: 'user-2', sender_id: 'user-1', body: 'Rest it', part_id: null, created_at: '2026-12-29T10:00:00Z' });
}
const row = (page: Page, name: string) => (phone() ? page.getByRole('listitem') : page.getByRole('row')).filter({ hasText: name });
const filter = (page: Page, name: string) => page.getByRole('group', { name: 'Show' }).getByRole('button', { name, exact: true });
const openPage = (page: Page, name: string) => (phone() ? row(page, name).getByRole('link').click() : row(page, name).click().then(() => page.getByRole('link', { name: 'Open page' }).click()));

test.beforeEach(({ page }) => page.clock.install({ time: NOW }));

test('a coach sees whose plan runs out and how the last days felt', async ({ page }) => {
  group(await serve(page, 'coach'));
  await signIn(page, '/clients');
  await expect(page.getByRole('heading', { name: 'One person needs you' })).toBeVisible();
  await expect(row(page, 'Mihai')).toContainText('Until Friday');
  await expect(row(page, 'Elena')).toContainText('Runs out today');
  await expect(row(page, 'Dan')).toContainText('Until 20 January');
  if (!phone()) {
    await expect(row(page, 'Mihai').getByRole('img', { name: 'Friday very easy, Monday hard with pain' })).toBeVisible();
    await row(page, 'Mihai').click();
    await expect(page.getByRole('complementary', { name: 'Mihai' })).toContainText('Monday: hard, energy low. Pain: knee');
  }
  await noSideScroll(page);
  await filter(page, 'Runs out').click();
  await expect(row(page, 'Elena')).toBeVisible();
  await expect(row(page, 'Mihai')).toHaveCount(0);
  await expect(page.getByRole('group', { name: 'Show' }).getByRole('button')).toHaveText(['Everyone', 'Needs you', 'Runs out']);
  if (!phone()) {
    // From here the coach writes on the first empty day.
    await page.getByRole('link', { name: 'Write what comes next' }).click();
    await expect(page).toHaveURL(/plan\?.*day=2026-12-31/);
    await expect(page.getByRole('button', { name: 'Elena', exact: true })).toHaveAttribute('aria-pressed', 'true');
  }
});

test('a coach ticks people and gives them a label', async ({ page }) => {
  const state = await serve(page, 'coach');
  group(state);
  state.labels.push({ id: 'race', ...ws, name: 'Race' });
  state.label_people.push({ ...ws, label_id: 'race', user_id: 'user-3' });
  await signIn(page, '/clients');
  if (phone()) await page.getByRole('button', { name: 'More', exact: true }).click();
  await page.getByRole(phone() ? 'menuitem' : 'button', { name: 'Select' }).click();
  const bar = page.getByRole('region', { name: 'Ticked people' });
  await expect(bar.getByRole('button', { name: 'Add a label' })).toBeDisabled();
  await page.getByRole('checkbox', { name: /Elena/ }).click();
  await page.getByRole('checkbox', { name: /Dan/ }).focus();
  await page.keyboard.press('Space');
  await expect(page.getByRole('checkbox', { name: /Dan/ })).toBeChecked();
  await expect(phone() ? page.getByRole('heading', { name: '2 people' }) : bar.getByText('2 people')).toBeVisible();
  await shot(page, 'clients-tick');
  await noSideScroll(page);
  await bar.getByRole('button', { name: 'Add a label' }).click();
  const sheet = page.getByRole('dialog', { name: 'Labels for 2 people' });
  const race = sheet.getByRole('checkbox', { name: /Race/ });
  await expect(race).toHaveAttribute('aria-checked', 'mixed');
  await expect(race).toContainText('1 of these 2 have it');
  await race.click();
  await expect(race).toBeChecked();
  await expect.poll(() => state.label_people.map((l) => l.user_id)).toEqual(['user-3', 'user-4']);
  await sheet.getByLabel('New label').fill('At home');
  await page.keyboard.press('Enter');
  await expect(sheet.getByRole('checkbox', { name: 'At home' })).toBeChecked();
  await shot(page, 'clients-labels');
  await sheet.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: phone() ? 'Done' : 'Stop ticking' }).click();
  await filter(page, 'At home').click();
  await expect(row(page, 'Dan')).toBeVisible();
  await expect(row(page, 'Mihai')).toHaveCount(0);
});

test('a coach renames a label, deletes it and takes that back', async ({ page }) => {
  const state = await serve(page, 'coach');
  group(state);
  state.labels.push({ id: 'race', ...ws, name: 'Race' });
  state.label_people.push({ ...ws, label_id: 'race', user_id: 'user-2' });
  await signIn(page, '/clients/user-2');
  await expect(page.getByRole('list', { name: 'Labels' })).toHaveText('Race');
  await page.getByRole('button', { name: 'Change labels' }).click();
  const sheet = page.getByRole('dialog');
  // It shows at once, and can be put back at once.
  await sheet.getByRole('checkbox', { name: 'Race' }).click();
  await expect(sheet.getByRole('checkbox', { name: 'Race' })).not.toBeChecked();
  await sheet.getByRole('checkbox', { name: 'Race' }).click();
  await expect(sheet.getByRole('checkbox', { name: 'Race' })).toBeChecked();
  await expect.poll(() => state.label_people).toHaveLength(1);
  await sheet.getByRole('button', { name: 'Change Race' }).click();
  await sheet.getByLabel('Name').fill('HYROX race');
  await shot(page, 'client-label');
  await sheet.getByRole('button', { name: 'Save the name' }).click();
  await sheet.getByRole('button', { name: 'Change HYROX race' }).click();
  await expect(sheet.getByText('1 person has it.')).toBeVisible();
  await sheet.getByRole('button', { name: 'Delete the label' }).click();
  await expect(sheet).toHaveCount(0);
  expect(state.label_people).toEqual([]);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('list', { name: 'Labels' })).toHaveText('HYROX race');
  await page.getByRole('button', { name: 'Change labels' }).click();
  await expect(sheet.getByRole('checkbox', { name: 'HYROX race' })).toBeChecked();
  await sheet.getByRole('checkbox', { name: 'HYROX race' }).click();
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('list', { name: 'Labels' })).toHaveCount(0);
  await expect.poll(() => state.label_people).toEqual([]);
});

test('a label that is not saved is taken off the screen again', async ({ page }) => {
  const state = await serve(page, 'coach');
  group(state);
  state.labels.push({ id: 'race', ...ws, name: 'Race' });
  await signIn(page, '/clients/user-2');
  await page.getByRole('button', { name: 'Add a label' }).click();
  state.offline = true;
  await page.getByRole('checkbox', { name: 'Race' }).click();
  await expect(page.getByText('Check your connection')).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'Race' })).not.toBeChecked();
});

test('a coach sets the day the next plan is due', async ({ page }) => {
  const state = await serve(page, 'coach');
  group(state);
  await signIn(page, '/clients/user-4');
  await page.getByRole('button', { name: 'Set a due day' }).click();
  const sheet = page.getByRole('dialog');
  // The sheet starts on the last planned day. A day in the past can't be due.
  for (let i = 0; i < 3; i++) await sheet.getByRole('button', { name: 'Week before' }).click();
  await sheet.getByRole('button', { name: 'Monday 28 December' }).click();
  await expect(sheet.getByRole('button', { name: 'Save the due day' })).toBeDisabled();
  await sheet.getByRole('button', { name: 'Thursday 31 December' }).click();
  await shot(page, 'client-due');
  await sheet.getByRole('button', { name: 'Save the due day' }).click();
  await expect(page.getByText('Due tomorrow')).toBeVisible();
  await expect(page.getByText('Plan: until 20 January')).toBeVisible();
  expect(state.coach_notes).toEqual([expect.objectContaining({ user_id: 'user-4', due_on: '2026-12-31', planned_to: '2027-01-20' })]);
  await page.getByRole('link', { name: 'Back to clients' }).click();
  await filter(page, 'Runs out').click();
  await expect(row(page, 'Dan')).toContainText('Due tomorrow');
  if (!phone()) {
    await row(page, 'Dan').click();
    const panel = page.getByRole('complementary', { name: 'Dan' });
    await expect(panel.getByText('Next plan due tomorrow')).toBeVisible();
    await panel.getByRole('button', { name: 'Change the due day' }).click();
  } else {
    await openPage(page, 'Dan');
    await page.getByRole('button', { name: 'Change the due day' }).click();
  }
  await page.getByRole('button', { name: 'Take the due day away' }).click();
  await expect(page.getByText('Dan has no due day now')).toBeVisible();
  // On a laptop the list is still on the plans that run out, and this one doesn't any more.
  if (!phone()) await expect(row(page, 'Dan')).toHaveCount(0);
  else await expect(page.getByText('Until 20 January')).toBeVisible();
  expect(state.coach_notes[0]).toMatchObject({ due_on: null, planned_to: null });
});

test('a client page shows four weeks of feeling, and a team shows its average', async ({ page }) => {
  const state = await serve(page, 'coach');
  group(state);
  state.teams.push({ id: 'team-1', ...ws, name: 'Morning', archived_at: null });
  for (const user_id of ['user-2', 'user-3', 'user-4']) state.team_members.push({ ...ws, team_id: 'team-1', user_id });
  await signIn(page, '/clients');
  // Nobody trains alone, so the teams come first.
  await filter(page, 'Morning').click();
  await expect(page.getByRole('button', { name: 'Monday 28 December: About right on average, energy low, 2 of 3 answered. Pain: knee' })).toBeVisible();
  await openPage(page, 'Mihai');
  const days = page.getByRole('group', { name: 'How each day felt' });
  await expect(days.getByRole('button')).toHaveCount(3);
  await expect(page.getByText('A dot is a day with pain, 1 in 4 weeks')).toBeVisible();
  await days.getByRole('button', { name: /^Monday 28 December/ }).click();
  await expect(page.getByText('“From the third set”').last()).toBeVisible();
  await days.scrollIntoViewIfNeeded();
  await shot(page, 'client-feeling');
  await noSideScroll(page);
});

test('thirty clients can be searched, and an empty filter says so', async ({ page }) => {
  const state = await serve(page, 'coach');
  state.now = NOW;
  state.workout_parts.push(part('all', '2027-02-10'));
  state.people.push(...Array.from({ length: 28 }, (_, i) => client(`c${i}`, `Client ${String(i + 1).padStart(2, '0')}`)), client('long', LONG));
  state.labels.push({ id: 'race', ...ws, name: 'Race' }, { id: 'long', ...ws, name: 'Strength twice a week and long runs too' });
  state.invites.push({ id: 'i1', name: 'Ioana', expires_at: '2026-12-29T10:00:00Z' });
  await signIn(page, '/clients');
  await expect(row(page, 'Client 28')).toBeAttached();
  await noSideScroll(page);
  await shot(page, 'clients-many');
  await page.getByRole('searchbox', { name: 'Find a client' }).fill('brancov');
  await expect(row(page, LONG)).toBeVisible();
  await expect(row(page, 'Client 28')).toHaveCount(0);
  await shot(page, 'clients-long');
  await page.getByRole('searchbox').fill('nobody');
  await expect(page.getByText('Nobody here has that name.')).toBeVisible();
  await filter(page, 'Race').click();
  await expect(page.getByText('No clients in Race yet.')).toBeVisible();
  await filter(page, 'Runs out').click();
  await expect(page.getByText('Every plan goes past tomorrow.')).toBeVisible();
  // Their link has ended, so there is only one thing left to do.
  await page.getByRole('button', { name: /Ioana Their link has ended/ }).click();
  await expect(page.getByText('Their link has ended, so make a new one')).toBeVisible();
  await page.getByRole('button', { name: 'Make a new link' }).click();
  await expect(page.getByTestId('invite-link')).toBeVisible();
});

test('people in a team are listed under it, and not with the 1:1 clients', async ({ page }) => {
  const state = await serve(page, 'coach');
  group(state);
  state.teams.push({ id: 'team-1', ...ws, name: 'Morning', archived_at: null }, { id: 'team-2', ...ws, name: 'Evening', archived_at: null });
  for (const user_id of ['user-2', 'user-3']) state.team_members.push({ ...ws, team_id: 'team-1', user_id });
  await signIn(page, '/clients');
  const which = page.getByRole('group', { name: 'Which clients' });
  // Elena needs the coach. The heading and the number say so while Dan is the only one here.
  await expect(row(page, 'Dan')).toBeVisible();
  await expect(row(page, 'Elena')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'One person needs you' })).toBeVisible();
  await which.getByRole('button', { name: /^Teams.*1 needs you$/ }).click();
  await expect(row(page, 'Mihai')).toBeVisible();
  await expect(row(page, 'Dan')).toHaveCount(0);
  await expect(page.getByText('Nobody yet')).toHaveCount(1);
  await noSideScroll(page);
  await shot(page, 'clients-teams');
  await page.getByRole('button', { name: 'Add people to Evening' }).click();
  await page.getByRole('dialog').getByRole('switch', { name: 'Dan' }).check();
  await page.getByRole('dialog').getByRole('button', { name: 'Save the team' }).click();
  await expect(row(page, 'Dan')).toBeVisible();
  await which.getByRole('button', { name: '1:1' }).click();
  await expect(page.getByText('Everyone is in a team.')).toBeVisible();
  await which.getByRole('button', { name: 'All' }).click();
  for (const name of ['Mihai', 'Elena', 'Dan']) await expect(row(page, name).first()).toBeVisible();
  // It stays that way after looking at someone.
  await openPage(page, 'Mihai');
  await page.getByRole('link', { name: 'Back to clients' }).click();
  await expect(which.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
});

test('the plan lists 1:1 clients and teams apart, with the people of a team under it', async ({ page }) => {
  const state = await serve(page, 'coach');
  group(state);
  state.teams.push({ id: 'team-1', ...ws, name: 'Morning', archived_at: null });
  for (const user_id of ['user-2', 'user-3']) state.team_members.push({ ...ws, team_id: 'team-1', user_id });
  await signIn(page, '/plan');
  const which = page.getByRole('group', { name: 'Which plans' });
  const who = page.getByRole('group', { name: 'Show the plan for' }).getByRole('button');
  await expect(who).toHaveText(['All clients', 'Morning']);
  await who.filter({ hasText: 'Morning' }).click();
  await expect(who).toHaveText(['All clients', 'Morning', 'Mihai', 'Elena']);
  await who.filter({ hasText: 'Elena' }).click();
  await expect(page).toHaveURL(/who=user-3/);
  await expect(who).toHaveText(['All clients', 'Morning', 'Mihai', 'Elena']);
  // The plan on the screen is always of someone in the row.
  await which.getByRole('button', { name: '1:1' }).click();
  await expect(page).toHaveURL(/who=user-4/);
  await expect(who).toHaveText(['Me', 'Dan']);
  await which.getByRole('button', { name: 'All' }).click();
  await expect(page).toHaveURL(/who=user-4/);
  await expect(who).toHaveText(['All clients', 'Morning', 'Me', 'Mihai', 'Elena', 'Dan']);
  await noSideScroll(page);
});
