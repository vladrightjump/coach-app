import type { Format } from './format.ts';
import type { Goal } from './test.ts';
import { SECTIONS, type Exercise, type SectionKind } from './types.ts';
import { toKg, toPlates, weight, type Unit } from './units.ts';

/** What a set is measured by: a part of a best, kilograms, how hard it feels, the reps left at the end, a part of someone's body weight, or a part of another record. */
export type SetBy = 'pct' | 'kg' | 'rpe' | 'rir' | 'body' | 'record';
/** A record an exercise counts from, such as a 2000 m row. The key is the one of a test. */
export type From = { exercise_id: string; name: string; key: string };
export type PlanSet = { reps: string; by: SetBy | null; load: number | null; /** Warm-up sets don't count as off the plan. */ warm?: boolean; /** Filled in for one person by `toldTo` in `lib/records.ts` and never saved: how fast, and what it is a part of. */ told?: { load: string; share: string } };

export type Item = {
  id: string;
  exercise_id: string;
  name: string;
  sets: number | null;
  /** Free text, because coaches write "5", "8-10", "30 s" and "500 m". */
  reps: string;
  pct: number | null;
  kg: number | null;
  /** Seconds between sets. */
  rest: number | null;
  /** Only in a test: what it finds out. */
  test?: Goal;
  /** Each set on its own, when they aren't all the same. `sets` and `reps` then only sum it up, and `pct` and `kg` are null. */
  plan?: PlanSet[];
  /** What its sets by 'record' are a part of. Older copies of the app show those sets without a load. */
  from?: From;
};
/** A version of a section, such as "Easier". The first is the main one, with the id 'main', and its exercises are those of the section. Read them with `lib/versions.ts`. */
export type StoredVersion = { id: string; name: string; about: string; items?: Item[] };
/** What people log for a whole section. `lib/scores.ts` says what each one is. */
export type Score = 'done' | 'time' | 'rounds' | 'weight' | 'reps' | 'calories' | 'meters' | 'centimeters' | 'watts' | 'cadence' | 'heart_rate' | 'feel' | 'words';
export type Part = {
  id: string;
  workspace_id: string;
  /** For one person, for a team, or for everyone when both are null. */
  user_id: string | null;
  team_id: string | null;
  /** Other teams that have it too, with one ranking for all of them. */
  also_teams?: string[];
  day: string;
  position: number;
  kind: SectionKind;
  name: string;
  note: string;
  /** How to do it well, shown apart from the workout. Written like a note, see `lib/rich.ts`. */
  tips?: string;
  /** What to look at, from the library of the coach: the ids, in order. */
  media?: string[];
  minutes: number | null;
  /** How hard it should feel, from 1 to 10. */
  effort?: number | null;
  score: Score;
  /** Null for the usual one: less for a time, more for the rest. */
  better?: 'more' | 'less' | null;
  /** What else people are asked for, four at most. Never ranked. */
  also?: Score[];
  /** The benchmark it was made from: the id of an own one, or the name of a ready-made one. */
  benchmark?: string | null;
  /** How it runs. Null for sets. */
  format: Format | null;
  items: Item[];
  /** Empty when there is only one. */
  versions?: StoredVersion[];
  /** Replaces the shared parts of the day for one person. */
  own_day: boolean;
  /** When people see it. Nothing for at once. The database sets it, so nothing that is saved has it. */
  visible_from?: string | null;
  /** The started program it came from. The database sets it. */
  start_id?: string | null;
};
export type PartDraft = Omit<Part, 'id' | 'workspace_id' | 'visible_from' | 'start_id'>;

