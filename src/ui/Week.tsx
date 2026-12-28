import { addDays, dayMonth, dayNumber, monday, shortWeekday, today, weekday, weekOf } from '../lib/days.ts';
import type { SectionKind } from '../lib/types.ts';
import { Icon } from './Icon.tsx';

/** The seven days of a week with a marker that slides to the chosen one. */
export function WeekStrip({ day, kinds, onPick }: { day: string; kinds: (day: string) => SectionKind[]; onPick: (day: string) => void }) {
  const days = weekOf(day);
  return (
    <div className="strip" style={{ '--at': days.indexOf(day) } as React.CSSProperties} role="group" aria-label="Day">
      {days.map((d) => (
        <button key={d} type="button" aria-pressed={d === day} aria-current={d === today() ? 'date' : undefined} aria-label={`${weekday(d)} ${dayMonth(d)}`} onClick={() => onPick(d)}>
          <small>{shortWeekday(d)}</small>
          <b>{dayNumber(d)}</b>
          <span className="dots">{kinds(d).slice(0, 5).map((k, i) => <i key={i} className={k} />)}</span>
        </button>
      ))}
    </div>
  );
}

export function WeekArrows({ day, onPick }: { day: string; onPick: (day: string) => void }) {
  const away = monday(day) !== monday(today());
  return (
    <span className="tools">
      {away && <button type="button" className="chip" onClick={() => onPick(today())}>Today</button>}
      <button type="button" className="ic" aria-label="Week before" onClick={() => onPick(addDays(day, -7))}><Icon name="left" /></button>
      <button type="button" className="ic" aria-label="Week after" onClick={() => onPick(addDays(day, 7))}><Icon name="right" /></button>
    </span>
  );
}
