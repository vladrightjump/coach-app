import { describe, expect, it } from 'vitest';
import { formatLine, formatOf, keep, markOf, minutesOf, runAs, withFormat, type Format, type Kept } from '../src/lib/format.ts';
import { fill, READY } from '../src/lib/ready.ts';
import { resultText, type Item, type PartDraft } from '../src/lib/workout.ts';
import starters from './practice/exercises.json';

const item = (id: string): Item => ({ id, exercise_id: 'e', name: 'Back Squat', sets: 5, reps: '5', pct: 80, kg: null, rest: 120 });
const part = (more: Partial<PartDraft> = {}): PartDraft => ({ user_id: null, team_id: null, day: '2026-12-30', position: 1, kind: 'engine', name: '', note: '', minutes: 20, score: 'done', format: null, items: [item('a'), item('b')], own_day: false, ...more });

describe('how a section runs', () => {
  it.each<[string, Format]>([
    ['For time', { type: 'for_time', rounds: 1 }],
    ['For time, 3 rounds, 20 min cap', { type: 'for_time', rounds: 3, cap: 20 }],
    ['AMRAP 12 min', { type: 'amrap', minutes: 12 }],
    ['EMOM 10 min, 5 times through', { type: 'emom', every: 1, minutes: 10, turns: true }],
    ['EMOM 11 min', { type: 'emom', every: 1, minutes: 11, turns: true }],
    ['Every 2 min for 10 min, all exercises each time', { type: 'emom', every: 2, minutes: 10, turns: false }],
    ['Tabata, 8 rounds, 20 s work, 10 s rest, 4 times through', { type: 'tabata', rounds: 8, work: 20, rest: 10 }],
  ])('%s', (line, format) => expect(formatLine(part({ format }))).toBe(line));

  it.each<[string, Format | null]>([
    ['B2', null],
    ['B2', { type: 'amrap', minutes: 12 }],
    ['B2', { type: 'emom', every: 1, minutes: 10, turns: false }],
    ['Minute 2', { type: 'emom', every: 1, minutes: 10, turns: true }],
    ['Minutes 3-4', { type: 'emom', every: 2, minutes: 10, turns: true }],
    ['Round 2', { type: 'tabata', rounds: 8, work: 20, rest: 10 }],
  ])('marks the second exercise %s', (mark, format) => {
    expect(markOf(part({ format }), 'B', 1)).toBe(mark);
    expect(markOf(part({ format, items: [item('a')] }), 'B', 0)).toBe('');
  });
  it('reads a timed part from before formats', () => {
    expect(formatOf(part({ score: 'time' }))).toEqual({ type: 'for_time' });
    expect(formatLine(part())).toBe('');
  });
  it('sets what is logged and the minutes, and gives sets back', () => {
    const before = part();
    const kept: Kept = new Map();
    keep(before, kept);
    const amrap = runAs(before, 'amrap', kept);
    expect(amrap).toMatchObject({ score: 'rounds', minutes: 12, items: [{ sets: null, rest: null, reps: '5', pct: 80 }, {}] });
    expect(runAs(amrap, 'for_time', kept)).toMatchObject({ score: 'time', minutes: 12 });
    expect(runAs(amrap, 'sets', kept)).toMatchObject({ score: 'done', format: null, items: before.items });
    // The clock says how much in a Tabata. The reps are back after it.
    const tabata = runAs(amrap, 'tabata', kept);
    expect(tabata.items[0]).toMatchObject({ reps: '', pct: 80 });
    keep(tabata, kept);
    expect(runAs(tabata, 'emom', kept).items[0]).toMatchObject({ reps: '5', sets: null });
    expect(runAs(tabata, 'sets', kept).items).toEqual(before.items);
    expect(withFormat(before, { type: 'for_time', cap: 15 }).minutes).toBe(15);
    expect(minutesOf({ type: 'tabata', rounds: 8, work: 20, rest: 10 })).toBe(4);
  });
  it('brings back a plan for each set, and forgets it once the sets are the same again', () => {
    const plan = [{ reps: '5', by: 'pct' as const, load: 40, warm: true }, { reps: '3', by: 'pct' as const, load: 80 }];
    const item = { id: 'a', exercise_id: 'e', name: 'Squat', sets: 2, reps: '5-3', pct: null, kg: null, rest: 90, plan };
    const day = { user_id: null, team_id: null, day: '2026-12-30', position: 1, kind: 'strength' as const, name: '', note: '', minutes: 20, score: 'done' as const, format: null, items: [item], own_day: false };
    const kept: Kept = new Map();
    keep(day, kept);
    const amrap = runAs(day, 'amrap', kept);
    expect(amrap.items).toEqual([{ id: 'a', exercise_id: 'e', name: 'Squat', sets: null, reps: '3', pct: 80, kg: null, rest: null, test: undefined }]);
    keep(amrap, kept);
    expect(runAs(amrap, 'sets', kept).items[0]).toMatchObject(item);
    const { plan: _, ...same } = item;
    const equal = { ...day, items: [{ ...same, reps: '5' }] };
    keep(equal, kept);
    expect(runAs(runAs(equal, 'amrap', kept), 'sets', kept).items[0]).not.toHaveProperty('plan');
  });
});

it('says a result in a few words', () => {
  expect(resultText({ seconds: 978, rounds: null, reps: null })).toBe('16:18');
  expect(resultText({ seconds: null, rounds: 1, reps: 0 })).toBe('1 round');
  expect(resultText({ seconds: null, rounds: 7, reps: 12 })).toBe('7 rounds + 12');
  expect(resultText({ seconds: null, rounds: null, reps: null })).toBe('');
});

describe('ready-made workouts', () => {
  const library = starters.map((e, i) => ({ ...e, id: `s${i}` }));
  it.each(READY.flatMap((g) => g.all.map((r) => [r.name, r] as const)))('%s is all in the starter library', (_, ready) => {
    const { items, note } = fill(ready, library);
    expect(items).toHaveLength(ready.moves.length);
    expect(note).toBe(ready.note);
    expect(items.length).toBeLessThanOrEqual(30);
  });
  it('tells what the library does not have', () => {
    const { items, note } = fill(READY[1]!.all[0]!, [{ id: 'x', name: 'Pull-Up', synonyms: [] }]);
    expect(items.map((i) => i.name)).toEqual(['Pull-Up']);
    expect(note).toContain('Also: 21-15-9 Thruster at 43 kg.');
  });
});
