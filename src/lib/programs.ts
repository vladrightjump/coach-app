import { addDays, dayMonth, daysBetween, monday, today } from './days.ts';
import { loosen, type Loose } from './spread.ts';
import { many, type Part } from './workout.ts';

/** A plan written as Day 1, Day 2 and so on. The offset of its sections counts from Day 1, which is 0. */
export type Program = {
  id: string;
  name: string;
  /** Who it is for, such as "Has lifted a year". */
  level: string;
  /** In days. */
  length: number;
  days_a_week: number | null;
  minutes: number | null;
  tags: string[];
  /** Written only for one invited person. It isn't in the list of programs. */
  personal: boolean;
  archived_at: string | null;
};
export type FullProgram = Program & { parts: Loose[]; /** Counted by the database, one more with each change. A change says which count it was made from. */ edits: number };
/** What a page makes. The database fills in the rest. */
export type NewProgram = Omit<FullProgram, 'archived_at' | 'edits'>;
/** A program that was given to someone. Once it starts it is a copy, so its name and length stay. */
export type Start = Pick<Program, 'name' | 'level' | 'length' | 'days_a_week' | 'minutes'> & {
  id: string;
  user_id: string;
  program_id: string;
  /** How many sections the program has. One without any can't be started yet. */
  sections: number;
  /** Null until a first day is picked. */
  first_day: string | null;
  /** The first day that was taken away when the coach stopped it. */
  stopped_on: string | null;
  given_at: string;
};

export type StartState = 'given' | 'ahead' | 'running' | 'finished' | 'stopped';
/** `given` waits for a first day, and `ahead` has one that is still to come. */
export function stateOf({ first_day, stopped_on, length }: Pick<Start, 'first_day' | 'stopped_on' | 'length'>, now = today()): StartState {
  if (!first_day) return 'given';
  if (stopped_on) return 'stopped';
  const at = daysBetween(first_day, now);
  return at < 0 ? 'ahead' : at < length ? 'running' : 'finished';
}
/** Which day of the program a date is, from 1. Null outside of it, and from the day it was stopped. */
export function dayOf({ first_day, stopped_on, length }: Pick<Start, 'first_day' | 'stopped_on' | 'length'>, day = today()): number | null {
  if (!first_day || (stopped_on && day >= stopped_on)) return null;
  const at = daysBetween(first_day, day);
  return at >= 0 && at < length ? at + 1 : null;
}
/** "Day 3 of 28", "Starts 4 January", "Finished", "Stopped on day 10" or "Not started". */
export function dayLine(start: Pick<Start, 'first_day' | 'stopped_on' | 'length'>, now = today()): string {
  const { first_day, stopped_on, length } = start;
  const stopped = first_day && stopped_on ? daysBetween(first_day, stopped_on) + 1 : 0;
  return {
    given: 'Not started',
    ahead: `Starts ${first_day && dayMonth(first_day)}`,
    running: `Day ${dayOf(start, now)} of ${length}`,
    finished: 'Finished',
    stopped: stopped > 0 ? `Stopped on day ${stopped}` : 'Stopped before it started',
  }[stateOf(start, now)];
}

/** "4 weeks", or "10 days" when it isn't whole weeks. */
export const lengthText = (days: number) => (days % 7 ? many(days, 'day') : many(days / 7, 'week'));
/** "4 weeks, 4 days a week, 60 min". */
export const aboutProgram = ({ length, days_a_week, minutes }: Pick<Program, 'length' | 'days_a_week' | 'minutes'>) =>
  [lengthText(length), days_a_week && `${many(days_a_week, 'day')} a week`, minutes && `${minutes} min`].filter(Boolean).join(', ');

export const weeksIn = (length: number) => Math.ceil(length / 7);
/** "Week 2 of 4", for a day from 1. */
export const weekLine = (day: number, length: number) => `Week ${weeksIn(day)} of ${weeksIn(length)}`;

/** Day 1 of a program while it is on a page made for dates. A Monday. */
export const DAY_ONE = '2000-01-03';
/** The date that stands for a day of a program, from 1, and back. */
export const dateOf = (day: number) => addDays(DAY_ONE, day - 1);
export const numberOf = (date: string) => daysBetween(DAY_ONE, date) + 1;
/** The sections of a program as parts of a plan, so the grid, the cards and the editor of a plan can show them. */
export function toParts(sections: Loose[], ws: string): Part[] {
  const used = new Map<number, number>();
  return sections.map(({ offset, ...rest }, n) => {
    const position = (used.get(offset) ?? 0) + 1;
    used.set(offset, position);
    return { ...rest, id: `${n}`, workspace_id: ws, user_id: null, team_id: null, day: dateOf(offset + 1), position, own_day: false };
  });
}
export const asSections = (parts: Omit<Part, 'id' | 'workspace_id'>[]): Loose[] => loosen(parts, DAY_ONE);

/** Who is on it, in a few words for a list: "Dan, Eva. Ion hasn't started", or "5 finished it" when nobody is on it now. */
export function whoLine(starts: Start[], names: Map<string, string>, now = today()): string {
  const of = (state: StartState) => starts.filter((s) => stateOf(s, now) === state);
  const name = (s: Start) => names.get(s.user_id) ?? 'Someone';
  const [running, ahead, given, finished] = [of('running'), of('ahead'), of('given'), of('finished')];
  const on = [...running.map(name), ...ahead.map((s) => `${name(s)}, starts ${dayMonth(s.first_day!)}`)];
  const words = [
    on.length > 3 ? `${on.length} people` : on.join(', '),
    given.length === 1 ? `${name(given[0]!)} hasn't started` : given.length ? `${given.length} haven't started` : '',
  ].filter(Boolean).join('. ');
  return words || (finished.length ? `${finished.length} finished it` : starts.length ? 'Nobody now' : 'Nobody yet');
}
/** The days a person is asked about first: today, the two after it, and the next Monday or one more. */
export function firstDays(now = today()): string[] {
  const near = [0, 1, 2].map((n) => addDays(now, n));
  const next = addDays(monday(now), 7);
  return [...near, near.includes(next) ? addDays(now, 3) : next];
}

/** Changing the days of a program. A section is found by the id `toParts` gives it, and what is added to a day comes last. */
const inDays = (sections: Loose[]) => sections.toSorted((a, b) => a.offset - b.offset);
export const addTo = (all: Loose[], more: Loose[], day: number) => inDays([...all, ...more.map((s) => ({ ...s, offset: s.offset + day - 1 }))]);
export const takeOut = (all: Loose[], ids: Set<string>) => all.filter((_, n) => !ids.has(`${n}`));
export const moveBy = (all: Loose[], ids: Set<string>, days: number) => inDays([...takeOut(all, ids), ...all.filter((_, n) => ids.has(`${n}`)).map((s) => ({ ...s, offset: s.offset + days }))]);
export const dayIn = (all: Loose[], day: number) => all.filter((s) => s.offset === day - 1);
/** The same content. The database gives the parts of a value back in its own order. */
export const isSame = (a: unknown, b: unknown) => inOrder(a) === inOrder(b);
const inOrder = (value: unknown) => JSON.stringify(value, (_, v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));
export const withDay = (all: Loose[], day: number, sections: Loose[]) => inDays([...all.filter((s) => s.offset !== day - 1), ...sections]);
/** The length it needs. It grows by whole weeks when it had whole weeks, and never gets shorter by itself. */
export function fitLength(length: number, sections: Loose[]): number {
  const last = Math.max(0, ...sections.map((s) => s.offset + 1));
  return last <= length ? length : length % 7 ? last : weeksIn(last) * 7;
}
