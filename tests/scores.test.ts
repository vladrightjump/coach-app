// What a section is scored by: what is entered, saved, read and compared.
import { describe, expect, it } from 'vitest';
import { benchmarkLines, readyBenchmarks, sectionOf, type BenchmarkResult } from '../src/lib/benchmarks.ts';
import { withFormat } from '../src/lib/format.ts';
import { loosen, spread } from '../src/lib/spread.ts';
import { ALL, answersOf, asksOf, bestLogged, byImproved, compare, fromTexts, hasTwoWays, headOf, improvedBy, inPlaces, loggedText, mainOf, moreText, scoreLine, sinceText, textsOf, toLog, usualScore, wasStopped, withAlso, withScore, type Kind, type Logged, type Value } from '../src/lib/scores.ts';
import type { PartDraft } from '../src/lib/workout.ts';

const draft = (more: Partial<PartDraft> = {}): PartDraft => ({ user_id: null, team_id: null, day: '2026-12-28', position: 1, kind: 'engine', name: 'Engine', note: '', minutes: 20, score: 'done', format: null, items: [], own_day: false, ...more });
const time = (seconds: number): Logged => ({ seconds, rounds: null, reps: null });
const stopped = (rounds: number, reps: number): Logged => ({ seconds: null, rounds, reps, capped: true });
const counted = (score: Logged['score'], value: number): Logged => ({ seconds: null, rounds: null, reps: null, score, value });
const CAPPED = draft({ score: 'time', format: { type: 'for_time', cap: 20 }, also: ['calories', 'heart_rate'] });

describe('what a section asks for', () => {
  it('starts with the main score, and says what is better', () => {
    expect([asksOf(CAPPED), asksOf(draft()), asksOf(draft({ score: 'time', also: ['time', 'feel'] }))]).toEqual([['time', 'calories', 'heart_rate'], [], ['time', 'feel']]);
    expect([headOf({ score: 'time' }), headOf({ score: 'time', better: 'more' }), headOf({ score: 'rounds' }), headOf({ score: 'words' })]).toEqual(['Time, less is better', 'Time, more is better', 'Rounds and reps, more is better', 'Words']);
  });
  it('changes without asking twice or for more than four others', () => {
    expect(withScore({ ...CAPPED, better: 'more' }, 'calories')).toMatchObject({ score: 'calories', better: null, also: ['heart_rate'], format: { cap: 20 } });
    expect(withAlso(CAPPED, 'time', true).also).toEqual(['calories', 'heart_rate']);
    const full = (['feel', 'words', 'watts'] as const).reduce((p, k) => withAlso(p, k, true), CAPPED);
    expect(full.also).toEqual(['calories', 'heart_rate', 'feel', 'words']);
    expect(withAlso(full, 'calories', false).also).toEqual(['heart_rate', 'feel', 'words']);
    expect(withFormat(draft({ score: 'time', better: 'more' }), { type: 'amrap', minutes: 10 })).toMatchObject({ score: 'rounds', better: null });
  });
  it('starts with the usual one of the coach, unless how it runs brings its own', () => {
    const usual = { usual_team: 'time', usual_person: 'weight' } as const;
    expect([usualScore({ user_id: null }, usual, null), usualScore({ user_id: 'u' }, usual, null), usualScore({ user_id: 'u' }, usual, { type: 'amrap', minutes: 10 }), usualScore({ user_id: 'u' }, { usual_team: null, usual_person: null }, null)]).toEqual(['time', 'weight', 'rounds', 'done']);
  });
  it('leaves tests alone, because they ask for a result of each exercise', () => {
    expect(usualScore({ user_id: 'u', kind: 'test' }, { usual_team: null, usual_person: 'weight' }, null)).toBe('done');
  });
  it('is told in a few words, and turns around only where that makes sense', () => {
    expect([scoreLine(draft({ score: 'time' })), scoreLine(draft({ score: 'time', also: ['calories'] })), scoreLine(CAPPED)]).toEqual(['Time', 'Time, and calories', 'Time, and 2 more']);
    expect(ALL.filter(hasTwoWays)).toEqual(['time', 'reps', 'centimeters', 'cadence']);
  });
  it('is never asked twice after another way to run it', () => {
    expect(withFormat(draft({ score: 'time', also: ['rounds', 'feel'] }), { type: 'amrap', minutes: 10 }).also).toEqual(['feel']);
  });
  it('travels with a copy, and stays the usual one in old templates', () => {
    const [copy] = spread(loosen([{ ...CAPPED, better: 'less', benchmark: 'b' }], '2026-12-28'), [{ user_id: 'u', team_id: null }], '2027-01-04', { next: () => 1, own: () => false });
    expect(copy!.draft).toMatchObject({ score: 'time', better: 'less', also: ['calories', 'heart_rate'], benchmark: 'b' });
  });
});

