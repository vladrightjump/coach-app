import { describe, expect, it } from 'vitest';
import { keep, oneAmount, runAs, type Kept } from '../src/lib/format.ts';
import { buildIndex, readLine, search } from '../src/lib/search.ts';
import { testFrom } from '../src/lib/test.ts';
import type { Exercise } from '../src/lib/types.ts';
import { countsFrom, finished, itemFrom, parseLine, prescription, setsOf, typedSets, withPlan, type Item, type PartDraft } from '../src/lib/workout.ts';
import starters from './practice/exercises.json';

const library = starters.map((e, i) => ({ ...e, id: `s${i}` })) as unknown as Exercise[];
const index = buildIndex(library);
/** The first suggestion and what Enter adds, or what would be created. */
function typed(text: string): [string, string] {
  const line = readLine(index, text);
  const loaded = line.pct !== null || line.kg !== null || Boolean(line.plan);
  const [first] = search(index, line.query, (e) => (loaded && e.measure === 'weight_reps' ? 1 : 0));
  return first ? [first.name, prescription(itemFrom(first, line))] : ['', line.query];
}

describe('a typed line finds the exercise and reads the amounts', () => {
  it.each([
    // A bare number is an amount when no name has it.
    ['30 burpees', 'Burpees', '30 reps'],
    ['Burpees 30', 'Burpees', '30 reps'],
    ['burpees x30', 'Burpees', '30 reps'],
    ['30x burpees', 'Burpees', '30 reps'],
    ['30 reps of burpees', 'Burpees', '30 reps'],
    ['burpees 10-12', 'Burpees', '10-12 reps'],
    ['50 wall balls', 'Wall Ball', '50 reps'],
    ['Wall Ball 50', 'Wall Ball', '50 reps'],
    ['Wall Ball 50 6kg', 'Wall Ball', '50 reps at 6 kg'],
    ['back squat 5', 'Back Squat', '3 × 5'],
    ['row 500', 'RowErg', '500 m'],
    ['30 burpes', 'Burpees', '30 reps'],
    // As many as they can.
    ['max pull-ups', 'Pull-Up', 'max'],
    ['pull-ups max', 'Pull-Up', 'max'],
    ['max reps pull-ups', 'Pull-Up', 'max'],
    ['pull-up 3xmax', 'Pull-Up', '3 × max'],
    // Sets in words.
    ['3 sets of 10 burpees', 'Burpees', '3 × 10'],
    ['burpees 3 sets of 10 reps', 'Burpees', '3 × 10'],
    ['back squat 4 sets', 'Back Squat', '4 × 8'],
    // How hard, before or after the number.
    ['front squat 3x5 @2RIR', 'Front Squat', '3 × 5 at RIR 2'],
    ['front squat 3x5 2 rir', 'Front Squat', '3 × 5 at RIR 2'],
    ['front squat 3x5 @RPE 8', 'Front Squat', '3 × 5 at RPE 8'],
    ['back squat 5 @ RPE 8', 'Back Squat', '5 at RPE 8'],
    ['RPE 8 back squat 5x5', 'Back Squat', '5 × 5 at RPE 8'],
    ['back squat @8 RPE', 'Back Squat', '3 × 8 at RPE 8'],
    ['back squat 5@6RPE 5@7RPE 5@8RPE', 'Back Squat', '5 at RPE 6, 5 at RPE 7, 5 at RPE 8'],
    ['back squat 3x15 rpe 7', 'Back Squat', '3 × 15 at RPE 7'],
    ['Pull-Up 4x5 @20% body', 'Pull-Up', '4 × 5 at 20% of body weight'],
    ['pull-up 4x5 20% of body weight', 'Pull-Up', '4 × 5 at 20% of body weight'],
    ['pull-up 4x5 20% bw', 'Pull-Up', '4 × 5 at 20% of body weight'],
    // Another amount for each set.
    ['deadlift 5,3,1', 'Deadlift', '5 reps, 3 reps, 1 rep'],
    ['deadlift 5, 3, 1', 'Deadlift', '5 reps, 3 reps, 1 rep'],
    ['deadlift 5/3/1 85%', 'Deadlift', '5 at 85%, 3 at 85%, 1 at 85%'],
    ['front squat 5,3,1 @2RIR', 'Front Squat', '5 at RIR 2, 3 at RIR 2, 1 at RIR 2'],
    ['wall ball 21-15-9 9kg', 'Wall Ball', '21 at 9 kg, 15 at 9 kg, 9 at 9 kg'],
    ['row 1000-750-500', 'RowErg', '1000 m, 750 m, 500 m'],
    // Sets of a distance, either way round.
    ['row 500m x 4', 'RowErg', '4 × 500 m'],
    ['row 4 x 500 m', 'RowErg', '4 × 500 m'],
    ['4x500m row', 'RowErg', '4 × 500 m'],
    ['20 cal row', 'RowErg', '20 cal'],
    ['90/90 hamstring 3x45', '90/90 Hamstring', '3 × 45 s'],
    // Names with numbers in them.
    ['3/4 sit-up', '3/4 Sit-Up', ''],
    ['3/4 sit-up 20', '3/4 Sit-Up', '20 reps'],
    ['3x20 3/4 sit-up', '3/4 Sit-Up', '3 × 20'],
    ['90/90 hamstring', '90/90 Hamstring', ''],
    ['kettlebell figure 8', 'Kettlebell Figure 8', '3 × 8'],
    ['20 kettlebell figure 8', 'Kettlebell Figure 8', '3 × 20'],
    ['hyrox 8', 'Wall Ball', ''],
    ["landmine 180's 3x10", "Landmine 180's", '3 × 10'],
    ['3 point stance', 'Chest Push from 3 point stance', ''],
    // What can't be read doesn't make a new exercise.
    ['back squat 3x5 60', 'Back Squat', '3 × 5'],
    ['back squat 5@60% 3@200%', 'Back Squat', '3 × 8 at 60%'],
  ])('%s', (text, name, told) => {
    const [found, how] = typed(text);
    expect(found).toBe(name);
    if (told) expect(how).toBe(told);
  });
  it('finds an own exercise that is called like an amount', () => {
    const own = buildIndex(['Run', 'Run 400 m', '5 min row'].map((name) => ({ name, synonyms: [] })));
    expect(['run 400 m', '5 min row', 'run 5 km', 'run 400 m 4x'].map((t) => readLine(own, t)).map((l) => [l.query, l.reps])).toEqual([['run 400 m', null], ['5 min row', null], ['run', '5000 m'], ['run', '400 m']]);
  });
  it('keeps the whole text for something new', () => {
    expect(['Zorble 30', '30 zorbles', 'zorble x30', 'Zorble 3x10'].map(typed)).toEqual([['', 'Zorble 30'], ['', '30 zorbles'], ['', 'zorble x30'], ['', 'Zorble']]);
    expect(readLine(index, '30').reps).toBeNull();
  });
  it('is one line in a test, whatever was typed', () => {
    const squat = library.find((e) => e.name === 'Back Squat')!;
    for (const text of ['back squat 5,3,1', 'back squat 3x5 @2RIR', 'back squat 3x5 20% body']) expect(testFrom(squat, readLine(index, text))).toMatchObject({ test: 'weight', reps: '1', sets: null });
    expect(testFrom(squat, readLine(index, 'back squat 5,3,1'))).not.toHaveProperty('plan');
  });
  it('reads the same right in the box of an exercise', () => {
    const squat: Item = { id: 'i', exercise_id: 'e', name: 'Back Squat', sets: 5, reps: '5', pct: 80, kg: null, rest: 120 };
    expect(prescription(typedSets(squat, '3x5 @2RIR')!)).toBe('3 × 5 at RIR 2');
    expect(prescription(typedSets(squat, '4x5 @20% body')!)).toBe('4 × 5 at 20% of body weight');
    expect(typedSets(squat, '5-3-1')).toBeNull();
  });
});

