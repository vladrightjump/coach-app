import { Link } from '@tanstack/react-router';
import { useState, type DragEvent, type ReactNode } from 'react';
import { dayNumber, shortWeekday, today, weekday, weekName } from '../../lib/days.ts';
import type { Part } from '../../lib/workout.ts';
import { Icon } from '../../ui/Icon.tsx';
import { LoadBars } from '../../ui/LoadBars.tsx';
import { Loading } from '../../ui/State.tsx';
import { WeekStrip } from '../../ui/Week.tsx';
import { PartCard, type CardView } from './PartCard.tsx';
import type { Go } from './PlanHead.tsx';

type Props = {
  day: string;
  days: string[];
  parts: Part[];
  loading: boolean;
  loads: (number | null)[];
  /** The load of the week before. */
  before: number | null;
  view: CardView;
  /** Said on an empty day. */
  empty: string;
  /** Copies last week, when that makes sense. */
  copyLast: ReactNode;
  go: Go;
  /** A card was dropped on another day. */
  onDrop: (id: string, day: string) => void;
};

/** The week as seven days next to each other. On a phone, one day under a strip of the week. */
export function Week(props: Props) {
  return props.view.phone ? <OneDay {...props} /> : <SevenDays {...props} />;
}

function OneDay({ day, days, parts, loading, loads, before, view, empty, copyLast, go }: Props) {
  const here = parts.filter((p) => p.day === day);
  return (
    <>
      <WeekStrip day={day} kinds={(d) => parts.filter((p) => p.day === d).map((p) => p.kind)} onPick={(d) => go({ day: d })} />
      <div className="between under">
        <p className="muted detail">{weekName(day)}</p>
        {here.length > 0 && <Link to="/day" search={{ day, who: view.who }} className="btn quiet">Edit the day</Link>}
      </div>
      <LoadBars days={days} loads={loads} before={before} />
      {loading ? <Loading /> : (
        <div className="pile" key={day}>
          {here.map((p, n) => <PartCard key={p.id} part={p} n={n} view={view} />)}
          {!here.length && (
            <div className="empty">
              <h2>Nothing yet</h2>
              <p className="muted">{empty}</p>
              <Link to="/day" search={{ day, who: view.who }} className="btn">Write the day</Link>
              {copyLast}
            </div>
          )}
        </div>
      )}
    </>
  );
}

function SevenDays({ days, parts, loads, before, view, copyLast, onDrop }: Props) {
  const { ticks, who } = view;
  const [over, setOver] = useState<string | null>(null);
  const on = (d: string) => parts.filter((p) => p.day === d);
  function drop(e: DragEvent, d: string) {
    e.preventDefault();
    setOver(null);
    onDrop(e.dataTransfer.getData('text/plain'), d);
  }
  return (
    <>
      {copyLast && <div style={{ marginBottom: 16 }}>{copyLast}</div>}
      <LoadBars days={days} loads={loads} before={before} />
      <div className="grid7">
        {days.map((d) => (
          // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- dragging is a shortcut, the day is also in the settings of a section
          <section key={d} aria-label={weekday(d)} data-over={over === d} onDragOver={(e) => { e.preventDefault(); if (over !== d) setOver(d); }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null); }} onDrop={(e) => drop(e, d)}>
            <h2 data-today={d === today()}><Link to="/day" search={{ day: d, who }} aria-label={`Open ${weekday(d)}`}><span>{shortWeekday(d)}</span><span>{dayNumber(d)}</span></Link></h2>
            {ticks.on && on(d).length > 0 && <button type="button" className="see small" onClick={() => ticks.flip(on(d).map((p) => p.id))}>{on(d).every((p) => ticks.on!.has(p.id)) ? 'Untick the day' : 'Tick the day'}</button>}
            {on(d).map((p, n) => <PartCard key={p.id} part={p} n={n} view={view} />)}
            <Link to="/day" search={{ day: d, who }} className="ic add" aria-label={`Write ${weekday(d)}`}><Icon name="plus" size={20} /></Link>
          </section>
        ))}
      </div>
    </>
  );
}
