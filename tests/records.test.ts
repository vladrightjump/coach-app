// The history of a record, parts of it, and the plates for a bar.
import { describe, expect, it } from 'vitest';
import type { Op } from '../src/lib/outbox.ts';
import { aimFrom, aimOf, aimText, askFor, bestFrom, bestValue, groupOf, isNew, liftChange, linesOf, missingRecord, ONE_REP, paceOf, paceText, percentTable, platesFor, recordKey, recordTitle, sinceLast, toldTo, withTests, type Rec } from '../src/lib/records.ts';
import { toKg, toUnit } from '../src/lib/units.ts';
import { prescription, withPlan, type Item, type SetLog } from '../src/lib/workout.ts';

const ROW = 'time|2000 m||';
let n = 0;
const rec = (key: string, value: number, day: string, more: Partial<Rec> = {}): Rec => ({ id: `r${n++}`, workspace_id: 'w', user_id: 'u', exercise_id: 'e', key, value, day, part_id: null, item_id: null, set_no: null, set_best: false, created_at: `${day}T10:00:00Z`, ...more });

describe('the history', () => {
  it('keeps every kind apart, with the last value, the one before and the best', () => {
    const lines = linesOf([rec(ROW, 484, '2026-12-01'), rec(ROW, 480, '2026-10-01'), rec('time|500 m||', 100, '2026-12-02'), rec(ROW, 492, '2026-09-01')]);
    expect(lines.map((l) => [l.key, l.now.value, l.before?.value, l.best, l.all.length])).toEqual([['time|500 m||', 100, undefined, 100, 1], [ROW, 484, 480, 480, 3]]);
    expect(lines.map((l) => sinceLast(l, 'kg'))).toEqual(['', '4 s slower']);
  });
  it('knows that a better time is lower and better meters are higher', () => {
    const all = [rec(ROW, 480, '2026-10-01'), rec(ROW, 484, '2026-10-02'), rec('distance|12 min||', 2800, '2026-10-01'), rec('distance|12 min||', 2700, '2026-10-02')];
    expect([bestValue(all, 'e', ROW), bestValue(all, 'e', 'distance|12 min||'), bestValue(all, 'other', ROW)]).toEqual([480, 2800, null]);
  });
  it('counts a 1 rep max from what someone said last', () => {
    const said = (kg: number, day: string) => rec(ONE_REP, kg, day, { set_best: true });
    expect(bestFrom([])).toBeNull();
    expect(bestFrom([rec(ONE_REP, 110, '2026-10-01'), said(100, '2026-11-01')])).toBe(100);
    expect(bestFrom([rec(ONE_REP, 110, '2026-10-01'), said(100, '2026-11-01'), rec(ONE_REP, 95, '2026-11-02'), rec(ONE_REP, 102.5, '2026-11-03')])).toBe(102.5);
    expect(bestFrom([said(100, '2026-11-01'), said(200, '2026-11-02')].slice(0, 1))).toBe(100);
  });
  it('leaves out a 1 rep max from before the day someone said theirs, also when it is told later', () => {
    const said = rec(ONE_REP, 100, '2026-11-01', { set_best: true, created_at: '2026-11-01T10:00:00Z' });
    const later = (value: number, day: string) => rec(ONE_REP, value, day, { created_at: '2026-12-01T10:00:00Z' });
    expect([bestFrom([said, later(140, '2020-05-01')]), bestFrom([said, later(140, '2026-11-01')]), bestFrom([later(140, '2020-05-01')])]).toEqual([100, 140, 140]);
  });
  it('marks a record of this week only when it beats all before it', () => {
    const line = (...all: Rec[]) => linesOf(all)[0]!;
    expect(isNew(line(rec(ROW, 492, '2026-12-01'), rec(ROW, 484, '2026-12-28')), '2026-12-30')).toBe(true);
    expect(isNew(line(rec(ROW, 480, '2026-12-01'), rec(ROW, 484, '2026-12-28')), '2026-12-30')).toBe(false);
    expect(isNew(line(rec(ROW, 492, '2026-12-01'), rec(ROW, 484, '2026-12-27')), '2026-12-30')).toBe(false);
    expect(isNew(line(rec(ROW, 484, '2026-12-28')), '2026-12-30')).toBe(false);
  });
  it('is sorted into groups and named', () => {
    expect([groupOf(ONE_REP, undefined), groupOf('reps||60|', { measure: 'weight_reps' }), groupOf(ROW, { measure: 'distance_time' }), groupOf('reps|||', { measure: 'reps' }), groupOf('hold|||', { measure: 'time' })]).toEqual(['lifts', 'lifts', 'engine', 'gymnastics', 'gymnastics']);
    expect([['Back Squat', ONE_REP], ['Back Squat', 'weight|3||'], ['RowErg', ROW], ['Pull-Up', 'reps|||'], ['Push-Up', 'reps|2 min||'], ['Bench Press', 'reps||60|']].map(([name, key]) => recordTitle(name!, key!, 'kg'))).toEqual(['Back Squat', 'Back Squat, 3 rep max', 'RowErg, 2000 m', 'Pull-Up', 'Push-Up, 2 min', 'Bench Press, at 60 kg']);
    expect([recordKey({ test: 'weight', reps: '', kg: null, pct: null }), recordKey({ test: 'time', reps: '2 km', kg: null, pct: null })]).toEqual([ONE_REP, ROW]);
  });
  it('has the tests that still wait on this phone', () => {
    const set = (value: number | null, part_id = 'p'): SetLog => ({ workspace_id: 'w', part_id, user_id: 'u', item_id: 'i', set_no: 1, exercise_id: 'e', day: '2026-12-28', kg: null, reps: null, planned_kg: null, done_at: '2026-12-28T10:00:00Z', test: value ? ROW : null, value });
    const op = (kind: Op['kind'], row: SetLog): Op => ({ table: 'set_logs', kind, row: { ...row } });
    const known = [rec(ROW, 492, '2026-12-28', { part_id: 'p', item_id: 'i', set_no: 1 })];
    const values = (...ops: Op[]) => withTests(known, ops, () => true).map((r) => r.value);
    expect(values()).toEqual([492]);
    expect(values(op('save', set(484)))).toEqual([484]);
    expect(values(op('save', set(484, 'q')), op('save', set(null, 'x')))).toEqual([492, 484]);
    expect(values(op('remove', set(492)))).toEqual([]);
    expect(withTests(known, [op('remove', set(492))], () => false)).toHaveLength(1);
    // Its record can go too, and stays gone until the test changes again.
    const gone: Op = { table: 'records', kind: 'remove', row: { ...withTests([], [op('save', set(484))], () => true)[0]! } };
    expect(values(op('save', set(484)), gone)).toEqual([]);
    expect(values(gone, op('save', set(480)))).toEqual([480]);
  });
  it('counts a corrected test from when it was first told, like the database', () => {
    const set: SetLog = { workspace_id: 'w', part_id: 'p', user_id: 'u', item_id: 'i', set_no: 1, exercise_id: 'e', day: '2026-12-01', kg: null, reps: 1, planned_kg: null, done_at: '2026-12-28T10:00:00Z', test: ONE_REP, value: 95 };
    const known = [rec(ONE_REP, 100, '2026-12-01', { part_id: 'p', item_id: 'i', set_no: 1 }), rec(ONE_REP, 90, '2026-12-10', { set_best: true })];
    expect(bestFrom(withTests(known, [{ table: 'set_logs', kind: 'save', row: { ...set } }], () => true))).toBe(90);
  });
});

