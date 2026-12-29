import { dayMonth, iso, monday, today } from './days.ts';
import type { Op, Row } from './outbox.ts';
import { changeText, GOALS, goalOf, keyOf, valueText, type Goal } from './test.ts';
import type { Exercise } from './types.ts';
import { toPlates, toUnit, weight, type Unit } from './units.ts';
import { amountOf, clock, recordWords, type AmountUnit, type From, type Item, type Part, type Best, type PlanSet, type SetLog, type Top } from './workout.ts';

/** One result in the history of someone. Kilograms, reps, seconds, meters or calories, by its key. */
export type Rec = {
  id: string;
  workspace_id: string;
  user_id: string;
  exercise_id: string;
  /** What was measured, as in a test: "weight|1||" is a 1 rep max, "time|2000 m||" a time over 2000 meters. */
  key: string;
  value: number;
  day: string;
  /** The test it comes from. Null when someone typed it in. */
  part_id: string | null;
  item_id: string | null;
  set_no: number | null;
  /** Someone said that this is their best now, also when it is less than before. */
  set_best: boolean;
  created_at: string;
};
/** The most someone can lift once. `best_lifts` has the same number, and percentages in the plan use it. */
export const ONE_REP = 'weight|1||';
/** The key of what an exercise asks for. A heaviest weight without a number is one rep. */
export const recordKey = (asked: Parameters<typeof keyOf>[0]) => { const key = keyOf(asked); return key === 'weight|||' ? ONE_REP : key; };

const lessIsBetter = (key: string) => goalOf(key) === 'time';
export const isBetter = (key: string, a: number, b: number) => (lessIsBetter(key) ? a < b : a > b);
/** "14 December", with the year when it isn't this one. */
export const dayText = (day: string, now = today()) => `${dayMonth(day)}${day.slice(0, 4) === now.slice(0, 4) ? '' : ` ${day.slice(0, 4)}`}`;
const inTime = (a: Rec, b: Rec) => a.day.localeCompare(b.day) || Date.parse(a.created_at) - Date.parse(b.created_at);
/** The 1 rep max a history gives: what someone said last, or anything higher since. A result from a day before that doesn't count, also when it is told later. The database counts the same way. */
export function bestFrom(all: Rec[]): number | null {
  const lifts = all.filter((r) => r.key === ONE_REP && r.value >= 1 && r.value <= 1000);
  const said = lifts.filter((r) => r.set_best).toSorted((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at)).at(-1);
  const counted = said ? lifts.filter((r) => Date.parse(r.created_at) >= Date.parse(said.created_at) && r.day >= said.day) : lifts;
  return counted.length ? Math.max(...counted.map((r) => r.value)) : null;
}
/** The bests that were said on this phone and wait to be sent. The database puts each in the history. */
export const saidBests = (waiting: Op[]): Rec[] =>
  waiting.filter((o) => o.table === 'best_lifts' && o.kind === 'save').map(({ row }) => {
    const { workspace_id, user_id, exercise_id, kg, updated_at } = row as Best;
    return { id: '', workspace_id, user_id, exercise_id, key: ONE_REP, value: kg, day: iso(new Date(updated_at)), part_id: null, item_id: null, set_no: null, set_best: true, created_at: updated_at };
  });
/** The best of one kind of result. It is what a percentage counts from. */
export function bestValue(all: Rec[], exerciseId: string, key: string): number | null {
  const same = all.filter((r) => r.exercise_id === exerciseId && r.key === key);
  if (key === ONE_REP) return bestFrom(same);
  return same.reduce<number | null>((best, r) => (best === null || isBetter(key, r.value, best) ? r.value : best), null);
}

