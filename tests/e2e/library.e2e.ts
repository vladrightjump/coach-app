import { expect, test, type Page } from '@playwright/test';
import { serve, signIn, type State } from './server.ts';

const phone = () => test.info().project.name === 'phone';
const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(600); // Lets the motion finish.
  await page.screenshot({ path: `test-results/shots/${test.info().project.name}-${name}.png` });
};
const noSideScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
/** The open one: a sheet on phones, a panel on desktop. */
const detail = (page: Page, name: string) => page.getByRole(phone() ? 'dialog' : 'complementary', { name, exact: true });
const main = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const parts = (page: Page) => page.getByRole('navigation', { name: 'Library' });
const row = (page: Page, name: string) => page.locator('.template-row').filter({ hasText: name });
// A Wednesday, so the next week starts on 4 January.
const NOW = new Date('2026-12-30T10:00:00');

const item = (id: string, name: string, exercise_id = 'e1') => ({ id, exercise_id, name, sets: 3, reps: '5', pct: 80, kg: null, rest: null });
const section = (kind: string, offset = 0, more = {}) => ({ offset, kind, name: { warm_up: 'Warm-up', strength: 'Strength', engine: 'Engine' }[kind], note: '', minutes: 20, effort: null, score: 'done', format: null, items: [], ...more });
const template = (id: string, kind: string, name: string, parts: object[], tags: string[] = []) => ({ id, workspace_id: 'ws-1', kind, name, length: kind === 'week' ? 7 : 1, parts, tags, archived_at: null });
function fill(state: State) {
  state.templates.push(
    template('t1', 'day', 'Monday', [section('warm_up', 0, { note: '3 rounds easy' }), section('strength', 0, { items: [item('a', 'Back Squat')], score: 'time' })], ['Base']),
    template('t2', 'week', 'Race week', [section('warm_up'), section('engine', 3)], ['HYROX']),
    template('t3', 'section', 'Hips', [section('warm_up', 0, { items: [item('b', 'Zercher Carry', 'gone')] })], ['HYROX']),
    template('t4', 'section', 'Ankles', [section('warm_up')]),
    template('t5', 'section', 'Squat wave', [section('strength', 0, { items: [item('c', 'Back Squat')] })], ['HYROX']),
  );
}
test.beforeEach(({ page }) => page.clock.install({ time: NOW }));

test('an old link to an exercise opens it in the library', async ({ page }) => {
  await serve(page, 'coach');
  await signIn(page, '/exercises?open=e1');
  await expect(detail(page, 'Back Squat')).toBeVisible();
  await detail(page, 'Back Squat').getByRole('button', { name: 'Close' }).click();
  await expect(main(page).getByRole('link', { name: 'Library' })).toHaveAttribute('aria-current', 'page');
  await expect(parts(page).getByRole('link', { name: 'Exercises' })).toHaveAttribute('aria-current', 'page');
  await parts(page).getByRole('link', { name: 'Templates' }).click();
  await expect(page).toHaveURL('/templates');
  await expect(main(page).getByRole('link', { name: 'Library' })).toHaveAttribute('aria-current', 'page');
  if (phone()) await page.setViewportSize({ width: 360, height: 740 });
  await expect(main(page).getByRole('link')).toHaveCount(5);
  await noSideScroll(page);
});

test('a client opens the exercises as before, and never sees templates', async ({ page }) => {
  const state = await serve(page, 'client');
  fill(state);
  const asked: string[] = [];
  page.on('request', (r) => { if (r.url().includes('/rest/v1/templates')) asked.push(r.url()); });
  await signIn(page, '/exercises');
  await expect(page.getByRole('heading', { name: 'Exercises', exact: true })).toBeVisible();
  await expect(page.getByText('64 exercises')).toBeVisible();
  await expect(parts(page)).toHaveCount(0);
  await page.goto('/templates');
  await expect(page).toHaveURL('/today');
  expect(asked).toEqual([]);
});

test('a coach narrows the templates down', async ({ page }) => {
  const state = await serve(page, 'coach');
  fill(state);
  await signIn(page, '/templates');
  await expect(page.locator('.template-row')).toHaveCount(5);
  await shot(page, 'templates-page');
  await noSideScroll(page);
  const chip = (name: string) => page.getByRole('button', { name, exact: true });
  await chip('Warm-up').click();
  await expect(page.locator('.template-row')).toHaveCount(2);
  await chip('HYROX').click();
  await expect(page.locator('.template-row')).toHaveCount(1);
  await expect(row(page, 'Hips')).toContainText('Zercher Carry is no longer in your library');
  // Days and weeks aren't one kind of training, so choosing them lets go of it.
  await chip('Weeks').click();
  await expect(chip('Warm-up')).toHaveAttribute('aria-pressed', 'false');
  await expect(row(page, 'Race week')).toBeVisible();
  await page.getByLabel('Find a template').fill('bench');
  await expect(page.getByText('No template fits')).toBeVisible();
  await page.getByRole('button', { name: 'Show all templates' }).click();
  await expect(page.locator('.template-row')).toHaveCount(5);
  await expect(chip('All')).toHaveAttribute('aria-pressed', 'true');
});

