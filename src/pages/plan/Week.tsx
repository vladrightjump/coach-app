import { Link } from '@tanstack/react-router';
import { useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { dayNumber, shortWeekday, today } from '../../lib/days.ts';
import type { PhaseOf } from '../../lib/phases.ts';
import type { Part } from '../../lib/workout.ts';
import { Check } from '../../ui/Check.tsx';
import { Icon } from '../../ui/Icon.tsx';
import { LoadBar } from '../../ui/LoadBars.tsx';
import { Loading } from '../../ui/State.tsx';
import { isHidden } from '../../lib/when.ts';
import { dayName, toDay } from './days.ts';
import { Later, laterWords } from './Later.tsx';
import { PartCard, type CardView } from './PartCard.tsx';
import { Focus } from './PhaseLine.tsx';

type Props = {
  /** The day in the address. A phone opens there. */
  day: string | undefined;
  days: string[];
  parts: Part[];
  loading: boolean;
  loads: (number | null)[];
  view: CardView;
  /** The line on the columns of the days, and the phase that each day is in. A program has no phase, and a phone has the line above the week. */
  phase?: ReactNode;
  phaseOf?: PhaseOf;
  /** Shown in a week without sections. */
  empty: ReactNode;
  /** Something is copied, so each day can take it. */
  onPaste: ((day: string) => void) | undefined;
  pasting: boolean;
  /** A card was dropped on another day. */
  onDrop: (id: string, day: string) => void;
};

/** The week as seven days next to each other. On a phone, below each other. */
export function Week({ day, days, parts, loading, loads, view, phase, phaseOf, empty, onPaste, pasting, onDrop }: Props) {
  const { ticks, program, phone } = view;
  const name = (d: string) => dayName(view, d);
  const [over, setOver] = useState<string | null>(null);
  const planned = loads.some((n) => n !== null);
  // In a light week a single easy day would fill the bar.
  const top = Math.max(500, ...loads.map((n) => n ?? 0));
  const none = !loading && !parts.length && !onPaste;
  // Back from a day, a phone shows that day again, but another week starts at its top. The router goes to the top of a new page first.
  const arrived = useRef(false);
  useEffect(() => {
    if (!phone || loading || arrived.current) return;
    const frame = requestAnimationFrame(() => {
      arrived.current = true;
      const el = document.getElementById(`day-${day}`);
      if (el && el.getBoundingClientRect().top > window.innerHeight / 2) el.scrollIntoView({ block: 'start' });
    });
    return () => cancelAnimationFrame(frame);
  }, [phone, loading, day]);

  function drop(e: DragEvent, d: string) {
    e.preventDefault();
    setOver(null);
    onDrop(e.dataTransfer.getData('text/plain'), d);
  }
  if (phone && loading) return <Loading />;
  return (
    <>
      {phone && none && empty}
      <div className="week" data-empty={none}>
        {phase}
        {days.map((d, i) => {
          const on = parts.filter((p) => p.day === d);
          const later = view.forCoach ? '' : laterWords(on);
          const add = onPaste
            ? <button type="button" className="btn quiet paste" aria-label={`Paste on ${name(d)}`} aria-disabled={pasting} onClick={() => onPaste(d)}><Icon name="copy" size={18} />{phone ? 'Paste' : 'Paste here'}</button>
            : <Link {...toDay(view, d)} className="ic add" aria-label={`Write ${name(d)}`}><Icon name="plus" size={20} /></Link>;
          const bar = view.load && planned && <LoadBar load={loads[i]!} top={top} none={on.length > 0 && !on.some((p) => p.effort) ? 'No effort' : ''} />;
          return (
            // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- dragging is a shortcut, the day is also in the settings of a section
            <section key={d} id={`day-${d}`} aria-label={name(d)} data-over={over === d} onDragOver={(e) => { e.preventDefault(); if (over !== d) setOver(d); }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null); }} onDrop={(e) => drop(e, d)}>
              <div className="day-head" data-today={d === today()}>
                <h2>
                  <Link {...toDay(view, d)} aria-label={`Open ${name(d)}`}><span>{phone || program ? name(d) : shortWeekday(d)}</span>{!program && <span>{dayNumber(d)}</span>}{phone && d === today() && <small>Today</small>}</Link>
                  {ticks.on && on.length > 0 && <Check on={on.every((p) => ticks.on!.has(p.id))} label={`Tick ${name(d)}`} onFlip={() => ticks.flip(on.map((p) => p.id))} />}
                </h2>
                {bar}
                {phaseOf && <Focus day={d} days={days} phaseOf={phaseOf} />}
                {phone && !ticks.on && add}
              </div>
              {later && <Later words={later} />}
              {on.map((p, n) => <PartCard key={p.id} part={p} n={n} someLater={!on.every((x) => isHidden(x))} view={view} />)}
              {!phone && !ticks.on && add}
            </section>
          );
        })}
      </div>
      {!phone && none && empty}
    </>
  );
}
