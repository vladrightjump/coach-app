// What a section says once someone did something in it, and when the next plan shows up.
import { describe, expect, it } from 'vitest';
import { showsUp } from '../src/lib/publish.ts';
import { asDone, liftLines, onlyOnce, resultOf, setRows, wentOf } from '../src/lib/result.ts';
import type { Exercise } from '../src/lib/types.ts';
import { prescribed, type Item, type Part, type PartLog, type Result, type SetLog } from '../src/lib/workout.ts';

const DAY = '2026-12-30';
const item = (id: string, more: Partial<Item> = {}): Item => ({ id, exercise_id: id, name: id, sets: 5, reps: '5', pct: null, kg: null, rest: null, ...more });
const part = (more: Partial<Part> = {}) => ({ id: 'p', day: DAY, kind: 'strength', name: '', score: 'done', format: null, items: [item('squat')], ...more }) as Part;
const lifts = (item_id: string, ...kgs: (number | null)[]) => kgs.map((kg, i) => ({ part_id: 'p', user_id: 'a', item_id, set_no: i + 1, kg, reps: 5 }) as SetLog);
const done = (more: Partial<PartLog> = {}, user_id = 'a') => [{ part_id: 'p', user_id, seconds: null, rounds: null, reps: null, ...more } as PartLog];
const exercises = new Map(['squat', 'row'].map((id) => [id, { id, measure: 'weight_reps' } as Exercise]));
const say = (p: Part, logs: PartLog[], sets: SetLog[] = [], unit: 'kg' | 'lb' = 'kg') => resultOf(p, 'a', { logs, sets }, exercises, unit);

