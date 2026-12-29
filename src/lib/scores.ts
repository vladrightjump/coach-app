import { formatOf, usualOf, type Format } from './format.ts';
import type { Target } from './spread.ts';
import { gapText } from './test.ts';
import type { Settings } from './types.ts';
import { toKg, toUnit, weight, type Unit } from './units.ts';
import { clock, FEEL, many, type Part, type PartDraft, type PartLog, type Score } from './workout.ts';

/** What people can log for a whole section. "Done" is the tick, so nothing is entered for it. */
export type Kind = Exclude<Score, 'done'>;
export type Better = 'more' | 'less';
/** One result: a number, words, or full rounds with the reps of the one that wasn't finished. Weights are in kilograms and times in seconds. */
export type Value = number | string | { rounds: number; reps: number };
type About = { name: string; /** Behind a number, where there is one. Weights use the unit of the person. */ unit: string; ranked: boolean; min: number; max: number; step: number };
/** The limits are the ones of the database. */
export const SCORES: Record<Kind, About> = {
  time: { name: 'Time', unit: '', ranked: true, min: 1, max: 86_400, step: 1 },
  rounds: { name: 'Rounds and reps', unit: 'rounds', ranked: true, min: 0, max: 1000, step: 1 },
  weight: { name: 'Weight', unit: 'kg', ranked: true, min: 0, max: 1000, step: 2.5 },
  reps: { name: 'Reps', unit: 'reps', ranked: true, min: 0, max: 10_000, step: 1 },
  calories: { name: 'Calories', unit: 'cal', ranked: true, min: 0, max: 10_000, step: 1 },
  meters: { name: 'Meters', unit: 'm', ranked: true, min: 0, max: 100_000, step: 10 },
  centimeters: { name: 'Centimeters', unit: 'cm', ranked: true, min: 0, max: 10_000, step: 1 },
  watts: { name: 'Watts', unit: 'W', ranked: true, min: 0, max: 3000, step: 5 },
  cadence: { name: 'Strokes or turns per minute', unit: 'per min', ranked: true, min: 0, max: 300, step: 1 },
  heart_rate: { name: 'Heart rate', unit: 'bpm', ranked: false, min: 20, max: 250, step: 1 },
  feel: { name: 'How it felt', unit: '', ranked: false, min: 1, max: 5, step: 1 },
  words: { name: 'Words', unit: '', ranked: false, min: 1, max: 2000, step: 1 },
};
export const ALL = Object.keys(SCORES) as Kind[];
export const SCORE_NAMES = { done: 'Only that it is done', ...Object.fromEntries(ALL.map((k) => [k, SCORES[k].name])) } as Record<Score, string>;
/** How many more results a section can ask for. */
export const MOST_ALSO = 4;

export const canRank = (score: Score): score is Kind => score !== 'done' && SCORES[score].ranked;
/** Where less can be as good as more, such as the fewest strokes. More weight or more rounds are always better. */
export const hasTwoWays = (score: Score) => (['time', 'reps', 'centimeters', 'cadence'] as Score[]).includes(score);
type Scored = Pick<Part, 'score' | 'better' | 'also'>;
export const betterOf = ({ score, better }: Pick<Part, 'score' | 'better'>): Better => better ?? (score === 'time' ? 'less' : 'more');
/** Everything a section asks for, the main one first. Nothing when it is only done or not. */
export const asksOf = ({ score, also = [] }: Scored): Kind[] => [...new Set([score, ...also])].filter((k) => k !== 'done');
/** "Time, less is better", or only the name when it isn't ranked. */
export const headOf = (p: Pick<Part, 'score' | 'better'>) => SCORE_NAMES[p.score] + (canRank(p.score) ? `, ${betterOf(p)} is better` : '');

/** "Time", "Time, and calories" or "Time, and 2 more". */
export function scoreLine(p: Pick<Part, 'score' | 'also'>): string {
  const [one, ...rest] = asksOf(p).filter((k) => k !== p.score);
  return SCORE_NAMES[p.score] + (rest.length ? `, and ${rest.length + 1} more` : one ? `, and ${SCORE_NAMES[one].toLowerCase()}` : '');
}
/** What the button and the step of the whole section call it: "Your time". */
export const yourScore = (score: Score) => (score === 'time' || score === 'rounds' ? score : 'score');

