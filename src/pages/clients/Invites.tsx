import { Link } from '@tanstack/react-router';
import { useState, type FormEvent } from 'react';
import { usePeopleActions, useTeams, type Invite } from '../../lib/data.ts';
import { explain } from '../../lib/errors.ts';
import { useProgramActions, usePrograms, useWaitingPlans } from '../../lib/programHooks.ts';
import { aboutProgram, type FullProgram, type NewProgram } from '../../lib/programs.ts';
import { newId } from '../../lib/workout.ts';
import { Face } from '../../ui/Face.tsx';
import { Icon } from '../../ui/Icon.tsx';
import { PagedSheet, usePages } from '../../ui/PagedSheet.tsx';
import { SettingRow } from '../../ui/SettingRow.tsx';
import { SearchField } from '../../ui/SearchField.tsx';
import { startsHere, useClose } from '../../ui/Sheet.tsx';
import { Failed, Loading, NoneFits } from '../../ui/State.tsx';
import { useToast } from '../../ui/Toast.tsx';
import { FEW } from '../plan/choices.ts';
import { NEW } from '../ProgramForm.tsx';
import '../programs.css';
import { useMember } from '../Shell.tsx';

const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long' });
const ended = (i: Invite) => Date.parse(i.expires_at) <= Date.now();
/** Not a program of the library, but one that is made for this person. */
const OWN = 'own';
const NONE = { id: null, name: 'None yet', about: 'You can write their first week after they join.' };
/** Made empty, so the coach writes it while the link is on its way. */
const ownPlan = (id: string, person: string): NewProgram => ({ ...NEW, id, name: `Plan for ${person}`.slice(0, 80), parts: [], tags: [], personal: true });

/** Everyone with a link they haven't used, and if a plan waits for them. */
export function InviteList({ invites, onOpen }: { invites: Invite[]; onOpen: (invite: Invite) => void }) {
  const me = useMember();
  const plans = useWaitingPlans(me.workspaceId, invites).data;
  const teams = useTeams(me.workspaceId).data;
  const about = (i: Invite) => {
    const plan = plans?.find((p) => p.id === i.program_id);
    return [teams?.find((t) => t.id === i.team_id)?.name, ended(i) ? 'Their link has ended' : `Has a link until ${day.format(new Date(i.expires_at))}`, plan && (plan.parts.length ? 'Plan ready' : 'Plan not written yet')].filter(Boolean).join('. ');
  };
  return (
    <ul className="rows">
      {invites.map((i) => (
        <li key={i.id}><button type="button" className="row" onClick={() => onOpen(i)}><Face name={i.name} className="waiting" /><span><b>{i.name}</b><span className="muted detail">{about(i)}</span></span></button></li>
      ))}
    </ul>
  );
}

/** The plans an invite can carry. A tap chooses one. */
function Plans({ chosen, busy = false, onPick }: { chosen: string | null; busy?: boolean; onPick: (plan: string | null) => void }) {
  const me = useMember();
  const programs = usePrograms(me.workspaceId);
  const [text, setText] = useState('');
  if (!programs.data) return programs.isError ? <Failed retry={() => void programs.refetch()} /> : <Loading />;
  const saved = programs.data.filter((p) => !p.archived_at || p.id === chosen);
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  const found = saved.filter((p) => words.every((w) => p.name.toLowerCase().includes(w)));
  const rows = [...(words.length ? [] : [NONE, { id: OWN, name: 'One only for them', about: "You write it now, and it waits until they join. It isn't in your library." }]), ...found.map((p) => ({ id: p.id, name: p.name, about: aboutProgram(p) }))];
  return (
    <div className="stack">
      {saved.length > FEW && <SearchField label="Find a program" value={text} onChange={setText} />}
      <ul className="rows invite-plans">
        {rows.map((r) => (
          <li key={r.id}><button type="button" className="row" aria-pressed={r.id === chosen} disabled={busy} onClick={() => onPick(r.id)}><span><b>{r.name}</b><span className="muted detail">{r.about}</span></span>{r.id === chosen && <Icon name="check" size={20} />}</button></li>
        ))}
      </ul>
      {!rows.length && <NoneFits what="program" onAll={() => setText('')} />}
    </div>
  );
}

/** Where someone trains: alone with the coach, or in a team. A tap chooses one. */
function Places({ chosen, busy = false, onPick }: { chosen: string | null; busy?: boolean; onPick: (team: string | null) => void }) {
  const teams = useTeams(useMember().workspaceId).data ?? [];
  const rows = [{ id: null, name: '1:1', about: 'They train on their own, not in a team.' }, ...teams.map((t) => ({ id: t.id, name: t.name, about: `Team, ${t.people.length} ${t.people.length === 1 ? 'person' : 'people'}` }))];
  return (
    <ul className="rows invite-plans">
      {rows.map((r) => (
        <li key={r.id}><button type="button" className="row" aria-pressed={r.id === chosen} disabled={busy} onClick={() => onPick(r.id)}><span><b>{r.name}</b><span className="muted detail">{r.about}</span></span>{r.id === chosen && <Icon name="check" size={20} />}</button></li>
      ))}
    </ul>
  );
}

