import { Link } from '@tanstack/react-router';
import type { Team } from '../../lib/data.ts';
import { weekday } from '../../lib/days.ts';
import type { Did } from '../../lib/done.ts';
import { formatLine, markOf } from '../../lib/format.ts';
import { alsoFor, inWords, teamsOf } from '../../lib/shared.ts';
import type { Unit } from '../../lib/units.ts';
import { isHidden } from '../../lib/when.ts';
import { letterOf, prescription, timeAndEffort, titleOf, type Part } from '../../lib/workout.ts';
import { hasVersions, versionsOf } from '../../lib/versions.ts';
import { Icon } from '../../ui/Icon.tsx';
import { Mark } from '../../ui/Mark.tsx';
import { Marks, type MarkName } from '../../ui/Marks.tsx';
import { Went } from '../../ui/Went.tsx';
import type { Ticks } from '../Selection.tsx';

/** What every card of the plan needs to know. */
export type CardView = {
  phone: boolean;
  /** The person or team in the address, kept when a card is opened. */
  who: string | undefined;
  /** Written for the chosen person or team, not shared with them. */
  isTarget: (p: Part) => boolean;
  teams: Team[] | undefined;
  /** The team whose plan is open. */
  team: string | null;
  /** The section with the exercises this person did. */
  theirs: (p: Part) => Part;
  best: Map<string, number>;
  body: number | null | undefined;
  unit: Unit;
  ticks: Ticks;
  /** What is in a section, or only its name. */
  exercises: boolean;
  /** A coach sees everything at once, so nothing is hidden in the plan of one. */
  forCoach: boolean;
  /** The bars in the heads of the days. */
  load: boolean;
  /** How a section went, in words. Left out when results are off or not here yet. */
  went?: (p: Part) => { did: Did; text: string } | null;
};

/** What a section has besides its exercises. */
const marksOf = (p: Part, later: boolean): MarkName[] => [...(later ? (['later'] as const) : []), ...(p.also_teams?.length ? (['teams'] as const) : []), ...(p.score === 'done' ? [] : (['score'] as const))];

/** One section in the plan. Opens its day, or is ticked while ticking. */
export function PartCard({ part: p, n, mixed, view: { phone, who, isTarget, theirs, team, teams, best, body, unit, ticks, exercises, forCoach, went } }: { part: Part; n: number; /** Some of its day is hidden and some isn't. */ mixed: boolean; view: CardView }) {
  const on = ticks.on?.has(p.id) ?? false;
  const later = !forCoach && isHidden(p);
  const how = went?.(p);
  const also = alsoFor(p, teams, team);
  return (
    <div className="tickable" data-on={on} data-ticking={ticks.on !== null} {...ticks.card(p.id, phone)}>
      <Link to="/day" search={{ day: p.day, who, part: p.id }} className={`card part ${p.kind}`} data-later={later} draggable={!phone && !ticks.on} onDragStart={(e) => { e.dataTransfer.setData('text/plain', p.id); e.dataTransfer.effectAllowed = 'move'; }}>
        <span className="part-top"><b><Mark>{letterOf(n)}</Mark>{titleOf(p)}</b><Marks has={marksOf(p, later && mixed)} /></span>
        {exercises && (
          <>
            {timeAndEffort(p) && <span className="muted detail">{timeAndEffort(p)}</span>}
            {formatLine(p) && <span className="detail"><b>{formatLine(p)}</b></span>}
            {theirs(p).items.map((i, at) => <span key={i.id} className="line"><span><Mark>{markOf(p, letterOf(n), at)}</Mark>{i.name}</span><span>{prescription(i, best.get(i.exercise_id), unit, body)}</span></span>)}
            {hasVersions(p) && <span className="detail">{versionsOf(p).length} versions: {versionsOf(p).map((v) => v.name).join(', ')}</span>}
            {p.note && <span className="detail muted steps">{p.note}</span>}
            {isTarget(p) && also && <span className="detail muted">{also}</span>}
            {!isTarget(p) && <span className="detail muted">{p.team_id ? `For ${inWords(teamsOf(p, teams).map((t) => t.name)) || 'a team'}` : 'For everyone'}</span>}
          </>
        )}
        {how && <Went {...how} />}
      </Link>
      <button type="button" className="tick" role="checkbox" aria-checked={on} aria-label={`Tick ${titleOf(p)} on ${weekday(p.day)}`} onClick={() => { if (!ticks.on) ticks.flip([p.id]); }}><Icon name="check" size={16} /></button>
    </div>
  );
}
