import { daysBetween, shortWeekday, today, weekOf } from './days.ts';
import type { Intake } from './social.ts';

/** The places the app offers first. People can name others. */
export const PLACES = ['At home', 'At the gym', 'When traveling'];
export type Time = 'any' | 'am' | 'pm' | 'both';

/** When someone can train on a day from 1 to 7. Null when they can't. */
export function timeOn(slots: string[], day: number): Time | null {
  const [am, pm] = [slots.includes(`${day}am`), slots.includes(`${day}pm`)];
  return am && pm ? 'both' : am ? 'am' : pm ? 'pm' : slots.includes(String(day)) ? 'any' : null;
}
/** The slots with another answer for one day. */
export function withTime(slots: string[], day: number, time: Time | null): string[] {
  const now = { any: [''], am: ['am'], pm: ['pm'], both: ['am', 'pm'] };
  return [...slots.filter((s) => !s.startsWith(String(day))), ...(time ? now[time].map((t) => `${day}${t}`) : [])].sort();
}
const said: Record<Time, string> = { any: '', am: ' in the morning', pm: ' in the afternoon', both: ' in the morning or afternoon' };
/** "Mon, Wed, Fri in the morning, Sat". Days at any time come last, so no other words seem to be about them. */
export function trainsOn(slots: string[]): string {
  const week = weekOf(today());
  return (['am', 'pm', 'both', 'any'] as const).flatMap((time) => {
    const days = week.filter((_, i) => timeOn(slots, i + 1) === time).map(shortWeekday).join(', ');
    return days ? [days + said[time]] : [];
  }).join(', ');
}
/** "HYROX Bucharest, in 9 weeks". */
export function goalLine({ goal, goal_day }: Pick<Intake, 'goal' | 'goal_day'>, now = today()): string {
  if (!goal_day) return goal;
  const days = daysBetween(now, goal_day);
  const weeks = Math.round(days / 7);
  const left = days < 0 ? 'done' : days === 0 ? 'today' : days === 1 ? 'tomorrow' : days < 14 ? `in ${days} days` : `in ${weeks} weeks`;
  return goal ? `${goal}, ${left}` : left.replace(/^./, (c) => c.toUpperCase());
}