describe('a result', () => {
  it('is saved with all its columns and read back', () => {
    const row = toLog(CAPPED, { time: 978, calories: 212, heart_rate: 0, words: 'not asked' });
    expect(row).toEqual({ seconds: 978, rounds: null, reps: null, score: null, value: null, words: null, capped: false, more: { calories: 212 } });
    expect(answersOf(CAPPED, row)).toEqual({ time: 978, calories: 212 });
    expect([loggedText(row, 'kg'), moreText(row, 'kg')]).toEqual(['16:18', ['Calories 212 cal']]);
    const lift = toLog(draft({ score: 'weight' }), { weight: 82.5 });
    expect([lift, loggedText(lift, 'kg'), loggedText(lift, 'lb')]).toMatchObject([{ score: 'weight', value: 82.5, seconds: null }, '82.5 kg', '182 lb']);
    expect(toLog(draft({ score: 'words' }), { words: ' Felt fast ' })).toMatchObject({ score: 'words', words: 'Felt fast', value: null });
    expect(toLog(draft(), {})).toEqual({ seconds: null, rounds: null, reps: null, score: null, value: null, words: null, capped: false, more: {} });
  });
  it('gives rounds and reps instead of the time when the limit stopped it', () => {
    const row = toLog(CAPPED, { time: 978, rounds: { rounds: 3, reps: 10 }, calories: 240 }, true);
    expect(row).toMatchObject({ seconds: null, rounds: 3, reps: 10, capped: true, more: { calories: 240 } });
    expect([wasStopped(row), loggedText(row, 'kg'), answersOf(CAPPED, row)]).toEqual([true, '3 rounds + 10', { rounds: { rounds: 3, reps: 10 }, calories: 240 }]);
    expect(loggedText(stopped(0, 144), 'kg')).toBe('144 reps');
    // An older app saved a time over it.
    expect([wasStopped({ ...row, seconds: 1100 }), loggedText({ ...row, seconds: 1100 }, 'kg')]).toEqual([false, '18:20']);
  });
  it('stays readable when the coach asks for something else', () => {
    expect(loggedText(counted('calories', 212), 'kg')).toBe('212 cal');
    expect(mainOf(time(60))).toEqual({ kind: 'time', value: 60 });
    expect(answersOf(draft({ score: 'meters' }), counted('calories', 212))).toEqual({});
  });
});

describe('what is typed', () => {
  it('is read back for every kind as it was shown', () => {
    const all: Record<Kind, Value> = { time: 978, rounds: { rounds: 3, reps: 10 }, weight: 82.5, reps: 144, calories: 212, meters: 5000, centimeters: 45.5, watts: 210, cadence: 28, heart_rate: 168, feel: 4, words: 'Legs were heavy' };
    expect(Object.keys(all)).toEqual(ALL);
    for (const k of ALL) expect([k, fromTexts(k, textsOf(k, all[k], 'kg'), 'kg')]).toEqual([k, all[k]]);
    expect([textsOf('time', 65, 'kg'), textsOf('weight', 82.5, 'lb'), fromTexts('weight', ['182'], 'lb'), fromTexts('weight', ['82,5'], 'kg')]).toEqual([['1', '05'], ['182'], 82.55, 82.5]);
  });
  it('is nothing while empty, and wrong when it can not be true', () => {
    for (const k of ALL) expect([k, fromTexts(k, ['', ''], 'kg')]).toEqual([k, undefined]);
    expect([fromTexts('rounds', ['0', ''], 'kg'), fromTexts('rounds', ['', '12'], 'kg'), fromTexts('time', ['', '40'], 'kg')]).toEqual([undefined, { rounds: 0, reps: 12 }, 40]);
    expect([fromTexts('time', ['1', '75'], 'kg'), fromTexts('time', ['0', '00'], 'kg'), fromTexts('heart_rate', ['0'], 'kg'), fromTexts('feel', ['6'], 'kg'), fromTexts('calories', ['99999'], 'kg'), fromTexts('weight', ['8,5,1'], 'kg')]).toEqual([null, null, null, null, null, null]);
  });
});

