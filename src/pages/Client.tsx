import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { usePeople, usePeopleActions, useTeams } from '../lib/data.ts';
import { addDays, shortWeekday, today, weekName, weekOf } from '../lib/days.ts';
import { explain } from '../lib/errors.ts';
import { labelsOf } from '../lib/labels.ts';
import { dueDay, runwayOf } from '../lib/needs.ts';
import { useCoachNote, useIntake } from '../lib/social.ts';
import { useParts, useRows } from '../lib/training.ts';
import { isFor } from '../lib/workout.ts';
import { FeedbackMonth, monthStart } from '../ui/FeedbackMonth.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Runway } from '../ui/Runway.tsx';
import { Segment } from '../ui/Segment.tsx';
import { Sheet } from '../ui/Sheet.tsx';
import { Failed, Loading } from '../ui/State.tsx';
import { useToast } from '../ui/Toast.tsx';
import { WeekArrows } from '../ui/Week.tsx';
import { NewPassword, RemovePerson } from './Clients.tsx';
import { DueSheet } from './clients/Due.tsx';
import { LabelSheet } from './clients/LabelSheet.tsx';
import { useStates } from './clients/states.ts';
import { PersonResults } from './plan/WeekResults.tsx';
import { BestLifts, Lifts, Tests } from './Results.tsx';
import { useMember } from './Shell.tsx';

export function Client() {
  const me = useMember();
  const { id } = useParams({ from: '/app/clients/$id' });
  const navigate = useNavigate();
  const people = usePeople(me.workspaceId);
  const teams = useTeams(me.workspaceId);
  const [day, setDay] = useState(today());
  const [open, setOpen] = useState<'password' | 'remove' | 'due' | 'labels' | null>(null);
  const { rows, labels } = useStates();
  // The plan can also be changed for a day that hasn't come yet.
  const ahead = useParts(me.workspaceId, today(), addDays(today(), 7));

  const person = people.data?.members.find((m) => m.user_id === id);
  const queries = [people, teams];
  if (queries.some((q) => q.isError && !q.data)) return <Failed retry={() => queries.forEach((q) => void q.refetch())} />;
  if (queries.some((q) => q.isPending)) return <Loading />;
  if (!person) return <div className="empty"><h2>This person isn't in your group</h2><Link className="btn quiet" to="/clients">Back to clients</Link></div>;

  const row = rows.find((r) => r.user_id === id);
  const state = row?.state;
  const due = row && dueDay(row.reach);
  const theirs = labelsOf(labels.data, id);
  const next = ahead.data?.find((p) => isFor(p, id, teams.data))?.day;
  const inTeams = teams.data?.filter((t) => t.people.includes(id)).map((t) => t.name).join(', ');
  return (
    <>
      <div className="head client-head">
        <span className="tools title">
          <Link to="/clients" className="ic back" aria-label="Back to clients"><Icon name="left" size={26} /></Link>
          <h1>{person.name}</h1>
          {state?.needs && <span className={`tag ${state.tint}`}>{state.text}</span>}
          {inTeams && <span className="muted detail">{inTeams}</span>}
        </span>
        <span className="tools">
          {person.role === 'client' && <Link to="/inbox" search={{ who: id }} className="btn quiet">Write to {person.name}</Link>}
          {next ? <Link to="/day" search={{ who: id, day: next }} className="btn">Change the plan</Link> : <Link to="/plan" search={{ who: id }} className="btn">Write the plan</Link>}
        </span>
      </div>
      {person.role === 'client' && (
        <div className="client-about">
          {row && (
            <>
              <Runway {...row.state.runway} />
              {due && row.reach.last && <span className="muted detail">Plan: {runwayOf({ ...row.reach, due: null }).words.replace(/^./, (c) => c.toLowerCase())}</span>}
              <button type="button" className="chip" onClick={() => setOpen('due')}><Icon name="clock" size={20} />{due ? 'Change the due day' : 'Set a due day'}</button>
              {theirs.length > 0 && <ul className="wrap" aria-label="Labels">{theirs.map((l) => <li key={l.id} className="tag">{l.name}</li>)}</ul>}
              <button type="button" className="chip" onClick={() => setOpen('labels')}>{theirs.length ? 'Change labels' : <><Icon name="plus" size={20} />Add a label</>}</button>
            </>
          )}
        </div>
      )}
      <div className="results">
        <section>
          <div className="between"><h2 className="sub">{weekName(day)}</h2><WeekArrows day={day} onPick={setDay} /></div>
          <PersonResults person={person} day={day} />
        </section>
        <section>
          <Tests userId={id} />
          <h2 className="sub">Lifts</h2>
          <Lifts userId={id} plan />
          <h2 className="sub gap-top">Best lifts</h2>
          <BestLifts userId={id} />
        </section>
        <section>
          <Feeling userId={id} />
          <CoachNote userId={id} />
          {person.role === 'client' && <About userId={id} level={person.level} />}
        </section>
      </div>
      {person.role === 'client' && (
        <section className="below">
          <h2 className="sub">Account</h2>
          <div className="wrap">
            <button type="button" className="btn quiet" onClick={() => setOpen('password')}>New password link</button>
            <button type="button" className="btn quiet" onClick={() => setOpen('remove')}>Remove {person.name}</button>
          </div>
        </section>
      )}
      {open === 'due' && row && <DueSheet userId={id} name={person.name} reach={row.reach} onClose={() => setOpen(null)} />}
      {open === 'labels' && <LabelSheet title={`Labels for ${person.name}`} people={[id]} onClose={() => setOpen(null)} />}
      {open === 'password' && <Sheet label="New password link" onClose={() => setOpen(null)}><NewPassword ws={me.workspaceId} person={person} /></Sheet>}
      {open === 'remove' && <Sheet label={`Remove ${person.name}?`} onClose={() => setOpen(null)}><RemovePerson ws={me.workspaceId} person={person} onRemoved={() => void navigate({ to: '/clients', replace: true })} /></Sheet>}
    </>
  );
}