export type Named = Pick<Part, 'kind' | 'name' | 'items' | 'score'>;
/** The name a coach gave, or nothing. Parts used to be called after their first exercise, which isn't a name for all of them. Timed ones keep it, because results are compared by name. */
export function ownName({ kind, name, items, score }: Named): string {
  const given = name.trim();
  const old = kind === 'strength' && score === 'done' && given === items[0]?.name;
  return old || given.toLowerCase() === kindName(kind).toLowerCase() ? '' : given;
}
const kindName = (kind: SectionKind) => SECTIONS.find((k) => k.id === kind)!.name;
/** What a section is called: its own name, or its kind. */
export const titleOf = (p: Named) => ownName(p) || kindName(p.kind);
type Work = Named & Pick<Part, 'benchmark'>;
/** The name a workout is found again by, or nothing: two sections that are only called "Engine" are different workouts. The database says the same in `private.own_name`. */
export const workName = (p: Named) => ownName(p).toLowerCase();
/** True for two sections with the same workout: the same benchmark, or the same own name when one of them has no benchmark. */
export const sameWork = (a: Work, b: Work) => (a.benchmark && b.benchmark ? a.benchmark === b.benchmark : workName(a) !== '' && workName(a) === workName(b));
/** "20 min, effort 8", or what there is of it. */
export const timeAndEffort = ({ minutes, effort }: Pick<Part, 'minutes' | 'effort'>) => [minutes && `${minutes} min`, effort && `${minutes ? 'effort' : 'Effort'} ${effort}`].filter(Boolean).join(', ');
/** The letter of a section in its day. It follows the order, so it isn't stored. */
export const letterOf = (at: number) => String.fromCharCode(65 + (at % 26));
export const isEmpty = (d: PartDraft) => !d.items.length && !d.versions?.some((v) => v.items?.length) && !d.note.trim() && !d.tips?.trim() && !d.media?.length && !ownName(d);
export const finished = (d: PartDraft): PartDraft => ({ ...d, name: titleOf(d), note: d.note.trim(), tips: d.tips?.trim() ?? '', items: d.items.map(tidy), ...(d.versions ? { versions: d.versions.map((v, i) => ({ ...v, name: v.name.trim() || `Version ${i + 1}`, about: v.about.trim(), ...(v.items ? { items: v.items.map(tidy) } : {}) })) } : {}) });

export type SetLog = { workspace_id: string; part_id: string; user_id: string; item_id: string; set_no: number; exercise_id: string; day: string; kg: number | null; reps: number | null; planned_kg: number | null; done_at: string; /** What was tested, and the result. */ test?: string | null; value?: number | null };
export type PartLog = { workspace_id: string; part_id: string; user_id: string; day: string; seconds: number | null; rounds: number | null; reps: number | null; done_at: string } & Partial<Counted> & { /** Which version they did. 'main' when nothing says so. */ version?: string; /** What it was called then. */ version_name?: string | null };
/** Results other than a time or rounds, and what was asked beside the main one. */
export type Counted = { score: Score | null; value: number | null; words: string | null; /** Stopped by the time limit. */ capped: boolean; more: Partial<Record<Score, number | string | { rounds: number; reps: number }>> };
/** What someone logs for a whole part. */
export type Result = Pick<PartLog, 'seconds' | 'rounds' | 'reps'>;
export type Feedback = { workspace_id: string; user_id: string; day: string; feel: number; energy: number; pain: string; note: string; sent_at: string };
export type Best = { workspace_id: string; user_id: string; exercise_id: string; kg: number; updated_at: string };

export const FEEL = ['Very easy', 'Easy', 'About right', 'Hard', 'All out'];
export const ENERGY = ['Empty', 'Low', 'Okay', 'Good', 'Full'];

