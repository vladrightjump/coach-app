import { expect, test, type Page } from '@playwright/test';
import { serve, signIn, type State } from './server.ts';

const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(600); // Lets the motion finish.
  await page.screenshot({ path: `test-results/shots/${test.info().project.name}-${name}.png` });
};
const noSideScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
const ws = { workspace_id: 'ws-1' };
const answers = (user_id: string, more = {}) => ({ ...ws, user_id, goal: 'HYROX Bucharest', goal_day: '2027-03-06', days: [1, 3, 5, 6], slots: ['1am', '3am', '5am', '6'], hurts: 'Left knee, when running down', equipment: [{ place: 'At home', things: 'Dumbbells to 24 kg, bench' }, { place: 'At the park', things: 'Bars' }], ...more });
const first = (page: Page) => page.getByLabel('Your notes');
const added = (page: Page) => page.getByRole('group', { name: 'Note without a title' });
const notes = (state: State) => state.titled_notes.map((n) => [n.title, n.note]);

test.beforeEach(({ page }) => page.clock.install({ time: new Date('2026-12-30T10:00:00') }));

test('a coach reads what a client told, and keeps notes with titles', async ({ page }) => {
  const state = await serve(page, 'coach');
  state.intake.push(answers('user-2'));
  state.coach_notes.push({ ...ws, user_id: 'user-2', note: 'Likes short sessions' });
  state.titled_notes.push({ id: 'n1', ...ws, user_id: 'user-2', title: 'Race', note: 'With Elena', created_at: '2026-12-01T10:00:00Z' });
  await signIn(page, '/clients/user-2');
  const fact = (name: string) => page.locator('.profile > div').filter({ has: page.getByText(name, { exact: true }) }).locator('dd');
  await expect(fact('Goal')).toHaveText('HYROX Bucharest, in 9 weeks');
  await expect(fact('Trains on')).toHaveText('Mon, Wed, Fri in the morning, Sat');
  await expect(fact('What hurts')).toHaveText('Left knee, when running down');
  await expect(fact('At home')).toHaveText('Dumbbells to 24 kg, bench');
  await expect(fact('At the park')).toHaveText('Bars');
  // The note from before is still there, and first.
  await expect(page.locator('.note-box textarea').first()).toHaveValue('Likes short sessions');
  await expect(first(page)).toHaveValue('Likes short sessions');

  await page.getByRole('button', { name: 'Add a note' }).click();
  await expect(added(page).getByLabel('Title', { exact: true })).toBeFocused();
  await page.keyboard.type('Knee');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.type('Ask again in January');
  expect(state.titled_notes).toHaveLength(1);
  await page.keyboard.press('Tab');
  await expect(page.getByText('Your note is saved')).toBeVisible();
  expect(notes(state)).toEqual([['Race', 'With Elena'], ['Knee', 'Ask again in January']]);
  await page.locator('.profile').scrollIntoViewIfNeeded();
  await shot(page, 'client-profile');
  await noSideScroll(page);

  // What was typed and not saved comes back too, and the deleted note isn't saved on the way out.
  await page.getByLabel('Text of the note Race').fill('With Elena and Dan');
  await page.getByRole('button', { name: 'Delete the note Race' }).click();
  await expect(page.getByText('The note is deleted')).toBeVisible();
  await expect(page.getByLabel('Text of the note Race')).toHaveCount(0);
  expect(notes(state)).toEqual([['Knee', 'Ask again in January']]);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByLabel('Text of the note Race')).toHaveValue('With Elena and Dan');
  expect(state.titled_notes).toHaveLength(2);
});

test('a note that was not saved says so and keeps the words', async ({ page }) => {
  const state = await serve(page, 'coach');
  await signIn(page, '/clients/user-2');
  await expect(first(page)).toBeVisible();
  state.offline = true;
  await first(page).fill('Old knee injury');
  await first(page).blur();
  await expect(page.getByRole('alert')).toContainText("Your note isn't saved");
  await expect(first(page)).toHaveValue('Old knee injury');
  await page.getByRole('alert').scrollIntoViewIfNeeded();
  await shot(page, 'note-not-saved');
  state.offline = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('Your note is saved')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  // Going back without leaving the box first saves too.
  await first(page).fill('Old knee injury, left');
  await page.getByRole('link', { name: 'Back to clients' }).click();
  await expect.poll(() => state.coach_notes.map((n) => n.note)).toEqual(['Old knee injury, left']);
});