describe('a part of a record', () => {
  const aim = (key: string, value: number, pct: number, reps: string, name = 'RowErg') => { const a = aimFrom({ key, name }, value, pct, reps, 'kg'); return a && aimText(a, 'kg'); };
  it('of a time is a part of the speed', () => {
    expect(aim(ROW, 420, 80, '2000 m')).toBe('8:45, 2:11 per 500 m');
    expect(aim(ROW, 420, 80, '')).toBe('8:45, 2:11 per 500 m');
    expect(aim(ROW, 420, 80, '500 m')).toBe('2:11');
    expect(aim(ROW, 420, 85, '1 km')).toBe('4:07, 2:04 per 500 m');
    expect(aim(ROW, 420, 80, '5 min')).toBe('2:11 per 500 m');
    expect(aim('time|5000 m||', 1500, 100, '400 m', 'Run')).toBe('2:00, 5:00 per km');
  });
  it('of a distance or of calories gives a time, or how much', () => {
    expect(aim('distance|12 min||', 2880, 80, '400 m', 'Run')).toBe('2:05, 5:13 per km');
    expect(aim('distance|12 min||', 2880, 50, '6 min', 'Run')).toBe('720 m');
    expect(aim('distance|12 min||', 2880, 50, '', 'Run')).toBe('1440 m');
    expect(aim('calories|10 min||', 200, 80, '20 cal', 'BikeErg')).toBe('1:15');
  });
  it('of reps rounds down and never goes below one', () => {
    expect([aim('reps|||', 25, 60, '', 'Pull-Up'), aim('reps|||', 1, 50, '', 'Pull-Up'), aim('reps|||', 100, 57, '', 'Pull-Up')]).toEqual(['15 reps', '1 rep', '57 reps']);
  });
  it('of a weight fits on the bar, and a hold is just shorter', () => {
    expect([aim(ONE_REP, 101, 80, '5', 'Back Squat'), aim('hold|||', 90, 50, '', 'Plank')]).toEqual(['80 kg', '0:45']);
  });
  it('is nothing when the two can\'t be compared', () => {
    expect([aim(ROW, 420, 80, '20 cal'), aim('calories|10 min||', 200, 80, '500 m')]).toEqual([null, null]);
  });
  it('is read from the plan for each person', () => {
    const item: Item = withPlan({ id: 'i', exercise_id: 'front', name: 'Front Squat', sets: null, reps: '', pct: null, kg: null, rest: null, from: { exercise_id: 'back', name: 'Back Squat', key: ONE_REP } }, [{ reps: '3', by: 'record', load: 60 }, { reps: '3', by: 'rpe', load: 8 }]);
    const records = [rec(ONE_REP, 100, '2026-12-01', { exercise_id: 'back' })];
    expect(item.plan!.map((s) => aimOf(item, s, records, 'kg'))).toEqual([{ is: 'weight', kg: 60 }, null]);
    expect([missingRecord(item, records), missingRecord(item, [])?.name]).toEqual([null, 'Back Squat']);
    expect(prescription(item)).toBe('3 at 60% of back squat, 3 at RPE 8');
  });
  const planned = (key: string, name: string, reps: string, load: number, sets = 3): Item =>
    ({ ...withPlan({ id: 'i', exercise_id: 'e', name, sets, reps, pct: null, kg: null, rest: null }, Array.from({ length: sets }, () => ({ reps, by: 'record' as const, load }))), from: { exercise_id: 'e', name, key } });
  const reads = (item: Item, records: Rec[], unit: 'kg' | 'lb' = 'kg') => prescription(toldTo({ items: [item] }, records, unit).items[0]!, undefined, unit);
  it('tells the plan in the own time, reps and weight', () => {
    const row = rec(ROW, 420, '2026-12-01');
    expect(reads(planned(ROW, 'RowErg', '2000 m', 80, 1), [row])).toBe('2000 m at 8:45, 2:11 per 500 m');
    expect(reads(planned(ROW, 'RowErg', '500 m', 85, 6), [row])).toBe('6 × 500 m at 2:04');
    expect(reads(planned('reps|||', 'Pull-Up', '', 60), [rec('reps|||', 25, '2026-12-01')])).toBe('3 × 15');
    expect(reads(planned('reps|||', 'Pull-Up', '', 50), [rec('reps|||', 1, '2026-12-01')])).toBe('3 × 1');
    expect(reads(planned('reps|2 min||', 'Push-Up', '2 min', 80), [rec('reps|2 min||', 48, '2026-12-01')])).toBe('3 × 2 min at 38 reps');
    expect(reads(planned('hold|||', 'Plank', '', 60), [rec('hold|||', 150, '2026-12-01')])).toBe('3 × 90 s');
    expect(reads(planned(ONE_REP, 'Back Squat', '5', 80), [rec(ONE_REP, 100, '2026-12-01')])).toBe('3 × 5 at 80 kg');
  });
  it('says what it is a part of without a record, and leaves other plans alone', () => {
    expect(reads(planned(ROW, 'RowErg', '500 m', 85, 6), [])).toBe('6 × 500 m at 85% of 2000 m row');
    const plain = { items: [{ ...planned(ROW, 'RowErg', '5', 80), plan: undefined, from: undefined, pct: 80 }] };
    expect(toldTo(plain, [rec(ROW, 420, '2026-12-01')], 'kg')).toBe(plain);
  });
  it('asks for the one that is missing', () => {
    const ask = (name: string, key: string) => askFor({ name, key }, 'kg');
    expect([ask('RowErg', ROW), ask('Back Squat', ONE_REP), ask('Back Squat', 'weight|3||'), ask('Pull-Up', 'reps|||'), ask('Push-Up', 'reps|2 min||'), ask('Run', 'distance|12 min||'), ask('Plank', 'hold|||'), ask('Wall Ball', 'time|100||'), ask('BikeErg', 'calories|10 min||')]).toEqual([
      'What is your best 2000 m row?', 'What is your best back squat?', 'What is your best 3 rep max back squat?', 'How many pull-ups can you do?', 'How many push-ups can you do in 2 min?', 'What is your best 12 min run?', 'What is your longest plank?', 'What is your best time for 100 wall balls?', 'How many calories is your best 10 min bike?',
    ]);
  });
  it('is listed from 100% to 50%', () => {
    const table = percentTable(ROW, 492, 'kg');
    expect(table.map((r) => r.pct)).toEqual([100, 95, 90, 85, 80, 75, 70, 65, 60, 55, 50]);
    expect(table.slice(0, 6).map((r) => r.value)).toEqual([492, 518, 547, 579, 615, 656]);
    expect(paceText(table[4]!.pace!, 500)).toBe('2:34 per 500 m');
    // The record itself, also when no plates make it: 176.5 lb.
    expect(percentTable(ONE_REP, toKg(176.5, 'lb'), 'lb').slice(0, 2).map((r) => toUnit(r.value, 'lb'))).toEqual([176.5, 170]);
    expect(percentTable(ONE_REP, 100, 'kg').slice(0, 4)).toEqual([100, 95, 90, 85].map((v) => ({ pct: v, value: v, pace: null })));
    expect(paceOf('reps|||', 20, 500)).toBeNull();
  });
});

