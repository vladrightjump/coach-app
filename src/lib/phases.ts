import { addDays, daysBetween, monday, shortDate, today, weekday, weekOf } from './days.ts';
import type { Target } from './spread.ts';

/** What some weeks are for, such as "Build". For one person or for a team. */
export type Phase = Target & {
  id: string;
  name: string;
  first_day: string;
  last_day: string;
  /** The load a week should have. Only coaches get it. */
  weekly_load?: number | null;
  /** Up to three words for a day of the week, from Monday, '1', to Sunday, '7'. */
  focus: Partial<Record<string, string[]>>;
};
export const MOST_WORDS = 3;
/** The database takes no longer words. */
export const LONGEST_WORD = 24;

/** The last day of a phase of some weeks. It is always a Sunday, so a phase from a Wednesday still has the weeks that were asked for. */
export const lastDayOf = (first: string, weeks: number) => addDays(monday(first), weeks * 7 - 1);
type Days = Pick<Phase, 'first_day' | 'last_day'>;
/** Which week of the phase a day is in. Weeks start on Monday, also when the phase doesn't. */
export function weekIn({ first_day, last_day }: Days, day: string): { week: number; of: number } {
  const at = (d: string) => daysBetween(monday(first_day), monday(d)) / 7 + 1;
  return { week: at(day), of: at(last_day) };
}
export const lengthOf = (phase: Days) => weekIn(phase, phase.last_day).of;
/** "Week 2 of 4", or nothing for a single week. */
export function weekWords(phase: Days, day: string): string {
  const { week, of } = weekIn(phase, day);
  return of > 1 ? `Week ${week} of ${of}` : '';
}
/** "Build, week 2 of 4". */
export const phaseLine = (phase: Phase, day: string) => [phase.name, weekWords(phase, day).toLowerCase()].filter(Boolean).join(', ');

/** The phase a day is in: the one of the person, or else of one of their teams. A client only has their own teams. */
export function phaseOn(phases: Phase[], { user_id, team_id }: Target, day: string, teams: { id: string; people: string[] }[] = []): Phase | null {
  const now = phases.filter((p) => p.first_day <= day && day <= p.last_day);
  if (!user_id) return now.find((p) => team_id !== null && p.team_id === team_id) ?? null;
  return now.find((p) => p.user_id === user_id) ?? now.find((p) => teams.some((t) => t.id === p.team_id && t.people.includes(user_id))) ?? null;
}
/** A phase in a week: the place of its first day there, from 0, and how many days it covers. */
export type Run = { phase: Phase; at: number; days: number };
export type PhaseOf = (day: string) => Phase | null;
/** The phases of a week in their order. Most weeks have one or none. */
export function runsOf(days: string[], phaseOf: PhaseOf): Run[] {
  const runs: Run[] = [];
  days.forEach((d, at) => {
    const phase = phaseOf(d);
    const last = runs.at(-1);
    if (phase && last?.phase.id === phase.id && last.at + last.days === at) last.days += 1;
    else if (phase) runs.push({ phase, at, days: 1 });
  });
  return runs;
}
/** "from Thursday", or nothing when it covers the whole week. */
export function runWords({ at, days: n }: Run, days: string[]): string {
  const [first, last] = [weekday(days[at]!), weekday(days[at + n - 1]!)];
  if (n === days.length) return '';
  if (n === 1) return `on ${first}`;
  return at === 0 ? `until ${last}` : at + n === days.length ? `from ${first}` : `${first} to ${last}`;
}
/** The load to aim for in a week. It is meant for a whole week, so it counts only when the phase covers most of the days. */
export const aimOf = (days: string[], phaseOf: PhaseOf): number | null => runsOf(days, phaseOf).find((r) => r.days > days.length / 2)?.phase.weekly_load ?? null;

/** Where the next phase can start: after the last one, or with the shown week. */
export function nextFirst(phases: Days[], day: string): string {
  const last = phases.map((p) => p.last_day).sort().at(-1);
  return last && last >= monday(day) ? addDays(last, 1) : monday(day);
}
/** "4 Jan to 31 Jan, now in week 2 of 4". */
export function sayPhase(phase: Days, now = today()): string {
  const of = lengthOf(phase);
  const when = phase.first_day <= now && now <= phase.last_day && of > 1 ? `now in ${weekWords(phase, now).toLowerCase()}` : `${of} ${of === 1 ? 'week' : 'weeks'}`;
  return `${shortDate(phase.first_day)} to ${shortDate(phase.last_day)}, ${when}`;
}

/** Another phase of the same person or team on some of the same days. The database refuses that. */
export const overlaps = (phases: Phase[], next: Phase): Phase | null =>
  phases.find((p) => p.id !== next.id && p.user_id === next.user_id && p.team_id === next.team_id && p.first_day <= next.last_day && next.first_day <= p.last_day) ?? null;

/** "9 weeks to go", "9 weeks to HYROX Bucharest" or "Today". Nothing without a day, or once it is over. */
export function toGo(goalDay: string | null, now = today(), goal = ''): string {
  const days = goalDay ? daysBetween(now, goalDay) : -1;
  if (days <= 0) return days === 0 ? 'Today' : '';
  const left = days < 14 ? `${days} ${days === 1 ? 'day' : 'days'}` : `${Math.round(days / 7)} weeks`;
  return `${left} to ${goal.trim() || 'go'}`;
}
/** The way to the goal from a shown week, which can be months ahead: "9 weeks to HYROX Bucharest", or "HYROX Bucharest on Saturday". */
export function goalIn(days: string[], { goal, goal_day }: { goal: string; goal_day: string | null }, now = today()): string {
  if (days.includes(now)) return toGo(goal_day, now, goal);
  return goal_day && days.includes(goal_day) ? `${goal.trim() || 'The goal'} on ${weekday(goal_day)}` : toGo(goal_day, days[0], goal);
}

/** What a day is for: "strength", or up to three words. None outside the phase. */
export const focusOn = (phase: Phase | null | undefined, day: string): string[] =>
  (phase && phase.first_day <= day && day <= phase.last_day && phase.focus[weekOf(day).indexOf(day) + 1]) || [];
/** "Run, core". */
export const focusLine = (phase: Phase | null | undefined, day: string) => focusOn(phase, day).join(', ').replace(/^./, (c) => c.toUpperCase());
/** "Today is run, core". */
export function focusWords(phase: Phase | null | undefined, day: string, now = today()): string {
  const words = focusOn(phase, day).join(', ');
  return words && `${day === now ? 'Today' : weekday(day)} is ${words}`;
}
/** The words someone typed for a day, with commas between them. */
export const wordsOf = (typed: string) => typed.split(',').map((w) => w.trim()).filter(Boolean);