/** Another main score. What it was asked beside can't be asked twice, and less or more starts from the usual one. */
export const withScore = (p: PartDraft, score: Score): PartDraft => ({ ...p, format: formatOf(p), score, better: null, also: (p.also ?? []).filter((k) => k !== score) });
/** Asks for one more result, or stops asking. The same section when it has four. */
export function withAlso(p: PartDraft, kind: Kind, on: boolean): PartDraft {
  const rest = (p.also ?? []).filter((k) => k !== kind);
  return { ...p, also: !on ? rest : kind === p.score || rest.length >= MOST_ALSO ? (p.also ?? []) : [...rest, kind] };
}
/** The score a new section starts with: the one of how it runs, or the usual one of the coach when that brings none. A test asks for a result of each exercise already. */
export function usualScore({ user_id, kind }: Pick<Target, 'user_id'> & Partial<Pick<Part, 'kind'>>, { usual_team, usual_person }: Pick<Settings, 'usual_team' | 'usual_person'>, format: Format | null): Score {
  const own = usualOf(format);
  return own === 'done' && kind !== 'test' ? ((user_id ? usual_person : usual_team) ?? own) : own;
}

/** True when the database takes it too. */
export function fits(kind: Kind, v: Value): boolean {
  const { min, max } = SCORES[kind];
  if (kind === 'words') return typeof v === 'string' && v.trim().length >= min && v.trim().length <= max;
  if (kind === 'rounds') return typeof v === 'object' && v.rounds >= min && v.rounds <= max && v.reps >= 0 && v.reps <= SCORES.reps.max;
  return typeof v === 'number' && v >= min && v <= max && (kind !== 'feel' || Number.isInteger(v));
}

/** A result as the boxes of a form show it: minutes and seconds, rounds and reps, or one text. */
export function textsOf(kind: Kind, v: Value | undefined, unit: Unit): string[] {
  if (v === undefined) return ['', ''];
  if (typeof v === 'object') return [String(v.rounds), v.reps ? String(v.reps) : ''];
  if (kind === 'time') return [String(Math.floor(Number(v) / 60)), String(Number(v) % 60).padStart(2, '0')];
  return [String(kind === 'weight' ? toUnit(Number(v), unit) : v)];
}
/** What was typed. Undefined while there is nothing, and null when it can't be true. */
export function fromTexts(kind: Kind, [a = '', b = '']: string[], unit: Unit): Value | undefined | null {
  if (!a.trim() && !b.trim()) return undefined;
  const n = Number(a.replace(',', '.'));
  if (kind === 'rounds' && !n && !Number(b)) return undefined;
  const v = kind === 'words' ? a : kind === 'rounds' ? { rounds: n, reps: Number(b) } : kind === 'time' ? (Number(b) < 60 ? n * 60 + Number(b) : 0) : kind === 'weight' ? toKg(n, unit) : n;
  return fits(kind, v) ? v : null;
}

