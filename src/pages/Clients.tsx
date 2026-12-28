import { useState, type FormEvent } from 'react';
import { usePeople, usePeopleActions, type Invite, type Person } from '../lib/data.ts';
import { explain } from '../lib/errors.ts';
import { Icon } from '../ui/Icon.tsx';
import { Sheet, SheetHead, useClose } from '../ui/Sheet.tsx';
import { Failed, Loading } from '../ui/State.tsx';
import { useToast } from '../ui/Toast.tsx';
import { useMember } from './Shell.tsx';

const TINTS = ['warm_up', 'strength', 'engine', 'easy'];
const tint = (name: string) => TINTS[[...name].reduce((n, c) => n + c.codePointAt(0)!, 0) % 4];
const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long' });

type Open = { at: 'new' } | { at: 'person'; person: Person } | { at: 'invite'; invite: Invite };

export function Clients() {
  const me = useMember();
  const people = usePeople(me.workspaceId);
  const [open, setOpen] = useState<Open | null>(null);
  const shut = () => setOpen(null);
  return (
    <>
      <div className="head">
        <h1>Clients</h1>
        <button type="button" className="btn float" onClick={() => setOpen({ at: 'new' })}><Icon name="plus" /><span>Invite</span></button>
      </div>
      {people.isPending ? <Loading /> : people.isError ? <Failed retry={() => void people.refetch()} /> : (
        <ul className="people">
          {people.data.clients.map((p) => (
            <li key={p.user_id}>
              <button type="button" className="person" onClick={() => setOpen({ at: 'person', person: p })}>
                <span className={`face ${tint(p.name)}`} aria-hidden="true">{p.name[0]}</span>
                <span><b>{p.name}</b><span className="muted detail">Joined {day.format(new Date(p.joined_at))}</span></span>
                <Icon name="right" size={20} />
              </button>
            </li>
          ))}
          {people.data.invites.map((i) => (
            <li key={i.id}>
              <button type="button" className="person" onClick={() => setOpen({ at: 'invite', invite: i })}>
                <span className="face waiting" aria-hidden="true">{i.name[0]}</span>
                <span><b>{i.name}</b><span className="muted detail">Hasn't joined yet</span></span>
                <Icon name="right" size={20} />
              </button>
            </li>
          ))}
          {!people.data.clients.length && !people.data.invites.length && (
            <li className="empty"><h3>No clients yet</h3><p className="muted">Invite someone and send them the link. They choose their own password.</p></li>
          )}
        </ul>
      )}
      {open?.at === 'new' && <Sheet label="Invite someone" onClose={shut}><NewInvite ws={me.workspaceId} workspace={me.workspace} /></Sheet>}
      {open?.at === 'invite' && <Sheet label={open.invite.name} onClose={shut}><Waiting ws={me.workspaceId} workspace={me.workspace} invite={open.invite} /></Sheet>}
      {open?.at === 'person' && <Sheet label={open.person.name} onClose={shut}><Client ws={me.workspaceId} person={open.person} /></Sheet>}
    </>
  );
}

function NewInvite({ ws, workspace }: { ws: string; workspace: string }) {
  const { invite } = usePeopleActions(ws);
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    invite.mutate(String(new FormData(e.currentTarget).get('name')).trim());
  }
  if (invite.data) return <SendLink token={invite.data} name={invite.variables} workspace={workspace} />;
  return (
    <>
      <SheetHead title="Invite someone" />
      <form onSubmit={submit}>
        <label className="field">Their name<input className="in" name="name" required maxLength={80} pattern=".*\S.*" autoFocus autoComplete="off" autoCapitalize="words" enterKeyHint="go" /></label>
        {invite.isError && <p className="alert detail" role="alert">{explain(invite.error)}</p>}
        <button className="btn wide tall" disabled={invite.isPending}>Make a link</button>
      </form>
    </>
  );
}

function SendLink({ token, name, workspace }: { token: string; name: string; workspace: string }) {
  const [copied, setCopied] = useState(false);
  const link = `${location.origin}/join/${token}`;
  const canShare = typeof navigator.share === 'function';
  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setCopied(false); // The link is on screen and selects with one tap.
    }
  }
  // Closing the phone's share menu without choosing anything is not a failure.
  const share = () => navigator.share({ text: `Hi ${name}, join ${workspace} here:`, url: link }).catch(() => undefined);
  return (
    <>
      <SheetHead title={`Send this to ${name}`} />
      <div className="stack">
        <p className="muted">The link works once, for 14 days.</p>
        <p className="link" data-testid="invite-link">{link}</p>
        {canShare && <button type="button" className="btn wide tall" onClick={() => void share()}><Icon name="send" size={20} />Send the link</button>}
        <button type="button" className={`btn wide ${canShare ? 'quiet' : ''}`} onClick={() => void copy()}><Icon name={copied ? 'check' : 'copy'} size={20} />{copied ? 'Copied' : 'Copy link'}</button>
      </div>
    </>
  );
}

function Waiting({ ws, workspace, invite: old }: { ws: string; workspace: string; invite: Invite }) {
  const { cancel, invite } = usePeopleActions(ws);
  const close = useClose();
  const toast = useToast();
  const failed = (e: unknown) => toast({ text: explain(e) });
  if (invite.data) return <SendLink token={invite.data} name={old.name} workspace={workspace} />;
  const busy = cancel.isPending || invite.isPending;
  return (
    <>
      <SheetHead title={old.name} />
      <div className="stack">
        <p className="muted">They haven't joined yet. Their link works until {day.format(new Date(old.expires_at))}. If it got lost, make a new one and the old one stops working.</p>
        <button type="button" className="btn wide tall" disabled={busy}
          onClick={() => cancel.mutate(old.id, { onSuccess: () => invite.mutate(old.name, { onError: failed }), onError: failed })}>
          Make a new link
        </button>
        <button type="button" className="btn quiet wide" disabled={busy}
          onClick={() => cancel.mutate(old.id, { onSuccess: () => { toast({ text: `${old.name}'s invite is cancelled` }); close(); }, onError: failed })}>
          Cancel the invite
        </button>
      </div>
    </>
  );
}

function Client({ ws, person }: { ws: string; person: Person }) {
  const { remove } = usePeopleActions(ws);
  const [sure, setSure] = useState(false);
  const close = useClose();
  const toast = useToast();
  return (
    <>
      <SheetHead title={sure ? `Remove ${person.name}?` : person.name} />
      <div className="stack">
        {sure ? (
          <>
            <p>They can't open your workouts or exercises any more. You can invite them again later.</p>
            <button type="button" className="btn wide tall" disabled={remove.isPending}
              onClick={() => remove.mutate(person.user_id, {
                onSuccess: () => { toast({ text: `${person.name} is removed` }); close(); },
                onError: (e) => toast({ text: explain(e) }),
              })}>
              Remove {person.name}
            </button>
            <button type="button" className="btn quiet wide" onClick={() => setSure(false)}>Keep them</button>
          </>
        ) : (
          <>
            <p className="muted">Joined {day.format(new Date(person.joined_at))}. Their workouts and results will show here once you can plan them.</p>
            <button type="button" className="btn quiet wide" onClick={() => setSure(true)}>Remove from the group</button>
          </>
        )}
      </div>
    </>
  );
}
