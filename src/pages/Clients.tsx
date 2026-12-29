import { useEffect, useState } from 'react';
import { usePeopleActions, type Person, type Team } from '../lib/data.ts';
import { today } from '../lib/days.ts';
import { usePhone } from '../lib/device.ts';
import { explain } from '../lib/errors.ts';
import { GROUPS, inTeam, kept, type Group } from '../lib/groups.ts';
import { inFilter, inWords } from '../lib/needs.ts';
import { useRows } from '../lib/training.ts';
import { inWords as inWordsOf } from '../lib/shared.ts';
import { ActionBar } from '../ui/ActionBar.tsx';
import { FeedbackMonth, monthStart } from '../ui/FeedbackMonth.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Menu } from '../ui/Menu.tsx';
import { SearchField } from '../ui/SearchField.tsx';
import { Segment } from '../ui/Segment.tsx';
import { SheetHead, useClose } from '../ui/Sheet.tsx';
import { Failed, Loading, NoneFits } from '../ui/State.tsx';
import { useToast } from '../ui/Toast.tsx';
import { InviteList, NewInvite, SendLink, Waiting } from './clients/Invites.tsx';
import { LabelSheet } from './clients/LabelSheet.tsx';
import { List, type Section } from './clients/List.tsx';
import { MoveSheet } from './clients/MoveSheet.tsx';
import { Panel } from './clients/Panel.tsx';
import { useStates } from './clients/states.ts';
import './clients/clients.css';
import { FirstSteps } from './FirstSteps.tsx';
import { findChoices } from './plan/choices.ts';
import { useMember } from './Shell.tsx';
import { TeamSheet } from './TeamSheet.tsx';
import { WriteToMany } from './WriteToMany.tsx';

type Open = { at: 'team'; team: Team | null } | { at: 'new' } | { at: 'invite'; id: string } | { at: 'label' } | { at: 'move'; people: string[] } | { at: 'write' };
/** With more people than this, a search is quicker than looking. */
const MANY = 10;

