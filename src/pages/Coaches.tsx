import { useState, type FormEvent } from 'react';
import { usePeople, usePeopleActions, withYou, type Invite, type Person } from '../lib/data.ts';
import { explain } from '../lib/errors.ts';
import { Face } from '../ui/Face.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Sheet, SheetHead, startsHere, useClose } from '../ui/Sheet.tsx';
import { Failed, Loading } from '../ui/State.tsx';
import { useToast } from '../ui/Toast.tsx';
import { InviteList, SendLink } from './clients/Invites.tsx';
import './coaches.css';
import { useMember } from './Shell.tsx';

/** Who coaches here, who was asked to, and a way to ask someone. */
export function Coaches() {
  const me = useMember();
  const people = usePeople(me.workspaceId);
  const [open, setOpen] = useState<'new' | { invite: Invite } | { coach: Person } | null>(null);
  const shut = () => setOpen(null);
  return (
    <div className="coaches">
      <h2 className="sub">Coaches</h2>
      {people.data ? (
        <>
          <ul className="rows">
            {people.data.coaches.map((c) => {
              const first = c.user_id === me.firstCoach;
              const words = <><Face name={c.name} /><span><b>{c.user_id === me.userId ? withYou(c.name) : c.name}</b>{first && <span className="muted detail">First coach</span>}</span></>;
              // The database keeps the first one, and nobody else when it doesn't know who that is.
              return <li key={c.user_id}>{first || !me.firstCoach || c.user_id === me.userId ? <div className="row">{words}</div> : <button type="button" className="row" onClick={() => setOpen({ coach: c })}>{words}<Icon name="right" size={18} /></button>}</li>;
            })}
          </ul>
          {people.data.coachInvites.length > 0 && <InviteList invites={people.data.coachInvites} onOpen={(invite) => setOpen({ invite })} />}
          <button type="button" className="btn quiet" onClick={() => setOpen('new')}><Icon name="plus" size={20} />Invite a coach</button>
        </>
      ) : people.isError ? <Failed retry={() => void people.refetch()} /> : <Loading />}
      {open === 'new' && <Sheet label="Invite a coach" onClose={shut}><NewCoach /></Sheet>}
      {open && open !== 'new' && ('invite' in open ? <Sheet label={open.invite.name} onClose={shut}><WaitingCoach invite={open.invite} /></Sheet> : <Sheet label={`Remove ${open.coach.name}?`} onClose={shut}><RemoveCoach coach={open.coach} /></Sheet>)}
    </div>
  );
}

function CoachLink({ token, name }: { token: string; name: string }) {
  const { workspace } = useMember();
  return <><SheetHead title={`Send this to ${name}`} /><SendLink path={`/join/${token}`} text={`Hi ${name}, coach with me in ${workspace}:`} note="The link works once, for 14 days. Whoever opens it becomes a coach here, so send it only to them. If they train here already, they need another email for it." /></>;
}

function NewCoach() {
  const me = useMember();
  const { invite } = usePeopleActions(me.workspaceId);
  const [person, setPerson] = useState('');
  function submit(e: FormEvent) {
    e.preventDefault();
    invite.mutate({ person: person.trim(), role: 'coach' });
  }
  if (invite.data) return <CoachLink token={invite.data} name={invite.variables.person} />;
  return (
    <>
      <SheetHead title="Invite a coach?" />
      <form onSubmit={submit}>
        <p>They see every client, with their results, messages and your private notes. They can change every plan, and invite and remove people, but not the first coach.</p>
        <p>Someone who trains here as a client can't become a coach with the same account. They need one with another email.</p>
        <label className="field">Their name<input ref={startsHere} className="in" value={person} onChange={(e) => setPerson(e.target.value)} required maxLength={80} pattern=".*\S.*" autoComplete="off" autoCapitalize="words" enterKeyHint="go" /></label>
        {invite.error && <p className="alert detail" role="alert">{explain(invite.error)}</p>}
        <button className="btn wide tall" disabled={invite.isPending}>{invite.isPending ? 'Making the link' : 'Make a link'}</button>
      </form>
    </>
  );
}

/** Someone who hasn't joined yet: a new link, or no invite any more. */
function WaitingCoach({ invite }: { invite: Invite }) {
  const me = useMember();
  const { renew, cancel } = usePeopleActions(me.workspaceId);
  const close = useClose();
  const toast = useToast();
  const onError = (e: unknown) => toast({ text: explain(e) });
  const busy = renew.isPending || cancel.isPending;
  if (renew.data) return <CoachLink token={renew.data} name={invite.name} />;
  return (
    <>
      <SheetHead title={invite.name} />
      <div className="stack">
        <p className="muted">They haven't joined yet. If the link got lost or ended, make a new one. The old one stops working.</p>
        <button type="button" className="btn wide tall" disabled={busy} onClick={() => renew.mutate(invite.id, { onError })}>Make a new link</button>
        <button type="button" className="btn quiet wide" disabled={busy} onClick={() => cancel.mutate(invite.id, { onSuccess: () => { toast({ text: `${invite.name}'s invite is cancelled` }); close(); }, onError })}>Cancel the invite</button>
      </div>
    </>
  );
}

function RemoveCoach({ coach: { name, user_id } }: { coach: Person }) {
  const me = useMember();
  const { remove } = usePeopleActions(me.workspaceId);
  const close = useClose();
  const toast = useToast();
  return (
    <>
      <SheetHead title={`Remove ${name}?`} />
      <div className="stack">
        <p>From that moment they can't open the plans, clients and messages here. The plans they wrote stay, and what they said in team chats goes away. You can invite them again later.</p>
        <button type="button" className="btn wide tall danger" disabled={remove.isPending} onClick={() => remove.mutate(user_id, { onSuccess: () => { toast({ text: `${name} is removed` }); close(); }, onError: (e) => toast({ text: explain(e) }) })}>Remove {name}</button>
        <button type="button" className="btn quiet wide" onClick={close}>Keep them</button>
      </div>
    </>
  );
}
