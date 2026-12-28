import { Link } from '@tanstack/react-router';
import { dayMonth, dayNumber, monthOf, shortWeekday, today, weekday } from '../lib/days.ts';
import { titleOf, type Part } from '../lib/workout.ts';

/** A month at once: what each day has, by name on a laptop and by color on a phone. */
export function Month({ day, who, parts }: { day: string; who: string | undefined; parts: Part[] }) {
  const weeks = monthOf(day);
  return (
    <div className="month">
      <div className="month-days" aria-hidden="true">{weeks[0]!.map((d) => <small key={d}>{shortWeekday(d)}</small>)}</div>
      <ol>
        {weeks.flat().map((d) => {
          const on = parts.filter((p) => p.day === d);
          return (
            <li key={d} data-out={d.slice(0, 7) !== day.slice(0, 7)} data-today={d === today()}>
              <Link to="/day" search={{ day: d, who }} aria-label={`${weekday(d)} ${dayMonth(d)}: ${on.map(titleOf).join(', ') || 'nothing'}`}>
                <b>{dayNumber(d)}</b>
                {on.slice(0, 5).map((p) => <span key={p.id} className={`card ${p.kind}`}>{titleOf(p)}</span>)}
                {on.length > 5 && <small className="muted">{on.length - 5} more</small>}
              </Link>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
