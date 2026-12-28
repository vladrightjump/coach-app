import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { useState } from 'react';
import { usePeople, useTeams } from '../lib/data.ts';
import { today, weekday, weekName, weekOf } from '../lib/days.ts';
import { useParts, useRows } from '../lib/training.ts';
import { clock, ENERGY, FEEL, isFor } from '../lib/workout.ts';
import { Icon } from '../ui/Icon.tsx';
import { Sheet } from '../ui/Sheet.tsx';
import { Failed, Loading } from '../ui/State.tsx';
import { WeekArrows } from '../ui/Week.tsx';
import { NewPassword, RemovePerson } from './Clients.tsx';
import { Results } from './Results.tsx';
import { useMember } from './Shell.tsx';

export function Client() {
  const me = useMember();
  const { id } = useParams({ from: '/app/clients/$id' });
  const navigate = useNavigate();
  const people = usePeople(me.workspaceId);
  const teams = useTeams(me.workspaceId);
  const [day, setDay] = useState(today());
  const [open, setOpen] = useState<'password' | 'remove' | null>(null);
  const days = weekOf(day);
  const range = { user: id, from: days[0]!, to: days[6]! };
  const week = useParts(me.workspaceId, range.from, range.to);
  const partLogs = useRows('part_logs', me.userId, me.workspaceId, range);
  const sets = useRows('set_logs', me.userId, me.workspaceId, { user: id });
  const feedback = useRows('feedback', me.userId, me.workspaceId, range);

  const person = people.data?.members.find((m) => m.user_id === id);
  const queries = [people, week, partLogs, sets, feedback, teams];
  if (queries.some((q) => q.isError && !q.data)) return <Failed retry={() => queries.forEach((q) => void q.refetch())} />;
  if (queries.some((q) => q.isPending)) return <Loading />;
  if (!person) return <div className="empty"><h2>This person isn't in your group</h2><Link className="btn quiet" to="/clients">Back to clients</Link></div>;

  const parts = (week.data ?? []).filter((p) => isFor(p, id, teams.data));
  const busy = days.filter((d) => parts.some((p) => p.day === d) || feedback.data?.some((f) => f.day === d));
  return (
    <>
      <div className="head">
        <span className="tools" style={{ alignItems: 'center', minWidth: 0 }}>
          <Link to="/clients" className="ic" aria-label="Back to clients" style={{ marginLeft: -10 }}><Icon name="left" size={26} /></Link>
          <h1>{person.name}</h1>
        </span>
        <span className="tools">
          <Link to="/plan" search={{ who: id, day }} className="btn"><Icon name="edit" size={20} /><span>Plan</span></Link>
        </span>
      </div>
      <div className="columns">
        <section>
          <div className="between"><h2 className="sub">{weekName(day)}</h2><WeekArrows day={day} onPick={setDay} /></div>
          {!busy.length && <p className="muted">Nothing planned this week.</p>}
          <div className="days">
            {busy.map((d) => {
              const said = feedback.data?.find((f) => f.day === d);
              return (
                <article key={d}>
                  <h3>{weekday(d)}</h3>
                  {parts.filter((p) => p.day === d).map((p) => {
                    const done = partLogs.data?.find((l) => l.part_id === p.id);
                    const mine = (sets.data ?? []).filter((s) => s.part_id === p.id).sort((a, b) => a.set_no - b.set_no);
                    return (
                      <div key={p.id} className={`did ${done || mine.length ? p.kind : 'not'}`}>
                        <span className="part-top"><b>{p.name}</b><span className="detail">{done ? (done.seconds ? clock(done.seconds) : 'Done') : mine.length ? 'Started' : d < today() ? 'Not done' : ''}</span></span>
                        {p.items.map((i) => {
                          const own = mine.filter((s) => s.item_id === i.id);
                          return own.length > 0 && <span key={i.id} className="detail">{p.items.length > 1 && `${i.name}: `}{own.map((s) => (s.kg !== null ? `${s.kg} × ${s.reps}` : `${s.reps}`)).join(', ')}</span>;
                        })}
                      </div>
                    );
                  })}
                  {said && (
                    <div className="said">
                      <p className="detail"><b>{FEEL[said.feel - 1]}</b>, energy {ENERGY[said.energy - 1]!.toLowerCase()}{said.pain && <span className="hurt">Pain: {said.pain.toLowerCase()}</span>}</p>
                      {said.note && <p>{said.note}</p>}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
        <Results userId={id} />
      </div>
      {person.role === 'client' && (
        <section style={{ marginTop: 40 }}>
          <h2 className="sub">Account</h2>
          <div className="tools" style={{ flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
            <button type="button" className="btn quiet" onClick={() => setOpen('password')}>New password link</button>
            <button type="button" className="btn quiet" onClick={() => setOpen('remove')}>Remove {person.name}</button>
          </div>
        </section>
      )}
      {open === 'password' && <Sheet label="New password link" onClose={() => setOpen(null)}><NewPassword ws={me.workspaceId} person={person} /></Sheet>}
      {open === 'remove' && <Sheet label={`Remove ${person.name}?`} onClose={() => setOpen(null)}><RemovePerson ws={me.workspaceId} person={person} onRemoved={() => void navigate({ to: '/clients', replace: true })} /></Sheet>}
    </>
  );
}
