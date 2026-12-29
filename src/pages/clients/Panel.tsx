import { Link } from '@tanstack/react-router';
import { addDays, shortWeekday, today, weekday } from '../../lib/days.ts';
import { answersOf, feltOn, feltWords, lastDays, REPLIES } from '../../lib/needs.ts';
import { useMessages } from '../../lib/social.ts';
import { toUnit } from '../../lib/units.ts';
import type { Feedback } from '../../lib/workout.ts';
import { Icon } from '../../ui/Icon.tsx';
import { useToast } from '../../ui/Toast.tsx';
import { useLifts } from '../Results.tsx';
import { useMember } from '../Shell.tsx';
import { WriteTo } from '../Talk.tsx';
import { DueLine } from './Due.tsx';
import type { Row } from './states.ts';

/** Why someone needs the coach, and a quick way to answer. */
export function Panel({ row, hidden, trains, onMove }: { row: Row; /** Their teams, or 1:1. Nothing when there are no teams. */ trains?: string; onMove: () => void; /** While people are ticked. What is typed in it stays. */ hidden: boolean }) {
  const me = useMember();
  const toast = useToast();
  const { state, reach } = row;
  const messages = useMessages(me);
  const { lifts } = useLifts(row.user_id);
  const wrote = messages.data?.filter((m) => m.client_id === row.user_id && m.sender_id === row.user_id).at(-1);
  // Their newest words: what they wrote with a workout, or a message.
  const quote = wrote && (!state.last?.note || wrote.created_at > state.last.sent_at) ? wrote.body : state.last?.note;
  const lift = lifts.find((l) => l.days.some((d) => d.kg > 0));
  const bars = lift?.days.slice(-4) ?? [];
  const high = Math.max(...bars.map((b) => b.kg));
  const empty = addDays(reach.last && reach.last > today() ? reach.last : today(), 1);
  return (
    <aside className={`card panel ${state.tint ?? 'plain-card'}`} aria-label={row.name} hidden={hidden}>
      <header><h2>{row.name}</h2><Link to="/clients/$id" params={{ id: row.user_id }} className="btn quiet">Open page</Link></header>
      <p>{quote ? `“${quote}”` : state.text}</p>
      <FeltWeek felt={row.felt} />
      {lift && (
        <section>
          <h3>{lift.exercise!.name}</h3>
          <div className="mini">
            {bars.map((b, i) => <span key={b.day}><small>{toUnit(b.kg, me.settings.unit)}{i === bars.length - 1 && ` ${me.settings.unit}`}</small><i style={{ height: `${(b.kg / high) * 100}%` }} /></span>)}
          </div>
        </section>
      )}
      <section>
        {trains && <div className="between due-line"><span className="detail"><Icon name="people" size={20} /><span>{trains}</span></span><button type="button" onClick={onMove}>Move<span className="hide"> {row.name}</span></button></div>}
        <DueLine userId={row.user_id} name={row.name} reach={reach} />
        {state.why === 'new'
          ? <Link to="/plan" search={{ who: row.user_id }} className="btn wide">Write their first week</Link>
          : (
            <>
              {state.why === 'out' && <Link to="/plan" search={{ who: row.user_id, day: empty }} className="btn quiet wide">Write what comes next</Link>}
              <WriteTo clientId={row.user_id} to={row.name} replies={REPLIES[state.why === 'pain' || state.why === 'missed' ? state.why : 'other']} onSent={() => toast({ text: `Sent to ${row.name}` })} />
            </>
          )}
      </section>
    </aside>
  );
}

function FeltWeek({ felt }: { felt: Feedback[] }) {
  const days = lastDays().map((day) => ({ day, felt: feltOn(felt, day) }));
  const last = days.findLast((d) => d.felt);
  return (
    <section>
      <h3>Felt, 7 days</h3>
      {last?.felt ? (
        <>
          <div className="felt-week" role="img" aria-label={answersOf(felt)}>
            {days.map((d) => <span key={d.day}><i data-last={d === last} style={{ height: `${((d.felt?.feel ?? 0) / 5) * 100}%` }} /><small>{shortWeekday(d.day)[0]}</small></span>)}
          </div>
          <p className="detail">{weekday(last.day)}: {feltWords(last.felt).replace(/^./, (c) => c.toLowerCase())}</p>
        </>
      ) : <p className="muted detail">They said nothing about these days.</p>}
    </section>
  );
}
