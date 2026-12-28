import { addDays, daysBetween, monday, today, weekOf } from './days.ts';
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

/** The last day of a phase of some weeks. */
export const lastDayOf = (first: string, weeks: number) => addDays(first, weeks * 7 - 1);
type Days = Pick<Phase, 'first_day' | 'last_day'>;
/** Which week of the phase a day is in. Weeks start on Monday, also when the phase doesn't. */
export function weekIn({ first_day, last_day }: Days, day: string): { week: number; of: number } {
  const at = (d: string) => daysBetween(monday(first_day), monday(d)) / 7 + 1;
  return { week: at(day), of: at(last_day) };
}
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

/** What a day is for: "strength", or up to three words. None outside the phase. */
export const focusOn = (phase: Phase | null | undefined, day: string): string[] =>
  (phase && phase.first_day <= day && day <= phase.last_day && phase.focus[weekOf(day).indexOf(day) + 1]) || [];
/** "Run, core". */
export const focusLine = (phase: Phase | null | undefined, day: string) => focusOn(phase, day).join(', ').replace(/^./, (c) => c.toUpperCase());
