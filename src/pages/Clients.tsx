import { useState, type FormEvent } from 'react';
import { usePeople, usePeopleActions, type Person } from '../lib/data.ts';
import { explain } from '../lib/errors.ts';
import { Dialog } from '../ui/Dialog.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Failed, Loading } from '../ui/State.tsx';
import { useToast } from '../ui/Toast.tsx';
import { useMember } from './Shell.tsx';

const TINTS = ['warm_up', 'strength', 'engine', 'easy'];
const tint = (name: string) => TINTS[[...name].reduce((n, c) => n + c.codePointAt(0)!, 0) % 4];
const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long' });

export function Clients() {
  const me = useMember();
  const people = usePeople(me.workspaceId);
  const { cancel, remove } = usePeopleActions(me.workspaceId);
  const [inviting, setInviting] = useState(false);
  const [removing, setRemoving] = useState<Person | null>(null);
  const toast = useToast();
  return (
    <div className="people">
      <div className="head">
        <h1>Clients</h1>
        <button type="button" className="btn" onClick={() => setInviting(true)}><Icon name="plus" size={20} />Invite</button>
      </div>
      {people.isPending ? <Loading /> : people.isError ? <Failed retry={() => void people.refetch()} /> : (
        <ul>
          {people.data.clients.map((p) => (
            <li key={p.user_id} className="person">
              <span className={`face ${tint(p.name)}`} aria-hidden="true">{p.name[0]}</span>
              <span><b>{p.name}</b><span className="muted detail">Joined {day.format(new Date(p.joined_at))}</span></span>
              <button type="button" className="ic" aria-label={`Remove ${p.name}`} onClick={() => setRemoving(p)}><Icon name="trash" size={20} /></button>
            </li>
          ))}
          {people.data.invites.map((i) => (
            <li key={i.id} className="person">
              <span className="face" style={{ background: 'var(--surface)', color: 'var(--text)' }} aria-hidden="true">{i.name[0]}</span>
              <span><b>{i.name}</b><span className="muted detail">Hasn't joined yet. The link works until {day.format(new Date(i.expires_at))}</span></span>
              <button
                type="button"
                className="btn quiet"
                disabled={cancel.isPending}
                onClick={() => cancel.mutate(i.id, { onSuccess: () => toast({ text: `${i.name}'s invite is cancelled` }), onError: (e) => toast({ text: explain(e) }) })}
              >
                Cancel
              </button>
            </li>
          ))}
          {!people.data.clients.length && !people.data.invites.length && (
            <li className="empty"><h3>No clients yet</h3><p className="muted">Invite someone and send them the link. They choose their own password.</p></li>
          )}
        </ul>
      )}
      {inviting && <Invite ws={me.workspaceId} onClose={() => setInviting(false)} />}
      {removing && (
        <Dialog title={`Remove ${removing.name}?`} onClose={() => setRemoving(null)}>
          <p>They can't open your workouts or exercises any more. You can invite them again later.</p>
          <button
            type="button"
            className="btn wide"
            style={{ marginTop: 20 }}
            disabled={remove.isPending}
            onClick={() => remove.mutate(removing.user_id, {
              onSuccess: () => { toast({ text: `${removing.name} is removed` }); setRemoving(null); },
              onError: (e) => toast({ text: explain(e) }),
            })}
          >
            Remove {removing.name}
          </button>
        </Dialog>
      )}
    </div>
  );
}

function Invite({ ws, onClose }: { ws: string; onClose: () => void }) {
  const { invite } = usePeopleActions(ws);
  const [copied, setCopied] = useState(false);
  const link = invite.data ? `${location.origin}/join/${invite.data}` : '';
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    invite.mutate(String(new FormData(e.currentTarget).get('name')).trim());
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setCopied(false); // The link is on screen and selects with one tap.
    }
  }
  return (
    <Dialog title={link ? 'Send them this link' : 'Invite someone'} onClose={onClose}>
      {link ? (
        <div style={{ display: 'grid', gap: 12 }}>
          <p className="muted">It works once, for 14 days. Copy it now, because it won't be shown again.</p>
          <p className="link" data-testid="invite-link">{link}</p>
          <button type="button" className="btn wide" onClick={() => void copy()}><Icon name={copied ? 'check' : 'copy'} size={20} />{copied ? 'Copied' : 'Copy link'}</button>
        </div>
      ) : (
        <form onSubmit={submit}>
          <label className="field">Their name<input className="in" name="name" required maxLength={80} pattern=".*\S.*" autoFocus autoComplete="off" /></label>
          {invite.isError && <p className="alert detail" role="alert">{explain(invite.error)}</p>}
          <button className="btn wide" disabled={invite.isPending}>Make a link</button>
        </form>
      )}
    </Dialog>
  );
}
