import { Link, useBlocker, useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { changedTo, useProgram, useProgramActions, useStarts } from '../lib/programHooks.ts';
import { addTo, dateOf, dayIn, DAY_ONE, fitLength, isSame, numberOf, stateOf, toParts, weekLine, withDay, type FullProgram } from '../lib/programs.ts';
import { useLibrary, usePeople, useTeams, type Person, type Team } from '../lib/data.ts';
import { addDays, dayMonth, today, weekday, weekOf } from '../lib/days.ts';
import { calm, usePhone } from '../lib/device.ts';
import { formatLine, markOf, withFormat, type Format } from '../lib/format.ts';
import { explain } from '../lib/errors.ts';
import { kept } from '../lib/groups.ts';
import { fill, TESTS, type Ready } from '../lib/ready.ts';
import { bestOf, draftOf, loggedOf, useOwnDays, usePartActions, useParts, useRows, type DaySave } from '../lib/training.ts';
import { loosen, spread, type Loose } from '../lib/spread.ts';
import { useShowParts } from '../lib/publish.ts';
import { isHidden } from '../lib/when.ts';
import { useTold } from '../lib/history.ts';
import { useBody } from '../lib/social.ts';
import { canRank, usualScore } from '../lib/scores.ts';
import { inWords, teamsOf } from '../lib/shared.ts';
import { changeVersion, freshVersions, hasVersions, inVersion, MAIN, versionName, versionsOf } from '../lib/versions.ts';
import { useSort } from '../lib/sort.ts';
import { SECTIONS, type SectionKind } from '../lib/types.ts';
import { toUnit, type Unit } from '../lib/units.ts';
import { amountOfSet, finished, inOrder, inPlanOf, isEmpty, isFor, letterOf, loadText, newId, ownDay, ownName, prescription, sameOf, target, timeAndEffort, titleOf, type Part, type PartDraft } from '../lib/workout.ts';
import { Extras } from '../ui/Extras.tsx';
import { FormatLine } from '../ui/FormatLine.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Mark } from '../ui/Mark.tsx';
import { extrasOf, Marks } from '../ui/Marks.tsx';
import { Note } from '../ui/Note.tsx';
import { Sheet, SheetHead } from '../ui/Sheet.tsx';
import { Failed, Loading } from '../ui/State.tsx';
import { useToast } from '../ui/Toast.tsx';
import { keyOf } from './plan/choices.ts';
import { dayName } from './plan/days.ts';
import { Later, laterWords } from './plan/Later.tsx';
import { People } from './plan/People.tsx';
import { DayFocus } from './plan/PhaseLine.tsx';
import './plan/plan.css';
import { LibrarySheet, ReadySheet } from './ReadySheet.tsx';
import { SaveTemplate } from './TemplatesSheet.tsx';
import { MOST_ITEMS, Section } from './Section.tsx';
import { loggedWords } from './Selection.tsx';
import { MINUTES, SectionSheet, type Change } from './section/Settings.tsx';
import { SaveBenchmark } from './Benchmarks.tsx';
import { useMember } from './Shell.tsx';

/** One day on one page, with what the client sees next to it. */
export function Day() {
  const me = useMember();
  const { day = today(), who, part } = useSearch({ from: '/app/day' });
  // Back in the plan, and from its tab, it's the same one.
  useEffect(() => { kept.who = who; }, [who]);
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
  const nextPosition = (d: string) => Math.max(0, ...week.data.filter((p) => p.day === d).map((p) => p.position)) + 1;
  return <Editor key={`${day}|${who}`} day={day} person={person} team={team} all={inOrder(week.data.filter((p) => p.day === day))} members={people.data.members} teams={teams.data} ownDays={own.data} days={days} nextPosition={nextPosition} part={part} />;
}

/** One day of a program, by its number. */
export function ProgramDay() {
  const me = useMember();
  const { id } = useParams({ from: '/app/programs/$id/day' });
  const { day: number = 1, part } = useSearch({ from: '/app/programs/$id/day' });
  const { data: program, isError, refetch } = useProgram(me.workspaceId, id);
  const starts = useStarts(me.workspaceId, null);
  /** Once it is open it stays, also when another coach makes the program shorter, or what was typed would be gone. */
  const [open, setOpen] = useState('');
  const key = `${id}|${number}`;
  if (program && number <= program.length && open !== key) setOpen(key);
  if (program === null || (program && number > program.length && open !== key)) return <div className="empty"><h2>This day isn't in the program</h2><Link className="btn quiet" to="/programs">Back to programs</Link></div>;
  if (!program) return isError ? <Failed retry={() => void refetch()} /> : <Loading />;
  const day = dateOf(number);
  const all = toParts(program.parts, me.workspaceId);
  const nextPosition = (d: string) => all.filter((p) => p.day === d).length + 1;
  const started = Boolean(starts.data?.some((s) => s.program_id === id && ['running', 'ahead'].includes(stateOf(s))));
  return <Editor key={key} program={program} started={started} day={day} person={null} team={null} all={all.filter((p) => p.day === day)} members={[]} teams={[]} ownDays={NO_DAYS} days={[]} nextPosition={nextPosition} part={part} />;
}
const NO_DAYS = new Set<string>();

/** `copy` is the id a shared part gets when it becomes one person's own. `twin` marks a copy made here for another day. */
type Card = { key: string; copy: string; part: Part | null; draft: PartDraft; twin?: boolean };
type Props = { day: string; person: Person | null; team: Team | null; all: Part[]; members: Person[]; teams: Team[]; ownDays: Set<string> };
type EditorProps = Props & { days: string[]; nextPosition: (day: string) => number; part: string | undefined; /** The program the day is in, instead of a plan. */ program?: FullProgram; /** Someone is on it, and keeps what they have. */ started?: boolean };
const same = (a: PartDraft, b: PartDraft) => JSON.stringify(finished(a)) === JSON.stringify(finished(b));
/** A known workout with a result to compare is a benchmark under its name. */
const known = (draft: PartDraft, format: Format | null, name: string) => { const p = withFormat(draft, format); return canRank(p.score) ? { ...p, benchmark: name } : p; };
const byPosition = (a: Card, b: Card) => a.draft.position - b.draft.position;

function Editor({ day, days, person, team, all, members, teams, ownDays, nextPosition, part, program, started = false }: EditorProps) {
  const me = useMember();
  const { unit } = me.settings;
  const phone = usePhone();
  const toast = useToast();
  const navigate = useNavigate();
  const { saveDay } = usePartActions(me.workspaceId);
  const { change: changeProgram } = useProgramActions(me.workspaceId);
  const name = (d: string) => dayName({ program: program?.id }, d);
  const who = person?.user_id ?? null;
  const teamId = team?.id ?? null;
  const isOwn = who !== null && ownDays.has(ownDay(who, day));
  /** For one person every part can change. Shared parts then become their own. */
  const canEdit = (p: Pick<Part, 'user_id' | 'team_id' | 'also_teams'>) => who !== null || inPlanOf(p, { user_id: null, team_id: teamId });
  const isShown = (p: Part) => (who ? isFor(p, who, teams, ownDays) : p.user_id === null && (p.team_id === null || inPlanOf(p, { user_id: null, team_id: teamId })));
  const [start] = useState<Card[]>(() =>
    all
      .filter(isShown)
      .map((p) => ({ key: p.id, copy: newId(), part: p, draft: { ...draftOf(p), name: ownName(p) } })),
  );
  const [cards, setCards] = useState(start);
  /** The copy of the program that these sections are from, or the newer one that the coach was told about. */
  const [seen, setSeen] = useState(program);
  const [fresh, setFresh] = useState<string | null>(null);
  const [settings, setSettings] = useState<string | null>(null);
  /** The version that is open in each section. The settings and what they see follow it. */
  const [versions, setVersions] = useState<Record<string, string>>({});
  const versionOf = (c: Pick<Card, 'key' | 'draft'>) => (versionsOf(c.draft).some((v) => v.id === versions[c.key]) ? versions[c.key]! : MAIN);
  const openVersion = (key: string) => (id: string) => setVersions((old) => ({ ...old, [key]: id }));
  const [showing, setShowing] = useState(false);
  /** What is picked from the library: something new for the day, or a fitness test for the section with this key. */
  const [choosing, setChoosing] = useState<'new' | { key: string } | null>(null);
  /** The sections that are being saved as a template. */
  const [keeping, setKeeping] = useState<{ parts: Loose[]; kind: 'section' | 'day'; name: string } | null>(null);
  /** The section that becomes a benchmark. */
  const [comparing, setComparing] = useState<string | null>(null);
  const [said, setSaid] = useState('');
  /** It asks if someone logged what goes to another day. */
  const [checking, setChecking] = useState(false);
  const library = useLibrary(me.workspaceId);
  const left = useRef(false);
  /** Gets the focus when the button that had it goes away. */
  const title = useRef<HTMLHeadingElement>(null);
  // The card that was tapped in the week.
  useEffect(() => { if (part) document.getElementById(`part-${part}`)?.scrollIntoView({ block: 'center' }); }, [part]);

  /** Saved with something in it, and nothing is left. It goes away, like a deleted one. */
  const emptied = (c: Card) => c.part !== null && isEmpty(c.draft) && !isEmpty(draftOf(c.part));
  /** New, and nothing was written or set in it. */
  const untouched = ({ part: old, draft: d }: Card) => old === null && isEmpty(d) && !d.effort && !d.format && d.minutes === MINUTES[d.kind];
  const kept = cards.filter((c) => !emptied(c) && !untouched(c));
  const unsaved = cards.filter(untouched).map((c) => titleOf(c.draft));
  const lost = unsaved.length > 0 && `${inWords(unsaved)} ${unsaved.length > 1 ? "were empty, so they weren't" : "was empty, so it wasn't"} saved`;
  const gone = start.filter((c) => !kept.some((x) => x.key === c.key));
  const edited = kept.filter((c) => !c.part || !same(c.draft, draftOf(c.part)));
  const dirty = gone.length > 0 || edited.length > 0;
  const blocker = useBlocker({ shouldBlockFn: () => dirty && !left.current, enableBeforeUnload: () => dirty && !left.current, withResolver: true });
  const blocked = blocker.status === 'blocked';
  // After Back the browser scrolls to where the week was, while this day is still open behind the question.
  useEffect(() => {
    if (!blocked) return;
    const y = window.scrollY;
    const stay = () => window.scrollTo(0, y);
    window.addEventListener('scroll', stay);
    return () => window.removeEventListener('scroll', stay);
  }, [blocked]);

  const showNow = useShowParts(me.workspaceId);
  /** As it is saved, not as it is typed. A coach sees everything at once. */
  const later = person?.role === 'coach' ? '' : laterWords(all.filter(isShown));
  /** Shared sections belong to more people, so they are shown in the plan they are in. */
  const waiting = all.filter((p) => inPlanOf(p, { user_id: who, team_id: teamId }) && isShown(p) && isHidden(p)).map((p) => p.id);
  const isHere = (c: Card) => c.draft.day === day;
  const isShared = (c: Card) => who !== null && c.part !== null && c.part.user_id === null;
  const here = cards.filter(isHere);
  const away = cards.filter((c) => !isHere(c));
  const mine = here.filter((c) => canEdit(c.draft));
  const audience = person ? (who === me.userId ? 'you' : person.name) : (team?.name ?? 'all clients');
  const minutes = here.reduce((n, c) => n + (c.draft.minutes ?? 0), 0);
  const change = (key: string, by: (old: PartDraft) => PartDraft) => setCards((old) => old.map((c) => (c.key === key ? { ...c, draft: by(c.draft) } : c)));
  function add(kind: SectionKind, as = (draft: PartDraft) => draft) {
    const key = newId();
    const position = Math.max(nextPosition(day) - 1, ...cards.map((c) => c.draft.position)) + 1;
    setCards((old) => [...old, { key, copy: key, part: null, draft: as({ user_id: who, team_id: teamId, day, position, kind, name: '', note: '', minutes: MINUTES[kind], score: usualScore({ user_id: program ? program.id : who, kind }, me.settings, null), format: null, items: [], own_day: isOwn }) }]);
    return key;
  }
  function addReady(ready: Ready) {
    const key = add('engine', (draft) => known({ ...draft, name: ready.name, minutes: null, ...fill(ready, library.data ?? []) }, ready.format, ready.name));
    setChoosing(null);
    requestAnimationFrame(() => document.getElementById(`part-${key}`)?.scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' }));
  }
  /** Every section of the template lands on this day, after what is there. */
  function addTemplate(parts: Loose[]) {
    const from = Math.max(nextPosition(day) - 1, ...cards.map((c) => c.draft.position));
    const all = spread(parts.map((p) => ({ ...p, offset: 0 })), [{ user_id: who, team_id: teamId }], day, { next: () => from + 1, own: () => isOwn });
    const added = all.map(({ id, draft }): Card => ({ key: id, copy: id, part: null, draft: { ...draft, name: ownName(draft) } }));
    setCards((old) => [...old, ...added]);
    setChoosing(null);
    requestAnimationFrame(() => document.getElementById(`part-${added[0]!.key}`)?.scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' }));
  }
  /** A whole test names its section. The others are added to what is there. */
  function addTest(key: string, ready: Ready) {
    const { items, note } = fill(ready, library.data ?? []);
    const version = versionOf(cards.find((c) => c.key === key)!);
    change(key, (old) => (ready.format
      ? known({ ...old, name: ready.name, note, items }, ready.format, ready.name)
      : changeVersion({ ...old, note: [old.note, note].filter(Boolean).join('\n') }, version, { items: [...inVersion(old, version).items, ...items].slice(0, MOST_ITEMS) })));
    setChoosing(null);
  }
  /** Puts a section in another place among those that can move. Equal positions are numbered again first. */
  function place(key: string, to: number) {
    const spots = mine.map((c) => c.draft.position);
    if (new Set(spots).size < spots.length) spots.forEach((_, i) => (spots[i] = i + 1));
    const at = mine.findIndex((c) => c.key === key);
    const order = mine.toSpliced(at, 1).toSpliced(to, 0, mine[at]!);
    const spot = new Map(order.map((c, i) => [c.key, spots[i]!]));
    const next = cards.map((c) => ({ ...c, draft: { ...c.draft, position: spot.get(c.key) ?? c.draft.position } })).sort(byPosition);
    setCards(next);
    setSaid(`${titleOf(mine[at]!.draft)} is now ${letterOf(next.filter(isHere).findIndex((c) => c.key === key))}`);
  }
  const list = useRef<HTMLDivElement>(null);
  const { held, handle } = useSort(list, place);
  /** Its place in another day is last. Back here it gets its old place. */
  function edit(c: Card): Change {
    return (by) => {
      change(c.key, (old) => {
        const next = by(old);
        return next.day === old.day ? next : { ...next, position: next.day === day ? (c.part?.position ?? nextPosition(day)) : nextPosition(next.day) };
      });
      const to = by(c.draft).day;
      if (to !== c.draft.day && to !== day) toast({ text: `${titleOf(c.draft)} moved to ${name(to)}`, undo: () => change(c.key, (old) => ({ ...old, day: c.draft.day, position: c.draft.position })) });
    };
  }
  const nextDay = addDays(day, 1);
  function copy(c: Card) {
    const key = newId();
    const forOne = who !== null;
    setCards((old) => [...old, { key, copy: key, part: null, twin: true, draft: { ...c.draft, ...(forOne ? { user_id: who, team_id: null, also_teams: [] } : {}), day: nextDay, position: nextPosition(nextDay), own_day: forOne && ownDays.has(ownDay(who, nextDay)), items: c.draft.items.map((i) => ({ ...i, id: newId() })), versions: freshVersions(c.draft.versions) } }]);
    toast({ text: `${titleOf(c.draft)} copied to ${name(nextDay)}`, undo: () => setCards((old) => old.filter((x) => x.key !== key)) });
  }
  /** The saved section has it already, so nothing waits to be saved. */
  const link = (key: string, benchmark: string) => setCards((old) => old.map((c) => (c.key === key ? { ...c, part: c.part && { ...c.part, benchmark }, draft: { ...c.draft, benchmark } } : c)));
  function remove(c: Card) {
    setSettings(null);
    setCards((old) => old.filter((x) => x.key !== c.key));
    const shared = c.draft.also_teams?.length ? ` for ${inWords(teamsOf(c.draft, teams).map((t) => t.name))}` : '';
    toast({ text: `${titleOf(c.draft)} deleted${shared}`, undo: () => setCards((old) => [...old, c].sort(byPosition)) });
  }

  const failed = (e: unknown) => toast({ text: explain(e) });
  /** The page is gone when Undo is tapped, so the promise carries the answer. */
  const undo = (back: DaySave) => () => void saveDay.mutateAsync(back).catch(failed);
  const toWeek = () => void (program ? navigate({ to: '/programs/$id', params: { id: program.id }, search: { day: numberOf(day) } }) : navigate({ to: '/plan', search: { day, who: who ?? teamId ?? undefined } }));
  function leave(text: string, back: () => void) {
    left.current = true;
    toast({ text: lost ? `${text}. ${lost}` : text, undo: back });
    toWeek();
  }

  function saveProgram({ id, parts: old, length, edits }: FullProgram) {
    const loose = (some: Card[]) => loosen(some.map((c) => finished(c.draft)), DAY_ONE);
    const parts = addTo(withDay(old, numberOf(day), loose(kept.filter(isHere))), loose(kept.filter((c) => !isHere(c))), 1);
    changeProgram.mutate({ id, edits, parts, length: fitLength(length, parts) }, {
      // Undo puts back the whole copy from before, so only while nothing came after it.
      onSuccess: () => leave(`${name(day)} is saved`, () => void changeProgram.mutateAsync({ id, edits: edits + 1, parts: old, length }).catch((e: unknown) => (changedTo(e) ? toast({ text: "The program changed after that, so this can't be undone" }) : failed(e)))),
      onError: (e) => {
        const now = changedTo(e);
        if (!now) return failed(e);
        const theirs = !isSame(dayIn(old, numberOf(day)), dayIn(now.parts, numberOf(day)));
        setSeen(now);
        toast({ text: theirs ? `Someone changed ${name(day)} meanwhile. Yours is still here. Tap Done to put it in place of theirs.` : 'Someone changed other days of this program meanwhile. Yours is still here. Tap Done to save it.' });
      },
    });
  }
  /** True when nothing that goes to another day was logged. Otherwise what was logged comes back to this day, and everything else stays as it is typed. */
  async function canGo() {
    const moved = edited.flatMap((c) => (c.part && c.part.day !== c.draft.day ? [c.part] : []));
    if (!moved.length) return true;
    setChecking(true);
    try {
      const logged = await loggedOf(moved.map((p) => p.id));
      const stuck = moved.filter((p) => logged.has(p.id));
      if (!stuck.length) return true;
      setCards((old) => old.map((c) => (c.part && stuck.includes(c.part) ? { ...c, draft: { ...c.draft, day: c.part.day, position: c.part.position } } : c)).sort(byPosition));
      toast({ text: `${loggedWords(stuck)} Copy ${stuck.length > 1 ? 'them' : 'it'} instead.` });
    } catch (e) {
      failed(e);
    } finally {
      setChecking(false);
    }
    return false;
  }
  async function save() {
    if (!dirty) {
      if (lost) toast({ text: lost });
      return toWeek();
    }
    if (seen) return saveProgram(seen);
    if (!(await canGo())) return;
    // The shared day is copied only when something in it changes for this person.
    const split = [...edited, ...gone].some(isShared);
    const joins = (c: Card) => split && (isShared(c) || (!c.part && isHere(c)));
    const write = kept.filter((c) => joins(c) || (edited.includes(c) && !isShared(c)));
    const parts = write.map((c) => ({ id: isShared(c) ? c.copy : c.key, draft: { ...finished(c.draft), ...(joins(c) ? { user_id: who, team_id: null, also_teams: [], own_day: true } : {}) } }));
    const hide = gone.filter((c) => !isShared(c)).map((c) => c.key);
    const back: DaySave = {
      parts: write.filter((c) => c.part && !isShared(c)).map((c) => ({ id: c.key, draft: draftOf(c.part!) })),
      // Ending the changed day hides what was added to it. Copies on other days are hidden one by one.
      hide: write.filter((c) => !c.part && !joins(c)).map((c) => c.key),
      show: hide,
      own: split ? { person: who!, day, to: 'off' } : null,
    };
    saveDay.mutate({ parts, hide, own: split ? { person: who!, day, to: 'on' } : null }, { onSuccess: () => leave(`${weekday(day)} is saved for ${audience}`, undo(back)), onError: failed });
  }
  function shareAgain() {
    if (!who) return;
    const own = { person: who, day };
    const back: DaySave = { show: start.filter((c) => c.part?.own_day).map((c) => c.key), own: { ...own, to: 'on' } };
    saveDay.mutate({ own: { ...own, to: 'off' } }, { onSuccess: () => leave(`${weekday(day)} is the shared day again for ${audience}`, undo(back)), onError: failed });
  }

  const shown = kept.filter(isHere).map((c): Part => ({ ...inVersion(finished(c.draft), versionOf(c)), id: c.key, workspace_id: me.workspaceId }));
  const names = new Map(kept.filter((c) => hasVersions(c.draft)).map((c) => [c.key, versionName(c.draft, { version: versionOf(c) })]));
  const preview = <Preview names={names} titled={!phone} later={later} day={day} shown={shown} all={all} person={person} team={team} members={members} teams={teams} ownDays={ownDays} />;
  const saving = checking || saveDay.isPending || changeProgram.isPending;
  const done = <button type="button" className="btn" disabled={saving} onClick={() => void save()}>{saving ? 'Saving' : 'Done'}</button>;
  const more = cards.find((c) => c.key === settings);
  const compared = cards.find((c) => c.key === comparing);
  /** What a template of this day has in it. */
  const ours = kept.filter((c) => isHere(c) && canEdit(c.draft));
  const filling = choosing !== null && choosing !== 'new' && cards.find((c) => c.key === choosing.key);
  const hasShared = !isOwn && here.some((c) => c.part && c.part.user_id === null && c.part.team_id === null) && (person !== null || team !== null);
  return (
    <>
      <div className="head">
        <span className="tools title">
          {program
            ? <Link to="/programs/$id" params={{ id: program.id }} search={{ day: numberOf(day) }} className="ic back" aria-label="Back to the program"><Icon name="left" size={26} /></Link>
            : <Link to="/plan" search={{ day, who: who ?? teamId ?? undefined }} className="ic back" aria-label="Back to the week"><Icon name="left" size={26} /></Link>}
          <h1 ref={title} tabIndex={-1}>{name(day)}{person ? `, only ${audience}` : team ? `, ${team.name}` : ''}</h1>
        </span>
        <span className="tools">
          {minutes > 0 && <span className="muted detail sum">{minutes} min</span>}
          {!phone && done}
        </span>
      </div>
      <p className="muted detail day-about">
        {!program && <DayFocus day={day} to={{ user_id: who, team_id: teamId }} teams={teams} />}
        {program ? `${program.name}, ${weekLine(numberOf(day), program.length).toLowerCase()}. ${started ? 'Changes are for people who start later.' : ''}` : `${dayMonth(day)}${isOwn || person ? '. ' : ' '}`}{isOwn ? `This day is different for ${audience}. ` : person ? `Changes here are only for ${audience}. The shared day stays as it is. ` : ''}
        {isOwn && <button type="button" className="see small" disabled={saving} onClick={shareAgain}>Back to the shared day</button>}
        {hasShared && <Link to="/day" search={{ day }} className="see small">Change it for all clients</Link>}
      </p>
      {later && (
        <div className="later-bar">
          <Later words={later} />
          {waiting.length > 0 && <button type="button" className="see" disabled={showNow.isPending} onClick={() => showNow.mutate(waiting, { onError: failed, onSuccess: () => { toast({ text: `What you wrote for ${audience} is visible now` }); title.current?.focus(); } })}>Show it now</button>}
        </div>
      )}
      <div className="day">
        <div ref={list} className="sections" data-sorting={held !== null} inert={saving}>
          {here.map((c, n) => (
            <section key={c.key} id={`part-${c.key}`} aria-label={titleOf(c.draft)} className={`card ${c.draft.kind}`} data-key={canEdit(c.draft) ? c.key : undefined} data-held={held === c.key}>
              {canEdit(c.draft)
                ? <Section letter={letterOf(n)} value={c.draft} version={versionOf(c)} onVersion={openVersion(c.key)} team={teamId} fresh={fresh === c.key} onChange={edit(c)} onMore={() => setSettings(c.key)} onReady={() => setChoosing({ key: c.key })}
                    handle={mine.length > 1 && <button type="button" className="ic handle" aria-label={`Move ${titleOf(c.draft)}. Drag it, or use the arrow keys`} {...handle(c.key)}><Icon name="grip" /></button>} />
                : (
                  <>
                    <div className="section-top"><h2><Mark>{letterOf(n)}</Mark>{titleOf(c.draft)}</h2><Marks has={extrasOf(c.draft)} /><span className="muted detail">For all clients</span></div>
                    {formatLine(c.draft) && <p className="line"><b>{formatLine(c.draft)}</b></p>}
                    {c.draft.items.map((i, at) => <p key={i.id} className="line"><span><Mark>{markOf(c.draft, letterOf(n), at)}</Mark>{i.name}</span><span>{prescription(i, undefined, unit)}</span></p>)}
                    {c.draft.note && <Note className="detail muted" text={c.draft.note} />}
                  </>
                )}
            </section>
          ))}
          <span role="status" className="hide">{said}</span>
          {!here.length && <p className="muted">{start.length ? 'Nothing is left. Saved like this, it is a rest day.' : 'Nothing yet. Start with a section below.'}</p>}
          {away.map((c) => (
            <div key={c.key} className="away">
              <p>{titleOf(c.draft)} {c.twin ? 'is copied' : 'moves'} to {name(c.draft.day)}</p>
              <button type="button" className="btn quiet" onClick={() => (c.twin ? setCards((old) => old.filter((x) => x.key !== c.key)) : edit(c)((old) => ({ ...old, day })))}>{c.twin ? "Don't copy" : 'Keep it here'}</button>
            </div>
          ))}
          <div className="adds" role="group" aria-label="Add a section">
            <b>Add a section</b>
            <div className="wrap">{SECTIONS.map((k) => <button key={k.id} type="button" className={`chip ${k.id}`} onClick={() => setFresh(add(k.id))}><Icon name="plus" size={18} />{k.name}</button>)}</div>
            <button type="button" className="btn quiet" onClick={() => setChoosing('new')}><Icon name="library" size={20} />From your library</button>
          </div>
        </div>
        {!phone && <aside className="sees" aria-label="What they see">{preview}</aside>}
      </div>
      {phone && (
        <div className="day-foot">
          <button type="button" className="btn quiet" onClick={() => setShowing(true)}>What they see</button>
          {done}
        </div>
      )}
      {more && (
        <SectionSheet key={more.key} value={more.draft} version={versionOf(more)} onVersion={openVersion(more.key)} fresh={!more.part} first={mine[0]?.key === more.key} last={mine.at(-1)?.key === more.key} next={name(nextDay)}
          // A part of a day that is different for one person can't leave that day.
          days={isShared(more) || more.draft.own_day ? [] : days}
          onChange={edit(more)} onMove={(by) => place(more.key, mine.findIndex((c) => c.key === more.key) + by)} onCopy={() => copy(more)} onKeep={() => setKeeping({ parts: loosen([finished(more.draft)], more.draft.day), kind: 'section', name: titleOf(more.draft) })} onBenchmark={canRank(more.draft.score) && !more.draft.benchmark && !isShared(more) ? () => setComparing(more.key) : undefined} onDelete={() => remove(more)} onClose={() => setSettings(null)} />
      )}
      {choosing === 'new' && (
        <LibrarySheet onSections={addTemplate} onReady={addReady} onClose={() => setChoosing(null)}
          onKeep={ours.length ? () => { setChoosing(null); setKeeping({ parts: loosen(ours.map((c) => finished(c.draft)), day), kind: 'day', name: '' }); } : undefined} />
      )}
      {compared && <SaveBenchmark part={finished(compared.draft)} from={compared.part?.id ?? null} onSaved={(id) => link(compared.key, id)} onClose={() => setComparing(null)} />}
      {keeping && <SaveTemplate {...keeping} onClose={() => setKeeping(null)} />}
      {filling && <ReadySheet title="Fitness tests" all={TESTS.filter((t) => !t.format || !filling.draft.items.length)} onPick={(t) => addTest(filling.key, t)} onClose={() => setChoosing(null)} />}
      {showing && <Sheet label="What they see" onClose={() => setShowing(false)}><SheetHead title="What they see" />{preview}</Sheet>}
      {blocked && (
        <Sheet label={saving ? 'Still saving' : 'Leave without saving?'} onClose={blocker.reset}>
          <SheetHead title={saving ? 'Still saving' : 'Leave without saving?'} />
          <div className="stack">
            <p>{saving ? `${name(day)} is being saved. If you leave now, you can't undo it from here.` : `Your changes to ${name(day)} aren't saved yet.`}</p>
            <button type="button" className="btn wide tall danger" onClick={blocker.proceed}>{saving ? 'Leave' : 'Leave without saving'}</button>
            <button type="button" className="btn quiet wide" onClick={blocker.reset}>{saving ? 'Stay' : 'Keep writing'}</button>
          </div>
        </Sheet>
      )}
    </>
  );
}

/** The day as a client's phone shows it, with their own weights. */
function Preview({ names, titled, later, day, shown, all, person, team, members, teams, ownDays }: Props & { /** What the open version of a section is called, by its id. */ names: Map<string, string>; titled: boolean; later: string; shown: Part[] }) {
  const me = useMember();
  const { unit } = me.settings;
  const bests = useRows('best_lifts', me.userId, me.workspaceId, { user: null });
  // Someone with a changed day doesn't get this one.
  const readers = members.filter((m) => (team ? team.people.includes(m.user_id) : m.role === 'client') && !ownDays.has(ownDay(m.user_id, day)));
  const together = { target: { user_id: null, team_id: team?.id ?? null }, name: team?.name ?? 'All clients' };
  const [picked, setPicked] = useState<string | null>(null);
  const reader = person ?? readers.find((m) => m.user_id === picked) ?? null;
  const best = useMemo(() => (reader ? bestOf(bests.data, reader.user_id) : new Map<string, number>()), [bests.data, reader]);
  const body = useBody(me.workspaceId, reader?.user_id ?? null).data;
  const extra = reader && !person ? all.filter((p) => isFor(p, reader.user_id, teams, ownDays) && !(p.user_id === null && (p.team_id === null || inPlanOf(p, together.target)))) : [];
  const written = inOrder([...shown, ...extra]);
  const { tell } = useTold(me.userId, me.workspaceId, reader?.user_id ?? null, written, unit);
  const parts = written.map(tell);
  const others = members.filter((m) => m.role === 'client' && ownDays.has(ownDay(m.user_id, day)));
  return (
    <>
      {titled && <h2 className="sub">What {person ? (person.user_id === me.userId ? 'you see' : `${person.name} sees`) : 'they see'}</h2>}
      {!titled && later && <Later words={later} />}
      {!person && readers.length > 0 && (
        <People label="See it as" chosen={reader?.user_id ?? keyOf(together.target)} onPick={(c) => setPicked(c.target.user_id)}
          all={[together, ...readers.map((m) => ({ target: { user_id: m.user_id, team_id: null }, name: m.name }))]} />
      )}
      <div className="pile still">
        {parts.map((p, n) => <Seen key={p.id} name={names.get(p.id)} letter={letterOf(n)} part={p} best={best} body={body} unit={unit} />)}
        {!parts.length && <p className="muted">Rest day</p>}
      </div>
      {!person && others.length > 0 && <p className="muted detail" style={{ marginTop: 16 }}>{others.map((m) => m.name).join(', ')} {others.length > 1 ? 'have' : 'has'} a different plan that day.</p>}
    </>
  );
}

function Seen({ letter, name, part, best, body, unit }: { letter: string; name: string | undefined; part: Part; best: Map<string, number>; body: number | null | undefined; unit: Unit }) {
  return (
    <section className={`card ${part.kind}`}>
      <div className="card-top"><b><Mark>{letter}</Mark>{titleOf(part)}</b><span className="muted detail">{timeAndEffort(part)}</span></div>
      <div className="card-body">
        {name && <p className="how"><b>{name}</b></p>}
        <FormatLine part={part} />
        {part.items.map((i, n) => {
          const kg = target(i, best.get(i.exercise_id), unit);
          if (i.plan && !sameOf(i)) return (
            <div key={i.id} className="seen-sets">
              <b><Mark>{markOf(part, letter, n)}</Mark>{i.name}</b>
              {/* oxlint-disable-next-line react/no-array-index-key -- sets have no name of their own, only a place */}
              <ul aria-label={`Sets of ${i.name}`}>{i.plan.map((s, at) => <li key={at}><span>{s.warm && 'Warm-up, '}{amountOfSet(s)}</span><b>{loadText(s, best.get(i.exercise_id), unit, body)}</b></li>)}</ul>
            </div>
          );
          return (
            <div key={i.id} className="todo">
              <div><b><Mark>{markOf(part, letter, n)}</Mark>{i.name}</b><span className="muted detail">{prescription(i, best.get(i.exercise_id), unit, body)}</span></div>
              {kg !== null ? <p className="kg">{toUnit(kg, unit)}<small>{unit}</small></p> : i.pct !== null && <p className="kg">{i.pct}<small>%</small></p>}
            </div>
          );
        })}
        {part.note && <Note className="detail" text={part.note} />}
        <Extras part={part} />
      </div>
    </section>
  );
}