/** The most sets an exercise can have one by one. */
export const MOST_SETS = 12;
/** Every set of an exercise, also when they are all the same. */
export function setsOf(item: Pick<Item, 'sets' | 'reps' | 'pct' | 'kg' | 'plan'>): PlanSet[] {
  if (item.plan) return item.plan;
  const by = item.kg !== null ? 'kg' : item.pct !== null ? 'pct' : null;
  return Array.from({ length: item.sets ?? 1 }, () => ({ reps: item.reps, by, load: item.kg ?? item.pct }));
}
/** The exercise with a plan for each set. Older copies of the app only read the sum of it. */
export const withPlan = (item: Item, plan: PlanSet[]): Item => ({ ...item, plan, sets: plan.length, reps: new Set(plan.map((s) => s.reps)).size > 1 ? plan.map((s) => s.reps).join('-').slice(0, 30) : plan[0]!.reps, pct: null, kg: null });
/** The exercise as it is meant now. Older copies of the app change the sum of a plan and keep the plan itself, so one that doesn't fit its sum any more is dropped. */
export function withoutOldPlan(item: Item): Item {
  const { plan, ...sum } = item;
  if (!plan) return item;
  const { sets, reps } = withPlan(item, plan);
  return sum.pct === null && sum.kg === null && (sum.sets ?? 1) === sets && sum.reps === reps ? item : sum;
}
const sameSet = (a: PlanSet, b: PlanSet) => a.reps === b.reps && a.by === b.by && a.load === b.load && Boolean(a.warm) === Boolean(b.warm);
/** The same exercise with every set like the first one that counts. How hard it feels can only be said for each set. */
export function allSame(item: Item): Item {
  const { plan } = item;
  if (!plan) return item;
  const { by, load, reps } = plan.find((s) => !s.warm) ?? plan[0]!;
  return withSame(item, { sets: plan.filter((s) => !s.warm).length || plan.length, reps, by, load });
}
/** What one line can say about every set of an exercise. */
export type Same = { sets: number | null; reps: string; by: SetBy | null; load: number | null };
/** The one line, or null when the sets differ. */
export function sameOf(item: Item): Same | null {
  const { plan, sets, reps } = item;
  if (!plan) return { sets, reps, by: item.kg !== null ? 'kg' : item.pct !== null ? 'pct' : null, load: item.kg ?? item.pct };
  const [first] = plan as [PlanSet];
  return first.warm || plan.some((s) => !sameSet(s, first)) ? null : { sets, reps: first.reps, by: first.by, load: first.load };
}
/** The exercise with every set like this line. Only a part of a best and kilograms have a place outside a plan. */
export function withSame({ plan: _plan, ...item }: Item, { sets, reps, by, load }: Same): Item {
  if (by === null || by === 'pct' || by === 'kg') return { ...item, sets, reps, pct: by === 'pct' ? load : null, kg: by === 'kg' ? load : null };
  const many = Math.min(MOST_SETS, sets ?? 1);
  // An empty box stays empty while the coach types another number.
  return { ...withPlan(item, Array.from({ length: many }, () => ({ reps, by, load }))), sets: sets && many };
}

/** What someone should lift in one set, in kilograms. Null when it depends on something they haven't told, or on how it feels. */
export function setTarget({ by, load }: PlanSet, best: number | undefined, unit: Unit = 'kg', body?: number | null): number | null {
  if (load === null) return null;
  if (by === 'kg') return load;
  const of = by === 'pct' ? best : by === 'body' ? body : null;
  return of ? toPlates((of * load) / 100, unit) : null;
}
/** Says how heavy or how fast one set is: "80 kg", "75%", "RPE 8" or "2:04". */
export function loadText(set: PlanSet, best?: number, unit: Unit = 'kg', body?: number | null): string {
  if (set.told?.load) return set.told.load;
  const kg = setTarget(set, best, unit, body);
  if (kg !== null) return weight(kg, unit);
  if (set.load === null || !set.by) return '';
  return { pct: `${set.load}%`, kg: '', rpe: `RPE ${set.load}`, rir: `RIR ${set.load}`, body: `${set.load}% of body weight`, record: `${set.load}%` }[set.by];
}
/** What the short names mean, for people who don't know them. */
export function effortHint({ by, load }: PlanSet): string {
  if (load === null || (by !== 'rpe' && by !== 'rir')) return '';
  const left = by === 'rir' ? load : 10 - load;
  return left <= 0 ? 'Nothing left at the end' : left <= 5 ? `Stop when you could do ${left} more` : 'Easy, with many reps left';
}
/** Something in it needs a best, or the body weight, before the app can say how heavy. */
export const needsBest = (item: Item) => item.pct !== null || Boolean(item.plan?.some((s) => s.by === 'pct' && s.load !== null));
export const needsBody = (item: Item) => Boolean(item.plan?.some((s) => s.by === 'body' && s.load !== null));

/** What a set is a part of, for the person who does it: "80% of your best". Nothing when it isn't a part of anything. */
export const shareOfSet = ({ by, load, told }: PlanSet): string =>
  told ? told.share : load === null ? '' : by === 'pct' ? `${load}% of your best` : by === 'body' ? `${load}% of your body weight` : '';

/** What someone should lift in kilograms, or null when it depends on a best they haven't set or changes from set to set. */
export function target(item: Item, best: number | undefined, unit: Unit = 'kg'): number | null {
  if (item.plan) return null;
  if (item.kg !== null) return item.kg;
  return item.pct !== null && best ? toPlates((best * item.pct) / 100, unit) : null;
}

