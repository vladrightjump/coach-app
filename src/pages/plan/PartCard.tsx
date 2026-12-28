import { Link } from '@tanstack/react-router';
import type { Team } from '../../lib/data.ts';
import { weekday } from '../../lib/days.ts';
import { formatLine, markOf } from '../../lib/format.ts';
import type { Unit } from '../../lib/units.ts';
import { letterOf, prescription, timeAndEffort, titleOf, type Part } from '../../lib/workout.ts';
import { Icon } from '../../ui/Icon.tsx';
import { Mark } from '../../ui/Mark.tsx';
import { Marks, type MarkName } from '../../ui/Marks.tsx';
import type { Ticks } from '../Selection.tsx';

/** What every card of the plan needs to know. */
export type CardView = {
  phone: boolean;
  /** The person or team in the address, kept when a card is opened. */
  who: string | undefined;
  /** Written for the chosen person or team, not shared with them. */
  isTarget: (p: Part) => boolean;
  teams: Team[] | undefined;
  best: Map<string, number>;
  body: number | null | undefined;
  unit: Unit;
  ticks: Ticks;
  /** What is in a section, or only its name. */
  exercises: boolean;
  /** The bars in the heads of the days. */
  load: boolean;
};

/** What a section has besides its exercises. */
const marksOf = (p: Part): MarkName[] => (p.score === 'done' ? [] : ['score']);

/** One section in the plan. Opens its day, or is ticked while ticking. */
export function PartCard({ part: p, n, view: { phone, who, isTarget, teams, best, body, unit, ticks, exercises } }: { part: Part; n: number; view: CardView }) {
  const on = ticks.on?.has(p.id) ?? false;
  return (
    <div className="tickable" data-on={on} data-ticking={ticks.on !== null} {...ticks.card(p.id, phone)}>
      <Link to="/day" search={{ day: p.day, who, part: p.id }} className={`card part ${p.kind}`} draggable={!phone && !ticks.on} onDragStart={(e) => { e.dataTransfer.setData('text/plain', p.id); e.dataTransfer.effectAllowed = 'move'; }}>
        <span className="part-top"><b><Mark>{letterOf(n)}</Mark>{titleOf(p)}</b><Marks has={marksOf(p)} /></span>
        {exercises && (
          <>
            {timeAndEffort(p) && <span className="muted detail">{timeAndEffort(p)}</span>}
            {formatLine(p) && <span className="detail"><b>{formatLine(p)}</b></span>}
            {p.items.map((i, at) => <span key={i.id} className="line"><span><Mark>{markOf(p, letterOf(n), at)}</Mark>{i.name}</span><span>{prescription(i, best.get(i.exercise_id), unit, body)}</span></span>)}
            {p.note && <span className="detail muted steps">{p.note}</span>}
            {!isTarget(p) && <span className="detail muted">{p.team_id ? `For ${teams?.find((t) => t.id === p.team_id)?.name ?? 'a team'}` : 'For everyone'}</span>}
          </>
        )}
      </Link>
      <button type="button" className="tick" role="checkbox" aria-checked={on} aria-label={`Tick ${titleOf(p)} on ${weekday(p.day)}`} onClick={() => { if (!ticks.on) ticks.flip([p.id]); }}><Icon name="check" size={16} /></button>
    </div>
  );
}
