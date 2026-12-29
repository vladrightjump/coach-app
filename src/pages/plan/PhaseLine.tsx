import { usePhone } from '../../lib/device.ts';
import type { Team } from '../../lib/data.ts';
import { weekOf } from '../../lib/days.ts';
import { usePhases } from '../../lib/phaseHooks.ts';
import { focusWords, goalIn, phaseLine, phaseOn, runsOf, runWords, weekWords, type PhaseOf } from '../../lib/phases.ts';
import { useIntake } from '../../lib/social.ts';
import type { Target } from '../../lib/spread.ts';
import { useMember } from '../Shell.tsx';
import './phase.css';

type Goal = { ws: string; person: string };
type Props = { days: string[]; phaseOf: PhaseOf; /** A month has narrow lines on every screen. */ month?: boolean; /** Whose goal the line counts to. */ goal?: Goal | false };
/** What some days of a week are for, on the columns of those days. On a phone a week has no columns, so there it says the days. */
export function PhaseLine({ days, phaseOf, month = false, goal }: Props) {
  const phone = usePhone();
  const list = phone && !month;
  const runs = runsOf(days, phaseOf);
  if (!runs.length) return null;
  // The one with the most room.
  const widest = runs.reduce((a, r) => (r.days > a.days ? r : a));
  return (
    <div className="phase-line">
      {runs.map((r) => {
        const [day, part] = [days[r.at]!, runWords(r, days)];
        return (
          <p key={r.at} style={list ? undefined : { gridColumn: `${r.at + 1} / span ${r.days}` }}>
            <span>{phone ? <b>{phaseLine(r.phase, day)}</b> : <><b>{r.phase.name}</b> <span className="muted">{weekWords(r.phase, day)}</span></>}{part && <span className={list ? 'muted' : 'hide'}> {part}</span>}</span>
            {goal && r === widest && <ToGo {...goal} days={days} />}
          </p>
        );
      })}
    </div>
  );
}
function ToGo({ ws, person, days }: Goal & { days: string[] }) {
  const said = useIntake(ws, person).data;
  const words = said && goalIn(days, said);
  return words ? <span className="muted">{words}</span> : null;
}

/** What a day is for, in the head of that day. The other days of the week keep its place, so their sections start in one line. */
export function Focus({ day, days, phaseOf }: { day: string; days: string[]; phaseOf: PhaseOf }) {
  const phone = usePhone();
  const words = focusWords(phaseOf(day), day);
  return words || (!phone && days.some((d) => focusWords(phaseOf(d), d))) ? <p className="focus">{words}</p> : null;
}

/** What the coach wrote that a day is for, while they write that day. */
export function DayFocus({ day, to, teams }: { day: string; to: Target; teams: Team[] }) {
  const phases = usePhases(useMember()).data;
  const words = phases && focusWords(phaseOn(phases, to, day, teams), day);
  return words ? <span className="day-focus">{words}</span> : null;
}

/** For someone who trains: the name, the week, and what the day is for. And how long until their goal, in the same words on a day as in its week. */
export function OwnPhase({ day, days, phaseOf, goal }: { day: string; /** Given when the whole week shows. */ days?: string[] | false; phaseOf: PhaseOf; goal: Goal }) {
  if (!days) {
    const phase = phaseOf(day);
    return phase && <p className="detail own-phase"><b>{phaseLine(phase, day)}</b> <span className="muted">{focusWords(phase, day)}</span>{' '}<ToGo {...goal} days={weekOf(day)} /></p>;
  }
  const runs = runsOf(days, phaseOf);
  if (!runs.length) return null;
  return <p className="detail own-phase">{runs.map((r) => <span key={r.at}><b>{phaseLine(r.phase, days[r.at]!)}</b> <span className="muted">{runWords(r, days)} </span></span>)}<ToGo {...goal} days={days} /></p>;
}