describe('two that match equally', () => {
  const names = (text: string, first?: (e: Exercise) => number) => search(index, text, first).map((e) => e.name);
  it('go by how known they are, then by the shorter name', () => {
    expect(names('bench')[0]).toBe('Bench Press');
    expect(names('squat')[0]).toBe('Back Squat');
    expect(names('deadlift')[0]).toBe('Deadlift');
    const two = buildIndex([{ name: 'Curl Standing', synonyms: [] }, { name: 'Curl Tall', synonyms: [] }]);
    expect(search(two, 'curl')[0]!.name).toBe('Curl Tall');
  });
  it('go by what the coach works with before that', () => {
    expect(names('bench', (e) => (e.name === 'Bench Sprint' ? 1 : 0))[0]).toBe('Bench Sprint');
    // A better match still wins.
    expect(names('bench press', (e) => (e.name === 'Bench Sprint' ? 1 : 0))[0]).toBe('Bench Press');
  });
  it('add the lift when a percent was typed', () => expect(typed('bench 5x5 80%')).toEqual(['Bench Press', '5 × 5 at 80%']));
});

describe('what is saved of an exercise', () => {
  const squat: Item = { id: 'i', exercise_id: 'e', name: 'Back Squat', sets: 4, reps: '5', pct: 80, kg: null, rest: 120 };
  const from = { exercise_id: 'ski', name: 'SkiErg', key: 'time|1000 m||' };
  const paced: Item = { ...withPlan({ ...squat, name: 'SkiErg' }, Array.from({ length: 4 }, () => ({ reps: '250 m', by: 'record' as const, load: 90 }))), from };
  const day = (items: Item[], more: Partial<PartDraft> = {}): PartDraft => ({ user_id: null, team_id: null, day: '2026-12-30', position: 1, kind: 'engine', name: '', note: '', minutes: 20, score: 'done', format: null, items, own_day: false, ...more });
  it('is the usual line again when each set was opened and none changed', () => {
    const opened = withPlan(squat, setsOf(squat));
    expect(finished(day([opened])).items).toEqual([squat]);
    expect(finished(day([], { versions: [{ id: 'main', name: 'A', about: '' }, { id: 'b', name: 'B', about: '', items: [opened] }] })).versions![1]!.items).toEqual([squat]);
    const wave = withPlan(squat, setsOf(squat).with(0, { reps: '8', by: 'pct', load: 70 }));
    const hard = withPlan(squat, setsOf(squat).map((s) => ({ ...s, by: 'rpe' as const, load: 8 })));
    expect(finished(day([wave, hard, paced])).items).toEqual([wave, hard, paced]);
  });
  it('has a record only while a set counts from it, and gets it back with the sets', () => {
    expect(countsFrom(paced)).toEqual(from);
    expect(oneAmount(paced)).not.toHaveProperty('from');
    const kept: Kept = new Map();
    keep(day([paced]), kept);
    const race = runAs(day([paced]), 'for_time', kept);
    expect(race.items[0]).not.toHaveProperty('from');
    keep(race, kept);
    expect(runAs(race, 'sets', kept).items[0]).toMatchObject(paced);
    // Saved like this before.
    expect(finished(day([{ ...squat, from }])).items[0]).not.toHaveProperty('from');
  });
});

it('leaves a line without a library as it was', () => expect(parseLine('30 burpees')).toMatchObject({ query: '30 burpees', reps: null }));
