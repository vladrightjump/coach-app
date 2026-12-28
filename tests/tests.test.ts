// Tests inside a workout: what is asked, what is compared, and the ready-made ones.
import { describe, expect, it } from 'vitest';
import { keep, runAs, type Kept } from '../src/lib/format.ts';
import { fill, TESTS } from '../src/lib/ready.ts';
import { changeText, goalsOf, keyOf, lastResult, lineOf, testFrom, testsOf, valueText, withGoal, type Goal } from '../src/lib/test.ts';
import { history, parseLine, scheme, type PartDraft, type SetLog } from '../src/lib/workout.ts';

const exercise = (name: string, measure: 'weight_reps' | 'reps' | 'time' | 'distance_time') => ({ id: name, name, measure });
const typed = (text: string, measure: Parameters<typeof exercise>[1]) => testFrom(exercise('x', measure), parseLine(text));
const log = (day: string, test: string | null, value: number | null, more: Partial<SetLog> = {}): SetLog => ({ workspace_id: 'w', part_id: day, user_id: 'u', item_id: 'i', set_no: 1, exercise_id: 'e', day, kg: null, reps: null, planned_kg: null, done_at: day, test, value, ...more });

describe('what a test asks for', () => {
  it('follows the exercise and what was typed', () => {
    expect([typed('squat', 'weight_reps'), typed('pull-up', 'reps'), typed('push-up 2 min', 'reps'), typed('hang', 'time'), typed('run 5 km', 'distance_time'), typed('run 12 min', 'distance_time')].map(scheme)).toEqual(['1 rep max', 'Max reps', 'Max reps in 2 min', 'Longest hold', '5000 m for time', 'Max meters in 12 min']);
    expect(typed('squat 5x5 80%', 'weight_reps')).toMatchObject({ test: 'weight', reps: '1', sets: null, pct: null });
    expect(typed('squat 3@RPE8', 'weight_reps')).not.toHaveProperty('plan');
    expect(goalsOf({ measure: 'distance_time' })).not.toContain('weight');
  });
  it('drops a weight that would be the result', () => {
    expect(withGoal('weight', false)).toEqual({ test: 'weight', reps: '1', pct: null, kg: null });
    expect(withGoal('time', true)).toEqual({ test: 'time', reps: '1000 m' });
  });
  it('comes back after another way to run it', () => {
    const kept: Kept = new Map();
    const item = typed('squat', 'weight_reps');
    const part = { kind: 'test', name: '', note: '', minutes: null, score: 'done', format: null, items: [item] } as unknown as PartDraft;
    keep(part, kept);
    const timed = runAs(part, 'for_time', kept);
    expect(timed.items[0]!.test).toBeUndefined();
    keep(timed, kept);
    expect(runAs(timed, 'sets', kept).items).toEqual([item]);
  });
});

describe('comparing results', () => {
  const key = (test: Goal, reps: string, kg: number | null = null) => keyOf({ test, reps, kg, pct: null });
  it('sees the same test in other words', () => {
    expect(key('time', '2 km')).toBe(key('time', '2000 m'));
    expect(key('weight', '1')).not.toBe(key('weight', '3'));
    expect(key('reps', '', 60)).not.toBe(key('reps', ''));
    expect([key('weight', '3'), key('time', '2000 m'), key('reps', '', 60)].map((k) => lineOf(k, 'kg'))).toEqual(['3 rep max', '2000 m for time', 'Max reps at 60 kg']);
  });
  it('says the result and how it changed', () => {
    expect([valueText('weight', 100, 'lb'), valueText('time', 484, 'kg'), valueText('reps', 1, 'kg'), valueText('distance', 2800, 'kg')]).toEqual(['220.5 lb', '8:04', '1 rep', '2800 m']);
    expect([changeText('time', 484, 492, 'kg'), changeText('weight', 105, 100, 'kg'), changeText('reps', 8, 11, 'kg'), changeText('hold', 70, 60, 'kg'), changeText('weight', 100, 100, 'kg')]).toEqual(['0:08 faster', '5 kg up', '3 reps down', '0:10 longer', 'Same as last time']);
  });
  it('keeps every test apart and finds the one before', () => {
    const sets = [log('2026-12-01', 'time|2000 m||', 484), log('2026-10-01', 'time|2000 m||', 492), log('2026-12-02', 'time|500 m||', 100), log('2026-12-03', null, null, { kg: 80, reps: 5 })];
    expect(testsOf(sets).map((t) => [t.key, t.results.map((r) => r.value)])).toEqual([['time|500 m||', [100]], ['time|2000 m||', [492, 484]]]);
    expect(lastResult(sets, 'e', 'time|2000 m||', '2026-12-01')).toBe(492);
    expect(history(sets, 'e').map((t) => t.kg)).toEqual([80]);
  });
});

it('fills a ready-made test', () => {
  const library = [...new Set(TESTS.flatMap((t) => t.moves.map(([name]) => name)))].map((name) => ({ id: name, name, synonyms: [] }));
  for (const t of TESTS) {
    const { items } = fill(t, library);
    expect(items).toHaveLength(t.moves.length);
    expect(items.every((i) => Boolean(i.test) === !t.format)).toBe(true);
  }
});
