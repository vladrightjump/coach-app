import { dayNumber, shortWeekday, today, weekday } from '../lib/days.ts';
import { formatLine, markOf } from '../lib/format.ts';
import type { PhaseOf } from '../lib/phases.ts';
import type { Unit } from '../lib/units.ts';
import { letterOf, prescription, timeAndEffort, titleOf, type Part } from '../lib/workout.ts';
import { Mark } from '../ui/Mark.tsx';
import { extrasOf, Marks } from '../ui/Marks.tsx';
import { Note } from '../ui/Note.tsx';
import { Went } from '../ui/Went.tsx';
import { Focus } from './plan/PhaseLine.tsx';
import './client-week.css';

type Props = {
  days: string[];
  /** Only what is planned for this person. */
  parts: Part[];
  phaseOf: PhaseOf;
  best: Map<string, number>;
  body: number | null | undefined;
  unit: Unit;
  /** Something in this week isn't visible yet, so an empty day may not be a rest day. */
  hidden: boolean;
  resultOf: (p: Part) => string;
  /** The name of their version, or nothing when there is only one. */
  versionOf: (p: Part) => string;
  /** Which day of its program a section is on, or nothing. */
  programOf: (p: Part) => string;
  isDone: (p: Part) => boolean;
  onOpen: (id: string) => void;
};

/** The own week on a laptop, seven days next to each other. Only to read and to log. */
export function ClientWeek({ days, parts, phaseOf, best, body, unit, hidden, resultOf, versionOf, programOf, isDone, onOpen }: Props) {
  return (
    <div className="own-week">
      {days.map((d) => {
        const on = parts.filter((p) => p.day === d);
        return (
          <section key={d} aria-label={weekday(d)}>
            <h2 aria-current={d === today() ? 'date' : undefined}><span>{shortWeekday(d)}</span><span>{dayNumber(d)}</span></h2>
            <Focus day={d} days={days} phaseOf={phaseOf} />
            {on.map((p, n) => {
              return (
                <button key={p.id} type="button" className={`card part ${p.kind}`} aria-haspopup="dialog" onClick={() => onOpen(p.id)}>
                  <span className="part-top"><b><Mark>{letterOf(n)}</Mark>{titleOf(p)}</b><Marks has={[...(p.score === 'done' ? [] : (['score'] as const)), ...extrasOf(p)]} /></span>
                  {timeAndEffort(p) && <span className="muted detail">{timeAndEffort(p)}</span>}
                  {versionOf(p) && <span className="detail"><b>{versionOf(p)}</b></span>}
                  {formatLine(p) && <span className="detail"><b>{formatLine(p)}</b></span>}
                  {p.items.map((i, at) => <span key={i.id} className="line"><span><Mark>{markOf(p, letterOf(n), at)}</Mark>{i.name}</span><span className="muted">{prescription(i, best.get(i.exercise_id), unit, body)}</span></span>)}
                  {p.note && <Note flat className="detail muted" text={p.note} />}
                  {programOf(p) && <span className="detail muted">{programOf(p)}</span>}
                  <Went did={isDone(p) ? 'done' : 'started'} text={resultOf(p)} />
                </button>
              );
            })}
            {!on.length && <p className="muted detail">{hidden && d >= today() ? 'Not shown yet' : 'Rest'}</p>}
          </section>
        );
      })}
    </div>
  );
}
