import { Link } from '@tanstack/react-router';
import { dayMonth, dayNumber, monthOf, shortWeekday, today, weekday, weekName } from '../lib/days.ts';
import { loadsOn, totalOf } from '../lib/load.ts';
import { aimOf, type PhaseOf } from '../lib/phases.ts';
import { isHidden } from '../lib/when.ts';
import { titleOf, type Part } from '../lib/workout.ts';
import { Check } from '../ui/Check.tsx';
import { Icon } from '../ui/Icon.tsx';
import { WeekLoad } from '../ui/LoadBars.tsx';
import { laterWords } from './plan/Later.tsx';
import type { CardView } from './plan/PartCard.tsx';
import { PhaseLine } from './plan/PhaseLine.tsx';

type Props = { day: string; parts: Part[]; view: CardView; phaseOf: PhaseOf; /** Something is copied, so each day can take it. */ onPaste: ((day: string) => void) | undefined; pasting: boolean };

/** A month at once: what each day has, by name on a laptop and by color on a phone. Each week can be ticked. */
export function Month({ day, parts, view: { phone, who, ticks, load, forCoach }, phaseOf, onPaste, pasting }: Props) {
  const weeks = monthOf(day);
  const most = phone ? 5 : 3;
  return (
    <div className="month">
      <div className="month-week month-days" aria-hidden="true"><i />{weeks[0]!.map((d) => <small key={d}>{shortWeekday(d)}</small>)}</div>
      {weeks.map((days) => {
        const inWeek = parts.filter((p) => days.includes(p.day));
        return (
          <section key={days[0]} className="month-week" aria-label={weekName(days[0]!)}>
            <div>
              {inWeek.length > 0 && <Check on={inWeek.every((p) => ticks.on?.has(p.id))} label={`Tick the week ${weekName(days[0]!)}`} onFlip={() => ticks.flip(inWeek.map((p) => p.id))} />}
              {load && <WeekLoad load={totalOf(loadsOn(inWeek, days))} aim={aimOf(days, phaseOf)} phone={phone} />}
            </div>
            <PhaseLine days={days} phaseOf={phaseOf} month />
            {days.map((d) => {
              const on = inWeek.filter((p) => p.day === d);
              const later = forCoach ? '' : laterWords(on);
              return (
                <div key={d} className="month-day" data-out={d.slice(0, 7) !== day.slice(0, 7)} data-today={d === today()}>
                  <Link to="/day" search={{ day: d, who }} aria-label={`${weekday(d)} ${dayMonth(d)}: ${on.map(titleOf).join(', ') || 'nothing'}${later && `. ${later}`}`} title={later || undefined}>
                    <span className="month-date"><b>{dayNumber(d)}</b>{later && <Icon name="clock" size={phone ? 14 : 16} />}</span>
                    {on.slice(0, most).map((p) => <span key={p.id} className={`card ${p.kind}`} data-later={!forCoach && isHidden(p)}>{!phone && titleOf(p)}</span>)}
                    {on.length > most && <small className="muted">{phone ? `+${on.length - most}` : `${on.length - most} more`}</small>}
                  </Link>
                  {onPaste && <button type="button" className="btn quiet paste" aria-label={`Paste on ${weekday(d)} ${dayMonth(d)}`} aria-disabled={pasting} onClick={() => onPaste(d)}><Icon name="copy" size={18} />{!phone && 'Paste'}</button>}
                </div>
              );
            })}
          </section>
        );
      })}
    </div>
  );
}