export function NewInvite({ team = null, onClose }: { /** The team that is on the screen. */ team?: string | null; onClose: () => void }) {
  const me = useMember();
  const { invite } = usePeopleActions(me.workspaceId);
  const { make } = useProgramActions(me.workspaceId);
  const programs = usePrograms(me.workspaceId);
  const [person, setPerson] = useState('');
  const [plan, setPlan] = useState<string | null>(null);
  const teams = useTeams(me.workspaceId).data ?? [];
  const [place, setPlace] = useState(team);
  const [own] = useState(newId);
  const error = make.error ?? invite.error;
  const busy = make.isPending || invite.isPending;
  async function submit(e: FormEvent) {
    e.preventDefault();
    const name = person.trim();
    try {
      if (plan === OWN) await make.mutateAsync(ownPlan(own, name));
      await invite.mutateAsync({ person: name, program: plan === OWN ? own : plan, team: place });
    } catch {
      // Said below.
    }
  }
  const sent = invite.data && invite.variables;
  return (
    <PagedSheet title={sent ? `Send this to ${sent.person}` : 'Invite someone'} label="Invite someone" onClose={onClose} pages={{ place: { title: 'Where they train', content: <PickPlace chosen={place} onPick={setPlace} /> }, plan: { title: 'Their plan', content: <PickPlan chosen={plan} onPick={setPlan} /> } }}>
      {sent ? (
        <SendLink path={`/join/${invite.data}`} text={`Hi ${sent.person}, join ${me.workspace} here:`}>
          {plan === OWN && <Link to="/programs/$id" params={{ id: own }} className="btn quiet wide"><Icon name="edit" size={20} />Write their plan</Link>}
        </SendLink>
      ) : (
        <form onSubmit={(e) => void submit(e)}>
          <label className="field">Their name<input ref={startsHere} className="in" value={person} onChange={(e) => setPerson(e.target.value)} required maxLength={80} pattern=".*\S.*" autoComplete="off" autoCapitalize="words" enterKeyHint="go" /></label>
          {teams.length > 0 && <SettingRow name="Trains" value={teams.find((t) => t.id === place)?.name ?? '1:1'} page="place" />}
          <SettingRow name="Plan" value={plan === OWN ? 'One only for them' : (programs.data?.find((p) => p.id === plan)?.name ?? NONE.name)} page="plan" />
          {error && <p className="alert detail" role="alert">{explain(error)}</p>}
          <button className="btn wide tall" disabled={busy}>{busy ? 'Making the link' : 'Make a link'}</button>
        </form>
      )}
    </PagedSheet>
  );
}
function PickPlace({ chosen, onPick }: { chosen: string | null; onPick: (team: string | null) => void }) {
  const { back } = usePages();
  return <Places chosen={chosen} onPick={(t) => { onPick(t); back(); }} />;
}
function PickPlan({ chosen, onPick }: { chosen: string | null; onPick: (plan: string | null) => void }) {
  const { back } = usePages();
  return <Plans chosen={chosen} onPick={(p) => { onPick(p); back(); }} />;
}

/** A link, ready to send. */
export function SendLink({ path, text, note = 'The link works once, for 14 days.', children }: { path: string; text: string; note?: string; children?: React.ReactNode }) {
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
    <div className="stack">
      <p className="muted">{note}</p>
      <p className="link" data-testid="invite-link">{link}</p>
      {canShare && <button type="button" className="btn wide tall" onClick={() => void share()}><Icon name="send" size={20} />Send the link</button>}
      <button type="button" className={`btn wide ${canShare ? 'quiet' : ''}`} onClick={() => void copy()}><Icon name={copied ? 'check' : 'copy'} size={20} />{copied ? 'Copied' : 'Copy link'}</button>
      {children}
    </div>
  );
}

/** Someone who hasn't joined yet: their plan, a new link, or no invite any more. */
export function Waiting({ invite, onClose }: { invite: Invite; onClose: () => void }) {
  const me = useMember();
  const { renew } = usePeopleActions(me.workspaceId);
  const waiting = useWaitingPlans(me.workspaceId, [invite]);
  const plan = waiting.data?.find((p) => p.id === invite.program_id);
  /** Only what was written for one person goes away with the invite. Asks too when that can't be read. */
  const loses = plan ? plan.personal && plan.parts.length > 0 : Boolean(invite.program_id);
  const props = { invite, plan, loses };
  return (
    <PagedSheet title={renew.data ? `Send this to ${invite.name}` : invite.name} label={invite.name} onClose={onClose}
      pages={{ place: { title: 'Where they train', content: <ChangePlace invite={invite} /> }, plan: { title: 'Their plan', content: <ChangePlan {...props} /> }, cancel: { title: 'Cancel the invite?', content: <CancelInvite {...props} /> } }}>
      {renew.data
        ? <SendLink path={`/join/${renew.data}`} text={`Hi ${invite.name}, join ${me.workspace} here:`} />
        : waiting.isLoading ? <Loading /> : <About {...props} busy={renew.isPending} onRenew={renew.mutate} />}
    </PagedSheet>
  );
}
type Theirs = { invite: Invite; plan: FullProgram | undefined; loses: boolean };

