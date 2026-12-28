import { Link, useBlocker, useNavigate, useSearch } from '@tanstack/react-router';
import { useMemo, useRef, useState } from 'react';
import { usePeople, useTeams, type Person, type Team } from '../lib/data.ts';
import { dayMonth, today, weekday, weekOf } from '../lib/days.ts';
import { usePhone } from '../lib/device.ts';
import { explain } from '../lib/errors.ts';
import { bestOf, draftOf, useOwnDays, usePartActions, useParts, useRows, type DaySave } from '../lib/training.ts';
import { KINDS, type Kind } from '../lib/types.ts';
import { toUnit, type Unit } from '../lib/units.ts';
import { inOrder, isFor, newId, ownDay, prescription, scheme, target, type Part, type PartDraft } from '../lib/workout.ts';
import { Icon } from '../ui/Icon.tsx';
import { Sheet, SheetHead } from '../ui/Sheet.tsx';
import { Failed, Loading } from '../ui/State.tsx';
import { useToast } from '../ui/Toast.tsx';
import { autoName, finished, isEmpty, MINUTES, PartFields } from './PartFields.tsx';
import { useMember } from './Shell.tsx';

/** One day on one page, with what the client sees next to it. */
export function Day() {
  const me = useMember();
  const { day = today(), who } = useSearch({ from: '/app/day' });
  const days = weekOf(day);
  const week = useParts(me.workspaceId, days[0]!, days[6]!);
  const people = usePeople(me.workspaceId);
  const teams = useTeams(me.workspaceId);
  const own = useOwnDays(me.workspaceId, days[0]!, days[6]!);
  const queries = [week, people, teams, own];
  if (queries.some((q) => q.isError && !q.data)) return <Failed retry={() => queries.forEach((q) => void q.refetch())} />;
  if (!week.data || !people.data || !teams.data || !own.data) return <Loading />;
  const person = people.data.members.find((m) => m.user_id === who) ?? null;
  const team = teams.data.find((t) => t.id === who) ?? null;
  return <Editor key={`${day}|${who}`} day={day} person={person} team={team} all={inOrder(week.data.filter((p) => p.day === day))} members={people.data.members} teams={teams.data} ownDays={own.data} />;
}

/** `copy` is the id a shared part gets when it becomes one person's own. */
type Card = { key: string; copy: string; part: Part | null; draft: PartDraft };
type Props = { day: string; person: Person | null; team: Team | null; all: Part[]; members: Person[]; teams: Team[]; ownDays: Set<string> };
const same = (a: PartDraft, b: PartDraft) => JSON.stringify(finished(a)) === JSON.stringify(finished(b));