test('a coach renames a template and tags it, and what is in it stays', async ({ page }) => {
  const state = await serve(page, 'coach');
  fill(state);
  const before = JSON.stringify(state.templates[0]!.parts);
  await signIn(page, '/templates');
  await row(page, 'Monday').click();
  const open = detail(page, 'Monday');
  await expect(open).toContainText('3 × 5 at 80%');
  await expect(open).toContainText('3 rounds easy');
  await shot(page, 'template');
  await open.getByRole('button', { name: 'Name and tags' }).click();
  const sheet = page.getByRole('dialog', { name: 'Name and tags' });
  await expect(sheet.getByRole('textbox', { name: 'Tags' })).toHaveValue('Base');
  await sheet.getByLabel('Name', { exact: true }).fill('Heavy Monday');
  await sheet.getByRole('button', { name: 'HYROX' }).click();
  await expect(sheet.getByRole('textbox', { name: 'Tags' })).toHaveValue('Base, HYROX');
  await shot(page, 'template-tags');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(detail(page, 'Heavy Monday')).toContainText('Base, HYROX');
  expect(state.templates[0]).toMatchObject({ name: 'Heavy Monday', tags: ['Base', 'HYROX'], length: 1 });
  expect(JSON.stringify(state.templates[0]!.parts)).toBe(before);
  await page.goBack();
  await expect(detail(page, 'Heavy Monday')).toHaveCount(0);
  await expect(row(page, 'Heavy Monday')).toBeVisible();
});

test('a coach deletes a template and gets it back', async ({ page }) => {
  const state = await serve(page, 'coach');
  fill(state);
  await signIn(page, '/templates');
  await row(page, 'Ankles').click();
  await detail(page, 'Ankles').getByRole('button', { name: 'Delete' }).click();
  await expect(row(page, 'Ankles')).toHaveCount(0);
  await expect(page).toHaveURL('/templates');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(row(page, 'Ankles')).toBeVisible();
});

test('a coach adds a week to the plan of one person from the library', async ({ page }) => {
  const state = await serve(page, 'coach');
  fill(state);
  await signIn(page, '/templates');
  await row(page, 'Race week').click();
  await expect(detail(page, 'Race week')).toContainText('Day 4');
  await detail(page, 'Race week').getByRole('button', { name: 'Add to the plan' }).click();
  const sheet = page.getByRole('dialog', { name: 'Add Race week' });
  await expect(sheet.getByRole('button', { name: 'Add to the plan' })).toBeDisabled();
  await sheet.getByRole('checkbox', { name: 'Mihai' }).click();
  await sheet.getByRole('button', { name: 'Add to the plan' }).click();
  await expect(page.getByText('Added for Mihai')).toBeVisible();
  const live = () => state.workout_parts.filter((p) => !p.archived_at).map((p) => [p.user_id, p.day]);
  expect(live()).toEqual([['user-2', '2027-01-04'], ['user-2', '2027-01-07']]);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(live).toEqual([]);
});

test('templates say when there are none, and when they did not load', async ({ page }) => {
  const state = await serve(page, 'coach');
  await signIn(page, '/templates');
  await expect(page.getByRole('heading', { name: 'No templates yet' })).toBeVisible();
  await shot(page, 'templates-none');
  fill(state);
  await page.route('**/rest/v1/templates**', (r) => r.fulfill({ status: 403, json: { code: '42501', message: 'no' }, headers: { 'access-control-allow-origin': '*' } }));
  await page.reload();
  await page.clock.runFor(60_000);
  await expect(page.getByRole('heading', { name: "This didn't load" })).toBeVisible({ timeout: 15_000 });
  await page.unroute('**/rest/v1/templates**');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(row(page, 'Monday')).toBeVisible();
});

