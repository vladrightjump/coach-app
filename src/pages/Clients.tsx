import { Link } from '@tanstack/react-router';
import { useState, type FormEvent } from 'react';
import { usePeople, usePeopleActions, useTeams, type Invite, type Person, type Team } from '../lib/data.ts';
import { addDays, today, weekOf } from '../lib/days.ts';
import { explain } from '../lib/errors.ts';
import { usePhone } from '../lib/device.ts';
import { inWords, REPLIES, stateOf, type State } from '../lib/needs.ts';
import { useMessages } from '../lib/social.ts';
import { useOwnDays, useParts, useRows } from '../lib/training.ts';
import { toUnit } from '../lib/units.ts';
import { ENERGY, FEEL, isFor } from '../lib/workout.ts';
import { Face } from '../ui/Face.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Sheet, SheetHead, useClose, startsHere } from '../ui/Sheet.tsx';
import { Failed, Loading } from '../ui/State.tsx';
import { useToast } from '../ui/Toast.tsx';
import { useLifts } from './Results.tsx';
import { useMember } from './Shell.tsx';
import { WriteTo } from './Talk.tsx';
import { TeamSheet } from './TeamSheet.tsx';

const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long' });

type Open = { at: 'team'; team: Team | null } | { at: 'new' } | { at: 'invite'; invite: Invite };

/** How everyone's week goes, the ones who wait for the coach first. */
export function useStates() {
  const me = useMember();
  const people = usePeople(me.workspaceId);
  const days = weekOf(today());
  const range = { user: null, from: days[0]!, to: days[6]! };
  const teams = useTeams(me.workspaceId);
  const own = useOwnDays(me.workspaceId, range.from, range.to);
  // Next week counts too: someone whose first week starts on Monday already has a plan.
  const week = useParts(me.workspaceId, range.from, addDays(range.to, 7));
  const logs = useRows('part_logs', me.userId, me.workspaceId, range);
  const sets = useRows('set_logs', me.userId, me.workspaceId, range);
  const feedback = useRows('feedback', me.userId, me.workspaceId, range);
  const messages = useMessages(me);
  const queries = [people, teams, own, week, logs, sets, feedback, messages];
  const ready = queries.every((q) => q.data);
  const of = <T extends { user_id: string }>(rows: T[] | undefined, id: string) => (rows ?? []).filter((r) => r.user_id === id);
  const rows = !ready ? [] : people.data!.clients
    .map((p) => ({
      ...p,
      state: stateOf({
        userId: p.user_id, joined: p.joined_at, unit: me.settings.unit,
        parts: week.data!.filter((x) => x.day <= range.to && isFor(x, p.user_id, teams.data, own.data)),
        ahead: week.data!.some((x) => x.day > range.to && isFor(x, p.user_id, teams.data)),
        logs: of(logs.data, p.user_id), sets: of(sets.data, p.user_id), feedback: of(feedback.data, p.user_id),
        messages: messages.data!.filter((m) => m.client_id === p.user_id),
      }),
    }))
    .sort((a, b) => Number(b.state.needs) - Number(a.state.needs) || a.name.localeCompare(b.name));
  return { rows, ready, people, teams, messages, isError: queries.some((q) => q.isError && !q.data), refetch: () => queries.forEach((q) => void q.refetch()) };
}
type Row = Person & { state: State };

const Meter = ({ value, of, words }: { value: number | undefined; of: number; words: string[] }) =>
  value ? <span className="meter" role="img" aria-label={words[value - 1]} title={words[value - 1]}><i style={{ width: `${(value / of) * 100}%` }} /></span> : <span className="muted" aria-label="Not said">–</span>;

