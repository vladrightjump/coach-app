import type { ReactNode } from 'react';
import { addDays, addMonths, monday, monthName, today, weekName } from '../../lib/days.ts';
import { usePhone } from '../../lib/device.ts';
import type { Layers } from '../../lib/layers.ts';
import { Icon } from '../../ui/Icon.tsx';
import type { Tab } from './Beside.tsx';
import { MoreMenu, ViewChoice, type Actions } from './MoreMenu.tsx';
import { ShowMenu } from './ShowMenu.tsx';

/** What changes in the address: the day, whose plan it is, week or month, and what stands beside it. */
export type Go = (next: { day?: string; who?: string; view?: 'month'; beside?: Tab }) => void;
type Props = {
  day: string;
  month: boolean;
  go: Go;
  onView: (view: 'week' | 'month') => void;
  layers: Layers;
  actions: Omit<Actions, 'onToday' | 'beside'>;
  /** What can be done isn't known yet. */
  loading: boolean;
  /** What is ticked. A phone says it in the title, with a way out beside it. */
  ticked: { count: string; onStop: () => void } | null;
  /** How heavy the week is. A phone shows it under the people. */
  load: ReactNode;
  /** Opens or closes what stands beside the plan. */
  beside: { name: string; open: boolean; onFlip: () => void };
};

/** Which days the plan shows, what is shown of them and what can be done. */
export function PlanHead({ day, month, go, onView, layers, actions, loading, ticked, load, beside }: Props) {
  const phone = usePhone();
  const away = month ? day.slice(0, 7) !== today().slice(0, 7) : monday(day) !== monday(today());
  const step = month ? 'Month' : 'Week';
  const onToday = away && (() => go({ day: today() }));
  // A phone lists the days, so another week starts at its top.
  const move = (by: number) => go({ day: month ? addMonths(day, by) : addDays(phone ? monday(day) : day, by * 7) });
  return (
    <div className="head plan-head" data-ticking={phone && ticked !== null}>
      <div><h1 className={phone ? 'small' : undefined}>{phone && ticked ? ticked.count : month ? monthName(day) : weekName(day)}</h1>{!phone && load}</div>
      {phone && ticked ? <button type="button" className="btn quiet" onClick={ticked.onStop}>Done</button> : (
        <span className="tools">
          {!phone && onToday && <button type="button" className="chip" onClick={onToday}>Today</button>}
          <button type="button" className="ic" aria-label={`${step} before`} onClick={() => move(-1)}><Icon name="left" /></button>
          <button type="button" className="ic" aria-label={`${step} after`} onClick={() => move(1)}><Icon name="right" /></button>
          {!phone && <><ViewChoice month={month} onView={onView} /><ShowMenu layers={layers} month={month} /><button type="button" className="chip see-beside" aria-expanded={beside.open} onClick={beside.onFlip}><span>{beside.name}</span></button></>}
          <MoreMenu actions={{ ...actions, onToday, beside: { name: beside.name, onPick: beside.onFlip } }} loading={loading} month={month} onView={onView} layers={layers} />
        </span>
      )}
    </div>
  );
}
