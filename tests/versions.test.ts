import { describe, expect, it } from 'vitest';
import { loosen, spread } from '../src/lib/spread.ts';
import { setsText } from '../src/lib/done.ts';
import { asDone, liftLines, resultOf, setRows } from '../src/lib/result.ts';
import { addVersion, changeVersion, didVersion, inEach, inVersion, isGone, logged, MAIN, offered, removeVersion, startedIn, versionFor, versionName, versionsOf } from '../src/lib/versions.ts';
import type { Exercise } from '../src/lib/types.ts';
import { finished, inPlanOf, isEmpty, isFor, type Item, type Part, type PartDraft, type PartLog, type SetLog } from '../src/lib/workout.ts';

const item = (id: string, name = 'Back Squat'): Item => ({ id, exercise_id: name, name, sets: 3, reps: '5', pct: null, kg: null, rest: null });
const plain: Part = { id: 'p', workspace_id: 'ws', user_id: null, team_id: 'a', day: '2027-01-04', position: 1, kind: 'engine', name: 'Engine', note: '', minutes: 20, score: 'time', format: null, items: [item('m')], own_day: false };
const part: Part = { ...plain, versions: [{ id: MAIN, name: 'As written', about: '' }, { id: 'v1', name: 'Easier', about: 'New to barbells', items: [item('e')] }, { id: 'v2', name: 'Hardest', about: '', items: [item('h')] }] };

it('a section with one version is as it always was', () => {
  expect(versionsOf(plain)).toEqual([{ id: MAIN, name: 'As written', about: '', items: plain.items }]);
  expect(inVersion(plain, 'v1')).toBe(plain);
  expect(offered(plain, { version: 'v1', version_name: 'Easier' })).toBe(MAIN);
});
it('each version has its own exercises and shares the rest', () => {
  expect(versionsOf(part).map((v) => v.items[0]!.id)).toEqual(['m', 'e', 'h']);
  expect(inVersion(part, 'v1')).toEqual({ ...part, items: [item('e')] });
  expect(inVersion(part, 'gone').items).toBe(part.items);
});
it('offers the one they did last, by its id or its name', () => {
  expect(offered(part, null)).toBe(MAIN);
  expect(offered(part, { version: 'v2', version_name: 'Hardest' })).toBe('v2');
  expect(offered(part, { version: 'other', version_name: ' easier' })).toBe('v1');
  expect(offered(part, { version: 'other', version_name: 'Medium' })).toBe(MAIN);
  expect(offered(part, { version: MAIN, version_name: 'Easier' })).toBe('v1');
});
it('shows the one they finished, then the one they started, then the offer', () => {
  const last = { version: 'v2', version_name: 'Hardest' };
  expect(versionFor(part, { last })).toBe('v2');
  expect(versionFor(part, { last, sets: [{ part_id: 'p', item_id: 'e' }] })).toBe('v1');
  expect(versionFor(part, { last, sets: [{ part_id: 'p', item_id: 'e' }], log: {} })).toBe(MAIN);
  expect(startedIn(part, [{ part_id: 'other', item_id: 'e' }])).toBeNull();
});
it('still knows the name of a version that was taken away', () => {
  expect(versionName(part, { version: 'v1', version_name: 'Old name' })).toBe('Easier');
  expect(versionName(plain, { version: 'v1', version_name: 'Easier' })).toBe('Easier');
  expect([versionName(plain, {}), versionName(part, {})]).toEqual(['', 'As written']);
});
it('are added as copies, changed and taken away', () => {
  const { id: _id, workspace_id: _ws, ...draft } = plain;
  const two = addVersion(draft as PartDraft);
  expect(versionsOf(two).map((v) => v.name)).toEqual(['As written', 'Easier']);
  expect(versionsOf(two)[1]!.items[0]).toMatchObject({ name: 'Back Squat' });
  expect(versionsOf(two)[1]!.items[0]!.id).not.toBe('m');
  const three = addVersion(two);
  expect(versionsOf(three).map((v) => v.name)).toEqual(['As written', 'Easier', 'Harder']);
  expect(addVersion(three)).toBe(three);
  const second = versionsOf(three)[1]!.id;
  expect(versionsOf(changeVersion(three, second, { about: 'New', items: [] }))[1]).toMatchObject({ name: 'Easier', about: 'New', items: [] });
  const main = changeVersion(three, MAIN, { name: 'Strong', items: [item('x')] });
  expect([main.items[0]!.id, main.versions![0]]).toEqual(['x', { id: MAIN, name: 'Strong', about: '' }]);
  expect(versionsOf(removeVersion(three, second)).map((v) => v.name)).toEqual(['As written', 'Harder']);
  expect(removeVersion(two, second).versions).toEqual([]);
});
it('are copied with new exercises, so results never mix', () => {
  const [made] = spread(loosen([part], part.day), [{ user_id: null, team_id: 'b' }], '2027-01-11', { next: () => 1, own: () => false });
  expect(versionsOf(made!.draft).map((v) => [v.id, v.name, v.items.length])).toEqual([[MAIN, 'As written', 1], ['v1', 'Easier', 1], ['v2', 'Hardest', 1]]);
  expect(versionsOf(made!.draft).flatMap((v) => v.items.map((i) => i.id)).some((i) => ['m', 'e', 'h'].includes(i))).toBe(false);
});

