import type { Format } from './format.ts';
import type { Place } from './social.ts';
import type { Goal } from './test.ts';
import { SECTIONS, type Exercise, type SectionKind } from './types.ts';
import { toKg, toPlates, weight, type Unit } from './units.ts';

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
};
export type Score = 'done' | 'time' | 'rounds';
export type Part = {
  id: string;
  workspace_id: string;
  /** For one person, for a team, or for everyone when both are null. */
  user_id: string | null;
  team_id: string | null;
  day: string;
  position: number;
  kind: SectionKind;
  name: string;
  note: string;
  minutes: number | null;
  score: Score;
  /** How it runs. Null for sets. */
  format: Format | null;
  items: Item[];
  /** Replaces the shared parts of the day for one person. */
  own_day: boolean;
};
export type PartDraft = Omit<Part, 'id' | 'workspace_id'>;

type Named = Pick<Part, 'kind' | 'name' | 'items' | 'score'>;
/** The name a coach gave, or nothing. Parts used to be called after their first exercise, which isn't a name for all of them. Timed ones keep it, because results are compared by name. */
export function ownName({ kind, name, items, score }: Named): string {
  const given = name.trim();
  const old = kind === 'strength' && score === 'done' && given === items[0]?.name;
  return old || given === kindName(kind) ? '' : given;
}
const kindName = (kind: SectionKind) => SECTIONS.find((k) => k.id === kind)!.name;
/** What a section is called: its own name, or its kind. */
export const titleOf = (p: Named) => ownName(p) || kindName(p.kind);
/** The letter of a section in its day. It follows the order, so it isn't stored. */
export const letterOf = (at: number) => String.fromCharCode(65 + (at % 26));
export const isEmpty = (d: PartDraft) => !d.items.length && !d.note.trim() && !ownName(d);
export const finished = (d: PartDraft): PartDraft => ({ ...d, name: titleOf(d), note: d.note.trim() });

export type SetLog = { workspace_id: string; part_id: string; user_id: string; item_id: string; set_no: number; exercise_id: string; day: string; kg: number | null; reps: number | null; planned_kg: number | null; done_at: string; /** What was tested, and the result. */ test?: string | null; value?: number | null };
export type PartLog = { workspace_id: string; part_id: string; user_id: string; day: string; seconds: number | null; rounds: number | null; reps: number | null; done_at: string };
/** What someone logs for a whole part. */
export type Result = Pick<PartLog, 'seconds' | 'rounds' | 'reps'>;
export type Feedback = { workspace_id: string; user_id: string; day: string; feel: number; energy: number; pain: string; note: string; sent_at: string };
export type Best = { workspace_id: string; user_id: string; exercise_id: string; kg: number; updated_at: string };

export const FEEL = ['Very easy', 'Easy', 'About right', 'Hard', 'All out'];
export const ENERGY = ['Empty', 'Low', 'Okay', 'Good', 'Full'];

