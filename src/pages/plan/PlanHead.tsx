import type { Person, Team } from '../../lib/data.ts';
import { addMonths, monthName, today, weekday, weekName } from '../../lib/days.ts';
import { usePhone } from '../../lib/device.ts';
import { Icon } from '../../ui/Icon.tsx';
import { Segment } from '../../ui/Segment.tsx';
import { WeekArrows } from '../../ui/Week.tsx';
import { useMember } from '../Shell.tsx';

/** What changes in the address: the day, whose plan it is, and week or month. */
export type Go = (next: { day?: string; who?: string; view?: 'month' }) => void;
type Props = {
  day: string;
  month: boolean;
  /** The chosen person or team. Nobody means everyone. */
  chosen: string | null;
  members: Person[];
  teams: Team[] | undefined;
  go: Go;
  onView: (view: 'week' | 'month') => void;
  onTemplates: () => void;
  /** Starts ticking. Left out when there is nothing to tick. */
  onSelect: (() => void) | undefined;
};

/** Which days the plan shows, whose it is, and what can be done with it. */
export function PlanHead({ day, month, chosen, members, teams, go, onView, onTemplates, onSelect }: Props) {
  const me = useMember();
  const phone = usePhone();
  return (
    <>
      <div className="head">
        <h1>{month ? monthName(day) : phone ? weekday(day) : weekName(day)}</h1>
        {month ? (
          <span className="tools">
            {day.slice(0, 7) !== today().slice(0, 7) && <button type="button" className="chip" onClick={() => go({ day: today() })}>Today</button>}
            <button type="button" className="ic" aria-label="Month before" onClick={() => go({ day: addMonths(day, -1) })}><Icon name="left" /></button>
            <button type="button" className="ic" aria-label="Month after" onClick={() => go({ day: addMonths(day, 1) })}><Icon name="right" /></button>
          </span>
        ) : <WeekArrows day={day} onPick={(d) => go({ day: d })} />}
      </div>
      <div className="chips who" role="group" aria-label="Show the plan for">
        <button type="button" className="chip" aria-pressed={!chosen} onClick={() => go({ who: undefined })}>Everyone</button>
        {teams?.map((t) => <button key={t.id} type="button" className="chip" aria-pressed={chosen === t.id} onClick={() => go({ who: t.id })}><Icon name="people" size={18} />{t.name}</button>)}
        {members.map((m) => (
          <button key={m.user_id} type="button" className="chip" aria-pressed={chosen === m.user_id} onClick={() => go({ who: m.user_id })}>{m.user_id === me.userId ? 'Me' : m.name}</button>
        ))}
      </div>
      <div className="plan-tools">
        <Segment label="Show" options={[{ value: 'week', name: 'Week' }, { value: 'month', name: 'Month' }]} value={month ? 'month' : 'week'} onChange={onView} />
        {!month && <button type="button" className="btn quiet" onClick={onTemplates}>Templates</button>}
        {onSelect && <button type="button" className="btn quiet" onClick={onSelect}>Select</button>}
      </div>
    </>
  );
}