/** How a whole section went, as it is stored. Results from before there were more scores have only the first three. */
export type Logged = Pick<PartLog, 'seconds' | 'rounds' | 'reps'> & Partial<Pick<PartLog, 'score' | 'value' | 'words' | 'capped' | 'more'>>;
/** Stopped by the time limit. A time that was saved later, also by an older copy of the app, counts instead. */
export const wasStopped = (l: Logged) => Boolean(l.capped) && !l.seconds;
/** What was logged as the main score, which isn't always what the section asks for now. Null when it was only marked as done. */
export function mainOf(l: Logged): { kind: Kind; value: Value } | null {
  if (l.seconds) return { kind: 'time', value: l.seconds };
  if (l.rounds !== null && l.rounds !== undefined) return { kind: 'rounds', value: { rounds: l.rounds, reps: l.reps ?? 0 } };
  const kind = l.score as Kind | null | undefined;
  const value = kind === 'words' ? l.words : l.value;
  return kind && value !== null && value !== undefined ? { kind, value } : null;
}
/** What a form starts with: everything the section asks for that has an answer. After a stop there are rounds instead of the time. */
export function answersOf(p: Scored, l: Logged | null | undefined): Partial<Record<Kind, Value>> {
  const main = l ? mainOf(l) : null;
  const all: Partial<Record<Kind, Value>> = { ...l?.more, ...(main ? { [main.kind]: main.value } : {}) };
  const asked = [...asksOf(p), ...(l && p.score === 'time' && wasStopped(l) ? (['rounds'] as const) : [])];
  return Object.fromEntries(asked.flatMap((k) => (all[k] === undefined ? [] : [[k, all[k]]])));
}
/** The columns to save. All of them, so nothing of an earlier result stays. Someone who was stopped gives rounds instead of the time. Answers that can't be true are left out. */
export function toLog(p: Scored, answers: Partial<Record<Kind, Value>>, stopped = false): Required<Logged> {
  const main = stopped && p.score === 'time' ? 'rounds' : p.score;
  const good = (k: Kind) => answers[k] !== undefined && fits(k, answers[k]);
  const v = main !== 'done' && good(main) ? answers[main]! : null;
  const r = v !== null && typeof v === 'object' ? v : null;
  const other = r === null && v !== null && main !== 'time' ? main : null;
  return {
    seconds: main === 'time' ? (v as number | null) : null,
    rounds: r?.rounds ?? null,
    reps: r?.reps ?? null,
    score: other,
    value: other && typeof v === 'number' ? v : null,
    words: other && typeof v === 'string' ? v.trim() : null,
    capped: r !== null && p.score === 'time',
    more: Object.fromEntries(asksOf(p).filter((k) => k !== p.score && k !== main && good(k)).map((k) => [k, answers[k]!])),
  };
}

/** "16:18", "3 rounds + 10", "144 reps", "212 cal" or "Hard". */
export function scoreText(kind: Kind, v: Value, unit: Unit): string {
  // A workout without rounds, stopped on the way.
  if (typeof v === 'object' && !v.rounds && v.reps) return many(v.reps, 'rep');
  if (typeof v === 'object') return `${many(v.rounds, 'round')}${v.reps ? ` + ${v.reps}` : ''}`;
  if (typeof v === 'string') return v;
  if (kind === 'time') return clock(v);
  if (kind === 'weight') return weight(v, unit);
  if (kind === 'feel') return FEEL[v - 1] ?? '';
  return kind === 'reps' ? many(v, 'rep') : `${v} ${SCORES[kind].unit}`;
}
/** The main result, whatever it was, or nothing when it was only marked as done. */
export function loggedText(l: Logged, unit: Unit): string {
  const main = mainOf(l);
  return main ? scoreText(main.kind, main.value, unit) : '';
}
/** True when they logged a result for the whole section, not only that it is done. */
export const hasAnswer = (l: Logged) => mainOf(l) !== null || Object.keys(l.more ?? {}).length > 0;
/** "Stopped at 35:00", for someone the time limit stopped. Nothing for everyone else. */
export function stoppedText(p: Pick<Part, 'format' | 'score'>, l: Logged): string {
  if (!wasStopped(l)) return '';
  const cap = formatOf(p)?.cap;
  return cap ? `Stopped at ${clock(cap * 60)}` : 'Stopped by the limit';
}
/** The other results: "Calories 212 cal", "Heart rate 168 bpm". */
export const moreText = (l: Logged, unit: Unit): string[] => ALL.flatMap((k) => (l.more?.[k] === undefined ? [] : [k === 'words' ? String(l.more[k]) : `${SCORES[k].name} ${scoreText(k, l.more[k], unit)}`]));

