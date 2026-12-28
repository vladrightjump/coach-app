import { formatOf, minutesOf } from './format.ts';
import type { Part } from './workout.ts';

type Timed = Pick<Part, 'effort' | 'minutes' | 'format' | 'score'>;
/** Effort times minutes. Null when one of them is missing, because that isn't the same as easy. */
export function loadOf(p: Timed): number | null {
  const format = formatOf(p as Part);
  const minutes = p.minutes ?? (format && minutesOf(format));
  return p.effort && minutes ? p.effort * minutes : null;
}
const sum = (all: (number | null)[]) => (all.some((n) => n !== null) ? all.reduce<number>((a, n) => a + (n ?? 0), 0) : null);
/** The load of each day, and null for days that don't have one. */
export const loadsOn = (parts: (Timed & Pick<Part, 'day'>)[], days: string[]) => days.map((d) => sum(parts.filter((p) => p.day === d).map(loadOf)));
export const totalOf = (loads: (number | null)[]) => sum(loads);

/** "12% more than last week", or nothing when there is nothing to compare with. */
export function changeOf(now: number | null, before: number | null): string {
  if (!now || !before) return '';
  const by = Math.round(((now - before) / before) * 100);
  return by === 0 ? 'the same as the week before' : `${Math.abs(by)}% ${by > 0 ? 'more' : 'less'} than the week before`;
}