/** What someone should lift in kilograms, or null when it depends on a best they haven't set. */
export function target(item: Item, best: number | undefined, unit: Unit = 'kg'): number | null {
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
/** One line for an item, such as "5 × 5 at 80%" or "5 × 5 at 80 kg". */
export function prescription(item: Item, best?: number, unit: Unit = 'kg'): string {
  const kg = target(item, best, unit);
  const load = kg !== null ? weight(kg, unit) : item.pct !== null ? `${item.pct}%` : '';
  return [scheme(item), load].filter(Boolean).join(scheme(item) ? ' at ' : '');
}

export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`;
/** "16:18", "7 rounds" or "7 rounds + 12", or nothing when it was only marked as done. */
export function resultText({ seconds, rounds, reps }: Result): string {
  if (seconds) return clock(seconds);
  if (rounds === null || rounds === undefined) return '';
  return `${rounds} ${rounds === 1 ? 'round' : 'rounds'}${reps ? ` + ${reps}` : ''}`;
}
export const firstNumber = (s: string) => Number(/\d+/.exec(s)?.[0] ?? 0);

export type Line = { query: string; sets: number | null; reps: string | null; pct: number | null; kg: number | null };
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
  take(new RegExp(`(?:^|\\s)(\\d{1,2})\\s*[x×*]\\s*${amount}(?:\\s*${unit})?(?=[\\s@]|$)`, 'i'), (m) => {
    line.sets = Number(m[1]);
    line.reps = say(m[2]!, m[3]);
    return line.sets > 0;
  });
  if (line.sets === 0) line.sets = line.reps = null;
  // "thruster 21-15-9": fewer each round.
  if (!line.reps) take(/(?:^|\s)(\d{1,3}(?:-\d{1,3}){2,})(?=[\s@]|$)/, (m) => ((line.reps = m[1]!), true));
  // "run 5 km" and "bike 20 cal", without sets.
  if (!line.reps) take(new RegExp(`(?:^|\\s)${amount}\\s*${unit}(?=[\\s@]|$)`, 'i'), (m) => ((line.reps = say(m[1]!, m[2])), true));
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

export const newId = () => crypto.randomUUID();
export function itemFrom(exercise: Pick<Exercise, 'id' | 'name' | 'measure'>, line: Line): Item {
  const lift = exercise.measure === 'weight_reps';
  return {
    id: newId(),
    exercise_id: exercise.id,
    name: exercise.name,
    sets: line.sets ?? (lift ? 3 : null),
    // "row 5x500" means meters.
    reps: withUnit(line.reps ?? (lift ? '8' : ''), exercise.measure === 'distance_time' ? 'm' : 'reps'),
    pct: lift ? line.pct : null,
    kg: line.kg,
    rest: null,
  };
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
  const { unit } = amountOf(item.reps);
  if (!item.sets || exercise?.measure === 'time' || exercise?.measure === 'distance_time' || (unit && unit !== 'reps')) return false;
  return item.pct !== null || item.kg !== null || exercise?.measure === 'weight_reps' || (exercise?.measure === 'reps' && /^\d+(-\d+)?$/.test(item.reps));
}

export const ownDay = (userId: string, day: string) => `${userId}|${day}`;
/** True when a part is in someone's plan. On a day changed for them, the shared parts are not. */
export const isFor = (part: Part, userId: string, teams: { id: string; people: string[] }[] = [], ownDays?: Set<string>) =>
  part.user_id === null && ownDays?.has(ownDay(userId, part.day)) ? false : part.team_id ? teams.some((t) => t.id === part.team_id && t.people.includes(userId)) : part.user_id === null || part.user_id === userId;

export const inOrder = (parts: Part[]) => parts.slice().sort((a, b) => a.day.localeCompare(b.day) || a.position - b.position || a.id.localeCompare(b.id));

export type Top = { day: string; kg: number; reps: number; planned: number | null };
/** The best set of each day for one exercise, oldest first, with what the plan asked for. */
export function history(sets: SetLog[], exerciseId: string): Top[] {
  const days = new Map<string, Top>();
  for (const s of sets) {
    // A test over a distance or a time has neither.
    if (s.exercise_id !== exerciseId || (s.kg === null && s.reps === null)) continue;
    const now = { day: s.day, kg: s.kg ?? 0, reps: s.reps ?? 0, planned: s.planned_kg ?? null };
    const top = days.get(s.day);
    if (!top || now.kg > top.kg || (now.kg === top.kg && now.reps > top.reps)) days.set(s.day, now);
  }
  return [...days.values()].sort((a, b) => a.day.localeCompare(b.day));
}

export type Order = 'fastest' | 'improved';
/** Ties share a place, as they do in a race. */
export function ranked(rows: Place[], order: Order): (Place & { place: number })[] {
  const by = (p: Place) => (order === 'fastest' ? p.seconds : -(p.better_by ?? -Infinity));
  const sorted = rows.toSorted((a, b) => by(a) - by(b) || a.name.localeCompare(b.name));
  return sorted.map((p) => ({ ...p, place: sorted.findIndex((x) => by(x) === by(p)) + 1 }));
}
