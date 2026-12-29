import { useRef, useState, type ReactNode } from 'react';
import { useLibrary, useTeams } from '../lib/data.ts';
import { usePhone } from '../lib/device.ts';
import { FIELDS, formatOf, FORMATS, keep, markOf, oneAmount, runAs, WAY_HINTS, WAY_NAMES, withFormat, type Format, type Kept, type Way } from '../lib/format.ts';
import { usualScore, withScore } from '../lib/scores.ts';
import { alsoFor } from '../lib/shared.ts';
import { testFrom } from '../lib/test.ts';
import { changeVersion, hasVersions, inEach, inVersion, versionsOf } from '../lib/versions.ts';
import { itemFrom, timeAndEffort, titleOf, type Item, type Line, type PartDraft } from '../lib/workout.ts';
import type { Exercise } from '../lib/types.ts';
import { useUsed } from '../lib/training.ts';
import { ExerciseSearch } from '../ui/ExerciseSearch.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Mark } from '../ui/Mark.tsx';
import { extrasOf, Marks } from '../ui/Marks.tsx';
import { NoteBox } from '../ui/NoteBox.tsx';
import { Pick } from '../ui/Pick.tsx';
import { Sheet, SheetHead } from '../ui/Sheet.tsx';
import { useToast } from '../ui/Toast.tsx';
import { Box, whole } from './section/Box.tsx';
import { ExerciseCard } from './section/ExerciseCard.tsx';
import type { Change } from './section/Settings.tsx';
import { VersionTabs } from './section/Versions.tsx';
import { useMember } from './Shell.tsx';
import './section.css';

/** The most exercises the database keeps in one section. */
export const MOST_ITEMS = 30;
/** The same list with the entry at `at` one place up (-1) or down (1). */
const moved = <T,>(all: T[], at: number, by: -1 | 1): T[] => (all[at] === undefined || all[at + by] === undefined ? all : all.with(at + by, all[at]).with(at, all[at + by]!));

type SectionProps = {
  letter: string;
  /** With every version. The exercises of `version` are the ones to write. */
  value: PartDraft;
  version: string;
  onVersion: (id: string) => void;
  /** The team whose plan is open. */
  team: string | null;
  /** Just added, so the coach can type at once. */
  fresh: boolean;
  onChange: Change;
  onMore: () => void;
  /** Opens the ready-made fitness tests. */
  onReady?: () => void;
  /** What it is dragged by. */
  handle: ReactNode;
};
/** A test has one result for each exercise, or one for all of it. */
const TEST_WAYS: Way[] = ['sets', 'for_time', 'amrap'];
const TEST_NAMES = { ...WAY_NAMES, sets: 'One by one' };
const TEST_HINTS = { ...WAY_HINTS, sets: 'A result for each exercise', for_time: 'One time for all of it', amrap: 'Rounds in a set time' };
const NO_LINE: Line = { query: '', sets: null, reps: null, pct: null, kg: null };

