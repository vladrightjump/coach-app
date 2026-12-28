import type { Exercise } from './types.ts';
import type { Format } from './format.ts';
import type { Goal } from './test.ts';
import { newId, type Item } from './workout.ts';

/** An exercise by its name in the starter library, how much of it, the men's weight in kilograms, and what a test of it finds out. */
type Move = readonly [name: string, amount: string, kg?: number | null, test?: Goal];
/** Without a format it is a test, with a result for each exercise. */
export type Ready = { name: string; about: string; format: Format | null; moves: readonly Move[]; note: string };

const OPEN = 'Weights are for Open men, sled included. Open women: Sled Push 102 kg, Sled Pull 78 kg, Farmers Carry 2 × 16 kg, Sandbag Lunge 10 kg, Wall Ball 4 kg. Farmers Carry is the weight in each hand.';
const stations = (part: 1 | 2): Move[] => [
  ['SkiErg', `${1000 / part} m`],
  ['Sled Push', `${50 / part} m`, 152],
  ['Sled Pull', `${50 / part} m`, 103],
  ['Burpee Broad Jump', `${80 / part} m`],
  ['RowErg', `${1000 / part} m`],
  ['Farmers Carry', `${200 / part} m`, 24],
  ['Sandbag Lunge', `${100 / part} m`, 20],
  ['Wall Ball', `${100 / part}`, 6],
];
const race = (part: 1 | 2) => stations(part).flatMap((s): Move[] => [['Run', `${1000 / part} m`], s]);
const time = (rounds: number | null = null): Format => ({ type: 'for_time', rounds, cap: null });

export const READY: { name: string; all: Ready[] }[] = [
  {
    name: 'HYROX',
    all: [
      { name: 'HYROX race', about: '8 × 1000 m run, a station after each', format: time(), moves: race(1), note: OPEN },
      { name: 'Half HYROX', about: '8 × 500 m run, half of each station', format: time(), moves: race(2), note: OPEN },
      { name: 'HYROX stations', about: 'All 8 stations, no running', format: time(), moves: stations(1), note: OPEN },
    ],
  },
  {
    name: 'CrossFit',
    all: [
      { name: 'Fran', about: '21-15-9 thrusters and pull-ups', format: time(), moves: [['Thruster', '21-15-9', 43], ['Pull-Up', '21-15-9']], note: '21 of each, then 15, then 9.\nWomen: 30 kg.' },
      { name: 'Cindy', about: 'AMRAP 20 min: 5 pull-ups, 10 push-ups, 15 squats', format: { type: 'amrap', minutes: 20 }, moves: [['Pull-Up', '5'], ['Push-Up', '10'], ['Air Squat', '15']], note: '' },
      { name: 'Helen', about: '3 rounds: 400 m run, 21 swings, 12 pull-ups', format: time(3), moves: [['Run', '400 m'], ['Kettlebell Swing', '21', 24], ['Pull-Up', '12']], note: 'Women: 16 kg.' },
      { name: 'Grace', about: '30 clean and jerks', format: time(), moves: [['Clean and Jerk', '30', 61]], note: 'Women: 43 kg.' },
      { name: 'Karen', about: '150 wall balls', format: time(), moves: [['Wall Ball', '150', 9]], note: 'Women: 6 kg.' },
      { name: 'Annie', about: '50-40-30-20-10 double unders and sit-ups', format: time(), moves: [['Double Under', '50-40-30-20-10'], ['Sit-Up', '50-40-30-20-10']], note: '50 of each, then 40, 30, 20 and 10.' },
      { name: 'Murph', about: 'Run, 100 pull-ups, 200 push-ups, 300 squats, run', format: time(), moves: [['Run', '1600 m'], ['Pull-Up', '100'], ['Push-Up', '200'], ['Air Squat', '300'], ['Run', '1600 m']], note: 'Split the pull-ups, push-ups and squats any way you like.\nWith a vest: 9 kg, women 6 kg.' },
      { name: 'Chelsea', about: 'EMOM 30 min: 5 pull-ups, 10 push-ups, 15 squats', format: { type: 'emom', every: 1, minutes: 30, turns: false }, moves: [['Pull-Up', '5'], ['Push-Up', '10'], ['Air Squat', '15']], note: '' },
      { name: 'Tabata squats', about: '8 rounds: 20 s work, 10 s rest', format: { type: 'tabata', rounds: 8, work: 20, rest: 10 }, moves: [['Air Squat', '']], note: '' },
    ],
  },
];

/** Fitness tests, for a Test section. */
export const TESTS: Ready[] = [
  { name: 'HYROX fitness test', about: 'Run, burpee broad jumps, lunges, row, push-ups and wall balls for time', format: time(), moves: [['Run', '1000 m'], ['Burpee Broad Jump', '50'], ['Stationary Lunge', '100'], ['RowErg', '1000 m'], ['Hand-Release Push-Up', '30'], ['Wall Ball', '100', 6]], note: 'On a treadmill, run at a 2% incline.\nWomen: 4 kg wall ball.' },
  { name: '1 rep max', about: 'Back squat, bench press and deadlift', format: null, moves: [['Back Squat', '1', null, 'weight'], ['Bench Press', '1', null, 'weight'], ['Deadlift', '1', null, 'weight']], note: '' },
  { name: '5000 m run', about: 'For time', format: null, moves: [['Run', '5000 m', null, 'time']], note: '' },
  { name: 'Cooper test', about: 'As far as possible in a 12 min run', format: null, moves: [['Run', '12 min', null, 'distance']], note: '' },
  { name: '2000 m row', about: 'For time', format: null, moves: [['RowErg', '2000 m', null, 'time']], note: '' },
  { name: '1000 m SkiErg', about: 'For time', format: null, moves: [['SkiErg', '1000 m', null, 'time']], note: '' },
  { name: 'Max pull-ups', about: 'One set, without coming off the bar', format: null, moves: [['Pull-Up', '', null, 'reps']], note: '' },
  { name: 'Push-ups in 2 minutes', about: 'As many as possible', format: null, moves: [['Push-Up', '2 min', null, 'reps']], note: '' },
  { name: 'Plank hold', about: 'As long as possible', format: null, moves: [['Plank', '', null, 'hold']], note: '' },
];

/** The exercises from the coach's own library. What isn't in it is told in the note, so nothing is lost. */
export function fill(ready: Ready, library: Pick<Exercise, 'id' | 'name' | 'synonyms'>[]): { items: Item[]; note: string } {
  const find = (name: string) => {
    const low = name.toLowerCase();
    return library.find((e) => e.name.toLowerCase() === low) ?? library.find((e) => e.synonyms.some((s) => s.toLowerCase() === low));
  };
  const items: Item[] = [];
  const missing: string[] = [];
  for (const [name, reps, kg = null, test] of ready.moves) {
    const e = find(name);
    if (e) items.push({ id: newId(), exercise_id: e.id, name: e.name, sets: null, reps, pct: null, kg, rest: null, ...(test ? { test } : {}) });
    else missing.push(`${reps ? `${reps} ` : ''}${name}${kg ? ` at ${kg} kg` : ''}`);
  }
  return { items, note: [missing.length ? `Also: ${missing.join(', ')}.` : '', ready.note].filter(Boolean).join('\n') };
}
