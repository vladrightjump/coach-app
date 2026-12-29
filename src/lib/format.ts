import { allSame, type Item, type Part, type PartDraft, type Score } from './workout.ts';

export const FORMATS = ['for_time', 'amrap', 'emom', 'tabata'] as const;
export type FormatType = (typeof FORMATS)[number];
export type Way = 'sets' | FormatType;
export type Field = 'rounds' | 'cap' | 'minutes' | 'every' | 'work' | 'rest';
export type Format = { type: FormatType } & Partial<Record<Field, number | null>> & {
  /** In an EMOM with several exercises: true when each turn has the next one, instead of all of them. */
  turns?: boolean;
};

export const WAY_NAMES: Record<Way, string> = { sets: 'Sets', for_time: 'For time', amrap: 'AMRAP', emom: 'EMOM', tabata: 'Tabata' };
export const WAY_HINTS: Record<Way, string> = {
  sets: 'Sets and rest for each exercise',
  for_time: 'As fast as possible',
  amrap: 'As many rounds as possible',
  emom: 'Every minute on the minute',
  tabata: '20 s work, 10 s rest, 8 times',
};
/** The numbers of each, in the order they are asked. */
export const FIELDS: Record<FormatType, { id: Field; name: string; max: number }[]> = {
  for_time: [{ id: 'rounds', name: 'Rounds', max: 100 }, { id: 'cap', name: 'Cap, min', max: 600 }],
  amrap: [{ id: 'minutes', name: 'Minutes', max: 600 }],
  emom: [{ id: 'every', name: 'Every, min', max: 60 }, { id: 'minutes', name: 'Total, min', max: 600 }],
  tabata: [{ id: 'rounds', name: 'Rounds', max: 100 }, { id: 'work', name: 'Work, s', max: 600 }, { id: 'rest', name: 'Rest, s', max: 600 }],
};
const START: Record<FormatType, Format> = {
  for_time: { type: 'for_time', rounds: null, cap: null },
  amrap: { type: 'amrap', minutes: 12 },
  emom: { type: 'emom', every: 1, minutes: 10, turns: true },
  tabata: { type: 'tabata', rounds: 8, work: 20, rest: 10 },
};
const SCORES: Record<FormatType, Score> = { for_time: 'time', amrap: 'rounds', emom: 'done', tabata: 'done' };

/** What people log when it runs like this. */
export const usualOf = (format: Format | null): Score => (format ? SCORES[format.type] : 'done');

/** Timed parts from before formats run for time. */
export const formatOf = (p: Pick<Part, 'format' | 'score'>): Format | null => p.format ?? (p.score === 'time' ? { type: 'for_time' } : null);

/** How long it takes, when the format says so. */
export function minutesOf(f: Format): number | null {
  if (f.type === 'for_time') return f.cap ?? null;
  if (f.type !== 'tabata') return f.minutes ?? null;
  return f.rounds && f.work ? Math.min(600, Math.ceil((f.rounds * (f.work + (f.rest ?? 0))) / 60)) : null;
}

/** The part with this format, what people log for it, and its minutes when the format sets them. */
export const withFormat = (p: PartDraft, format: Format | null): PartDraft => ({
  ...p,
  format,
  score: usualOf(format),
  // Less or more belongs to the score it was chosen for.
  ...(p.better && p.score !== usualOf(format) ? { better: null } : {}),
  // It can't be asked twice.
  ...(p.also ? { also: p.also.filter((k) => k !== usualOf(format)) } : {}),
  minutes: (format && minutesOf(format)) ?? p.minutes,
});