/** One section of a day: a card for each exercise, and a way to add the next one. */
export function Section({ letter, value: section, version, onVersion, team, fresh, onChange, onMore, onReady, handle }: SectionProps) {
  const me = useMember();
  const value = inVersion(section, version);
  const other = alsoFor(value, useTeams(me.workspaceId).data, team);
  const phone = usePhone();
  const toast = useToast();
  const { data: library = [] } = useLibrary(me.workspaceId);
  const byId = new Map(library.map((e) => [e.id, e]));
  const used = useUsed(me.userId, me.workspaceId);
  const [noting, setNoting] = useState(false);
  const [finding, setFinding] = useState(false);
  /** The exercise added last, to bring its card into view. */
  const [added, setAdded] = useState<string | null>(null);
  const about = versionsOf(section).find((v) => v.id === version)?.about;
  const title = titleOf(value);
  const format = formatOf(value);
  const way: Way = format?.type ?? 'sets';
  const test = value.kind === 'test';
  /** Each exercise is a test of its own. */
  const single = test && way === 'sets';
  /** What the exercises had before another way to run it was picked. */
  const kept = useRef<Kept>(new Map());
  function run(next: Way) {
    if (next === way) return;
    versionsOf(section).forEach((v) => keep({ ...value, items: v.items }, kept.current));
    setAdded(null);
    onChange((all) => inEach(all, (old) => {
      const ran = runAs(old, next, kept.current);
      if (!test) return withScore(ran, usualScore(ran, me.settings, ran.format));
      if (next !== 'sets') return ran;
      return { ...ran, also: [], items: ran.items.map((i) => (i.test ? i : { ...testFrom(byId.get(i.exercise_id) ?? { id: i.exercise_id, name: i.name, measure: 'weight_reps' }, { ...NO_LINE, reps: i.reps || null }), id: i.id })) };
    }));
  }
  const items = (change: (all: Item[]) => Item[]) => onChange((old) => changeVersion(old, version, { items: change(inVersion(old, version).items) }));
  function remove(item: Item, at: number) {
    items((all) => all.filter((x) => x.id !== item.id));
    toast({ text: `${item.name} deleted`, undo: () => items((all) => all.toSpliced(at, 0, item)) });
  }
  function make(e: Pick<Exercise, 'id' | 'name' | 'measure'>, line: Line): Item {
    if (single) return testFrom(e, line);
    const item = itemFrom(e, line);
    if (!format) return item;
    // Rounds take the place of sets, unless the coach typed them. "21-15-9" is then what each round has.
    const one = oneAmount(item);
    const ladder = item.plan && !line.plan && line.reps;
    return { ...one, sets: line.plan ? null : line.sets, reps: way === 'tabata' ? '' : ladder || one.reps };
  }
  const search = (
    <ExerciseSearch compact autoFocus={fresh || phone} browse={phone} unit={me.settings.unit} library={library} label="Add an exercise" make={make} used={used} create={{ ws: me.workspaceId, kind: value.kind === 'test' ? 'strength' : value.kind }}
      onPick={(e, line) => {
        const item = make(e, line);
        items((all) => [...all, item]);
        setAdded(item.id);
        setFinding(false);
      }} />
  );
  return (
    <>
      <div className="section-top">
        {handle}
        <h2><Mark>{letter}</Mark>{title}</h2>
        <Marks has={extrasOf(value)} />
        {timeAndEffort(value) && <span className="muted detail">{timeAndEffort(value)}</span>}
        <button type="button" className="ic" aria-label={`More for ${title}`} aria-haspopup="dialog" onClick={onMore}><Icon name="more" /></button>
      </div>
      {other && <p className="detail also-for">{other}. A change here is for all of them.</p>}
      <div className="run">
        <div className="way">
          <small aria-hidden="true">How it runs</small>
          <Pick label={`How ${title} runs`} value={way} options={test ? TEST_WAYS : ['sets', ...FORMATS]} names={test ? TEST_NAMES : WAY_NAMES} hints={test ? TEST_HINTS : WAY_HINTS} shown={(test ? TEST_NAMES : WAY_NAMES)[way]} onPick={run} />
        </div>
        {format && <Numbers key={way} format={format} several={value.items.length > 1} onChange={(f) => onChange((old) => ({ ...withFormat(old, f), score: old.score, better: old.better, also: old.also }))} />}
      </div>
      {hasVersions(section) && (
        <>
          <VersionTabs part={section} value={version} onChange={onVersion} />
          {about && <p className="detail versions-about">{about}</p>}
        </>
      )}
      {value.items.length > 0 && (
        <ul className="moves">
          {value.items.map((i, n) => (
            <ExerciseCard key={`${i.id} ${way}`} item={i} mark={markOf(value, letter, n)} way={way} exercise={byId.get(i.exercise_id)} section={value.kind} first={n === 0} added={phone && added === i.id} onChange={(p) => items((all) => all.map((x) => (x.id === i.id ? { ...x, ...p } : x)))}
              onUp={() => items((all) => moved(all, n, -1))} onDelete={() => remove(i, n)} />
          ))}
        </ul>
      )}
      {value.items.length < MOST_ITEMS && (phone ? <button type="button" className="btn quiet wide" onClick={() => setFinding(true)}><Icon name="plus" size={20} />Add an exercise</button> : search)}
      {onReady && test && (single || !value.items.length) && value.items.length < MOST_ITEMS && <button type="button" className="btn quiet wide" disabled={!library.length} onClick={onReady}>Pick a fitness test</button>}
      {finding && <Sheet label="Add an exercise" className="full" onClose={() => setFinding(false)}><SheetHead title={`Add to ${title}`} />{search}</Sheet>}
      {value.note || noting
        ? <NoteBox label={`Note for ${title}`} value={value.note} autoFocus={noting} onChange={(note) => { setNoting(true); onChange((old) => ({ ...old, note })); }} placeholder="3 rounds, 1 min rest between them" />
        : <button type="button" className="see small" onClick={() => setNoting(true)}>Add a note</button>}
    </>
  );
}

/** What a format needs to know, such as the minutes of an AMRAP. */
function Numbers({ format, several, onChange }: { format: Format; several: boolean; onChange: (f: Format) => void }) {
  return (
    <>
      {FIELDS[format.type].map((f) => <Box key={f.id} label={f.name} value={format[f.id] ?? null} read={whole(f.max)} onValue={(n) => onChange({ ...format, [f.id]: n })} />)}
      {format.type === 'emom' && several && (
        <div className="by" role="group" aria-label="Each time">
          <button type="button" aria-pressed={Boolean(format.turns)} onClick={() => onChange({ ...format, turns: true })}>One at a time</button>
          <button type="button" aria-pressed={!format.turns} onClick={() => onChange({ ...format, turns: false })}>All each time</button>
        </div>
      )}
    </>
  );
}
