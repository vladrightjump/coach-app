import { formatOf } from './format.ts';
import type { Exercise } from './types.ts';
import { toUnit, weight, type Unit } from './units.ts';
import { amountOf, clock, itemFrom, prescription, withUnit, type Item, type Line, type Part, type SetLog } from './workout.ts';

/** What a test finds out. How much is asked for stays in the reps of the exercise, such as "2000 m" or "12 min". */
export const GOALS = ['weight', 'reps', 'time', 'distance', 'calories', 'hold'] as const;
export type Goal = (typeof GOALS)[number];
export const GOAL_NAMES: Record<Goal, string> = { weight: 'Heaviest weight', reps: 'Most reps', time: 'Fastest time', distance: 'Longest distance', calories: 'Most calories', hold: 'Longest hold' };
export const GOAL_HINTS: Record<Goal, string> = {
  weight: 'Such as a 1 rep max',
  reps: 'With or without a time limit',
  time: 'For a set distance or number of reps',
  distance: 'In a set number of minutes',
  calories: 'In a set number of minutes',
  hold: 'How long they can stay there',
};
/** How much is asked for, until the coach changes it. */
const START: Record<Goal, string> = { weight: '1', reps: '', time: '', distance: '12 min', calories: '10 min', hold: '' };

/** True when each exercise of a test has its own result. A test with a format has one for all of it. */
export const isTest = (p: Pick<Part, 'kind' | 'format' | 'score'>) => p.kind === 'test' && !formatOf(p);

export function goalsOf(exercise: Pick<Exercise, 'measure'> | undefined): Goal[] {
  if (!exercise) return [...GOALS];
  return exercise.measure === 'distance_time' ? ['time', 'distance', 'calories'] : ['weight', 'reps', 'time', 'hold'];
}

/** The exercise as a test, from what the coach typed: "run 12 min" is about the distance, "run 5000 m" about the time. */
export function testFrom(exercise: Pick<Exercise, 'id' | 'name' | 'measure'>, line: Line): Item {
  const typed = line.reps ?? '';
  const limited = amountOf(typed).unit === 'min';
  const cardio = exercise.measure === 'distance_time';
  const test: Goal = cardio ? (limited ? 'distance' : 'time') : exercise.measure === 'time' ? 'hold' : limited || exercise.measure === 'reps' ? 'reps' : 'weight';
  const reps = limited ? typed : cardio ? withUnit(typed || '1000', 'm') : START[test];
  // A test is one line, so sets typed one by one have no place in it.
  return { ...itemFrom(exercise, { ...line, plan: undefined }), sets: null, rest: null, pct: null, kg: test === 'reps' ? line.kg : null, test, reps };
}
/** Another goal for the same exercise. */
export const withGoal = (test: Goal, cardio: boolean): Partial<Item> => ({ test, reps: test === 'time' && cardio ? '1000 m' : START[test], ...(hasLoad(test) ? {} : { pct: null, kg: null }) });
/** A heaviest weight is the result, and nobody carries one on a machine. */
export const hasLoad = (test: Goal) => test === 'reps' || test === 'time' || test === 'hold';

type Asked = Pick<Item, 'reps' | 'kg' | 'pct'> & { test: Goal };
/** The same for every coach who asks the same, so results can be compared: "weight|1||" is a 1 rep max. */
export function keyOf({ test, reps, kg, pct }: Asked): string {
  const { amount, unit } = amountOf(reps);
  const asked = unit ? withUnit(amount.replace(/\s/g, ''), unit) : amount.trim().toLowerCase().slice(0, 30);
  return [test, asked, kg ?? '', pct ?? ''].join('|');
}
/** Reads it back, to say what was tested. */
export function lineOf(key: string, unit: Unit): string {
  const [test, reps = '', kg, pct] = key.split('|');
  return prescription({ id: '', exercise_id: '', name: '', sets: null, rest: null, test: test as Goal, reps, kg: kg ? Number(kg) : null, pct: pct ? Number(pct) : null }, undefined, unit);
}

export const goalOf = (key: string) => key.split('|')[0] as Goal;
/** Results are kept in kilograms, reps, seconds, meters and calories. */
export function valueText(goal: Goal, value: number, unit: Unit): string {
  if (goal === 'weight') return weight(value, unit);
  if (goal === 'time' || goal === 'hold') return clock(value);
  return `${value} ${goal === 'distance' ? 'm' : goal === 'calories' ? 'cal' : value === 1 ? 'rep' : 'reps'}`;
}
/** "5 kg up" or "0:08 faster" than the time before. */
export function changeText(goal: Goal, now: number, before: number, unit: Unit): string {
  const shown = (v: number) => (goal === 'weight' ? toUnit(v, unit) : v);
  const by = Math.round((shown(now) - shown(before)) * 100) / 100;
  if (!by) return 'Same as last time';
  const much = goal === 'weight' ? `${Math.abs(by)} ${unit}` : valueText(goal, Math.abs(by), unit);
  return `${much} ${goal === 'time' ? (by < 0 ? 'faster' : 'slower') : goal === 'hold' ? (by > 0 ? 'longer' : 'shorter') : by > 0 ? 'up' : 'down'}`;
}

export type Tested = { exerciseId: string; key: string; results: { day: string; value: number }[] };
/** Every test someone did, each with its results from the first to the latest. The latest test comes first. */
export function testsOf(sets: SetLog[]): Tested[] {
  const all = new Map<string, Tested>();
  for (const s of sets.filter((x) => x.test && x.value).toSorted((a, b) => a.day.localeCompare(b.day) || a.done_at.localeCompare(b.done_at))) {
    const id = `${s.exercise_id}|${s.test}`;
    const one = all.get(id) ?? { exerciseId: s.exercise_id, key: s.test!, results: [] };
    all.set(id, one);
    one.results.push({ day: s.day, value: s.value! });
  }
  return [...all.values()].sort((a, b) => b.results.at(-1)!.day.localeCompare(a.results.at(-1)!.day));
}
/** The result before this day in the same test. */
export const lastResult = (sets: SetLog[], exerciseId: string, key: string, day: string): number | null =>
  sets.filter((s) => s.exercise_id === exerciseId && s.test === key && s.day < day && s.value).toSorted((a, b) => b.day.localeCompare(a.day))[0]?.value ?? null;
