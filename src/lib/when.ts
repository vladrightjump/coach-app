import { addDays, daysBetween, iso, monday } from './days.ts';
import type { Target } from './spread.ts';
import type { Part } from './workout.ts';

export type Mode = 'at_once' | 'days_ahead' | 'week';
/** When a plan becomes visible: for one person, for a team, or for everyone when both are null. The database applies it. This only says it. */
export type Rule = Target & {
  mode: Mode;
  /** Only for `days_ahead`. Zero is the day itself. */
  days_ahead: number | null;
  /** Only for `week`: 1 is Monday, 7 is Sunday, always before the week starts. */
  weekday: number | null;
  /** On the clock of the coach. */
  hour: number | null;
};

const at = (day: string, hour: number) => new Date(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8)), hour);
/** The moment a day shows up with this rule, on the clock of this device. Null for at once. */
export function showsAt({ mode, days_ahead, weekday, hour }: Rule, day: string): Date | null {
  if (mode === 'days_ahead') return at(addDays(day, -days_ahead!), hour!);
  return mode === 'week' ? at(addDays(monday(day), weekday! - 8), hour!) : null;
}
/** When the next whole week shows up. Null for the other rules, which have no such moment. */
export function nextShow(rule: Rule, now = new Date()): Date | null {
  if (rule.mode !== 'week') return null;
  const first = showsAt(rule, addDays(monday(iso(now)), 7))!;
  return first > now ? first : showsAt(rule, addDays(monday(iso(now)), 14));
}
/** The rule a section follows: the most personal one. With several teams, of a person or of the section, it is the one that shows last. */
export function ruleFor(rules: Rule[], { user_id, team_id, also_teams }: Target & Pick<Part, 'also_teams'>, day: string, teams: { id: string; people: string[] }[] = []): Rule | null {
  const late = (r: Rule | null) => (r && showsAt(r, day)?.getTime()) ?? 0;
  if (team_id && also_teams?.length) return [team_id, ...also_teams].map((id) => ruleFor(rules, { user_id: null, team_id: id }, day)).toSorted((a, b) => late(b) - late(a))[0] ?? null;
  const own = rules.find((r) => (user_id ? r.user_id === user_id : team_id && r.team_id === team_id));
  const inTeams = user_id ? rules.filter((r) => teams.some((t) => t.id === r.team_id && t.people.includes(user_id))).toSorted((a, b) => late(b) - late(a)) : [];
  return own ?? inTeams[0] ?? rules.find((r) => !r.user_id && !r.team_id) ?? null;
}

export const hourOf = (hour: number) => `${String(hour).padStart(2, '0')}:00`;
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
/** One line for the settings. */
export function ruleWords(rule: Rule | null): string {
  if (!rule || rule.mode === 'at_once') return 'At once';
  const { days_ahead: n, weekday, hour } = rule;
  return rule.mode === 'week' ? `The whole week on ${DAYS[weekday! - 1]}, ${hourOf(hour!)}` : `${n ? `${n} ${n === 1 ? 'day' : 'days'} ahead` : 'On the day itself'}, ${hourOf(hour!)}`;
}
/** "today at 18:00", "on Sunday at 18:00" or, when it is further away, "on Sunday 10 January at 18:00". */
export function whenWords(moment: string | Date, now = new Date(), timeZone?: string): string {
  const format = new Intl.DateTimeFormat('en-GB', { timeZone, weekday: 'long', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const read = (d: Date) => Object.fromEntries(format.formatToParts(d).map((p) => [p.type, p.value]));
  const dayOf = (p: Record<string, string>) => `${p.year}-${p.month}-${p.day}`;
  const then = read(new Date(moment));
  const away = daysBetween(dayOf(read(now)), dayOf(then));
  const month = new Intl.DateTimeFormat('en-GB', { month: 'long' }).format(at(dayOf(then), 12));
  const day = away === 0 ? 'today' : away === 1 ? 'tomorrow' : away > 1 && away < 7 ? `on ${then.weekday}` : `on ${then.weekday} ${Number(then.day)} ${month}`;
  return `${day} at ${then.hour}:${then.minute}`;
}
/** True while people can't see a section yet. */
export const isHidden = ({ visible_from }: Pick<Part, 'visible_from'>, now = new Date()) => Boolean(visible_from) && Date.parse(visible_from!) > now.getTime();