export type Kept = Map<string, Partial<Pick<Item, 'sets' | 'rest' | 'reps' | 'test' | 'plan' | 'pct' | 'kg' | 'from'>>>;
/** Remembers what the next way to run it may take away. */
export function keep(p: PartDraft, kept: Kept) {
  const type = formatOf(p)?.type;
  for (const { id, sets, rest, reps, test, plan, pct, kg, from } of p.items) {
    // What a test asks for isn't what a round has.
    if (test) kept.set(id, { sets, rest, reps, test });
    else if (kept.get(id)?.test) continue;
    // Sets that differ come back as they were, with their weights.
    else if (!type) kept.set(id, { sets, rest, reps, ...(plan ? { plan, pct, kg } : {}), ...(from ? { from } : {}) });
    else if (type !== 'tabata' && !kept.get(id)?.plan) kept.set(id, { ...kept.get(id), reps });
  }
}
/** A round has one amount and one weight, not a list of sets. */
export function oneAmount(item: Item): Item {
  const { plan, from: _, ...same } = allSame(item);
  return plan ? { ...same, reps: plan[0]!.reps } : same;
}
/** Another way to run it. Only sets have sets and rest, and in a Tabata the clock says how much, so what was kept comes back later. */
export function runAs(p: PartDraft, way: Way, kept: Kept): PartDraft {
  if (way === 'sets') return { ...withFormat(p, null), items: p.items.map((i) => ({ ...i, ...kept.get(i.id) })) };
  const back = (i: Item) => (formatOf(p)?.type === 'tabata' ? (oneAmount({ ...i, ...kept.get(i.id) }).reps ?? i.reps) : i.reps);
  return withFormat({ ...p, items: p.items.map(oneAmount).map((i) => ({ ...i, sets: null, rest: null, test: undefined, reps: way === 'tabata' ? '' : back(i) })) }, START[way]);
}

type Run = Pick<Part, 'format' | 'score' | 'items'>;
/** In a Tabata, and in an EMOM that takes turns, each round or minute has the next exercise. */
const takesTurns = (p: Run) => {
  const f = formatOf(p);
  return p.items.length > 1 && (f?.type === 'tabata' || (f?.type === 'emom' && Boolean(f.turns)));
};
/** What stands before an exercise: "Minute 2" or "Round 2" when that is when it comes, or else "B2". One exercise alone is just the section. */
export function markOf(p: Run, letter: string, at: number): string {
  if (p.items.length < 2) return '';
  if (!takesTurns(p)) return `${letter}${at + 1}`;
  const f = formatOf(p)!;
  const every = f.type === 'emom' ? (f.every ?? 1) : 1;
  if (f.type === 'tabata') return `Round ${at + 1}`;
  return every === 1 ? `Minute ${at + 1}` : `Minutes ${at * every + 1}-${(at + 1) * every}`;
}
/** "3 times through", when the turns come out even. */
function through(p: Run): string {
  const f = formatOf(p)!;
  const turns = f.type === 'tabata' ? f.rounds : f.minutes && f.minutes / (f.every ?? 1);
  const times = takesTurns(p) && turns ? turns / p.items.length : 0;
  return Number.isInteger(times) && times > 1 ? `${times} times through` : '';
}

/** One line, such as "For time, 3 rounds, 20 min cap". Nothing for sets. */
export function formatLine(p: Run): string {
  const f = formatOf(p);
  if (!f) return '';
  const rounds = f.rounds && f.rounds > 1 ? `${f.rounds} rounds` : '';
  if (f.type === 'for_time') return ['For time', rounds, f.cap ? `${f.cap} min cap` : ''].filter(Boolean).join(', ');
  if (f.type === 'amrap') return f.minutes ? `AMRAP ${f.minutes} min` : 'AMRAP';
  if (f.type === 'tabata') return ['Tabata', rounds, f.work ? `${f.work} s work` : '', f.rest ? `${f.rest} s rest` : '', through(p)].filter(Boolean).join(', ');
  const every = f.every && f.every !== 1 ? `Every ${f.every} min${f.minutes ? ` for ${f.minutes} min` : ''}` : f.minutes ? `EMOM ${f.minutes} min` : 'EMOM';
  return [every, p.items.length > 1 && !f.turns ? 'all exercises each time' : through(p)].filter(Boolean).join(', ');
}
/** What the short names mean, for people who don't know them. */
export function formatHint(p: Run): string {
  const f = formatOf(p);
  if (takesTurns(p)) return `The next exercise each ${f?.type === 'tabata' ? 'round' : (f?.every ?? 1) === 1 ? 'minute' : `${f!.every} minutes`}, then from the top`;
  return f?.type === 'amrap' ? 'As many rounds as possible' : f?.type === 'emom' && (f.every ?? 1) === 1 ? 'Start again every minute' : '';
}
