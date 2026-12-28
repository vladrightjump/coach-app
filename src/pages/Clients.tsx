import { useState, type FormEvent } from 'react';
import { usePeopleActions, type Invite, type Person, type Team } from '../lib/data.ts';
import { today } from '../lib/days.ts';
import { usePhone } from '../lib/device.ts';
import { explain } from '../lib/errors.ts';
import { inFilter, inWords } from '../lib/needs.ts';
import { useRows } from '../lib/training.ts';
import { ActionBar } from '../ui/ActionBar.tsx';
import { Face } from '../ui/Face.tsx';
import { FeedbackMonth, monthStart } from '../ui/FeedbackMonth.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Sheet, SheetHead, useClose } from '../ui/Sheet.tsx';
import { Failed, Loading } from '../ui/State.tsx';
import { useToast } from '../ui/Toast.tsx';
import { LabelSheet } from './clients/LabelSheet.tsx';
import { List } from './clients/List.tsx';
import { Panel } from './clients/Panel.tsx';
import { useStates } from './clients/states.ts';
import './clients/clients.css';
import { findChoices } from './plan/choices.ts';
import { useMember } from './Shell.tsx';
import { TeamSheet } from './TeamSheet.tsx';

const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long' });

type Open = { at: 'team'; team: Team | null } | { at: 'new' } | { at: 'invite'; invite: Invite } | { at: 'label' };
/** With more people than this, a search is quicker than looking. */
const MANY = 10;
const ended = (i: Invite) => Date.parse(i.expires_at) <= Date.now();