test('a client who has not answered can be asked', async ({ page }) => {
  const state = await serve(page, 'coach');
  // Someone who skipped the questions has empty answers.
  state.intake.push(answers('user-2', { goal: '', goal_day: null, days: [], slots: [], hurts: '', equipment: [] }));
  await signIn(page, '/clients/user-2');
  await expect(page.getByText("Mihai didn't answer yet")).toBeVisible();
  await page.locator('.no-answers').getByRole('link', { name: 'Write to Mihai' }).click();
  await expect(page).toHaveURL('/inbox?who=user-2');
  await expect(page.getByRole('textbox', { name: 'Write to Mihai' })).toBeVisible();
});

test('a client changes their answers', async ({ page }) => {
  const state = await serve(page, 'client');
  // Answered before there was a date, a time of day or equipment.
  state.intake.push(answers('user-1', { goal: 'First race', goal_day: null, days: [1, 3], slots: ['1', '3'], hurts: 'Knee', equipment: [], body_kg: 82 }));
  await signIn(page, '/you');
  await page.getByRole('button', { name: /^Your answers/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Your answers' });
  await expect(sheet).toContainText("Ana sees these. Other clients don't.");
  await expect(sheet.getByRole('button', { name: 'Goal First race' })).toBeVisible();
  const half = (name: string) => sheet.getByRole('button', { name, exact: true });
  await expect(half('Monday morning')).toHaveAttribute('aria-pressed', 'true');
  await half('Monday afternoon').click();
  await half('Wednesday morning').click();
  await half('Saturday morning').click();
  await expect.poll(() => state.intake[0]?.slots).toEqual(['1am', '3pm', '6am']);
  expect(state.intake[0]?.days).toEqual([1, 3, 6]);

  await sheet.getByRole('button', { name: /^Goal/ }).click();
  await sheet.getByRole('textbox').fill('HYROX Bucharest');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await sheet.getByRole('button', { name: /^On/ }).click();
  await sheet.getByLabel(/When is it/).fill('2027-03-06');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet.getByRole('button', { name: 'On 6 March 2027' })).toBeVisible();
  await sheet.getByRole('button', { name: /^At home/ }).click();
  await sheet.getByRole('textbox').fill('Dumbbells');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await sheet.getByRole('button', { name: 'Another place' }).click();
  await sheet.getByLabel('Where?').fill('at home');
  await expect(sheet.getByRole('alert')).toContainText('You have this place already');
  await sheet.getByLabel('Where?').fill('At the park');
  await sheet.getByLabel(/What can you train with/).fill('Bars');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet.getByRole('button', { name: 'At the park Bars' })).toBeVisible();
  expect(state.intake).toEqual([expect.objectContaining({ goal: 'HYROX Bucharest', goal_day: '2027-03-06', hurts: 'Knee', body_kg: 82, equipment: [{ place: 'At home', things: 'Dumbbells' }, { place: 'At the park', things: 'Bars' }] })]);
  await shot(page, 'answers');
  await page.setViewportSize({ width: 360, height: 700 });
  await noSideScroll(page);
  expect(await sheet.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  // Emptied, it is gone.
  await sheet.getByRole('button', { name: /^At the park/ }).click();
  await sheet.getByRole('textbox').fill('');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet.getByRole('button', { name: /^At the park/ })).toHaveCount(0);
});

test('an answer that was not saved says so', async ({ page }) => {
  const state = await serve(page, 'client');
  state.intake.push(answers('user-1'));
  await signIn(page, '/you');
  await page.getByRole('button', { name: /^Your answers/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Your answers' });
  await expect(sheet.getByRole('button', { name: /^Goal HYROX/ })).toBeVisible();
  state.offline = true;
  await sheet.getByRole('button', { name: 'Sunday morning' }).click();
  await expect(sheet.getByRole('alert')).toContainText("Your answer isn't saved");
  await expect(sheet.getByRole('button', { name: 'Sunday morning' })).toHaveAttribute('aria-pressed', 'false');
  await sheet.getByRole('button', { name: /^What hurts/ }).click();
  await sheet.getByRole('textbox').fill('Nothing');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet.getByRole('alert')).toContainText("Your answer isn't saved");
  await expect(sheet.getByRole('textbox')).toHaveValue('Nothing');
  await shot(page, 'answer-page');
  state.offline = false;
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet.getByRole('button', { name: 'What hurts Nothing' })).toBeVisible();
  expect(state.intake[0]).toMatchObject({ hurts: 'Nothing', slots: ['1am', '3am', '5am', '6'] });
});