/** One record with everything before it, for one person. */
export type RecordLine = { id: string; exerciseId: string; key: string; /** From the first to the latest. */ all: Rec[]; now: Rec; before: Rec | null; best: number };
/** Every record of one person, the latest first. */
export function linesOf(records: Rec[]): RecordLine[] {
  const groups = new Map<string, Rec[]>();
  for (const r of records.toSorted(inTime)) groups.set(`${r.exercise_id}|${r.key}`, [...(groups.get(`${r.exercise_id}|${r.key}`) ?? []), r]);
  return [...groups].map(([id, all]) => {
    const now = all.at(-1)!;
    return { id, exerciseId: now.exercise_id, key: now.key, all, now, before: all.at(-2) ?? null, best: bestValue(all, now.exercise_id, now.key) ?? now.value };
  }).sort((a, b) => inTime(b.now, a.now));
}
/** "6 s faster" or "2.5 kg up" since the one before. Nothing for the first one. */
export const sinceLast = ({ key, now, before }: RecordLine, unit: Unit) => (before ? changeText(goalOf(key), now.value, before.value, unit) : '');
/** True when the latest result is from this week and better than everything before it. */
export const isNew = ({ key, all, now }: RecordLine, day = today()) => now.day >= monday(day) && all.length > 1 && all.slice(0, -1).every((r) => isBetter(key, now.value, r.value));

/** How a lift changed since the first day with as many reps in its best set, because one heavy rep says nothing about sets of five. Nothing without such a day, or when it is the same. */
export function liftChange(days: Top[], unit: Unit): string {
  const now = days.at(-1);
  const weighted = days.some((d) => d.kg > 0);
  const first = now && days.find((d) => !weighted || d.reps === now.reps);
  const by = !now || !first ? 0 : weighted ? Math.round((toUnit(now.kg, unit) - toUnit(first.kg, unit)) * 100) / 100 : now.reps - first.reps;
  return by ? changeText(weighted ? 'weight' : 'reps', weighted ? now!.kg : now!.reps, weighted ? first!.kg : first!.reps, unit) : '';
}

export const GROUPS = [{ id: 'lifts', name: 'Lifts' }, { id: 'engine', name: 'Running and ergs' }, { id: 'gymnastics', name: 'Gymnastics' }, { id: 'benchmarks', name: 'Benchmarks' }] as const;
export type Group = (typeof GROUPS)[number]['id'];
/** Where a record stands in the list. Benchmarks are whole sections, so they come from `lib/benchmarks.ts`. */
export const groupOf = (key: string, exercise: Pick<Exercise, 'measure'> | undefined): Exclude<Group, 'benchmarks'> =>
  goalOf(key) === 'weight' || exercise?.measure === 'weight_reps' ? 'lifts' : exercise?.measure === 'distance_time' ? 'engine' : 'gymnastics';

/** How much a record is over: 2000 m, or 12 minutes. */
function askedOf(key: string): { goal: Goal; amount: number | null; unit: AmountUnit | null } {
  const [, asked = ''] = key.split('|');
  return { goal: goalOf(key), ...read(asked) };
}
const read = (text: string) => {
  const { amount, unit } = amountOf(text);
  const [, minutes, seconds] = /^(\d+):(\d+)/.exec(amount) ?? [];
  const n = minutes ? Number(minutes) + Number(seconds) / 60 : Number.parseFloat(amount.replace(',', '.'));
  return { amount: unit && n > 0 ? n : null, unit };
};
const isTime = (unit: AmountUnit | null): unit is 'min' | 's' => unit === 'min' || unit === 's';
const inSeconds = (amount: number, unit: AmountUnit | null) => (unit === 'min' ? amount * 60 : amount);

/** "Back Squat", "Back Squat, 3 rep max", "RowErg, 2000 m" or "Push-Up, 2 min". */
export function recordTitle(name: string, key: string, unit: Unit): string {
  const [, asked = '', kg, pct] = key.split('|');
  const much = goalOf(key) === 'weight' ? (key === ONE_REP ? '' : `${asked} rep max`) : amountOf(asked).unit === 'reps' ? `${asked} reps` : asked;
  return [name, much, kg ? `at ${weight(Number(kg), unit)}` : pct ? `at ${pct}%` : ''].filter(Boolean).join(', ');
}
export const recordText = (key: string, value: number, unit: Unit) => valueText(goalOf(key), value, unit);