function Feeling({ userId }: { userId: string }) {
  const me = useMember();
  const rows = useRows('feedback', me.userId, me.workspaceId, { user: userId, from: monthStart(), to: today() });
  return (
    <>
      <h2 className="sub">Feeling, 4 weeks</h2>
      {rows.data ? <FeedbackMonth rows={rows.data} /> : rows.isError ? <Failed retry={() => void rows.refetch()} /> : <Loading />}
    </>
  );
}

function CoachNote({ userId }: { userId: string }) {
  const me = useMember();
  const toast = useToast();
  const sent = useRef<string | null>(null);
  const note = useCoachNote(me.workspaceId, userId, (e) => {
    if (e) sent.current = null; // So leaving the box again tries again.
    toast({ text: e ? `Your note isn't saved. ${explain(e)}` : 'Your note is saved' });
  });
  const [typed, setTyped] = useState<string | null>(null);
  const latest = useRef(() => {});
  const save = () => {
    if (typed === null || typed === note.data) return;
    if (typed !== sent.current) note.save.mutate((sent.current = typed));
  };
  // Going back closes the page without leaving the box first.
  useEffect(() => { latest.current = save; });
  useEffect(() => () => latest.current(), []);
  if (note.data === undefined) return null;
  return (
    <label className="field gap-top">
      <span className="sub">Your notes</span>
      <small>Only coaches see these. They save when you leave the box.</small>
      <textarea className="in" value={typed ?? note.data} maxLength={4000} onChange={(e) => setTyped(e.target.value)} onBlur={save} />
    </label>
  );
}

/** What they answered after joining, and the level that groups their times. */
function About({ userId, level }: { userId: string; level: number }) {
  const me = useMember();
  const toast = useToast();
  const { data: said } = useIntake(me.workspaceId, userId);
  const { setLevel } = usePeopleActions(me.workspaceId);
  const week = weekOf(today());
  const facts: [string, string][] = said ? [['Wants', said.goal], ['Can train', said.days.map((d) => shortWeekday(week[d - 1]!)).join(', ')], ['Hurts', said.hurts]] : [];
  const known = facts.filter(([, v]) => v);
  return (
    <>
      {known.length > 0 && <><h2 className="sub gap-top">When they joined</h2><dl className="facts">{known.map(([k, v]) => <div key={k}><dt className="muted">{k}</dt><dd>{v}</dd></div>)}</dl></>}
      <h2 className="sub gap-top">Level</h2>
      <p className="muted detail">Group times are compared within a level.</p>
      <Segment label="Level" options={[1, 2, 3].map((n) => ({ value: n, name: String(n) }))} value={setLevel.isPending ? setLevel.variables.level : level} onChange={(n) => setLevel.mutate({ userId, level: n }, { onError: (e) => toast({ text: explain(e) }) })} />
    </>
  );
}