/** Below zero when `a` comes first, zero for a tie. Someone who was stopped comes after everyone who finished, and there more rounds are better. Both have to be of the same kind. */
export function compare(kind: Kind, better: Better | null | undefined, a: Logged, b: Logged): number {
  const [x, y] = [wasStopped(a), wasStopped(b)];
  if (kind === 'time' && x !== y) return x ? 1 : -1;
  const less = !(kind === 'time' && x) && betterOf({ score: kind, better }) === 'less';
  const parts = (l: Logged) => { const v = mainOf(l)?.value; return typeof v === 'object' ? [v.rounds, v.reps] : [Number(v ?? 0), 0]; };
  const [p, q] = [parts(a), parts(b)];
  const by = p[0]! - q[0]! || p[1]! - q[1]!;
  return by && (less ? by : -by);
}
/** The best of several results of one kind, and the first of those that are equal. */
export const bestLogged = <T extends Logged>(kind: Kind, better: Better | null | undefined, all: T[]): T | undefined => all.toSorted((a, b) => compare(kind, better, a, b))[0];

/** How a result changed since the last time: "26 s faster", "2.5 kg up" or "1 round down". */
export function sinceText(kind: Kind, now: Logged, before: Logged | null, unit: Unit): string {
  if (!before) return 'First time';
  if (kind === 'time' && wasStopped(now) !== wasStopped(before)) return wasStopped(now) ? 'Finished last time' : 'Finished for the first time';
  const [a, b] = [mainOf(now)?.value, mainOf(before)?.value];
  if (a === undefined || b === undefined || typeof a === 'string' || typeof b === 'string') return '';
  if (typeof a === 'object' && typeof b === 'object') {
    const by = a.rounds - b.rounds || a.reps - b.reps;
    return by ? `${many(Math.abs(by), a.rounds === b.rounds ? 'rep' : 'round')} ${by > 0 ? 'up' : 'down'}` : 'Same as last time';
  }
  const shown = (v: Value) => (kind === 'weight' ? toUnit(v as number, unit) : (v as number));
  const by = Math.round((shown(a) - shown(b)) * 100) / 100;
  if (!by) return 'Same as last time';
  if (kind === 'time') return `${gapText(Math.abs(by))} ${by < 0 ? 'faster' : 'slower'}`;
  return `${kind === 'weight' ? `${Math.abs(by)} ${unit}` : scoreText(kind, Math.abs(by), unit)} ${by > 0 ? 'up' : 'down'}`;
}
/** How much better than last time, for the order "most improved". Null when there is nothing to compare with. */
export function improvedBy(kind: Kind, better: Better | null | undefined, now: Logged, before: Logged | null): number | null {
  if (!before || (kind === 'time' && wasStopped(now) !== wasStopped(before))) return null;
  const size = (l: Logged) => { const v = mainOf(l)?.value; return typeof v === 'object' ? v.rounds + v.reps / 10_001 : Number(v ?? 0); };
  return Math.abs(size(now) - size(before)) * -Math.sign(compare(kind, better, now, before)) || 0;
}

/** The most improved first. Equal ones share a place, and people who did it for the first time come last. */
export function byImproved<T extends Logged & { name: string; before: Logged | null }>(kind: Kind, better: Better | null | undefined, rows: T[]): (T & { place: number })[] {
  const all = rows.map((r) => ({ r, by: improvedBy(kind, better, r, r.before) ?? -Infinity })).sort((a, b) => (a.by === b.by ? a.r.name.localeCompare(b.r.name) : b.by - a.by));
  return all.map(({ r, by }) => ({ ...r, place: all.findIndex((x) => x.by === by) + 1 }));
}

export type Before = Pick<PartLog, 'seconds' | 'rounds' | 'reps'> & { value: number | null; capped: boolean; score?: Score | null };
/** Someone in a ranking. The place is the one in their level, and equal results share it. */
export type Ranked = Before & { user_id: string; name: string; level: number; place: number; /** The last time they did it. */ before: Before | null; cheers: number; cheered: boolean };
/** Puts people in order within their level, as the database does. */
export function inPlaces<T extends Logged & { name: string; level: number }>(kind: Kind, better: Better | null | undefined, rows: T[]): (T & { place: number })[] {
  const sorted = rows.toSorted((a, b) => a.level - b.level || compare(kind, better, a, b) || a.name.localeCompare(b.name));
  return sorted.map((r) => ({ ...r, place: sorted.filter((x) => x.level === r.level).findIndex((x) => compare(kind, better, x, r) === 0) + 1 }));
}