test('saving a template asks for tags, and the sheet of the plan has the same filters', async ({ page }) => {
  const state = await serve(page, 'coach');
  fill(state);
  state.workout_parts.push({ ...section('strength', 0, { items: [item('z', 'Back Squat')] }), id: 'p1', workspace_id: 'ws-1', user_id: null, team_id: null, day: '2026-12-30', position: 1, own_day: false, archived_at: null });
  await signIn(page, '/plan');
  const more = async (name: string) => {
    await page.getByRole('button', { name: 'More', exact: true }).click();
    await page.getByRole('menuitem', { name }).or(page.getByRole('dialog').getByRole('button', { name })).click();
  };
  await more('Save this week as a template');
  const save = page.getByRole('dialog', { name: 'Save the week as a template' });
  await save.getByLabel('Name', { exact: true }).fill('Peak');
  await save.getByRole('button', { name: 'HYROX' }).click();
  await save.getByRole('textbox', { name: 'Tags' }).press('End');
  await save.getByRole('textbox', { name: 'Tags' }).pressSequentially(', Peak');
  await save.getByRole('button', { name: 'Save the template' }).click();
  await expect(page.getByText('Peak is saved in your templates')).toBeVisible();
  expect(state.templates.at(-1)).toMatchObject({ name: 'Peak', tags: ['HYROX', 'Peak'] });

  await more('From your library');
  const sheet = page.getByRole('dialog', { name: 'From your library' });
  await sheet.getByRole('button', { name: 'Weeks', exact: true }).click();
  await sheet.getByRole('button', { name: 'HYROX', exact: true }).click();
  await expect(sheet.locator('.template-row')).toHaveCount(2);
  await shot(page, 'templates-sheet');
  await noSideScroll(page);
  await expect(sheet.getByRole('button', { name: /Delete|Name and tags/ })).toHaveCount(0);
  await row(page, 'Peak').click();
  await expect(page.getByRole('dialog', { name: 'Add Peak' })).toBeVisible();
});

test('a coach writes a template and a benchmark straight into the library', async ({ page }) => {
  const state = await serve(page, 'coach');
  await signIn(page, '/templates');
  await page.getByRole('button', { name: 'New template' }).click();
  const sheet = page.getByRole('dialog', { name: 'New template' });
  await sheet.getByRole('button', { name: 'Strength' }).click();
  await expect(sheet.getByRole('button', { name: 'Save as a template' })).toBeDisabled();
  await sheet.getByRole('button', { name: 'Add a note' }).click();
  await sheet.getByRole('textbox', { name: /note/i }).fill('Three easy rounds');
  await sheet.getByRole('button', { name: 'Save as a template' }).click();
  const save = page.getByRole('dialog', { name: 'Save the section as a template' });
  await save.getByLabel('Name', { exact: true }).fill('Easy rounds');
  await save.getByRole('button', { name: 'Save', exact: false }).first().click();
  // It is open in the library, and the sheets are gone.
  await expect(detail(page, 'Easy rounds')).toContainText('Three easy rounds');
  await expect(sheet).toHaveCount(0);
  expect(state.templates[0]).toMatchObject({ kind: 'section', name: 'Easy rounds' });
  await page.goto('/benchmarks');
  await page.getByRole('button', { name: 'New benchmark' }).click();
  const open = page.getByRole('dialog', { name: 'New benchmark' });
  await open.getByRole('button', { name: 'Add a note' }).click();
  await open.getByRole('textbox', { name: /note/i }).fill('Run 5 km');
  // Only something with a result can be compared.
  await open.getByRole('button', { name: 'More for Engine' }).click();
  await page.getByRole('button', { name: /^Score/ }).click();
  await page.getByRole('button', { name: 'Only that it is done' }).click();
  await page.getByRole('dialog', { name: 'Engine' }).getByRole('button', { name: 'Close' }).click();
  await expect(open.getByRole('button', { name: 'Save as a benchmark' })).toBeDisabled();
  await open.getByRole('button', { name: 'More for Engine' }).click();
  await page.getByRole('button', { name: /^Score/ }).click();
  await page.getByRole('button', { name: 'Time', exact: true }).click();
  await page.getByRole('dialog', { name: 'Engine' }).getByRole('button', { name: 'Close' }).click();
  await open.getByRole('button', { name: 'Save as a benchmark' }).click();
  const keep = page.getByRole('dialog', { name: 'Save as a benchmark' });
  await keep.getByLabel('Name', { exact: true }).fill('Five');
  await keep.getByRole('button', { name: 'Save the benchmark' }).click();
  await expect(detail(page, 'Five')).toContainText('Run 5 km');
  await expect(open).toHaveCount(0);
  expect(state.templates.at(-1)).toMatchObject({ kind: 'benchmark', name: 'Five', parts: [{ score: 'time' }] });
});
