import { expect, test, type Page } from '@playwright/test';
import { serve, signIn, type State } from './server.ts';

const phone = () => test.info().project.name === 'phone';
const DAY = '2026-12-30';
const KINDS = ['warm_up', 'strength', 'engine', 'easy', 'strength', 'cooldown'];
const NAMES = ['Warm-up', 'Squats', 'Intervals', 'Core', 'Presses', 'Stretching'];

/** Six sections with exercises, so the open day is much longer than the folded one. */
function longDay(state: State, last = NAMES[5]!) {
  const items = (n: number) => [0, 1, 2].map((i) => ({ id: `i${n}-${i}`, exercise_id: 'e1', name: 'Back Squat', sets: 3, reps: '5', pct: 80, kg: null, rest: 60 }));
  KINDS.forEach((kind, n) => state.workout_parts.push({ id: `p${n}`, workspace_id: 'ws-1', user_id: null, team_id: null, day: DAY, position: n + 1, kind, name: n === 5 ? last : NAMES[n], note: '', minutes: 10, score: 'done', items: items(n), archived_at: null }));
}
test.beforeEach(({ page }) => page.clock.install({ time: new Date(`${DAY}T10:00:00`) }));

/** A mouse on a laptop, a finger on a phone. */
async function pointer(page: Page) {
  if (!phone()) return { down: async (x: number, y: number) => { await page.mouse.move(x, y); await page.mouse.down(); }, move: (x: number, y: number) => page.mouse.move(x, y), up: () => page.mouse.up() };
  const cdp = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: { x: number; y: number }[]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  return { down: (x: number, y: number) => send('touchStart', [{ x, y }]), move: (x: number, y: number) => send('touchMove', [{ x, y }]), up: () => send('touchEnd', []) };
}
const names = (page: Page) => page.locator('.sections > section h2');
const lettered = (all: string[]) => all.map((name, i) => `${'ABCDEF'[i]} ${name}`);
/** Brings a section's handle to a height on the screen, and says where it is then. */
async function grip(page: Page, name: string, y: number) {
  const handle = page.getByRole('button', { name: new RegExp(`^Move ${name}\\.`) });
  await handle.evaluate((el, to) => window.scrollBy(0, el.getBoundingClientRect().top + 22 - to), y);
  const box = (await handle.boundingBox())!;
  return { handle, x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

test('a section stays in its place and under the finger when its handle is only nudged', async ({ page }) => {
  longDay(await serve(page, 'coach'));
  await signIn(page, `/day?day=${DAY}`);
  await expect(names(page)).toHaveText(lettered(NAMES));
  const { down, move, up } = await pointer(page);
  const height = page.viewportSize()!.height;
  for (const name of ['Squats', 'Core', 'Presses']) {
    for (const part of [0.25, 0.5, 0.8]) {
      const { handle, x, y } = await grip(page, name, height * part);
      await down(x, y);
      await move(x, y + 6);
      await move(x, y + 7);
      await expect(page.locator('.sections')).toHaveAttribute('data-sorting', 'true');
      await expect.poll(async () => { const b = (await handle.boundingBox())!; return Math.abs(b.y + b.height / 2 - (y + 7)); }).toBeLessThan(2);
      await up();
      await expect(page.locator('.sections')).toHaveAttribute('data-sorting', 'false');
      await expect(names(page)).toHaveText(lettered(NAMES));
    }
  }
});

test('a section held at the bottom edge does not scroll the others away', async ({ page }) => {
  longDay(await serve(page, 'coach'));
  await signIn(page, `/day?day=${DAY}`);
  await expect(names(page)).toHaveCount(6);
  const { down, move, up } = await pointer(page);
  const { x, y } = await grip(page, 'Warm-up', 300);
  const bottom = page.viewportSize()!.height - 6;
  await down(x, y);
  for (let i = 1; i <= 6; i++) await move(x, y + ((bottom - y) * i) / 6);
  await page.waitForTimeout(1500);
  const add = page.getByRole('group', { name: 'Add a section' });
  await expect(add).toBeInViewport();
  const before = await page.evaluate(() => scrollY);
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => scrollY)).toBe(before);
  await up();
  await expect(names(page)).toHaveText(lettered([...NAMES.slice(1), NAMES[0]!]));
});

