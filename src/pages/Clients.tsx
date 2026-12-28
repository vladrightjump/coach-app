import { Link } from '@tanstack/react-router';
import { useState, type FormEvent } from 'react';
import { usePeople, usePeopleActions, useTeams, type Invite, type Person, type Team } from '../lib/data.ts';
import { today, weekOf } from '../lib/days.ts';
import { explain } from '../lib/errors.ts';
import { useParts, useRows } from '../lib/training.ts';
import { isFor, type Feedback, type Part, type PartLog } from '../lib/workout.ts';
import { Icon } from '../ui/Icon.tsx';
import { Sheet, SheetHead, useClose } from '../ui/Sheet.tsx';
import { Failed, Loading } from '../ui/State.tsx';
import { useToast } from '../ui/Toast.tsx';
import { TeamSheet } from './TeamSheet.tsx';
import { useMember } from './Shell.tsx';

const TINTS = ['warm_up', 'strength', 'engine', 'easy'];
const tint = (name: string) => TINTS[[...name].reduce((n, c) => n + c.codePointAt(0)!, 0) % 4];
const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long' });

type Open = { at: 'team'; team: Team | null } | { at: 'new' } | { at: 'invite'; invite: Invite };

export function Clients() {
  const me = useMember();
  const people = usePeople(me.workspaceId);
  const [open, setOpen] = useState<Open | null>(null);
  const shut = () => setOpen(null);
  const days = weekOf(today());
  const range = { user: null, from: days[0]!, to: days[6]! };
  const teams = useTeams(me.workspaceId);
  const week = useParts(me.workspaceId, range.from, range.to);
  const logs = useRows('part_logs', me.userId, me.workspaceId, range);
  const feedback = useRows('feedback', me.userId, me.workspaceId, range);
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
              <Link to="/clients/$id" params={{ id: p.user_id }} className="person">
                <span className={`face ${tint(p.name)}`} aria-hidden="true">{p.name[0]}</span>
                <span><b>{p.name}</b><Status userId={p.user_id} parts={week.data} logs={logs.data} feedback={feedback.data} teams={teams.data} /></span>
                <Icon name="right" size={20} />
              </Link>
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
      {people.data && people.data.clients.length > 0 && (
        <section style={{ marginTop: 32 }}>
          <div className="between">
            <h2 className="sub">Teams</h2>
            <button type="button" className="btn quiet" onClick={() => setOpen({ at: 'team', team: null })}><Icon name="plus" size={20} />New team</button>
          </div>
          <ul className="people" style={{ marginTop: 12 }}>
            {teams.data?.map((t) => (
              <li key={t.id}>
                <button type="button" className="person" onClick={() => setOpen({ at: 'team', team: t })}>
                  <span className="face waiting" aria-hidden="true"><Icon name="people" size={20} /></span>
                  <span><b>{t.name}</b><span className="muted detail">{people.data.members.filter((m) => t.people.includes(m.user_id)).map((m) => m.name).join(', ') || 'Nobody yet'}</span></span>
                  <Icon name="right" size={20} />
                </button>
              </li>
            ))}
          </ul>
          {teams.data?.length === 0 && <p className="muted">Put clients in a team to write one workout for all of them.</p>}
        </section>
      )}
      {open?.at === 'team' && <TeamSheet ws={me.workspaceId} team={open.team} members={people.data?.members ?? []} me={me.userId} onClose={shut} />}
      {open?.at === 'new' && <Sheet label="Invite someone" onClose={shut}><NewInvite ws={me.workspaceId} workspace={me.workspace} /></Sheet>}
      {open?.at === 'invite' && <Sheet label={open.invite.name} onClose={shut}><Waiting ws={me.workspaceId} workspace={me.workspace} invite={open.invite} /></Sheet>}
    </>
  );
}

/** One line on how someone's week goes. Pain comes first. */
function Status({ userId, parts = [], logs = [], feedback = [], teams = [] }: { userId: string; teams?: Team[]; parts?: Part[]; logs?: PartLog[]; feedback?: Feedback[] }) {
  const planned = new Set(parts.filter((p) => isFor(p, userId, teams)).map((p) => p.day));
  const trained = new Set(logs.filter((l) => l.user_id === userId).map((l) => l.day));
  const last = feedback.filter((f) => f.user_id === userId).sort((a, b) => b.day.localeCompare(a.day))[0];
  return (
    <>
      <span className="muted detail">{planned.size ? `Trained ${[...trained].filter((d) => planned.has(d)).length} of ${planned.size} days this week` : 'Nothing planned this week'}</span>
      {last?.pain && <span className="hurt detail">Pain: {last.pain.toLowerCase()}</span>}
    </>
  );
}

function NewInvite({ ws, workspace }: { ws: string; workspace: string }) {
  const { invite } = usePeopleActions(ws);
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    invite.mutate(String(new FormData(e.currentTarget).get('name')).trim());
  }
  if (invite.data) return <SendLink path={`/join/${invite.data}`} name={invite.variables} text={`Hi ${invite.variables}, join ${workspace} here:`} />;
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

function SendLink({ path, name, text, note = 'The link works once, for 14 days.' }: { path: string; name: string; text: string; note?: string }) {
  const [copied, setCopied] = useState(false);
  const link = `${location.origin}${path}`;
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
  const share = () => navigator.share({ text, url: link }).catch(() => undefined);
  return (
    <>
      <SheetHead title={`Send this to ${name}`} />
      <div className="stack">
        <p className="muted">{note}</p>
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
  if (invite.data) return <SendLink path={`/join/${invite.data}`} name={old.name} text={`Hi ${old.name}, join ${workspace} here:`} />;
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

export function NewPassword({ ws, person }: { ws: string; person: Person }) {
  const { newPassword } = usePeopleActions(ws);
  const { name } = person;
  if (newPassword.data) {
    return <SendLink path={`/reset/${newPassword.data}`} name={name} text={`Hi ${name}, choose a new password here:`} note="The link works once, until this time tomorrow. Anyone who has it can open their account, so send it only to them." />;
  }
  return (
    <>
      <SheetHead title="New password link" />
      <div className="stack">
        <p>{name} opens the link and chooses a new password. Their old password works until then.</p>
        {newPassword.isError && <p className="alert detail" role="alert">{newPassword.error.message === 'in_other_group' ? `${name} is also in another group, so you can't replace their password.` : explain(newPassword.error)}</p>}
        <button type="button" className="btn wide tall" disabled={newPassword.isPending} onClick={() => newPassword.mutate(person.user_id)}>Make a link</button>
      </div>
    </>
  );
}

export function RemovePerson({ ws, person, onRemoved }: { ws: string; person: Person; onRemoved: () => void }) {
  const { remove } = usePeopleActions(ws);
  const close = useClose();
  const toast = useToast();
  return (
    <>
      <SheetHead title={`Remove ${person.name}?`} />
      <div className="stack">
        <p>They can't open the app's workouts or exercises any more. Their results are kept, and you can invite them again later.</p>
        <button type="button" className="btn wide tall" disabled={remove.isPending}
          onClick={() => remove.mutate(person.user_id, {
            onSuccess: () => { toast({ text: `${person.name} is removed` }); onRemoved(); },
            onError: (e) => toast({ text: explain(e) }),
          })}>
          Remove {person.name}
        </button>
        <button type="button" className="btn quiet wide" onClick={close}>Keep them</button>
      </div>
    </>
  );
}