function About({ invite, plan, loses, busy, onRenew }: Theirs & { busy: boolean; onRenew: ReturnType<typeof usePeopleActions>['renew']['mutate'] }) {
  const { open } = usePages();
  const toast = useToast();
  const { cancel, act } = useCancel(invite);
  const teams = useTeams(useMember().workspaceId).data ?? [];
  const off = busy || cancel.isPending;
  return (
    <div className="stack">
      <p className="muted">They haven't joined yet. {ended(invite) ? 'Their link has ended, so make a new one and send it to them.' : `Their link works until ${day.format(new Date(invite.expires_at))}. If it got lost, make a new one and the old one stops working.`}{invite.program_id && ' Their plan goes with the new link.'}</p>
      {teams.length > 0 && <SettingRow name="Trains" value={teams.find((t) => t.id === invite.team_id)?.name ?? '1:1'} page="place" />}
      <SettingRow name="Plan" value={plan?.personal ? 'One only for them' : (plan?.name ?? (invite.program_id ? '' : NONE.name))} page="plan" />
      {plan && <Link to="/programs/$id" params={{ id: plan.id }} className="btn quiet wide"><Icon name="edit" size={20} />{plan.parts.length ? 'Open their plan' : 'Write their plan'}</Link>}
      <button type="button" className="btn wide tall" disabled={off} onClick={() => onRenew(invite.id, { onError: (e) => toast({ text: explain(e) }) })}>Make a new link</button>
      <button type="button" className="btn quiet wide" data-page="cancel" disabled={off} onClick={() => (loses ? open('cancel') : act())}>Cancel the invite</button>
    </div>
  );
}

function useCancel(invite: Invite) {
  const { workspaceId } = useMember();
  const { cancel } = usePeopleActions(workspaceId);
  const close = useClose();
  const toast = useToast();
  const act = () => cancel.mutate(invite.id, { onSuccess: () => { toast({ text: `${invite.name}'s invite is cancelled` }); close(); }, onError: (e) => toast({ text: explain(e) }) });
  return { cancel, act };
}
function CancelInvite({ invite }: Theirs) {
  const { cancel, act } = useCancel(invite);
  return <Lose name={invite.name} more=" Their link stops working." button="Cancel the invite" busy={cancel.isPending} onYes={act} onNo={usePages().back} />;
}
function Lose({ name, more = '', button, busy, onYes, onNo }: { name: string; more?: string; button: string; busy: boolean; onYes: () => void; onNo: () => void }) {
  return (
    <div className="stack">
      <p>What you wrote only for {name} goes away. You can't undo this.{more}</p>
      <button type="button" className="btn wide tall danger" disabled={busy} onClick={onYes}>{button}</button>
      <button type="button" className="btn quiet wide" onClick={onNo}>Keep it</button>
    </div>
  );
}

function ChangePlace({ invite }: { invite: Invite }) {
  const toast = useToast();
  const { back } = usePages();
  const { setInviteTeam } = usePeopleActions(useMember().workspaceId);
  return <Places chosen={invite.team_id} busy={setInviteTeam.isPending} onPick={(team) => { if (team === invite.team_id) back(); else setInviteTeam.mutate({ invite: invite.id, team }, { onSuccess: back, onError: (e) => toast({ text: explain(e) }) }); }} />;
}

/** Puts another plan on the invite. */
function ChangePlan({ invite, plan, loses }: Theirs) {
  const me = useMember();
  const toast = useToast();
  const { back } = usePages();
  const { setPlan } = usePeopleActions(me.workspaceId);
  const { make } = useProgramActions(me.workspaceId);
  /** What was tapped, while the question is open. */
  const [next, setNext] = useState<{ plan: string | null } | null>(null);
  const chosen = plan?.personal ? OWN : invite.program_id;
  const busy = make.isPending || setPlan.isPending;
  async function put(to: string | null) {
    const program = to === OWN ? newId() : to;
    try {
      if (to === OWN) await make.mutateAsync(ownPlan(program!, invite.name));
      await setPlan.mutateAsync({ invite: invite.id, program });
      back();
    } catch (e) {
      toast({ text: explain(e) });
    }
  }
  if (next) return <Lose name={invite.name} button={next.plan ? 'Use the other plan' : 'Take their plan away'} busy={busy} onYes={() => void put(next.plan)} onNo={back} />;
  return <Plans chosen={chosen} busy={busy} onPick={(to) => { if (to === chosen) back(); else if (loses && plan?.personal !== false) setNext({ plan: to }); else void put(to); }} />;
}