function Editor({ day, person, team, all, members, teams, ownDays }: Props) {
  const me = useMember();
  const phone = usePhone();
  const toast = useToast();
  const navigate = useNavigate();
  const { saveDay } = usePartActions(me.workspaceId);
  const who = person?.user_id ?? null;
  const teamId = team?.id ?? null;
  const isOwn = who !== null && ownDays.has(ownDay(who, day));
  /** For one person every part can change. Shared parts then become their own. */
  const canEdit = (p: Pick<Part, 'user_id' | 'team_id'>) => who !== null || (p.user_id === null && p.team_id === teamId);
  const [start] = useState<Card[]>(() =>
    all
      .filter((p) => (who ? isFor(p, who, teams, ownDays) : p.user_id === null && (p.team_id === null || p.team_id === teamId)))
      .map((p) => ({ key: p.id, copy: newId(), part: p, draft: draftOf(p) })),
  );
  const [cards, setCards] = useState(start);
  const [open, setOpen] = useState<string | null>(() => (start.find((c) => c.draft.kind === 'strength' && canEdit(c.draft)) ?? start.find((c) => canEdit(c.draft)))?.key ?? null);
  const [showing, setShowing] = useState(false);
  const left = useRef(false);

  const gone = start.filter((c) => !cards.some((x) => x.key === c.key));
  const edited = cards.filter((c) => (c.part ? !same(c.draft, draftOf(c.part)) : !isEmpty(c.draft)));
  const dirty = gone.length > 0 || edited.length > 0;
  const blocker = useBlocker({ shouldBlockFn: () => dirty && !left.current, enableBeforeUnload: () => dirty && !left.current, withResolver: true });

  const audience = person ? (who === me.userId ? 'you' : person.name) : (team?.name ?? 'everyone');
  const minutes = cards.reduce((n, c) => n + (c.draft.minutes ?? 0), 0);
  const change = (key: string, by: (old: PartDraft) => PartDraft) => setCards((old) => old.map((c) => (c.key === key ? { ...c, draft: by(c.draft) } : c)));
  function add(kind: Kind) {
    const key = newId();
    const position = Math.max(0, ...all.map((p) => p.position), ...cards.map((c) => c.draft.position)) + 1;
    setCards((old) => [...old, { key, copy: key, part: null, draft: { user_id: who, team_id: teamId, day, position, kind, name: '', note: '', minutes: MINUTES[kind], score: 'done', items: [], own_day: isOwn } }]);
    setOpen(key);
  }
  /** Changes places with the part above that can also move. Equal positions are numbered again first. */
  function up(key: string) {
    setCards((old) => {
      const mine = old.filter((c) => canEdit(c.draft));
      const spots = mine.map((c) => c.draft.position);
      if (new Set(spots).size < spots.length) spots.forEach((_, i) => (spots[i] = i + 1));
      const at = mine.findIndex((c) => c.key === key);
      if (at < 1) return old;
      const order = mine.with(at - 1, mine[at]!).with(at, mine[at - 1]!);
      const moved = new Map(order.map((c, i) => [c.key, { ...c, draft: { ...c.draft, position: spots[i]! } }]));
      return old.map((c) => moved.get(c.key) ?? c).sort((a, b) => a.draft.position - b.draft.position);
    });
  }

  const failed = (e: unknown) => toast({ text: explain(e) });
  /** The page is gone when Undo is tapped, so the promise carries the answer. */
  const undo = (back: DaySave) => () => void saveDay.mutateAsync(back).catch(failed);
  function leave(text: string, back: DaySave) {
    left.current = true;
    toast({ text, undo: undo(back) });
    void navigate({ to: '/plan', search: { day, who: who ?? teamId ?? undefined } });
  }

  function save() {
    const kept = cards.filter((c) => c.part || !isEmpty(c.draft));
    const isShared = (c: Card) => who !== null && c.part !== null && c.part.user_id === null;
    // The shared day is copied only when something in it changes for this person.
    const split = [...edited, ...gone].some(isShared);
    const write = kept.filter((c) => (split && (isShared(c) || !c.part)) || (edited.includes(c) && !isShared(c)));
    const parts = write.map((c) => {
      const copied = split && (isShared(c) || !c.part);
      return { id: isShared(c) ? c.copy : c.key, draft: { ...finished(c.draft), ...(copied ? { user_id: who, team_id: null, own_day: true } : {}) } };
    });
    const hide = gone.filter((c) => !isShared(c)).map((c) => c.key);
    const back: DaySave = {
      parts: write.filter((c) => c.part && !isShared(c)).map((c) => ({ id: c.key, draft: draftOf(c.part!) })),
      hide: split ? [] : write.filter((c) => !c.part).map((c) => c.key),
      show: hide,
      own: split ? { person: who!, day, to: 'off' } : null,
    };
    saveDay.mutate({ parts, hide, own: split ? { person: who!, day, to: 'on' } : null }, { onSuccess: () => leave(`${weekday(day)} is saved for ${audience}`, back), onError: failed });
  }
  function shareAgain() {
    if (!who) return;
    const own = { person: who, day };
    const back: DaySave = { show: start.filter((c) => c.part?.own_day).map((c) => c.key), own: { ...own, to: 'on' } };
    saveDay.mutate({ own: { ...own, to: 'off' } }, { onSuccess: () => leave(`${weekday(day)} is the shared day again for ${audience}`, back), onError: failed });
  }

  const shown = cards.map((c): Part => ({ ...finished(c.draft), id: c.key, workspace_id: me.workspaceId }));
  const preview = <Preview titled={!phone} day={day} shown={shown} all={all} person={person} team={team} members={members} teams={teams} ownDays={ownDays} />;
  const saving = saveDay.isPending;
  return (
    <>
      <div className="head">
        <span className="tools title">
          <Link to="/plan" search={{ day, who: who ?? teamId ?? undefined }} className="ic back" aria-label="Back to the week"><Icon name="left" size={26} /></Link>
          <h1>{weekday(day)}{person ? `, only ${audience}` : team ? `, ${team.name}` : ''}</h1>
        </span>
        <span className="tools">
          {minutes > 0 && <span className="muted detail sum">{minutes} min</span>}
          {!phone && <button type="button" className="btn" disabled={!dirty || saving} onClick={save}>{saving ? 'Saving' : `Save for ${audience}`}</button>}
        </span>
      </div>
      <p className="muted detail" style={{ marginBottom: 16 }}>
        {dayMonth(day)}. {isOwn ? `This day is different for ${audience}. ` : person ? `Changes here are only for ${audience}. The shared day stays as it is.` : ''}
        {isOwn && <button type="button" className="see small" disabled={saving} onClick={shareAgain}>Back to the shared day</button>}
      </p>
      <div className="day">
        <div inert={saving}>
          <div className="pile">
            {cards.map((c, n) => {
              const editable = canEdit(c.draft);
              const isOpen = open === c.key && editable;
              const name = c.draft.name.trim() || autoName(c.draft);
              return (
                <section key={c.key} className={`card ${c.draft.kind}`}>
                  <button type="button" className="card-top" aria-expanded={isOpen} disabled={!editable} onClick={() => setOpen(isOpen ? null : c.key)}>
                    <b>{name}</b>
                    <span className="muted detail">{editable ? (c.draft.minutes ? `${c.draft.minutes} min` : '') : 'For everyone'}</span>
                  </button>
                  <div className="fold" data-open={isOpen} inert={!isOpen}>
                    <div>
                      {isOpen && (
                        <div className="card-body">
                          <PartFields value={c.draft} fresh={!c.part} onChange={(by) => change(c.key, by)} />
                          <div className="inline">
                            {cards.slice(0, n).some((x) => canEdit(x.draft)) && <button type="button" className="btn quiet" onClick={() => up(c.key)}><Icon name="up" size={20} />Move up</button>}
                            <button type="button" className="btn quiet" onClick={() => setCards((old) => old.filter((x) => x.key !== c.key))}><Icon name="trash" size={20} />Delete</button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </section>
              );
            })}
          </div>
          {!cards.length && <p className="muted" style={{ marginBottom: 16 }}>{start.length ? 'Nothing is left. Saved like this, it is a rest day.' : 'Nothing yet. Start with a part below.'}</p>}
          <div className="wrap adds">{KINDS.map((k) => <button key={k.id} type="button" className={`chip ${k.id}`} onClick={() => add(k.id)}><Icon name="plus" size={18} />{k.name}</button>)}</div>
        </div>
        {!phone && <aside className="sees" aria-label="What they see">{preview}</aside>}
      </div>
      {phone && (
        <div className="day-foot">
          <button type="button" className="btn quiet" onClick={() => setShowing(true)}>What they see</button>
          <button type="button" className="btn" disabled={!dirty || saving} onClick={save}>{saving ? 'Saving' : `Save for ${audience}`}</button>
        </div>
      )}
      {showing && <Sheet label="What they see" onClose={() => setShowing(false)}><SheetHead title="What they see" />{preview}</Sheet>}
      {blocker.status === 'blocked' && (
        <Sheet label={saving ? 'Still saving' : 'Leave without saving?'} onClose={blocker.reset}>
          <SheetHead title={saving ? 'Still saving' : 'Leave without saving?'} />
          <div className="stack">
            <p>{saving ? `${weekday(day)} is being saved. If you leave now, you can't undo it from here.` : `Your changes to ${weekday(day)} aren't saved yet.`}</p>
            <button type="button" className="btn wide tall" onClick={blocker.reset}>{saving ? 'Stay' : 'Keep writing'}</button>
            <button type="button" className="btn quiet wide" onClick={blocker.proceed}>{saving ? 'Leave' : 'Leave without saving'}</button>
          </div>
        </Sheet>
      )}
    </>
  );
}

/** The day as a client's phone shows it, with their own weights. */
function Preview({ titled, day, shown, all, person, team, members, teams, ownDays }: Props & { titled: boolean; shown: Part[] }) {
  const me = useMember();
  const { unit } = me.settings;
  const bests = useRows('best_lifts', me.userId, me.workspaceId, { user: null });
  // Someone with a changed day doesn't get this one.
  const readers = members.filter((m) => (team ? team.people.includes(m.user_id) : m.role === 'client') && !ownDays.has(ownDay(m.user_id, day)));
  const [picked, setPicked] = useState<string | null>(null);
  const reader = person ?? readers.find((m) => m.user_id === picked) ?? null;
  const best = useMemo(() => (reader ? bestOf(bests.data, reader.user_id) : new Map<string, number>()), [bests.data, reader]);
  const extra = reader && !person ? all.filter((p) => isFor(p, reader.user_id, teams, ownDays) && !(p.user_id === null && (p.team_id === null || p.team_id === team?.id))) : [];
  const parts = inOrder([...shown, ...extra]);
  const others = members.filter((m) => m.role === 'client' && ownDays.has(ownDay(m.user_id, day)));
  return (
    <>
      {titled && <h2 className="sub">What {person ? (person.user_id === me.userId ? 'you see' : `${person.name} sees`) : 'they see'}</h2>}
      {!person && readers.length > 0 && (
        <div className="chips" role="group" aria-label="See it as">
          <button type="button" className="chip" aria-pressed={!reader} onClick={() => setPicked(null)}>{team ? team.name : 'Everyone'}</button>
          {readers.map((m) => <button key={m.user_id} type="button" className="chip" aria-pressed={reader?.user_id === m.user_id} onClick={() => setPicked(m.user_id)}>{m.name}</button>)}
        </div>
      )}
      <div className="pile still">
        {parts.map((p) => <Seen key={p.id} part={p} best={best} unit={unit} />)}
        {!parts.length && <p className="muted">Rest day</p>}
      </div>
      {!person && others.length > 0 && <p className="muted detail" style={{ marginTop: 16 }}>{others.map((m) => m.name).join(', ')} {others.length > 1 ? 'have' : 'has'} a different plan that day.</p>}
    </>
  );
}

function Seen({ part, best, unit }: { part: Part; best: Map<string, number>; unit: Unit }) {
  return (
    <section className={`card ${part.kind}`}>
      <div className="card-top"><b>{part.name}</b><span className="muted detail">{part.minutes ? `${part.minutes} min` : ''}</span></div>
      <div className="card-body">
        {part.items.map((i) => {
          const kg = target(i, best.get(i.exercise_id), unit);
          return (
            <div key={i.id} className="todo">
              <div><b>{i.name}</b><span className="muted detail">{kg !== null ? scheme(i) : prescription(i, undefined, unit)}</span></div>
              {kg !== null ? <p className="kg">{toUnit(kg, unit)}<small>{unit}</small></p> : i.pct !== null && <p className="kg">{i.pct}<small>%</small></p>}
            </div>
          );
        })}
        {part.note && <p className="steps detail">{part.note}</p>}
      </div>
    </section>
  );
}