export function Clients() {
  const me = useMember();
  const phone = usePhone();
  const { rows, ready, people, teams, isError, refetch } = useStates();
  const [open, setOpen] = useState<Open | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const shut = () => setOpen(null);
  const need = rows.filter((r) => r.state.needs).length;
  // Stays on the same person when an answer changes the order.
  if (rows[0] && !rows.some((r) => r.user_id === picked)) setPicked(rows[0].user_id);
  const shown = rows.find((r) => r.user_id === picked);
  const invites = people.data?.invites ?? [];
  const title = !ready || !rows.length ? 'Clients' : need ? `${inWords(need).replace(/^./, (c) => c.toUpperCase())} ${need === 1 ? 'person needs' : 'people need'} you` : 'Everyone is on plan';
  return (
    <>
      <div className="head">
        <h1>{title}</h1>
        <button type="button" className="btn float" onClick={() => setOpen({ at: 'new' })}><Icon name="plus" /><span>Invite</span></button>
      </div>
      {isError ? <Failed retry={refetch} /> : !ready ? <Loading /> : (
        <>
          {!rows.length && !invites.length && <div className="empty"><h3>No clients yet</h3><p className="muted">Invite someone and send them the link. They choose their own password.</p></div>}
          {phone ? (
            <ul className="rows">
              {rows.map((r) => (
                <li key={r.user_id}>
                  <Link to="/clients/$id" params={{ id: r.user_id }} className="row">
                    <Face name={r.name} className={r.state.tint ?? 'plain-face'} />
                    <span><b>{r.name}</b><span className={`detail ${r.state.needs ? '' : 'muted'}`}>{r.state.text}</span></span>
                    {r.state.planned > 0 && <span className="muted detail" aria-label={`${r.state.done} of ${r.state.planned} days done`}>{r.state.done} of {r.state.planned}</span>}
                  </Link>
                </li>
              ))}
            </ul>
          ) : rows.length > 0 && (
            <div className="clients">
              <table>
                <thead><tr><th>Client</th><th>This week</th><th>Done</th><th>Felt</th><th>Energy</th></tr></thead>
                <tbody>
                  {rows.map((r) => (
                    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- the name is a button
                    <tr key={r.user_id} aria-current={shown?.user_id === r.user_id ? 'true' : undefined} onClick={() => setPicked(r.user_id)}>
                      <td><button type="button" className="who-cell"><Face name={r.name} className={r.state.tint ?? 'plain-face'} /><b>{r.name}</b></button></td>
                      <td className={r.state.needs ? '' : 'muted'}>{r.state.text}</td>
                      <td>{r.state.planned ? `${r.state.done} of ${r.state.planned}` : <span className="muted" aria-label="Nothing planned">–</span>}</td>
                      <td><Meter value={r.state.last?.feel} of={5} words={FEEL} /></td>
                      <td><Meter value={r.state.last?.energy} of={5} words={ENERGY} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {shown && <Panel key={shown.user_id} row={shown} />}
            </div>
          )}
          {invites.length > 0 && (
            <section className="below">
              <h2 className="sub">Not joined yet</h2>
              <ul className="rows">
                {invites.map((i) => (
                  <li key={i.id}><button type="button" className="row" onClick={() => setOpen({ at: 'invite', invite: i })}><Face name={i.name} className="waiting" /><span><b>{i.name}</b><span className="muted detail">Has a link until {day.format(new Date(i.expires_at))}</span></span></button></li>
                ))}
              </ul>
            </section>
          )}
          {rows.length > 0 && (
            <section className="below">
              <div className="between">
                <h2 className="sub">Teams</h2>
                <button type="button" className="btn quiet" onClick={() => setOpen({ at: 'team', team: null })}><Icon name="plus" size={20} />New team</button>
              </div>
              <ul className="rows">
                {teams.data?.map((t) => (
                  <li key={t.id}>
                    <button type="button" className="row" onClick={() => setOpen({ at: 'team', team: t })}>
                      <span className="face waiting" aria-hidden="true"><Icon name="people" size={20} /></span>
                      <span><b>{t.name}</b><span className="muted detail">{people.data?.members.filter((m) => t.people.includes(m.user_id)).map((m) => m.name).join(', ') || 'Nobody yet'}</span></span>
                    </button>
                  </li>
                ))}
              </ul>
              {teams.data?.length === 0 && <p className="muted">Put clients in a team to write one workout for all of them.</p>}
            </section>
          )}
        </>
      )}
      {open?.at === 'team' && <TeamSheet ws={me.workspaceId} team={open.team} members={people.data?.members ?? []} me={me.userId} onClose={shut} />}
      {open?.at === 'new' && <Sheet label="Invite someone" onClose={shut}><NewInvite ws={me.workspaceId} workspace={me.workspace} /></Sheet>}
      {open?.at === 'invite' && <Sheet label={open.invite.name} onClose={shut}><Waiting ws={me.workspaceId} workspace={me.workspace} invite={open.invite} /></Sheet>}
    </>
  );
}

/** Why someone needs the coach, and a quick way to answer. */
function Panel({ row }: { row: Row }) {
  const me = useMember();
  const toast = useToast();
  const { state } = row;
  const messages = useMessages(me);
  const { lifts } = useLifts(row.user_id);
  const wrote = messages.data?.filter((m) => m.client_id === row.user_id && m.sender_id === row.user_id).at(-1);
  // Their newest words: what they wrote with a workout, or a message.
  const quote = wrote && (!state.last?.note || wrote.created_at > state.last.sent_at) ? wrote.body : state.last?.note;
  const lift = lifts.find((l) => l.days.some((d) => d.kg > 0));
  const bars = lift?.days.slice(-4) ?? [];
  const high = Math.max(...bars.map((b) => b.kg));
  return (
    <aside className={`card panel ${state.tint ?? 'plain-card'}`} aria-label={row.name}>
      <header><h2>{row.name}</h2><Link to="/clients/$id" params={{ id: row.user_id }} className="btn quiet">Open page</Link></header>
      <p>{quote ? `“${quote}”` : state.text}</p>
      {state.last?.pain && <p className="detail">Pain: {state.last.pain.toLowerCase()}</p>}
      {lift && (
        <section>
          <h3>{lift.exercise!.name}</h3>
          <div className="mini">
            {bars.map((b, i) => <span key={b.day}><small>{toUnit(b.kg, me.settings.unit)}{i === bars.length - 1 && ` ${me.settings.unit}`}</small><i style={{ height: `${(b.kg / high) * 100}%` }} /></span>)}
          </div>
        </section>
      )}
      <section>
        {state.why === 'new'
          ? <Link to="/plan" search={{ who: row.user_id }} className="btn wide">Write their first week</Link>
          : <WriteTo clientId={row.user_id} to={row.name} replies={REPLIES[state.why === 'pain' || state.why === 'missed' ? state.why : 'other']} onSent={() => toast({ text: `Sent to ${row.name}` })} />}
      </section>
    </aside>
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
        <label className="field">Their name<input ref={startsHere} className="in" name="name" required maxLength={80} pattern=".*\S.*" autoComplete="off" autoCapitalize="words" enterKeyHint="go" /></label>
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