/** The distance a pace is told for: 500 m on a rower or a ski machine, 1 km for the rest. */
export const paceOver = (exerciseName: string) => (/\b(row|ski)/i.test(exerciseName) ? 500 : 1000);
/** Seconds for each meter, when a record is about a distance. */
function secondsPerMeter(key: string, value: number): number | null {
  const { goal, amount, unit } = askedOf(key);
  if (!amount) return null;
  if (goal === 'time' && unit === 'm') return value / amount;
  return goal === 'distance' && isTime(unit) ? inSeconds(amount, unit) / value : null;
}
/** The pace of a record, in seconds for 500 m or 1 km. Null when it isn't about a distance. */
export function paceOf(key: string, value: number, over: number): number | null {
  const each = secondsPerMeter(key, value);
  return each === null ? null : each * over;
}
/** "2:11 per 500 m" or "4:58 per km". */
export const paceText = (seconds: number, over: number) => `${clock(Math.round(seconds))} per ${over === 1000 ? 'km' : `${over} m`}`;

/** A part of a record. For a time it is a part of the speed, so 80% of 7:00 is 8:45. Reps round down and never below one, and weights to what fits on a bar. */
export function partOf(key: string, value: number, pct: number, unit: Unit): number {
  const goal = goalOf(key);
  const part = (value * pct) / 100;
  if (goal === 'weight') return toPlates(part, unit);
  if (goal === 'time') return Math.round((value * 100) / pct);
  return Math.max(1, goal === 'reps' ? Math.floor(part + 1e-9) : Math.round(part));
}
export type PercentRow = { pct: number; value: number; /** Seconds for `over` meters. Null when it isn't about a distance. */ pace: number | null };
export const PERCENTS = Array.from({ length: 11 }, (_, i) => 100 - i * 5);
/** From 100%, which is the record itself, down to 50%. */
export const percentTable = (key: string, value: number, unit: Unit, over = 500): PercentRow[] =>
  PERCENTS.map((pct) => { const pace = paceOf(key, value, over); return { pct, value: pct === 100 ? value : partOf(key, value, pct, unit), pace: pace && (pace * 100) / pct }; });

/** Bars and plates of a usual gym, in the unit written on them. */
export const BARS: Record<Unit, number[]> = { kg: [20, 15], lb: [45, 35] };
const PLATES: Record<Unit, number[]> = { kg: [25, 20, 15, 10, 5, 2.5, 1.25], lb: [45, 35, 25, 10, 5, 2.5] };
/** The plates on each side of the bar, the heaviest first, for a weight in kilograms. Null when the bar alone is heavier. */
export function platesFor(kg: number, unit: Unit, bar: number): number[] | null {
  let side = (toUnit(toPlates(kg, unit), unit) - bar) / 2;
  if (side < 0) return null;
  const plates: number[] = [];
  for (const plate of PLATES[unit]) for (; side >= plate; side -= plate) plates.push(plate);
  return plates;
}

/** What a part of a record comes to for one person. */
export type Aim =
  | { is: 'weight'; kg: number }
  | { is: 'time'; /** Null when the plan says how long, so only the pace is left. */ seconds: number | null; /** Seconds for `over` meters. */ pace: number | null; over: number }
  | { is: 'amount'; amount: number; unit: 'reps' | 'm' | 'cal' }
  | { is: 'hold'; seconds: number };