export function Clients() {
  const me = useMember();
  const phone = usePhone();
  const { rows, ready, people, teams, labels, isError, refetch } = useStates();
  const [open, setOpen] = useState<Open | null>(null);
  const [picked, setPicked] = useState<{ id: string; /** The heading they were picked under. */ under: string } | null>(null);
  const [wanted, setWanted] = useState(kept.clients);
  const [asked, setAsked] = useState(kept.filter);
  const [text, setText] = useState(kept.search);
  // Back from someone's page, the list is as it was.
  useEffect(() => { kept.filter = asked; kept.search = text; }, [asked, text]);
  const [ticked, setTicked] = useState<Set<string> | null>(null);
  const shut = () => setOpen(null);
  const look = (g: Group) => { kept.clients = g; setWanted(g); };
  /** The first team splits the list, and then its people are what the coach wants to see. */
  const newTeam = () => { if (!teams.data?.length) look('teams'); setOpen({ at: 'team', team: null }); };
  const need = rows.filter((r) => r.state.needs).length;
  const all = teams.data ?? [];
  const alone = rows.filter((r) => !inTeam(all, r.user_id));
  const teamed = rows.filter((r) => inTeam(all, r.user_id));
  // Without a team there is nothing to split. When everyone is in one, their teams come first.
  const group: Group = !all.length ? 'all' : wanted ?? (alone.length ? 'one' : 'teams');
  const needing = (some: typeof rows) => some.filter((r) => r.state.needs).length;
  const filters = [['all', 'Everyone'], ['needs', 'Needs you'], ['out', 'Runs out'], ...(group === 'teams' ? all : []).map((t) => [`team:${t.id}`, t.name]), ...(labels.data ?? []).map((l) => [`label:${l.id}`, l.name])] as [string, string][];
  // A team or a label can go away while it is chosen.
  const filter = filters.some(([f]) => f === asked) ? asked : 'all';
  const team = all.find((t) => filter === `team:${t.id}`);
  const searching = rows.length > MANY;
  const inIt = { one: alone, teams: teamed, all: rows }[group].filter((r) => inFilter(r, filter, all, labels.data ?? []));
  const found = searching ? new Set(findChoices(inIt.map((r) => ({ target: { user_id: r.user_id, team_id: null }, name: r.name })), text).map((c) => c.target.user_id)) : null;
  const visible = found ? inIt.filter((r) => found.has(r.user_id)) : inIt;
  const sections: Section[] = group !== 'teams' ? [{ id: 'all', rows: visible }] : all
    .filter((t) => !team || t.id === team.id)
    .map((t) => ({ id: t.id, title: t.name, onOpen: () => setOpen({ at: 'team', team: t }), rows: visible.filter((r) => t.people.includes(r.user_id)) }))
    // An empty team is only worth a line when nothing is being looked for.
    .filter((s) => s.rows.length > 0 || (!(searching && text) && (filter === 'all' || team)));
  // Stays on the same person when an answer changes the order.
  const top = sections.find((s) => s.rows.length);
  if (top && !sections.some((s) => s.id === picked?.under && s.rows.some((r) => r.user_id === picked.id))) setPicked({ id: top.rows[0]!.user_id, under: top.id });
  const shown = visible.find((r) => r.user_id === picked?.id);
  const invites = people.data?.invites ?? [];
  const invited = invites.find((i) => open?.at === 'invite' && i.id === open.id);
  const title = !ready || !rows.length ? 'Clients' : need ? `${inWords(need).replace(/^./, (c) => c.toUpperCase())} ${need === 1 ? 'person needs' : 'people need'} you` : 'Everyone is on plan';
  // Someone can leave the group while they are ticked.
  const chosen = rows.filter((r) => ticked?.has(r.user_id)).map((r) => r.user_id);
  const count = chosen.length ? `${chosen.length} ${chosen.length === 1 ? 'person' : 'people'}` : 'Tick people';
  const select = () => setTicked(new Set());
  const stop = () => setTicked(null);
  const flip = (id: string) => setTicked((old) => new Set(old?.has(id) ? [...old].filter((x) => x !== id) : [...(old ?? []), id]));
  return (
    <>
      <div className="head clients-head" data-ticking={ticked !== null}>
        <h1 className={phone ? 'small' : undefined}>{phone && ticked ? count : title}</h1>
        <span className="tools">
          {ticked ? phone && <button type="button" className="btn quiet" onClick={stop}>Done</button> : (
            <>
              {rows.length > 0 && (phone ? <Menu name="More" icon="more" small items={[{ name: 'Select', icon: 'check', onPick: select }]} /> : <button type="button" className="btn quiet" onClick={select}><Icon name="check" size={20} />Select</button>)}
              {/* Until there is someone, the first steps have the button. */}
              {(rows.length > 0 || invites.length > 0) && <button type="button" className="btn" onClick={() => setOpen({ at: 'new' })}><Icon name="plus" />Invite</button>}
            </>
          )}
        </span>
      </div>
      {isError ? <Failed retry={refetch} /> : !ready ? <Loading /> : (
        <>
          {!rows.length && <FirstSteps />}
          {rows.length > 0 && (
            <div className="clients">
              <div>
                {searching && <SearchField label="Find a client" hint="Name" value={text} onChange={setText} />}
                {all.length > 0 && <Segment label="Which clients" options={GROUPS.map((g) => ({ ...g, number: g.value === 'all' ? 0 : needing(g.value === 'one' ? alone : teamed) }))} value={group} onChange={look} />}
                <div className="chips client-filters" role="group" aria-label="Show">
                  {filters.map(([f, name]) => <button key={f} type="button" className="chip" aria-pressed={f === filter} onClick={() => setAsked(f)}><span>{name}</span></button>)}
                </div>
                {found && !visible.length && inIt.length > 0 ? <NoneFits what="client" onAll={() => setText('')} /> : sections.some((s) => s.rows.length || s.title)
                  ? <List sections={sections} shown={picked} onShow={(id, under) => setPicked({ id, under })} ticked={ticked} onTick={flip} />
                  : <p className="muted" role="status">{filter === 'needs' ? 'Nobody needs you now.' : filter === 'out' ? 'Every plan goes past tomorrow.' : filter === 'all' ? (group === 'one' ? 'Everyone is in a team.' : 'Nobody is in a team yet.') : `No clients in ${filters.find(([f]) => f === filter)![1]} yet.`}</p>}
                {team && <TeamMonth key={team.id} team={team} clients={rows} />}
              </div>
              {!phone && shown && <Panel key={shown.user_id} row={shown} hidden={ticked !== null} trains={all.length ? inWordsOf(all.filter((t) => t.people.includes(shown.user_id)).map((t) => t.name)) || '1:1' : undefined} onMove={() => setOpen({ at: 'move', people: [shown.user_id] })} />}
            </div>
          )}
          {ticked && (
            <ActionBar label="Ticked people" count={count} stop="Stop ticking" onStop={stop}
              actions={[{ name: 'Write to', icon: 'chat', disabled: !chosen.length, onPick: () => setOpen({ at: 'write' }) }, ...(all.length ? [{ name: 'Move', icon: 'people' as const, disabled: !chosen.length, onPick: () => setOpen({ at: 'move', people: chosen }) }] : []), { name: 'Add a label', icon: 'plus', disabled: !chosen.length, onPick: () => setOpen({ at: 'label' }) }]} />
          )}
          {invites.length > 0 && (
            <section className="below">
              <h2 className="sub">Not joined yet</h2>
              <InviteList invites={invites} onOpen={(i) => setOpen({ at: 'invite', id: i.id })} />
            </section>
          )}
          {rows.length > 0 && group === 'teams' && <button type="button" className="btn quiet new-team" onClick={newTeam}><Icon name="plus" size={20} />New team</button>}
          {rows.length > 0 && group === 'all' && (
            <section className="below">
              <div className="between">
                <h2 className="sub">Teams</h2>
                <button type="button" className="btn quiet" onClick={newTeam}><Icon name="plus" size={20} />New team</button>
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
      {open?.at === 'move' && <MoveSheet people={rows.filter((r) => open.people.includes(r.user_id))} onMoved={stop} onClose={shut} />}
      {open?.at === 'write' && <WriteToMany people={rows.filter((r) => chosen.includes(r.user_id))} onSent={stop} onClose={shut} />}
      {open?.at === 'new' && <NewInvite team={team?.id} onClose={shut} />}
      {invited && <Waiting key={invited.id} invite={invited} onClose={shut} />}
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

export function NewPassword({ ws, person }: { ws: string; person: Person }) {
  const { newPassword } = usePeopleActions(ws);
  const { name } = person;
  if (newPassword.data) {
    return <><SheetHead title={`Send this to ${name}`} /><SendLink path={`/reset/${newPassword.data}`} text={`Hi ${name}, choose a new password here:`} note="The link works once, until this time tomorrow. Anyone who has it can open their account, so send it only to them." /></>;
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
        <p>Deleted for good: your notes about them, their answers from when they joined, your messages with each other and the files in them, and their labels, phases and rules. The plan written only for them ends today.</p>
        <button type="button" className="btn wide tall danger" disabled={remove.isPending}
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
