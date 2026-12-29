import { Link, useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import { usePeople, useTeams } from '../lib/data.ts';
import { usePhone } from '../lib/device.ts';
import { explain } from '../lib/errors.ts';
import { useTold } from '../lib/history.ts';
import { useLayers } from '../lib/layers.ts';
import { loadsOn, totalOf } from '../lib/load.ts';
import { changedTo, useProgram, useProgramActions, useStarts } from '../lib/programHooks.ts';
import { addTo, dateOf, fitLength, lengthText, moveBy, numberOf, stateOf, takeOut, toParts, type FullProgram, type Start } from '../lib/programs.ts';
import { loosen, type Loose } from '../lib/spread.ts';
import type { Template } from '../lib/templates.ts';
import { many, titleOf } from '../lib/workout.ts';
import { WordsBar } from '../ui/ActionBar.tsx';
import { Icon } from '../ui/Icon.tsx';
import { LoadLine } from '../ui/LoadBars.tsx';
import { Menu, type MenuItem } from '../ui/Menu.tsx';
import { Failed, Loading } from '../ui/State.tsx';
import { useToast } from '../ui/Toast.tsx';
import { GiveSheet } from './GiveSheet.tsx';
import { choicesOf } from './plan/choices.ts';
import { setCopied, useCopied } from './plan/copied.ts';
import { dayName } from './plan/days.ts';
import { DaySheet, ProgramWeek, weekAround } from './plan/DaySheet.tsx';
import type { CardView } from './plan/PartCard.tsx';
import './plan/plan.css';
import { Week } from './plan/Week.tsx';
import { ProgramForm } from './ProgramForm.tsx';
import './programs.css';
import { countOf, focusSoon, SelectionBar, useTicks } from './Selection.tsx';
import { useMember } from './Shell.tsx';
import { SaveTemplate, TemplatesSheet } from './TemplatesSheet.tsx';

const NO_BESTS = new Map<string, number>();
const EVERYONE = { user_id: null, team_id: null };

/** One program, a week at a time. */
export function Program() {
  const me = useMember();
  const { id } = useParams({ from: '/app/programs/$id' });
  const { data, isError, refetch } = useProgram(me.workspaceId, id);
  if (data) return <Days key={id} program={data} />;
  if (isError) return <Failed retry={() => void refetch()} />;
  if (data === undefined) return <Loading />;
  return <div className="empty"><h2>This program isn't here</h2><Link className="btn quiet" to="/programs">Back to programs</Link></div>;
}

const inWords = (names: string[]) => (names.length > 3 ? `${names.length} people` : names.join(', ').replace(/, ([^,]+)$/, ' and $1'));
/** Who has it now, because they don't all get what changes here. */
function noteOf(starts: Start[], nameOf: (s: Start) => string, personal: boolean): string {
  const [on, given] = [starts.filter((s) => ['running', 'ahead'].includes(stateOf(s))), starts.filter((s) => stateOf(s) === 'given')].map((some) => [...new Set(some.map(nameOf))]) as [string[], string[]];
  const are = (all: string[], one: string, more: string) => `${inWords(all)} ${all.length > 1 || all[0] === 'You' ? more : one}`;
  return [on.length && `${are(on, 'is', 'are')} on it. ${personal ? 'Change their days in their own plan now.' : 'Changes are for people who start later.'}`, given.length && `${are(given, "hasn't", "haven't")} started yet.`].filter(Boolean).join(' ');
}

function Days({ program }: { program: FullProgram }) {
  const me = useMember();
  const { workspaceId: ws } = me;
  const { id, name, length, parts: sections, edits } = program;
  const phone = usePhone();
  const toast = useToast();
  const navigate = useNavigate();
  const search = useSearch({ from: '/app/programs/$id' });
  const day = Math.min(search.day ?? 1, length);
  const days = weekAround(day, length).map(dateOf);
  const people = usePeople(ws);
  const teams = useTeams(ws);
  const starts = useStarts(ws, null);
  const { change, archive } = useProgramActions(ws);
  const layers = useLayers();
  const ticks = useTicks();
  const copied = useCopied(ws);
  // A section is known by its place, so in another copy of the program the ticks would mean others.
  const [ticked, setTicked] = useState(edits);
  if (ticked !== edits) {
    setTicked(edits);
    ticks.stop();
  }
  const [open, setOpen] = useState<'templates' | 'keep' | 'about' | 'again' | 'give' | null>(null);
  const [adding, setAdding] = useState<Template | null>(null);

  const parts = useMemo(() => toParts(sections, ws), [sections, ws]);
  const shown = parts.filter((p) => days.includes(p.day));
  const chosen = parts.filter((p) => ticks.on?.has(p.id));
  const loads = loadsOn(shown, days);
  const load = layers.shows('load') ? totalOf(loads) : null;
  const before = day > 7 ? weekAround(day - 7, length).map(dateOf) : [];
  const failed = (e: unknown) => toast({ text: explain(e) });
  /** Undo puts back the whole copy from before, so only while nothing came after it. */
  const tooLate = (e: unknown) => (changedTo(e) ? toast({ text: "The program changed after that, so this can't be undone" }) : failed(e));
  const go = (to: number) => void navigate({ to: '/programs/$id', params: { id }, search: { day: to }, replace: true, resetScroll: false });
  const nameOf = (s: Start) => (s.user_id === me.userId ? 'You' : (people.data?.members.find((m) => m.user_id === s.user_id)?.name ?? 'Someone'));
  /** Written for one person who was invited, so it isn't given to others and isn't in the library. */
  const { personal } = program;
  const invited = people.data?.invites.filter((i) => i.program_id === id).map((i) => i.name) ?? [];
  const waits = invited.length ? `This waits for ${inWords(invited)}, who ${invited.length > 1 ? 'pick' : 'picks'} the first day after joining.` : '';
  const note = starts.data && people.data ? [noteOf(starts.data.filter((s) => s.program_id === id), nameOf, personal), waits].filter(Boolean).join(' ') : '';

  /** Saves the whole program, and says it when the program had to get longer. */
  async function save(next: Loose[], said: string) {
    const now = fitLength(length, next);
    await change.mutateAsync({ id, edits, parts: next, length: now });
    toast({ text: now > length ? `${said}. The program is ${lengthText(now)} now` : said, undo: () => change.mutate({ id, edits: edits + 1, parts: sections, length }, { onError: tooLate }) });
  }
  const add = (more: Loose[], to: number, said: string) => save(addTo(sections, more, to), said);
  const drop = (part: string, to: string) => {
    const from = parts.find((p) => p.id === part);
    if (from && from.day !== to) void save(moveBy(sections, new Set([part]), numberOf(to) - numberOf(from.day)), `${titleOf(from)} moved to ${dayName({ program: id }, to)}`).catch(failed);
  };
  const onArchive = () => archive.mutate({ id, archived: !program.archived_at }, {
    onError: failed,
    onSuccess: () => toast({ text: program.archived_at ? `${name} is in use again` : `${name} is archived`, undo: () => archive.mutate({ id, archived: Boolean(program.archived_at) }, { onError: failed }) }),
  });
  const { tell: told } = useTold(me.userId, me.workspaceId, null, [], me.settings.unit);
  const view: CardView = { phone, mixed: false, who: undefined, program: id, isTarget: () => true, canMove: () => true, theirs: (p) => p, team: null, teams: undefined, best: NO_BESTS, body: null, unit: me.settings.unit, tell: told, ticks, exercises: layers.shows('exercises'), load: layers.shows('load'), forCoach: true };
  const items: (MenuItem | false)[] = [
    shown.length > 0 && !ticks.on && { name: 'Select', icon: 'check', onPick: () => { ticks.start(); if (phone) focusSoon('.plan-head .btn'); } },
    { name: 'From your library', icon: 'plus', onPick: () => setOpen('templates') },
    shown.length > 0 && { name: 'Save this week as a template', icon: 'library', onPick: () => setOpen('keep') },
    { name: 'Name and length', icon: 'edit', detail: lengthText(length), onPick: () => setOpen('about') },
    { name: 'Save as a new one', icon: 'copy', onPick: () => setOpen('again') },
    !personal && { name: program.archived_at ? 'Use it again' : 'Archive', icon: program.archived_at ? 'again' : 'archive', onPick: onArchive },
  ];
  const ticking = phone && ticks.on !== null;
  const about = { name, level: program.level, length, days_a_week: program.days_a_week, minutes: program.minutes };
  return (
    <>
      <div className="head plan-head program-head" data-ticking={ticking}>
        {ticking ? <h1 className="small">{chosen.length ? countOf(chosen, false).split(', ')[0] : 'Tick sections'}</h1> : (
          <span className="title">
            <Link to={personal ? '/clients' : '/programs'} className="ic back" aria-label={personal ? 'Back to clients' : 'Back to programs'}><Icon name="left" size={26} /></Link>
            <h1 className={phone ? 'small' : undefined}>{name}</h1>
            {program.archived_at && <span className="tag">Archived</span>}
          </span>
        )}
        {ticking ? <button type="button" className="btn quiet" onClick={ticks.stop}>Done</button> : (
          <span className="tools">
            {!phone && <ProgramWeek day={day} length={length} onPick={go} />}
            <Menu name="More" icon="more" small items={items.filter((i) => i !== false)} />
            {sections.length > 0 && !personal && <button type="button" className="btn" onClick={() => setOpen('give')}>Give to</button>}
          </span>
        )}
      </div>
      {phone && !ticking && <ProgramWeek day={day} length={length} onPick={go} />}
      {note && <div className="program-note"><p className="detail"><Icon name="person" size={18} />{note}</p>{!personal && <button type="button" className="see" onClick={() => setOpen('again')}>Save as a new one</button>}</div>}
      {load !== null && <LoadLine aim={null} load={load} before={totalOf(loadsOn(parts.filter((p) => before.includes(p.day)), before))} />}
      <Week day={search.day && dateOf(day)} days={days} parts={shown} loading={false} loads={loads} view={view} pasting={change.isPending} onDrop={drop}
        onPaste={copied && !ticks.on ? (d) => void add(copied.sections, numberOf(d), `${many(copied.sections.length, 'section')} pasted`).catch(failed) : undefined}
        empty={(
          <div className="empty">
            <p className="muted">{sections.length ? 'Nothing in this week yet. Write a day, or paste sections from another week.' : 'Write the first day, or start from a week you saved. You can also copy sections in the plan and paste them here.'}</p>
            <button type="button" className="btn quiet" onClick={() => setOpen('templates')}><Icon name="library" size={20} />From your library</button>
          </div>
        )} />
      {ticks.on && (
        <SelectionBar chosen={chosen} month={false} to={EVERYONE} choices={choicesOf(me.userId, people.data?.members ?? [], teams.data)} onStop={ticks.stop}
          program={{ length, move: (ids, by) => void save(moveBy(sections, ids, by), `${many(ids.size, 'section')} moved`).catch(failed), remove: (ids) => void save(takeOut(sections, ids), `${many(ids.size, 'section')} deleted`).catch(failed) }} />
      )}
      {copied && !ticks.on && <WordsBar words={`${many(copied.sections.length, 'section')} copied. Paste ${copied.sections.length > 1 ? 'them' : 'it'} on any day`} action="Clear" onAct={() => setCopied(null)} />}
      {open === 'templates' && <TemplatesSheet kinds={['week', 'day', 'section']} onPick={(t) => { setAdding(t); setOpen(null); }} onClose={() => setOpen(null)} />}
      {adding && <DaySheet title={`Add ${adding.name}`} button="Add to the program" length={length} start={numberOf(adding.kind === 'week' ? days[0]! : dateOf(day))} onPick={(n) => add(adding.parts, n, `${adding.name} is added`)} onClose={() => setAdding(null)} />}
      {open === 'keep' && <SaveTemplate kind="week" parts={loosen(shown, days[0]!)} name="" onClose={() => setOpen(null)} />}
      {open === 'about' && <ProgramForm title="Name and length" button="Save" id={id} edits={edits} start={about} parts={sections} onSaved={() => toast({ text: 'The program is saved' })} onClose={() => setOpen(null)} />}
      {open === 'again' && <ProgramForm title="Save as a new one" button="Save the new program" start={{ ...about, name: `${name} 2`.slice(-80) }} parts={sections} onSaved={(next) => { toast({ text: 'This is the new program' }); void navigate({ to: '/programs/$id', params: { id: next } }); }} onClose={() => setOpen(null)} />}
      {open === 'give' && <GiveSheet program={program} onClose={() => setOpen(null)} />}
    </>
  );
}