describe('a lift over time', () => {
  const day = (n: number, kg: number, reps: number) => ({ day: `2026-12-0${n}`, kg, reps, planned: null });
  it('compares only sets with as many reps', () => {
    expect([liftChange([day(1, 95, 1), day(2, 55, 5), day(3, 100, 1), day(4, 57.5, 5)], 'kg'), liftChange([day(1, 60, 5), day(2, 57.5, 5)], 'kg'), liftChange([day(1, 100, 5), day(2, 105, 5)], 'lb')]).toEqual(['2.5 kg up', '2.5 kg down', '11 lb up']);
  });
  it('says nothing without one to compare with', () => {
    expect([liftChange([day(1, 95, 1), day(2, 57.5, 5)], 'kg'), liftChange([day(1, 95, 1)], 'kg'), liftChange([day(1, 95, 1), day(2, 95, 1)], 'kg')]).toEqual(['', '', '']);
  });
  it('counts the reps of a lift without a weight', () => {
    expect([liftChange([day(1, 0, 8), day(2, 0, 11)], 'kg'), liftChange([day(1, 0, 8), day(2, 0, 7)], 'kg')]).toEqual(['3 reps up', '1 rep down']);
  });
});
describe('plates', () => {
  it('go on each side, the heaviest first', () => {
    expect(platesFor(82.5, 'kg', 20)).toEqual([25, 5, 1.25]);
    expect(platesFor(82.5, 'kg', 15)).toEqual([25, 5, 2.5, 1.25]);
    expect(platesFor(20, 'kg', 20)).toEqual([]);
    expect(platesFor(15, 'kg', 20)).toBeNull();
    expect(platesFor(220, 'kg', 20)).toEqual([25, 25, 25, 25]);
    expect(platesFor(102.06, 'lb', 45)).toEqual([45, 45]);
    expect(platesFor(61.23, 'lb', 35)).toEqual([45, 5]);
  });
});
