/** Days are plain local dates, written 2026-12-28, so they never move with the time zone. */
export const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const today = () => iso(new Date());
/** Noon, so that adding days never slips over a clock change. */
const at = (day: string) => new Date(`${day}T12:00:00`);
export const isDay = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(at(s).getTime()) && iso(at(s)) === s;

export function addDays(day: string, n: number): string {
  const d = at(day);
  d.setDate(d.getDate() + n);
  return iso(d);
}
export const monday = (day: string) => addDays(day, -((at(day).getDay() + 6) % 7));
export const weekOf = (day: string) => Array.from({ length: 7 }, (_, i) => addDays(monday(day), i));

const format = (options: Intl.DateTimeFormatOptions) => {
  const f = new Intl.DateTimeFormat('en-GB', options);
  return (day: string) => f.format(at(day));
};
export const weekday = format({ weekday: 'long' });
export const shortWeekday = format({ weekday: 'short' });
export const dayMonth = format({ day: 'numeric', month: 'long' });
export const shortDate = format({ day: 'numeric', month: 'short' });
export const dayNumber = (day: string) => String(Number(day.slice(8)));

export function weekName(day: string): string {
  const [first, last] = [monday(day), addDays(monday(day), 6)];
  return first.slice(0, 7) === last.slice(0, 7) ? `${dayNumber(first)} to ${dayMonth(last)}` : `${shortDate(first)} to ${shortDate(last)}`;
}
