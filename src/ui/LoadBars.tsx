import { shortWeekday, weekday } from '../lib/days.ts';
import { changeOf, totalOf } from '../lib/load.ts';

/** How heavy each day of a week is. Not shown until a section has an effort and minutes. */
export function LoadBars({ days, loads, before }: { days: string[]; loads: (number | null)[]; before: number | null }) {
  const total = totalOf(loads);
  if (total === null) return null;
  const top = Math.max(1, ...loads.map((n) => n ?? 0));
  const change = changeOf(total, before);
  return (
    <section className="load" aria-label="Load of the week">
      <p><b>Load {total}</b><span className="muted detail">{change || 'Effort times minutes'}</span></p>
      <ol>
        {days.map((d, i) => (
          <li key={d} aria-label={`${weekday(d)}: ${loads[i] ?? 'none'}`}>
            <span aria-hidden="true">{loads[i] !== null && <i style={{ height: `${Math.max(8, (loads[i]! / top) * 100)}%` }} />}</span>
            <small aria-hidden="true">{loads[i] ?? shortWeekday(d)}</small>
          </li>
        ))}
      </ol>
    </section>
  );
}