export function Clients() {
  const me = useMember();
  const phone = usePhone();
  const { rows, ready, people, teams, labels, isError, refetch } = useStates();
  const [open, setOpen] = useState<Open | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [asked, setAsked] = useState('all');
  const [text, setText] = useState('');
  const [ticked, setTicked] = useState<Set<string> | null>(null);
  const shut = () => setOpen(null);
  const need = rows.filter((r) => r.state.needs).length;
  const filters = [['all', 'All'], ['needs', 'Needs you'], ['out', 'Runs out'], ...(teams.data ?? []).map((t) => [`team:${t.id}`, t.name]), ...(labels.data ?? []).map((l) => [`label:${l.id}`, l.name])] as [string, string][];
  // A team or a label can go away while it is chosen.
  const filter = filters.some(([f]) => f === asked) ? asked : 'all';
  const team = teams.data?.find((t) => filter === `team:${t.id}`);
  const searching = rows.length > MANY;
  const inIt = rows.filter((r) => inFilter(r, filter, teams.data ?? [], labels.data ?? []));
  const found = searching ? new Set(findChoices(inIt.map((r) => ({ target: { user_id: r.user_id, team_id: null }, name: r.name })), text).map((c) => c.target.user_id)) : null;
  const visible = found ? inIt.filter((r) => found.has(r.user_id)) : inIt;
  // Stays on the same person when an answer changes the order.
  if (visible[0] && !visible.some((r) => r.user_id === picked)) setPicked(visible[0].user_id);
  const shown = visible.find((r) => r.user_id === picked);
  const invites = people.data?.invites ?? [];
  const title = !ready || !rows.length ? 'Clients' : need ? `${inWords(need).replace(/^./, (c) => c.toUpperCase())} ${need === 1 ? 'person needs' : 'people need'} you` : 'Everyone is on plan';
  // Someone can leave the group while they are ticked.
  const chosen = rows.filter((r) => ticked?.has(r.user_id)).map((r) => r.user_id);
  const count = chosen.length ? `${chosen.length} ${chosen.length === 1 ? 'person' : 'people'}` : 'Tick people';
  const stop = () => setTicked(null);
  const flip = (id: string) => setTicked((old) => new Set(old?.has(id) ? [...old].filter((x) => x !== id) : [...(old ?? []), id]));
  return (
    <>
      <div className="head clients-head" data-ticking={ticked !== null}>
        <h1>{phone && ticked ? count : title}</h1>
        <span className="tools">
          {ticked ? phone && <button type="button" className="btn quiet" onClick={stop}>Done</button> : (
            <>
              {rows.length > 0 && <button type="button" className="btn quiet" onClick={() => setTicked(new Set())}><Icon name="check" size={20} /><span>Select</span></button>}
              <button type="button" className="btn" onClick={() => setOpen({ at: 'new' })}><Icon name="plus" /><span>Invite</span></button>
            </>
          )}
        </span>
      </div>
      {isError ? <Failed retry={refetch} /> : !ready ? <Loading /> : (
        <>
          {!rows.length && !invites.length && <div className="empty"><h3>No clients yet</h3><p className="muted">Invite someone and send them the link. They choose their own password.</p></div>}
          {rows.length > 0 && (
            <div className="clients">
              <div>
                {searching && <input type="search" className="in client-find" aria-label="Find a client" placeholder="Name" value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" autoCorrect="off" spellCheck={false} />}
                <div className="chips client-filters" role="group" aria-label="Show">
                  {filters.map(([f, name]) => <button key={f} type="button" className="chip" aria-pressed={f === filter} onClick={() => setAsked(f)}><span>{name}</span></button>)}
                </div>
                {visible.length > 0
                  ? <List rows={visible} shown={shown?.user_id} onShow={setPicked} ticked={ticked} onTick={flip} />
                  : <p className="muted" role="status">{inIt.length ? 'Nobody here has that name.' : filter === 'needs' ? 'Nobody needs you now.' : filter === 'out' ? 'Every plan goes past tomorrow.' : `No clients in ${filters.find(([f]) => f === filter)![1]} yet.`}</p>}
                {team && <TeamMonth key={team.id} team={team} clients={rows} />}
              </div>
              {!phone && shown && <Panel key={shown.user_id} row={shown} />}
            </div>
          )}
          {ticked && (
            <ActionBar label="Ticked people" count={count} stop="Stop ticking" onStop={stop}
              actions={[{ name: 'Add a label', icon: 'plus', disabled: !chosen.length, onPick: () => setOpen({ at: 'label' }) }]} />
          )}
          {invites.length > 0 && (
            <section className="below">
              <h2 className="sub">Not joined yet</h2>
              <ul className="rows">
                {invites.map((i) => (
                  <li key={i.id}><button type="button" className="row" onClick={() => setOpen({ at: 'invite', invite: i })}><Face name={i.name} className="waiting" /><span><b>{i.name}</b><span className="muted detail">{ended(i) ? 'Their link has ended' : `Has a link until ${day.format(new Date(i.expires_at))}`}</span></span></button></li>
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
      {open?.at === 'label' && <LabelSheet title={`Labels for ${count}`} people={chosen} onClose={shut} />}
      {open?.at === 'new' && <Sheet label="Invite someone" onClose={shut}><NewInvite ws={me.workspaceId} workspace={me.workspace} /></Sheet>}
      {open?.at === 'invite' && <Sheet label={open.invite.name} onClose={shut}><Waiting ws={me.workspaceId} workspace={me.workspace} invite={open.invite} /></Sheet>}
    </>
  );
}

/** How the last four weeks felt for a whole team. */
function TeamMonth({ team, clients }: { team: Team; clients: Person[] }) {
  const me = useMember();
  const rows = useRows('feedback', me.userId, me.workspaceId, { user: null, from: monthStart(), to: today() });
  const people = clients.filter((p) => team.people.includes(p.user_id)).map((p) => p.user_id);
  if (!people.length) return null;
  return (
    <section className="below">
      <h2 className="sub">Feeling in {team.name}, 4 weeks</h2>
      {rows.data ? <FeedbackMonth rows={rows.data.filter((f) => people.includes(f.user_id))} team={people.length} /> : rows.isError ? <Failed retry={() => void rows.refetch()} /> : <Loading />}
    </section>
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
        <p className="muted">They haven't joined yet. {ended(old) ? 'Their link has ended, so make a new one and send it to them.' : `Their link works until ${day.format(new Date(old.expires_at))}. If it got lost, make a new one and the old one stops working.`}</p>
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