/** Turns "500 m at 85% of a 2000 m row" into this person's own time and pace. Null when the two can't be compared, such as calories with a distance. */
export function aimFrom({ key, name }: Pick<From, 'key' | 'name'>, value: number, pct: number, reps: string, unit: Unit): Aim | null {
  const { goal, amount: over, unit: per } = askedOf(key);
  if (goal === 'weight') return { is: 'weight', kg: partOf(key, value, pct, unit) };
  if (goal === 'hold') return { is: 'hold', seconds: partOf(key, value, pct, unit) };
  if (goal === 'reps') return { is: 'amount', amount: partOf(key, value, pct, unit), unit: 'reps' };
  const set = read(reps);
  const each = secondsPerMeter(key, value);
  const meters = paceOver(name);
  // A set over exactly that distance has said it already.
  const pace = each !== null && !(set.unit === 'm' && set.amount === meters) ? (each * meters * 100) / pct : null;
  const time = (seconds: number): Aim => ({ is: 'time', seconds: Math.round((seconds * 100) / pct), pace, over: meters });
  if (goal === 'time') {
    if (!set.amount) return time(value);
    if (over && set.unit === per) return time((value * set.amount) / over);
    return isTime(set.unit) && pace !== null ? { is: 'time', seconds: null, pace, over: meters } : null;
  }
  const counted = goal === 'distance' ? 'm' : 'cal';
  if (!set.amount) return { is: 'amount', amount: partOf(key, value, pct, unit), unit: counted };
  if (!over || !isTime(per)) return null;
  if (set.unit === counted) return time((inSeconds(over, per) * set.amount) / value);
  return isTime(set.unit) ? { is: 'amount', amount: Math.max(1, Math.round((value * pct * inSeconds(set.amount, set.unit)) / (100 * inSeconds(over, per)))), unit: counted } : null;
}
/** The same for one set of an exercise. Null when it doesn't count from a record, or this person doesn't have that one yet. */
export function aimOf(item: Pick<Item, 'from'>, set: PlanSet, records: Rec[], unit: Unit): Aim | null {
  if (set.by !== 'record' || set.load === null || !item.from) return null;
  const value = bestValue(records, item.from.exercise_id, item.from.key);
  return value === null ? null : aimFrom(item.from, value, set.load, set.reps, unit);
}
/** "80 kg", "15 reps" or "8:45, 2:11 per 500 m". */
export function aimText(aim: Aim, unit: Unit): string {
  if (aim.is === 'weight') return weight(aim.kg, unit);
  if (aim.is === 'hold') return clock(aim.seconds);
  if (aim.is === 'amount') return aim.unit === 'reps' ? valueText('reps', aim.amount, unit) : `${aim.amount} ${aim.unit}`;
  return [aim.seconds === null ? '' : clock(aim.seconds), aim.pace === null ? '' : paceText(aim.pace, aim.over)].filter(Boolean).join(', ');
}
/** The record an exercise counts from that this person doesn't have yet, to ask for it. */
export const missingRecord = (item: Pick<Item, 'plan' | 'from'>, records: Rec[]): From | null =>
  item.from && item.plan?.some((s) => s.by === 'record' && s.load !== null) && bestValue(records, item.from.exercise_id, item.from.key) === null ? item.from : null;

/** One set as this person reads it: the kilograms, how many reps, or the time and pace. Without the record it says what it is a part of. */
function toldSet({ from }: Pick<Item, 'from'>, set: PlanSet, records: Rec[], unit: Unit): PlanSet {
  if (set.by !== 'record' || set.load === null || !from) return set;
  const aim = aimOf({ from }, set, records, unit);
  const share = `${set.load}% of your ${/^(max|longest) /.test(recordWords(from, unit)) ? '' : 'best '}${recordWords(from, unit)}`;
  if (!aim) return { ...set, told: { load: `${set.load}% of ${recordWords(from, unit)}`, share } };
  const told = { load: '', share };
  if (aim.is === 'weight') return { ...set, by: 'kg', load: aim.kg, told };
  if (aim.is === 'hold') return { ...set, by: null, load: null, reps: `${aim.seconds} s`, told };
  // The record says how many. Only a set over some time still needs its own amount.
  const counted = amountOf(set.reps).unit;
  if (aim.is === 'amount' && (aim.unit === 'reps' ? counted === 'reps' || counted === null : !set.reps.trim())) return { ...set, by: null, load: null, reps: aim.unit === 'reps' ? String(aim.amount) : `${aim.amount} ${aim.unit}`, told };
  return { ...set, told: { load: aimText(aim, unit), share } };
}
const usesRecord = (item: Pick<Item, 'plan' | 'from'>) => Boolean(item.from && item.plan?.some((s) => s.by === 'record'));
const toldItem = (item: Item, records: Rec[], unit: Unit): Item => (usesRecord(item) ? { ...item, plan: item.plan!.map((s) => toldSet(item, s, records, unit)) } : item);
export const needsRecords = (part: Pick<Part, 'items' | 'versions'>) => [part.items, ...(part.versions ?? []).map((v) => v.items ?? [])].flat().some(usesRecord);
/** A section as one person reads it, with every part of a record counted from their own. Only to show and to log from, never to save as the plan. */
export const toldTo = <T extends Pick<Part, 'items' | 'versions'>>(part: T, records: Rec[], unit: Unit): T =>
  (!needsRecords(part) ? part : { ...part, items: part.items.map((i) => toldItem(i, records, unit)), versions: part.versions?.map((v) => (v.items ? { ...v, items: v.items.map((i) => toldItem(i, records, unit)) } : v)) });