/** What a test asks for: "3 rep max", "2000 m for time" or "Max meters in 12 min". */
function testLine({ test, reps }: Item): string {
  const asked = scheme({ sets: null, reps });
  const within = asked ? ` in ${asked}` : '';
  if (test === 'weight') return `${reps.trim() || 1} rep max`;
  if (test === 'time') return asked ? `${asked} for time` : 'Fastest time';
  return { reps: `Max reps${within}`, distance: `Max meters${within}`, calories: `Max calories${within}`, hold: 'Longest hold' }[test!];
}
export function scheme(item: Pick<Item, 'sets' | 'reps'> & Partial<Item>): string {
  if (item.test) return testLine(item as Item);
  const reps = item.reps.trim();
  if (item.sets && reps) return `${item.sets} × ${reps}`;
  if (item.sets) return item.sets === 1 ? '1 set' : `${item.sets} sets`;
  return amountOf(reps).unit === 'reps' ? `${reps} ${reps === '1' ? 'rep' : 'reps'}` : reps;
}
/** What a record is called in a sentence: "2000 m row", "3 rep max back squat", "12 min run" or "max pull-ups". */
export function recordWords({ name, key }: Pick<From, 'name' | 'key'>, unit: Unit): string {
  const [goal, asked = '', kg, pct] = key.split('|');
  // Nobody says "a 2000 m RowErg".
  const noun = name.replace(/\s?erg$/i, '').toLowerCase();
  const all = /(ss|x|ch|sh)$/.test(noun) ? `${noun}es` : noun.endsWith('s') ? noun : `${noun}s`;
  const what = goal === 'weight' ? (asked === '1' || !asked ? noun : `${asked} rep max ${noun}`)
    : goal === 'reps' ? `${asked || 'max'} ${all}` : goal === 'hold' ? `longest ${noun}` : goal === 'calories' ? `${asked} ${noun} calories`
    : amountOf(asked).unit === 'reps' ? `${asked} ${all}` : `${asked} ${noun}`;
  return `${what.trim()}${kg ? ` at ${weight(Number(kg), unit)}` : pct ? ` at ${pct}%` : ''}`;
}
/** "85% of 2000 m row" */
export const shareOf = (from: Pick<From, 'name' | 'key'>, pct: number, unit: Unit) => `${pct}% of ${recordWords(from, unit)}`;

/** How much of one set: "5 reps", "500 m" or, when nothing is said, "1 set". */
export const amountOfSet = ({ reps }: Pick<PlanSet, 'reps'>) => scheme({ sets: reps.trim() ? null : 1, reps });
/** "5 at 60 kg, 3 at 75 kg, 2 × 1 at RPE 8". Sets that are the same and next to each other are told once. */
function planLine({ plan: all, from }: Pick<Item, 'plan' | 'from'>, best?: number, unit: Unit = 'kg', body?: number | null): string {
  const plan = all!.map((s) => (s.by === 'record' && s.load !== null && from && !s.told ? { ...s, told: { load: shareOf(from, s.load, unit), share: '' } } : s));
  const groups: { set: PlanSet; times: number }[] = [];
  for (const set of plan) {
    const last = groups.at(-1);
    if (last && sameSet(last.set, set)) last.times++;
    else groups.push({ set, times: 1 });
  }
  const line = groups.map(({ set, times }, n) => {
    const load = loadText(set, best, unit, body);
    const amount = times === 1 && load && set.reps.trim() ? set.reps.trim() : scheme({ sets: times === 1 && set.reps.trim() ? null : times, reps: set.reps });
    return `${set.warm && !groups[n - 1]?.set.warm ? 'warm-up ' : !set.warm && groups[n - 1]?.set.warm ? 'then ' : ''}${amount}${load ? ` at ${load}` : ''}`;
  }).join(', ');
  return line.charAt(0).toUpperCase() + line.slice(1);
}
/** One line for an item, such as "5 × 5 at 80%" or "5 × 5 at 80 kg". */
export function prescription(item: Item, best?: number, unit: Unit = 'kg', body?: number | null): string {
  if (item.plan) return planLine(item, best, unit, body);
  const kg = target(item, best, unit);
  const load = kg !== null ? weight(kg, unit) : item.pct !== null ? `${item.pct}%` : '';
  return [scheme(item), load].filter(Boolean).join(scheme(item) ? ' at ' : '');
}
/** The line for the person who does it, with the percent after the weight: "4 × 5 at 80 kg, 80% of your best". */
export function prescribed(item: Item, best: number | undefined, unit: Unit, body?: number | null): string {
  const shares = new Set(item.plan?.map((s) => (s.told && !s.told.load.includes('%') ? s.told.share : '')));
  const share = item.plan ? (shares.size === 1 ? [...shares][0]! : '') : item.pct !== null && target(item, best, unit) !== null ? `${item.pct}% of your best` : '';
  return [prescription(item, best, unit, body), share].filter(Boolean).join(', ');
}