describe('what a section says when it is done', () => {
  it('says one weight when all sets had it, and each weight when they differ', () => {
    const of = (sets: number) => part({ items: [item('squat', { sets })] });
    expect(say(of(3), done(), lifts('squat', 82.5, 82.5, 82.5))).toBe('82.5 kg');
    expect(say(of(3), done(), lifts('squat', 82.5, 82.5, 80))).toBe('82.5, 82.5, 80 kg');
    expect(say(of(3), done(), lifts('squat', 82.5, 82.5, 80).toReversed())).toBe('82.5, 82.5, 80 kg');
    expect(say(of(1), done(), lifts('squat', 100), 'lb')).toBe('220.5 lb');
    expect(say(of(1), done(), lifts('squat', 100, 100))).toBe('100 kg');
  });
  it('says how many sets there were when fewer were logged than planned', () => {
    const four = part({ items: [item('squat', { sets: 4 })] });
    expect(say(four, done(), lifts('squat', 75))).toBe('75 kg, 1 of 4 sets');
    expect(say(four, done(), lifts('squat', 75, 80))).toBe('75, 80 kg, 2 of 4 sets');
    // Nobody says that they logged nothing. They only ticked it.
    expect(say(four, done())).toBe('Done');
    const two = part({ items: [item('squat', { sets: 4 }), item('row', { sets: 4 })] });
    const went = wentOf(two, 'a', { logs: done(), sets: [...lifts('squat', 75), ...lifts('row', 60)] }, exercises, 'kg');
    expect(went.text).toBe('75 kg, 60 kg, 2 of 8 sets');
    expect(onlyOnce(went, ['Squat: lifted 75 kg', 'Row: lifted 60 kg'], '').text).toBe('Done, 2 of 8 sets');
  });
  it('says when the time limit stopped them, with how far they got', () => {
    const run = part({ score: 'time', format: { type: 'for_time', cap: 35 } });
    expect(say(run, done({ rounds: 0, reps: 144, capped: true }))).toBe('144 reps. Stopped at 35:00');
    expect(say(run, done({ seconds: 978, capped: true }))).toBe('16:18');
    expect(say(part({ score: 'time' }), done({ rounds: 0, reps: 144, capped: true }))).toBe('144 reps. Stopped by the limit');
  });
  it('says the heaviest of each lift when there are several, in the order of the plan', () => {
    expect(say(part({ items: [item('squat', { sets: 2 }), item('row', { sets: 2 })] }), done(), [...lifts('row', 60, 62.5), ...lifts('squat', 80, 82.5)])).toBe('82.5 kg, 62.5 kg');
  });
  it('says the score of a workout, also when sets were logged in it', () => {
    expect(say(part({ score: 'time' }), done({ seconds: 978 }), lifts('squat', 60))).toBe('16:18');
    expect(say(part({ score: 'rounds' }), done({ rounds: 3, reps: 10 }))).toBe('3 rounds + 10');
  });
  it('says every other score, also after the coach asks for something else', () => {
    expect(say(part({ score: 'weight' }), done({ score: 'weight', value: 100 }), [], 'lb')).toBe('220.5 lb');
    expect(say(part({ score: 'time' }), done({ score: 'calories', value: 212 }))).toBe('212 cal');
    expect(say(part({ score: 'feel' }), done({ score: 'feel', value: 4 }))).toBe('Hard');
    expect(say(part({ score: 'done', items: [] }), done({ more: { calories: 212 } }))).toBe('Done');
  });
  it('keeps long words short', () => {
    expect(say(part({ score: 'words' }), done({ score: 'words', words: 'Felt\ngood' }))).toBe('Felt good');
    expect(say(part({ score: 'words' }), done({ score: 'words', words: 'a'.repeat(200) }))).toBe(`${'a'.repeat(59)}…`);
  });
  it('counts sets without a weight, and says Done when nothing was counted', () => {
    expect(say(part({ items: [item('squat', { sets: 2 })] }), done(), lifts('squat', null, null))).toBe('2 sets');
    expect(say(part(), done(), lifts('squat', null, null))).toBe('2 of 5 sets');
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

describe('planned against lifted', () => {
  const at80 = item('squat', { name: 'Back Squat', sets: 3, pct: 80 });
  const planned = (sets: SetLog[], kg: number | null) => sets.map((s) => ({ ...s, planned_kg: kg }));
  const about = { best: new Map([['squat', 100]]), unit: 'kg' as const, body: null };
  const none = { ...about, best: new Map<string, number>() };

  it('says every score in the same words as the form does', () => {
    expect(say(part({ score: 'calories' }), done({ score: 'calories', value: 188 } as Partial<Result>))).toBe('188 cal');
    expect(say(part({ score: 'weight' }), done({ score: 'weight', value: 100 } as Partial<Result>), [], 'lb')).toBe('220.5 lb');
  });
  it('says nothing about a day to come, and quietly that a day is over', () => {
    const went = (day: string) => wentOf(part({ day }), 'a', { logs: [], sets: [] }, exercises, 'kg', DAY);
    expect(['2026-12-29', DAY, '2026-12-31'].map(went)).toEqual([{ did: 'missed', text: 'Not done' }, { did: 'open', text: '' }, { did: 'open', text: '' }]);
  });
  it('has a line for each set, with what is left to do and what was done on top', () => {
    expect(setRows(at80, planned(lifts('squat', 82.5, 80), 80), about)).toEqual([
      { no: 1, planned: '5 × 80 kg', lifted: '5 × 82.5 kg' },
      { no: 2, planned: '5 × 80 kg', lifted: '5 × 80 kg' },
      { no: 3, planned: '5 × 80 kg', lifted: '' },
    ]);
    expect(setRows({ ...at80, sets: 1 }, lifts('squat', 60, 60), none)).toEqual([{ no: 1, planned: '5 at 80%', lifted: '5 × 60 kg' }, { no: 2, planned: '', lifted: '5 × 60 kg' }]);
    expect(setRows(item('row', { sets: 1, reps: '10' }), lifts('row', null), about)).toEqual([{ no: 1, planned: '10 reps', lifted: '5 reps' }]);
  });
  it('says only that it is done when the lines above have the numbers', () => {
    const went = { did: 'done' as const, text: '57.5 kg, 62.5 kg' };
    const two = ['Squat: planned 60 kg, lifted 57.5 kg', 'Row: planned 60 kg, lifted 62.5 kg'];
    expect(onlyOnce(went, two, '').text).toBe('Done');
    expect(onlyOnce(went, ['Planned 60 kg'], '')).toBe(went);
    expect(onlyOnce({ did: 'done', text: '16:18' }, two, '16:18').text).toBe('16:18');
    expect(onlyOnce({ did: 'started', text: '2 of 5 sets' }, two, '').text).toBe('2 of 5 sets');
  });
  it('keeps the plan as it was when they lifted, also after a new best', () => {
    expect(setRows({ ...at80, sets: 1 }, planned(lifts('squat', 70), 72.5), about)[0]!.planned).toBe('5 × 72.5 kg');
  });
  it('shows the person and the coach the same plan after a new best', () => {
    const after = { ...about, best: new Map([['squat', 120]]) };
    const seen = (p: Part, sets: SetLog[]) => asDone(p, 'a', { logs: done(), sets }, exercises);
    const read = (p: Part, sets: SetLog[]) => prescribed(seen(p, sets).items[0]!, 120, 'kg');
    const p = part({ items: [at80] });
    expect(read(p, planned(lifts('squat', 82.5, 80), 80))).toBe('3 × 5 at 80 kg, 80% of your best');
    expect(read(p, [])).toBe('3 × 5 at 95 kg, 80% of your best');
    // Only the lifted ones keep it. The rest follows the new best.
    const ramp = part({ items: [item('squat', { sets: 3, reps: '5-3-1', plan: [{ reps: '5', by: 'pct', load: 60 }, { reps: '3', by: 'pct', load: 75 }, { reps: '1', by: 'rpe', load: 8 }] })] });
    const sets = planned(lifts('squat', 60), 60);
    expect(read(ramp, sets)).toBe('5 at 60 kg, 3 at 90 kg, 1 at RPE 8');
    // The second set was logged by an older copy of the app, without a planned weight.
    const some = [...planned(lifts('squat', 82.5), 80), lifts('squat', 0, 90)[1]!];
    expect(liftLines(seen(p, some), 'a', { logs: [], sets: some }, after)).toEqual(['Planned 3 × 5 at 80 kg, lifted 82.5, 90 kg']);
  });
  it('sums up an exercise in one line, and doesn\'t repeat the result', () => {
    const p = part({ items: [at80] });
    const line = (over: Part, logs: PartLog[], sets: SetLog[], by = about) => liftLines(over, 'a', { logs, sets }, by);
    expect(line(p, done(), planned(lifts('squat', 82.5, 82.5, 80), 80))).toEqual(['Planned 80 kg']);
    expect(line(p, [], lifts('squat', 64), none)).toEqual(['Planned 3 × 5 at 80%, lifted 64 kg']);
    expect(line(part({ items: [at80, item('row', { name: 'Row', sets: 2, reps: '8' })] }), done(), [...planned(lifts('squat', 82.5, 80), 80), ...lifts('row', null, null)])).toEqual(['Back Squat: planned 80 kg, lifted 82.5, 80 kg', 'Row: planned 2 × 8, did 5, 5']);
    expect(line(p, done(), [])).toEqual([]);
    const ramp = item('squat', { sets: 3, reps: '5-3-1', plan: [{ reps: '5', by: 'pct', load: 60 }, { reps: '3', by: 'pct', load: 75 }, { reps: '1', by: 'rpe', load: 8 }] });
    expect(line(part({ items: [ramp] }), [], lifts('squat', 60, 77.5))).toEqual(['Planned 60 kg, 75 kg, RPE 8, lifted 60, 77.5 kg']);
  });
});