it('a section for several teams is in the plan of each', () => {
  const teams = [{ id: 'a', people: ['dan', 'eva'] }, { id: 'b', people: ['eva', 'ion'] }];
  const both = { ...plain, also_teams: ['b'] };
  expect(['dan', 'eva', 'ion', 'out'].map((p) => isFor(both, p, teams))).toEqual([true, true, true, false]);
  expect(['dan', 'eva', 'ion'].map((p) => isFor(plain, p, teams))).toEqual([true, true, false]);
  expect([{ user_id: null, team_id: 'a' }, { user_id: null, team_id: 'b' }, { user_id: null, team_id: 'c' }, { user_id: null, team_id: null }].map((t) => inPlanOf(both, t))).toEqual([true, true, false, false]);
  expect([inPlanOf({ ...plain, team_id: null, user_id: 'dan' }, { user_id: 'dan', team_id: null }), inPlanOf({ ...plain, team_id: null }, { user_id: null, team_id: null })]).toEqual([true, true]);
});

describe('what someone did in their version', () => {
  const exercises = new Map(['Back Squat', 'Goblet Squat'].map((name) => [name, { id: name, name, measure: 'weight_reps' } as Exercise]));
  const easier: Item = { ...item('e', 'Goblet Squat'), sets: 2, kg: 16 };
  const lifts: Part = { ...part, score: 'done', versions: [part.versions![0]!, { ...part.versions![1]!, items: [easier] }] };
  const log = (more: Partial<PartLog> = {}) => ({ part_id: 'p', user_id: 'dan', day: plain.day, seconds: null, rounds: null, reps: null, ...more }) as PartLog;
  const set = (set_no: number, kg: number): SetLog => ({ workspace_id: 'ws', part_id: 'p', user_id: 'dan', item_id: 'e', set_no, exercise_id: 'Goblet Squat', day: plain.day, kg, reps: 5, planned_kg: 16, done_at: '' });
  const about = { best: new Map<string, number>(), unit: 'kg' as const, body: null };
  const easy = { version: 'v1', version_name: 'Easier' };
  it('is counted from its own exercises', () => {
    expect(setsText(lifts, 'dan', [set(1, 16)], exercises)).toBe('1 of 2 sets');
    expect(resultOf(lifts, 'dan', { logs: [], sets: [set(1, 16)] }, exercises, 'kg')).toBe('1 of 2 sets');
    expect(resultOf(lifts, 'dan', { logs: [log(easy)], sets: [set(1, 16), set(2, 18)] }, exercises, 'kg')).toBe('16, 18 kg');
    expect(asDone(lifts, 'dan', { logs: [log(easy)], sets: [] }, exercises).items).toEqual([easier]);
    expect(asDone(lifts, 'eva', { logs: [log(easy)], sets: [set(1, 16)] }, exercises).items).toBe(lifts.items);
    expect([didVersion(lifts, { log: log(easy), sets: [] }), didVersion(lifts, { sets: [set(1, 16)] }), didVersion(lifts, { sets: [] }), didVersion(plain, { log: log(), sets: [] })]).toEqual(['Easier', 'Easier', '', '']);
  });
  it('stays after the coach takes the version away', () => {
    const one = removeVersion(lifts, 'v1');
    const rows = { logs: [log(easy)], sets: [set(1, 16), set(2, 18)] };
    expect([isGone(one, log(easy)), isGone(one, log()), isGone(lifts, log(easy))]).toEqual([true, false, false]);
    expect(resultOf(one, 'dan', rows, exercises, 'kg')).toBe('16, 18 kg');
    const did = asDone(one, 'dan', rows, exercises);
    expect(did.items.map((i) => i.name)).toEqual(['Goblet Squat']);
    expect(setRows(did.items[0]!, rows.sets, about)).toEqual([{ no: 1, planned: '16 kg', lifted: '5 × 16 kg' }, { no: 2, planned: '16 kg', lifted: '5 × 18 kg' }]);
    expect(liftLines(did, 'dan', rows, about)).toEqual(['Planned 16 kg']);
    expect(logged(one, 'v1', log(easy))).toEqual(easy);
  });
});
it('runs another way in every version', () => {
  const both = inEach(part, (p) => ({ ...p, score: 'done' as const, items: p.items.map((i) => ({ ...i, sets: null })) }));
  expect(both.score).toBe('done');
  expect(versionsOf(both).map((v) => [v.items[0]!.id, v.items[0]!.sets])).toEqual([['m', null], ['e', null], ['h', null]]);
});
it('is saved with a name for each, and is not empty while one has exercises', () => {
  const { id: _id, workspace_id: _ws, ...draft } = changeVersion(changeVersion({ ...part, items: [] }, 'v1', { name: '  ' }), 'v2', { about: ' Strong ' });
  expect(finished(draft).versions!.map((v) => [v.name, v.about])).toEqual([['As written', ''], ['Version 2', 'New to barbells'], ['Hardest', 'Strong']]);
  expect(isEmpty({ ...draft, name: '' })).toBe(false);
});