/** Asks for a record someone doesn't have yet: "What is your best 2000 m row?" */
export function askFor(from: Pick<From, 'name' | 'key'>, unit: Unit): string {
  const words = recordWords(from, unit);
  const [goal, asked, ...load] = from.key.split('|') as [Goal, string, ...string[]];
  if (goal === 'reps') return `How many ${recordWords({ ...from, key: ['reps', '', ...load].join('|') }, unit).slice('max '.length)} can you do${asked ? ` in ${asked}` : ''}?`;
  if (goal === 'hold') return `What is your ${words}?`;
  if (goal === 'calories') return `How many calories is your best ${words.replace(' calories', '')}?`;
  return `What is your best ${goal === 'time' && read(asked).unit === 'reps' ? 'time for ' : ''}${words}?`;
}
/** The set to tell with the question, so people see what their answer changes. */
export const askedBy = (item: Pick<Item, 'plan'>): PlanSet => item.plan!.find((s) => s.by === 'record' && s.load !== null)!;
/** What someone would do today with this record. */
export const aimToday = (from: From, set: PlanSet, value: number, unit: Unit): string => {
  const aim = aimFrom(from, value, set.load!, set.reps, unit);
  return aim ? aimText(aim, unit) : '';
};

/** The records an exercise usually has, for a plan to count from. */
export function usualKeys({ name, measure }: Pick<Exercise, 'name' | 'measure'>): string[] {
  if (measure === 'weight_reps') return [ONE_REP, 'weight|3||', 'weight|5||', 'reps|||'];
  if (measure === 'reps') return ['reps|||', 'reps|2 min||'];
  if (measure === 'time') return ['hold|||'];
  return [...(paceOver(name) === 500 ? [500, 1000, 2000, 5000] : [1000, 5000, 10_000]).map((m) => `time|${m} m||`), 'distance|12 min||'];
}
/** What a record is over, on a button with little room: "2000 m", "1 rep max" or "max reps". */
export const shortKey = (key: string) => { const [goal, asked] = key.split('|'); return goal === 'weight' ? `${asked || 1} rep max` : asked || (goal === 'reps' ? 'max reps' : 'best'); };

/** The id of a record until the test it comes from has arrived. */
const waitingId = (s: SetLog) => `${s.part_id}|${s.item_id}|${s.set_no}`;
export const isWaiting = (id: string) => id.includes('|');
/** The history as it will be once the tests on this phone have arrived. The database makes a record of each. */
export function withTests(records: Rec[], waiting: Op[], fits: (row: Row) => boolean): Rec[] {
  let all = records;
  for (const { table, kind, row } of waiting) {
    if (table === 'records' && kind === 'remove') all = all.filter((r) => r.id !== row.id);
    if (table !== 'set_logs' || !fits(row)) continue;
    const s = row as SetLog;
    if (kind === 'save' && !s.test && !all.some((r) => r.part_id === s.part_id)) continue;
    const isIt = (r: Rec) => r.part_id === s.part_id && r.user_id === s.user_id && r.item_id === s.item_id && r.set_no === s.set_no;
    const told = all.find(isIt)?.created_at ?? s.done_at;
    all = all.filter((r) => !isIt(r));
    if (kind !== 'save' || !s.test || !s.value || !GOALS.includes(goalOf(s.test))) continue;
    const { workspace_id, user_id, exercise_id, part_id, item_id, set_no, value, day } = s;
    all = [...all, { id: waitingId(s), workspace_id, user_id, exercise_id, key: s.test === 'weight|||' ? ONE_REP : s.test, value, day, part_id, item_id, set_no, set_best: false, created_at: told }];
  }
  return all;
}