export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`;
/** "16:18", "7 rounds" or "7 rounds + 12", or nothing when it was only marked as done. */
export function resultText({ seconds, rounds, reps }: Result): string {
  if (seconds) return clock(seconds);
  if (rounds === null || rounds === undefined) return '';
  return `${rounds} ${rounds === 1 ? 'round' : 'rounds'}${reps ? ` + ${reps}` : ''}`;
}
export const firstNumber = (s: string) => Number(/\d+/.exec(s)?.[0] ?? 0);

/** The exercise as it is saved. Sets written one by one that are all the same are told like any others, and a record stays only while a set counts from it. */
function tidy(item: Item): Item {
  const same = item.plan && sameOf(item);
  const { from, ...next } = same && (same.by === null || same.by === 'pct' || same.by === 'kg') ? withSame(item, same) : item;
  return from && countsFrom(item) ? { ...next, from } : next;
}
/** The record that its sets count from, or nothing when none of them does any more. */
export const countsFrom = ({ from, plan }: Pick<Item, 'from' | 'plan'>): From | undefined => (plan?.some((s) => s.by === 'record') ? from : undefined);

export type Line = { query: string; sets: number | null; reps: string | null; pct: number | null; kg: number | null; /** Each set on its own, when they aren't the same. */ plan?: PlanSet[]; /** How hard every set is, or a part of the body weight. */ each?: { by: 'rpe' | 'rir' | 'body'; load: number } };
/** Reads what a coach types in one go: "back squat 5x5 80%". What is left is the exercise to look for. */
export function parseLine(text: string): Line {
  // "4,000 m" is four thousand.
  const line: Line = { query: text.replace(/(\d)[,.](\d{3})(?=\s*m\b)/gi, '$1$2'), sets: null, reps: null, pct: null, kg: null };
  const take = (pattern: RegExp, use: (m: RegExpExecArray) => boolean) => {
    const m = pattern.exec(line.query);
    if (m && use(m)) line.query = `${line.query.slice(0, m.index)} ${line.query.slice(m.index + m[0].length)}`;
  };
  const number = (s: string) => Number(s.replace(',', '.'));
  const amount = '(\\d{1,5}(?:[.,]\\d{1,2})?(?:\\s*-\\s*\\d{1,5})?)';
  const unit = '(min|km|m|sec|s|cal)(?:s|ute|utes|eters?|etres?)?';
  const say = (n: string, u = '') => {
    const { amount, unit: counted } = amountOf(`${n.replace(/\s/g, '')} ${u}`);
    return withUnit(amount, counted!);
  };
  // "thruster 21-15-9" and "deadlift 5,3,1": another amount each round or set.
  take(new RegExp(`(?:^|\\s)(\\d{1,4}(?:(?:-|/|,\\s?)\\d{1,4}){2,})(?:\\s*(?:${unit}|reps?))?(?=[\\s@]|$)`, 'i'), (m) => ((line.reps = `${m[1]!.replace(/[/,]\s?/g, '-')}${m[2] ? ` ${m[2].toLowerCase()}` : ''}`), true));
  const plan = line.reps ? null : takePlan(line.query, number);
  if (plan) return { ...line, ...plan };
  const setsAnd = (sets: string, reps: string) => {
    if (!Number(sets)) return false;
    line.sets = Number(sets);
    line.reps = reps;
    return true;
  };
  const by = '(?:[x×*]|sets?(?:\\s+of)?)';
  if (!line.reps) take(new RegExp(`(?:^|\\s)(\\d{1,2})\\s*${by}\\s*${amount}(?:\\s*(?:${unit}|reps?))?(?=[\\s@]|$)`, 'i'), (m) => setsAnd(m[1]!, say(m[2]!, m[3])));
  if (!line.reps) take(new RegExp(`(?:^|\\s)(\\d{1,2})\\s*${by}\\s*max(?=[\\s@]|$)`, 'i'), (m) => setsAnd(m[1]!, 'max'));
  // "row 500 m x 4".
  if (!line.reps) take(new RegExp(`(?:^|\\s)${amount}\\s*${unit}\\s*[x×*]\\s*(\\d{1,2})(?=[\\s@]|$)`, 'i'), (m) => setsAnd(m[3]!, say(m[1]!, m[2])));
  // "run 5 km" and "bike 20 cal", without sets.
  if (!line.reps) take(new RegExp(`(?:^|\\s)${amount}\\s*${unit}(?=[\\s@]|$)`, 'i'), (m) => ((line.reps = say(m[1]!, m[2])), true));
  const each = (by: NonNullable<Line['each']>['by'], load: number) => {
    if (!fitsLoad(by, load)) return false;
    line.each = { by, load };
    return true;
  };
  // "3x5 @RPE8" and "3x5 @2 RIR".
  take(/(?:(?:\s|^)(?:at|@)\s*|\s|^|@)(?:(rpe|rir)\s*(\d{1,2}(?:[.,]5)?)|(\d{1,2}(?:[.,]5)?)\s*(rpe|rir))(?=[\s,]|$)/i, (m) => each((m[1] ?? m[4])!.toLowerCase() as 'rpe' | 'rir', number((m[2] ?? m[3])!)));
  take(/(?:(?:\s|^)(?:at|@)\s*|\s|^|@)(\d{1,3}(?:[.,]\d)?)\s*%\s*(?:of\s+)?(?:body(?:\s?weight)?|bw)(?=[\s,]|$)/i, (m) => each('body', number(m[1]!)));
  take(/(?:(?:\s|^)(?:at|@)\s*|\s|^|@)(\d{1,3}(?:[.,]\d)?)\s*%/i, (m) => {
    const pct = number(m[1]!);
    if (pct < 1 || pct > 150) return false;
    line.pct = pct;
    return true;
  });
  take(/(?:(?:\s|^)(?:at|@)\s*|\s|^|@)(\d{1,4}(?:[.,]\d{1,2})?)\s*(kg|lb)s?\b/i, (m) => {
    line.kg = m[2]!.toLowerCase() === 'lb' ? toKg(number(m[1]!), 'lb') : number(m[1]!);
    if (line.kg) line.pct = null;
    return true;
  });
  line.query = line.query.replace(/\s+/g, ' ').trim();
  return line;
}

/** "5@60% 3@75% 1@RPE8": reps and a load for each set. Sets that are all the same with a plain weight are read in the usual way. */
function takePlan(text: string, number: (s: string) => number): Pick<Line, 'query' | 'sets' | 'reps' | 'plan'> | null {
  const one = /(?:^|[\s,]+)(?:(\d{1,2})\s*[x×*]\s*)?(\d{1,5}(?:-\d{1,5})?)\s*(?:@\s*(\d{1,4}(?:[.,]\d{1,2})?)\s*(%|kg|lb)|@?\s*(rpe|rir)\s*(\d{1,2}(?:[.,]5)?)|(?:@\s*|\s)(\d{1,2}(?:[.,]5)?)\s*(rpe|rir))(?=[\s,]|$)/gi;
  const found = [...text.matchAll(one)];
  const plan = found.flatMap(([, times, reps, load, unit, before, after, much = after, feel = before]): PlanSet[] => {
    const by = (feel?.toLowerCase() ?? (unit === '%' ? 'pct' : 'kg')) as SetBy;
    const n = number((much ?? load)!);
    return Array.from({ length: Number(times ?? 1) }, () => ({ reps: reps!, by, load: unit?.toLowerCase() === 'lb' ? toKg(n, 'lb') : n }));
  });
  if (!plan.length || plan.length > MOST_SETS || plan.some((s) => !fitsLoad(s.by, s.load!)) || (found.length === 1 && !found[0]![5] && !found[0]![8])) return null;
  return { query: text.replace(one, ' ').replace(/\s+/g, ' ').trim(), sets: plan.length, reps: plan[0]!.reps, plan };
}
/** Sets typed right into an exercise, such as "5@60% 3@75% 1@RPE8" or "5x5 80%". Null when it is only an amount. Numbers without a unit get this one. */
export function typedSets(item: Item, text: string, unit: AmountUnit = 'reps'): Item | null {
  const line = parseLine(text);
  if (line.plan) {
    if (line.query) return null;
    // "5@RPE8" says nothing about how many, so it is for each set there is. "1x5@RPE8" does.
    const plan = line.plan.length > 1 || /[x×*]/i.test(text) ? line.plan : Array.from({ length: Math.min(MOST_SETS, item.sets ?? 1) }, () => line.plan![0]!);
    return withPlan(item, inUnit(plan, unit));
  }
  // "5@60%" leaves the reps behind, because in a search that could be a name.
  if ((line.query && !/^\d+(-\d+)?$/.test(line.query)) || (!line.sets && line.pct === null && line.kg === null && !line.each)) return null;
  const { by, load } = loadOf(line);
  const now = sameOf(item);
  return withSame(item, { sets: line.sets ?? item.sets, reps: withUnit(line.reps ?? line.query, unit), ...(by ? { by, load } : { by: now?.by ?? null, load: now?.load ?? null }) });
}
const loadOf = ({ each, kg, pct }: Line): Pick<PlanSet, 'by' | 'load'> => each ?? (kg !== null ? { by: 'kg', load: kg } : pct !== null ? { by: 'pct', load: pct } : { by: null, load: null });
const inUnit = (plan: PlanSet[], unit: AmountUnit) => plan.map((s) => ({ ...s, reps: withUnit(s.reps, unit) }));
/** The most each way to say a load can go to. Nothing left in the tank is a real answer, the rest starts above zero. */
export const MOST_LOAD: Record<SetBy, number> = { pct: 150, kg: 1000, rpe: 10, rir: 10, body: 300, record: 150 };
const fitsLoad = (by: SetBy | null, load: number) => by !== null && load <= MOST_LOAD[by] && (by === 'rir' ? load >= 0 : by === 'kg' ? load > 0 : load >= 1);

/** "1 section" or "3 sections". */
export const many = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

export const newId = () => crypto.randomUUID();
export function itemFrom(exercise: Pick<Exercise, 'id' | 'name' | 'measure'>, line: Line): Item {
  const lift = exercise.measure === 'weight_reps';
  // "row 5x500" means meters, and "plank 3x45" seconds.
  const unit = exercise.measure === 'distance_time' ? 'm' : exercise.measure === 'time' ? 's' : 'reps';
  const item: Item = {
    id: newId(),
    exercise_id: exercise.id,
    name: exercise.name,
    sets: line.sets ?? (lift ? 3 : null),
    reps: withUnit(line.reps ?? (lift ? '8' : ''), unit),
    pct: lift ? line.pct : null,
    kg: line.kg,
    rest: null,
  };
  if (line.plan) return withPlan(item, inUnit(line.plan, unit));
  const { each } = line;
  const steps = line.sets ? [] : ladderOf(line.reps ?? '');
  if (steps.length && steps.length <= MOST_SETS) {
    const load = loadOf({ ...line, pct: item.pct });
    return withPlan(item, steps.map((reps) => ({ reps: withUnit(reps, unit), ...load })));
  }
  return each ? withSame(item, { sets: item.sets, reps: item.reps, ...each }) : item;
}
/** The amounts of "21-15-9", one for each set, or nothing when it isn't such a list. */
function ladderOf(reps: string): string[] {
  const [, steps, unit = ''] = /^(\d+(?:-\d+){2,})( \w+)?$/.exec(reps) ?? [];
  return steps ? steps.split('-').map((n) => n + unit) : [];
}

export type Load = 'pct' | 'kg' | 'body';
const BODY = ['', 'bands', 'box', 'exercise ball', 'foam roll', 'jump rope', 'pull-up bar'];
/** The ways to say how heavy an exercise is. Runs, machines and stretches have none, and a part of a best only fits a lift. */
export function loadsOf(item: Item, exercise: Pick<Exercise, 'kind' | 'measure' | 'equipment'> | undefined): Load[] {
  const { kind, measure, equipment } = exercise ?? { kind: 'strength', measure: 'weight_reps', equipment: '' };
  const own = BODY.includes(equipment);
  if (measure === 'weight_reps') return equipment === '' ? ['pct', 'kg', 'body'] : ['pct', 'kg'];
  if (item.pct !== null) return ['pct', 'kg'];
  if (measure === 'distance_time') return item.kg !== null || !(own || equipment === 'machine') ? ['kg'] : [];
  if (kind === 'warm_up' && measure === 'time' && item.kg === null) return [];
  return own ? ['kg', 'body'] : ['kg'];
}

export const UNITS = ['reps', 'm', 'min', 's', 'cal'] as const;
export type AmountUnit = (typeof UNITS)[number];
const AMOUNT = /^([\d.,:]+(?:\s*[-–]\s*[\d.,:]+)?)\s*(m|km|min|s|sec|cal)?$/i;
/** Splits "500 m" into its number and unit. Kilometers become meters, and the unit is null for words, such as "max". */
export function amountOf(reps: string): { amount: string; unit: AmountUnit | null } {
  const m = AMOUNT.exec(reps.trim());
  if (!m) return { amount: reps, unit: null };
  if (m[2]?.toLowerCase() === 'km') return { amount: m[1]!.replace(/\d+(?:[.,]\d+)?/g, (n) => String(Math.round(Number(n.replace(',', '.')) * 1000))), unit: 'm' };
  return { amount: m[1]!, unit: m[2] ? (m[2].toLowerCase().replace('sec', 's') as AmountUnit) : 'reps' };
}
/** Puts them back together. Words, and numbers typed with their own unit, stay as they are. */
export const withUnit = (amount: string, unit: AmountUnit) => (unit !== 'reps' && amountOf(amount).unit === 'reps' ? `${amount.trim()} ${unit}` : amount);
/** What an exercise can be counted in. Nobody counts the reps of a run. */
export const unitsOf = (exercise: Pick<Exercise, 'measure'> | undefined): AmountUnit[] => UNITS.filter((u) => u !== 'reps' || exercise?.measure !== 'distance_time');
/** What an exercise is most likely counted in, until the coach picks something else. */
export function usualUnit(exercise: Pick<Exercise, 'measure'> | undefined, section: SectionKind): AmountUnit {
  if (exercise?.measure === 'time') return 's';
  if (exercise?.measure === 'distance_time') return section === 'warm_up' || section === 'cooldown' ? 'min' : 'm';
  return 'reps';
}

/** Items people log set by set. The rest is done or not done. */
export function isLogged(item: Item, exercise: Exercise | undefined): boolean {
  if (item.plan) return exercise?.measure !== 'time' && exercise?.measure !== 'distance_time' && item.plan.every((s) => ['reps', null].includes(amountOf(s.reps).unit));
  const { unit } = amountOf(item.reps);
  if (!item.sets || exercise?.measure === 'time' || exercise?.measure === 'distance_time' || (unit && unit !== 'reps')) return false;
  return item.pct !== null || item.kg !== null || exercise?.measure === 'weight_reps' || (exercise?.measure === 'reps' && /^\d+(-\d+)?$/.test(item.reps));
}

export const ownDay = (userId: string, day: string) => `${userId}|${day}`;
/** True when a part is in someone's plan. On a day changed for them, the shared parts are not. */
export const isFor = (part: Part, userId: string, teams: { id: string; people: string[] }[] = [], ownDays?: Set<string>) =>
  part.user_id === null && ownDays?.has(ownDay(userId, part.day)) ? false : part.team_id ? teams.some((t) => (t.id === part.team_id || part.also_teams?.includes(t.id)) && t.people.includes(userId)) : part.user_id === null || part.user_id === userId;

/** True when a section belongs to the plan of this person, this team or everyone. One for several teams is in the plan of each. */
export const inPlanOf = (part: Pick<Part, 'user_id' | 'team_id' | 'also_teams'>, to: Pick<Part, 'user_id' | 'team_id'>) =>
  part.user_id === to.user_id && (part.team_id === to.team_id || (to.team_id !== null && Boolean(part.also_teams?.includes(to.team_id))));

export const inOrder = (parts: Part[]) => parts.slice().sort((a, b) => a.day.localeCompare(b.day) || a.position - b.position || a.id.localeCompare(b.id));

export type Top = { day: string; kg: number; reps: number; planned: number | null };
/** The best set of each day for one exercise, oldest first, with what the plan asked for. A test is a record and stands with those, because one heavy single makes the training after it look like a step back. */
export function history(sets: SetLog[], exerciseId: string): Top[] {
  const days = new Map<string, Top>();
  for (const s of sets) {
    if (s.exercise_id !== exerciseId || s.test || (s.kg === null && s.reps === null)) continue;
    const now = { day: s.day, kg: s.kg ?? 0, reps: s.reps ?? 0, planned: s.planned_kg ?? null };
    const top = days.get(s.day);
    if (!top || now.kg > top.kg || (now.kg === top.kg && now.reps > top.reps)) days.set(s.day, now);
  }
  return [...days.values()].sort((a, b) => a.day.localeCompare(b.day));
}