describe('comparing', () => {
  it('ranks who finished before who was stopped, and ties share a place', () => {
    const people = [['Dan', stopped(3, 10)], ['Ana', time(700)], ['Ion', time(658)], ['Eva', time(700)], ['Leo', stopped(4, 0)]] as const;
    expect(inPlaces('time', null, people.map(([name, l]) => ({ name, level: 1, ...l }))).map((r) => `${r.place} ${r.name}`)).toEqual(['1 Ion', '2 Ana', '2 Eva', '4 Leo', '5 Dan']);
    expect(inPlaces('watts', null, [{ name: 'A', level: 2, ...counted('watts', 200) }, { name: 'B', level: 1, ...counted('watts', 100) }]).map((r) => [r.name, r.place])).toEqual([['B', 1], ['A', 1]]);
  });
  it('turns around when less is better', () => {
    expect([compare('reps', null, counted('reps', 5), counted('reps', 9)), compare('reps', 'less', counted('reps', 5), counted('reps', 9)), compare('time', 'more', time(60), time(90))].map(Math.sign)).toEqual([1, -1, 1]);
    expect(bestLogged('time', null, [time(90), time(60), time(70)])).toEqual(time(60));
  });
  it('says how it changed', () => {
    const rounds = (n: number, reps: number): Logged => ({ seconds: null, rounds: n, reps });
    expect([sinceText('time', time(978), time(1004), 'kg'), sinceText('time', time(978), time(900), 'kg'), sinceText('weight', counted('weight', 102.5), counted('weight', 100), 'kg'), sinceText('rounds', rounds(7, 0), rounds(6, 12), 'kg'), sinceText('rounds', rounds(7, 0), rounds(7, 3), 'kg'), sinceText('calories', counted('calories', 5), counted('calories', 5), 'kg'), sinceText('time', time(5), null, 'kg'), sinceText('time', time(700), stopped(3, 0), 'kg')])
      .toEqual(['26 s faster', '1:18 slower', '2.5 kg more', '1 round more', '3 reps less', 'Same as last time', 'First time', 'Finished for the first time']);
    expect([improvedBy('time', null, time(90), time(100)), improvedBy('time', null, time(100), time(90)), improvedBy('rounds', null, rounds(7, 0), rounds(7, 0)), improvedBy('time', null, time(9), null), improvedBy('time', null, time(9), stopped(1, 0))]).toEqual([10, -10, 0, null, null]);
  });
});

it('orders people by how much better they got, with shared places', () => {
  const row = (name: string, seconds: number, before: number | null) => ({ ...time(seconds), name, before: before === null ? null : time(before) });
  const rows = [row('A', 900, null), row('B', 800, 805), row('C', 800, 860), row('D', 1000, 990), row('E', 700, null), row('F', 600, 605)];
  expect(byImproved('time', null, rows).map((r) => `${r.place}${r.name}`)).toEqual(['1C', '2B', '2F', '4D', '5A', '5E']);
});

describe('benchmarks', () => {
  const result = (user_id: string, day: string, seconds: number, more: Partial<BenchmarkResult> = {}): BenchmarkResult => ({ user_id, day, seconds, rounds: null, reps: null, value: null, capped: false, score: 'time', better: null, benchmark: 'b1', name: 'Friday chipper', part_id: day, ...more });
  it('have the best and the last result of everyone, under their last name', () => {
    const [chipper, test] = benchmarkLines([result('dan', '2026-12-04', 1682, { name: 'The long one' }), result('dan', '2026-11-06', 1660), result('eva', '2026-11-06', 1755), result('eva', '2026-10-01', 90, { score: 'calories' }), result('eva', '2026-09-01', 3000, { benchmark: null, name: 'My race ' })]);
    expect([chipper!.name, chipper!.people.map((p) => [p.userId, p.best.seconds, p.now.seconds, p.before?.seconds, p.all.length])]).toEqual(['The long one', [['dan', 1660, 1682, 1660, 2], ['eva', 1755, 1755, undefined, 1]]]);
    expect([test!.benchmark, test!.name]).toEqual([null, 'My race']);
  });
  it('never compare results of different versions', () => {
    const lines = benchmarkLines([
      result('dan', '2026-10-01', 1700), result('dan', '2026-11-01', 1500, { version: 'v2', version_name: 'Easier' }),
      // The same version in a section that was written again, and one that got another name.
      result('dan', '2026-12-01', 1450, { version: 'v9', version_name: 'easier ' }), result('dan', '2026-12-08', 1440, { version: 'v9', version_name: 'Light' }), result('eva', '2026-12-02', 1900, { version: 'main', version_name: 'As written' }),
    ]);
    expect(lines.map((l) => [l.version, l.people.map((p) => [p.userId, p.all.map((r) => r.seconds)])])).toEqual([['Light', [['dan', [1500, 1450, 1440]]]], ['As written', [['eva', [1900]], ['dan', [1700]]]]]);
    expect(new Set(lines.map((l) => l.id)).size).toBe(2);
  });
  it('never compare two tests that are only called "Test"', () => {
    const test = (day: string, name: string) => result('eva', day, 600, { benchmark: null, name });
    expect(benchmarkLines([test('2026-10-01', 'Test'), test('2026-11-01', 'Test'), test('2026-10-02', '2 km run'), test('2026-11-02', '2 KM run ')]).map((l) => [l.name, l.people[0]!.all.length])).toEqual([['2 KM run', 2], ['Test', 1], ['Test', 1]]);
  });
  it('are ready-made when they have a result to compare', () => {
    const all = readyBenchmarks([{ id: 'x', name: 'Thruster', synonyms: [] }]);
    expect(all.map((b) => b.name)).toEqual(['HYROX race', 'Half HYROX', 'HYROX stations', 'Fran', 'Cindy', 'Helen', 'Grace', 'Karen', 'Annie', 'Murph', 'HYROX fitness test']);
    expect(sectionOf(all.find((b) => b.id === 'Fran')!)).toMatchObject({ offset: 0, benchmark: 'Fran', score: 'time', format: { type: 'for_time' }, items: [{ exercise_id: 'x' }] });
  });
});
