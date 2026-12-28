// What a section says once someone did something in it, and when the next plan shows up.
import { describe, expect, it } from 'vitest';
import { showsUp } from '../src/lib/publish.ts';
import { resultOf } from '../src/lib/result.ts';
import type { Exercise } from '../src/lib/types.ts';
import type { Item, Part, PartLog, SetLog } from '../src/lib/workout.ts';

const DAY = '2026-12-30';
const item = (id: string, more: Partial<Item> = {}): Item => ({ id, exercise_id: id, name: id, sets: 5, reps: '5', pct: null, kg: null, rest: null, ...more });
const part = (more: Partial<Part> = {}) => ({ id: 'p', day: DAY, kind: 'strength', name: '', score: 'done', format: null, items: [item('squat')], ...more }) as Part;
const lifts = (item_id: string, ...kgs: (number | null)[]) => kgs.map((kg, i) => ({ part_id: 'p', user_id: 'a', item_id, set_no: i + 1, kg, reps: 5 }) as SetLog);
const done = (more: Partial<PartLog> = {}, user_id = 'a') => [{ part_id: 'p', user_id, seconds: null, rounds: null, reps: null, ...more } as PartLog];
const exercises = new Map(['squat', 'row'].map((id) => [id, { id, measure: 'weight_reps' } as Exercise]));
const say = (p: Part, logs: PartLog[], sets: SetLog[] = [], unit: 'kg' | 'lb' = 'kg') => resultOf(p, 'a', { logs, sets }, exercises, unit);

describe('what a section says when it is done', () => {
  it('says one weight when all sets had it, and each weight when they differ', () => {
    expect(say(part(), done(), lifts('squat', 82.5, 82.5, 82.5))).toBe('82.5 kg');
    expect(say(part(), done(), lifts('squat', 82.5, 82.5, 80))).toBe('82.5, 82.5, 80 kg');
    expect(say(part(), done(), lifts('squat', 82.5, 82.5, 80).toReversed())).toBe('82.5, 82.5, 80 kg');
    expect(say(part(), done(), lifts('squat', 100), 'lb')).toBe('220.5 lb');
  });
  it('says the heaviest of each lift when there are several, in the order of the plan', () => {
    expect(say(part({ items: [item('squat'), item('row')] }), done(), [...lifts('row', 60, 62.5), ...lifts('squat', 80, 82.5)])).toBe('82.5 kg, 62.5 kg');
  });
  it('says the score of a workout, also when sets were logged in it', () => {
    expect(say(part({ score: 'time' }), done({ seconds: 978 }), lifts('squat', 60))).toBe('16:18');
    expect(say(part({ score: 'rounds' }), done({ rounds: 3, reps: 10 }))).toBe('3 rounds + 10');
  });
  it('says every other score, also after the coach asks for something else', () => {
    expect(say(part({ score: 'weight' }), done({ score: 'weight', value: 100 }), [], 'lb')).toBe('220.5 lb');
    expect(say(part({ score: 'time' }), done({ score: 'calories', value: 212 }))).toBe('212 cal');
    expect(say(part({ score: 'feel' }), done({ score: 'feel', value: 4 }))).toBe('Hard');
    expect(say(part({ score: 'time' }), done({ rounds: 0, reps: 144, capped: true }))).toBe('144 reps');
    expect(say(part({ score: 'done', items: [] }), done({ more: { calories: 212 } }))).toBe('Done');
  });
  it('keeps long words short', () => {
    expect(say(part({ score: 'words' }), done({ score: 'words', words: 'Felt\ngood' }))).toBe('Felt good');
    expect(say(part({ score: 'words' }), done({ score: 'words', words: 'a'.repeat(200) }))).toBe(`${'a'.repeat(59)}…`);
  });
  it('counts sets without a weight, and says Done when nothing was counted', () => {
    expect(say(part(), done(), lifts('squat', null, null))).toBe('2 sets');
    expect(say(part({ items: [] }), done())).toBe('Done');
  });
  it('says the result of a test, or how many there are', () => {
    const test = (id: string, value: number) => ({ ...lifts(id, value)[0]!, test: 'weight|1||', value });
    const p = part({ kind: 'test', items: [item('squat', { test: 'weight' }), item('row', { test: 'weight' })] });
    expect(say(p, done(), [test('squat', 102.5)])).toBe('102.5 kg');
    expect(say(p, done(), [test('squat', 102.5), test('row', 80)])).toBe('2 results');
  });
  it('says how far they are before that, and nothing before the first set', () => {
    expect(say(part(), [], lifts('squat', 80, 80))).toBe('2 of 5 sets');
    expect(say(part({ kind: 'test', items: [item('squat', { test: 'weight', sets: null })] }), [], lifts('squat', 80))).toBe('Started');
    expect(say(part(), [])).toBe('');
    expect(say(part(), done({}, 'b'), lifts('squat', 80).map((s) => ({ ...s, user_id: 'b' })))).toBe('');
  });
});

it('says which week shows up and when', () => {
  const now = new Date(`${DAY}T10:00:00`);
  const at = '2027-01-03T18:00:00';
  expect(showsUp('2027-01-04', { at, some: false }, now)).toBe('Next week shows up on Sunday at 18:00');
  expect(showsUp('2027-01-07', { at, some: true }, now)).toBe('More of next week shows up on Sunday at 18:00');
  expect(showsUp(DAY, { at: '2026-12-30T18:00:00', some: true }, now)).toBe('More of this week shows up today at 18:00');
  expect(showsUp('2027-01-13', { at: '2027-01-10T18:00:00', some: false }, now)).toBe('The week of 11 January shows up on Sunday 10 January at 18:00');
});