test('a long name does not make the page wider while a section is dragged', async ({ page }) => {
  longDay(await serve(page, 'coach'), 'Upper body strength and shoulder stability for everyone who comes on Wednesday');
  await signIn(page, `/day?day=${DAY}`);
  const { down, move, up } = await pointer(page);
  const list = page.locator('.sections');
  const wide = (await list.boundingBox())!.width;
  const { x, y } = await grip(page, 'Squats', 400);
  await down(x, y);
  await move(x, y + 10);
  await move(x, y + 20);
  await expect(list).toHaveAttribute('data-sorting', 'true');
  expect((await page.locator('.sections > section').first().boundingBox())!.width).toBeLessThanOrEqual(wide + 1);
  await up();
});

test('the suggestions for an exercise are on the screen, also from a field at the bottom', async ({ page }) => {
  test.skip(phone(), 'A phone has them in a sheet of their own.');
  longDay(await serve(page, 'coach'));
  await signIn(page, `/day?day=${DAY}`);
  await page.getByRole('group', { name: 'Add a section' }).getByRole('button', { name: 'Strength' }).click();
  const box = page.getByRole('combobox', { name: 'Add an exercise' }).last();
  await expect(box).toBeFocused();
  await box.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().bottom - innerHeight + 4));
  await page.keyboard.type('squat');
  const options = page.getByRole('option');
  await expect(options.first()).toBeInViewport({ ratio: 1 });
  await expect(options.last()).toBeInViewport({ ratio: 1 });
  await expect(box).toBeInViewport({ ratio: 1 });
});

test('copying or moving a section says so at once, and Undo takes it back', async ({ page }) => {
  longDay(await serve(page, 'coach'));
  await signIn(page, `/day?day=${DAY}`);
  const more = (name: string) => page.getByRole('button', { name: `More for ${name}` }).click();
  const undo = page.getByRole('button', { name: 'Undo' });
  await more('Squats');
  await page.getByRole('dialog').getByRole('button', { name: 'Copy to Thursday' }).click();
  await expect(page.getByText('Squats copied to Thursday')).toBeInViewport();
  await undo.click();
  await expect(page.getByText('Squats is copied to Thursday')).toHaveCount(0);
  await more('Intervals');
  await page.getByRole('dialog').getByRole('button', { name: 'Friday' }).click();
  await expect(page.getByText('Intervals moved to Friday')).toBeInViewport();
  await expect(names(page)).toHaveCount(5);
  await undo.click();
  await expect(names(page)).toHaveText(lettered(NAMES));
});

test('a menu that is taller than the room it has scrolls instead of being cut', async ({ page }) => {
  longDay(await serve(page, 'coach'));
  await page.setViewportSize({ width: page.viewportSize()!.width, height: 620 });
  await signIn(page, `/day?day=${DAY}`);
  const button = page.getByRole('button', { name: /^Weight of Back Squat in/ }).nth(3);
  await button.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - 280));
  await button.click();
  await expect(page.getByRole('option', { name: /^% of best/ })).toBeInViewport({ ratio: 1 });
  const menu = (await page.getByRole('listbox').boundingBox())!;
  expect(menu.y).toBeGreaterThanOrEqual(0);
  expect(menu.y + menu.height).toBeLessThanOrEqual(620);
});

test('Back with unsaved changes keeps the day where it was, behind the question', async ({ page }) => {
  longDay(await serve(page, 'coach'));
  await signIn(page, '/plan');
  await page.locator(`a[href*="/day"][href*="${DAY}"]`).first().click();
  await expect(names(page)).toHaveCount(6);
  await page.getByRole('button', { name: 'Delete Back Squat' }).nth(10).click();
  const y = await page.evaluate(() => scrollY);
  expect(y).toBeGreaterThan(500);
  await page.evaluate(() => history.back());
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => scrollY)).toBe(y);
  await page.getByRole('button', { name: 'Keep writing' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await page.evaluate(() => scrollY)).toBe(y);
});

test('the first exercise keeps the focus when it was moved up with the keyboard', async ({ page }) => {
  longDay(await serve(page, 'coach'));
  await signIn(page, `/day?day=${DAY}`);
  const up = page.getByRole('region', { name: 'Squats', exact: true }).getByRole('button', { name: 'Move Back Squat up' });
  await up.first().focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.move-top b:focus')).toHaveText('B1 Back Squat');
});
