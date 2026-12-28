import { useEffect, useRef, useState } from 'react';
import { useLibrary } from '../lib/data.ts';
import { dayNumber, shortWeekday, weekday } from '../lib/days.ts';
import { calm, usePhone } from '../lib/device.ts';
import { FIELDS, formatOf, FORMATS, keep, runAs, WAY_HINTS, WAY_NAMES, withFormat, type Format, type Kept, type Way } from '../lib/format.ts';
import { KINDS, type Exercise, type Kind } from '../lib/types.ts';
import { toKg, toUnit, UNIT_NAMES } from '../lib/units.ts';
import { amountOf, isEmpty, itemFrom, loadsOf, markOf, ownName, titleOf, unitsOf, usualUnit, withUnit, type AmountUnit, type Item, type Load, type PartDraft } from '../lib/workout.ts';
import { ExerciseSearch } from '../ui/ExerciseSearch.tsx';
import { Icon } from '../ui/Icon.tsx';
import { KindPicker } from '../ui/KindPicker.tsx';
import { Mark } from '../ui/Mark.tsx';
import { Pick } from '../ui/Pick.tsx';
import { Stepper } from '../ui/Roll.tsx';
import { Sheet, SheetHead, useClose } from '../ui/Sheet.tsx';
import { useToast } from '../ui/Toast.tsx';
import { useMember } from './Shell.tsx';

export const MINUTES: Record<Kind, number> = { warm_up: 10, strength: 20, engine: 20, easy: 10, cooldown: 10 };
/** The most exercises the database keeps in one section. */
const MOST_ITEMS = 30;
const number = (text: string, max: number): number | null => {
  const n = Number(text.replace(',', '.'));
  return text.trim() && Number.isFinite(n) && n > 0 ? Math.min(max, n) : null;
};
const whole = (max: number) => (text: string) => {
  const n = number(text, max);
  return n && Math.max(1, Math.round(n));
};
/** The same list with the entry at `at` one place up (-1) or down (1). */
export const moved = <T,>(all: T[], at: number, by: -1 | 1): T[] => (all[at] === undefined || all[at + by] === undefined ? all : all.with(at + by, all[at]).with(at, all[at + by]!));

export type Change = (change: (old: PartDraft) => PartDraft) => void;
type SectionProps = {
  letter: string;
  value: PartDraft;
  /** Just added, so the coach can type at once. */
  fresh: boolean;
  onChange: Change;
  onMore: () => void;
};

/** One section of a day: a card for each exercise, and a way to add the next one. */
export function Section({ letter, value, fresh, onChange, onMore }: SectionProps) {
  const me = useMember();
  const phone = usePhone();
  const toast = useToast();
  const { data: library = [] } = useLibrary(me.workspaceId);
  const byId = new Map(library.map((e) => [e.id, e]));
  const [noting, setNoting] = useState(false);
  const [finding, setFinding] = useState(false);
  /** The exercise added last, to bring its card into view. */
  const [added, setAdded] = useState<string | null>(null);
  const title = titleOf(value);
  const format = formatOf(value);
  const way: Way = format?.type ?? 'sets';
  /** What the exercises had before another way to run it was picked. */
  const kept = useRef<Kept>(new Map());
  function run(next: Way) {
    if (next === way) return;
    keep(value, kept.current);
    setAdded(null);
    onChange((old) => runAs(old, next, kept.current));
  }
  const items = (change: (all: Item[]) => Item[]) => onChange((old) => ({ ...old, items: change(old.items) }));
  function remove(item: Item, at: number) {
    items((all) => all.filter((x) => x.id !== item.id));
    toast({ text: `${item.name} deleted`, undo: () => items((all) => all.toSpliced(at, 0, item)) });
  }
  const search = (
    <ExerciseSearch compact autoFocus={fresh || phone} browse={phone} unit={me.settings.unit} library={library} label="Add an exercise" create={{ ws: me.workspaceId, kind: value.kind }}
      onPick={(e, line) => {
        const item = itemFrom(e, line);
        // Rounds take the place of sets, unless the coach typed them.
        if (format && !line.sets) item.sets = null;
        if (way === 'tabata') item.reps = '';
        items((all) => [...all, item]);
        setAdded(item.id);
        setFinding(false);
      }} />
  );
  return (
    <>
      <div className="section-top">
        <h2><Mark>{letter}</Mark>{title}</h2>
        {value.minutes && <span className="muted detail">{value.minutes} min</span>}
        <button type="button" className="ic" aria-label={`More for ${title}`} aria-haspopup="dialog" onClick={onMore}><Icon name="more" /></button>
      </div>
      <div className="run">
        <div className="way">
          <small aria-hidden="true">How it runs</small>
          <Pick label={`How ${title} runs`} value={way} options={['sets', ...FORMATS]} names={WAY_NAMES} hints={WAY_HINTS} shown={WAY_NAMES[way]} onPick={run} />
        </div>
        {format && <Numbers key={way} format={format} several={value.items.length > 1} onChange={(f) => onChange((old) => withFormat(old, f))} />}
      </div>
      {value.items.length > 0 && (
        <ul className="moves">
          {value.items.map((i, n) => (
            <ExerciseCard key={`${i.id} ${way}`} item={i} mark={markOf(letter, n, value.items.length)} way={way} exercise={byId.get(i.exercise_id)} section={value.kind} first={n === 0} added={phone && added === i.id} onChange={(p) => items((all) => all.map((x) => (x.id === i.id ? { ...x, ...p } : x)))}
              onUp={() => items((all) => moved(all, n, -1))} onDelete={() => remove(i, n)} />
          ))}
        </ul>
      )}
      {value.items.length < MOST_ITEMS && (phone ? <button type="button" className="btn quiet wide" onClick={() => setFinding(true)}><Icon name="plus" size={20} />Add an exercise</button> : search)}
      {finding && <Sheet label="Add an exercise" className="full" onClose={() => setFinding(false)}><SheetHead title={`Add to ${title}`} />{search}</Sheet>}
      {value.note || noting
        ? <textarea className="in" aria-label={`Note for ${title}`} value={value.note} autoFocus={noting} onChange={(e) => { setNoting(true); onChange((old) => ({ ...old, note: e.target.value })); }} maxLength={4000} placeholder="3 rounds, 1 min rest between them" />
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

type CardProps = { item: Item; mark: string; way: Way; exercise: Exercise | undefined; section: Kind; first: boolean; added: boolean; onChange: (p: Partial<Item>) => void; onUp: () => void; onDelete: () => void };
/** One exercise with everything a coach sets for it. */
function ExerciseCard({ item, mark, way, exercise, section, first, added, onChange, onUp, onDelete }: CardProps) {
  const ref = useRef<HTMLLIElement>(null);
  useEffect(() => { if (added) ref.current?.scrollIntoView({ block: 'center', behavior: calm() ? 'auto' : 'smooth' }); }, [added]);
  const loads = loadsOf(item, exercise);
  /** Outside sets only shown for what already has them, and kept while the box is empty. */
  const [had] = useState({ sets: way === 'sets' || item.sets !== null, rest: way === 'sets' || item.rest !== null });
  return (
    <li ref={ref}>
      <div className="move-top">
        <b><Mark>{mark}</Mark>{item.name}</b>
        {!first && <button type="button" className="ic" aria-label={`Move ${item.name} up`} onClick={onUp}><Icon name="up" size={20} /></button>}
        <button type="button" className="ic" aria-label={`Delete ${item.name}`} onClick={onDelete}><Icon name="trash" size={20} /></button>
      </div>
      {(way !== 'tabata' || loads.length > 0) && <div className="boxes" data-few={!had.sets && !had.rest}>
        {had.sets && <Box label="Sets" value={item.sets} read={whole(50)} onValue={(sets) => onChange({ sets })} />}
        {way !== 'tabata' && <Amount item={item} units={unitsOf(exercise)} usual={usualUnit(exercise, section)} onChange={onChange} />}
        {had.rest && <Box label="Rest, s" value={item.rest} read={whole(1800)} onValue={(rest) => onChange({ rest })} />}
        {loads.length > 0 && <Weight item={item} loads={loads} onChange={onChange} />}
      </div>}
    </li>
  );
}

type SettingsProps = {
  value: PartDraft;
  /** New sections take the usual minutes of their kind until those are changed. */
  fresh: boolean;
  /** The days it can go to. Empty when it has to stay. */
  days: string[];
  first: boolean;
  last: boolean;
  /** The day after, for a copy. */
  next: string;
  onChange: Change;
  onMove: (by: -1 | 1) => void;
  onCopy: () => void;
  onDelete: () => void;
  onClose: () => void;
};
/** Everything about a section that isn't an exercise. */
export function SectionSheet(props: SettingsProps) {
  return <Sheet label={`${titleOf(props.value)} settings`} onClose={props.onClose}><Settings {...props} /></Sheet>;
}

function Settings({ value, fresh, days, first, last, next, onChange, onMove, onCopy, onDelete }: SettingsProps) {
  const close = useClose();
  const set = (patch: Partial<PartDraft>) => onChange((old) => ({ ...old, ...patch }));
  const [name, setName] = useState(() => ownName(value));
  const then = (act: () => void) => () => { act(); close(); };
  return (
    <>
      <SheetHead title={titleOf(value)} />
      <div className="stack settings">
        <label className="field">Name<input className="in" value={name} onChange={(e) => { setName(e.target.value); set({ name: e.target.value }); }} placeholder={KINDS.find((k) => k.id === value.kind)!.name} maxLength={80} autoComplete="off" enterKeyHint="done" onKeyDown={(e) => { if (e.key === 'Enter') close(); }} /></label>
        <KindPicker start={value.kind} onChange={(kind) => onChange((old) => ({ ...old, kind, ...(fresh && old.minutes === MINUTES[old.kind] ? { minutes: MINUTES[kind] } : {}) }))} />
        <div className="between"><b>Minutes</b><Stepper label="minutes" value={value.minutes ?? 0} onChange={(v) => set({ minutes: Math.round(v) || null })} step={5} min={0} max={600} /></div>
        {days.length > 0 && (
          <fieldset className="pickday"><legend>Day</legend>
            {days.map((d) => <button key={d} type="button" aria-pressed={d === value.day} aria-label={weekday(d)} onClick={then(() => set({ day: d }))}><small>{shortWeekday(d)}</small><b>{dayNumber(d)}</b></button>)}
          </fieldset>
        )}
        <div className="acts">
          <button type="button" className="btn quiet" disabled={first} onClick={then(() => onMove(-1))}><Icon name="up" size={20} />Move up</button>
          <button type="button" className="btn quiet turn" disabled={last} onClick={then(() => onMove(1))}><Icon name="up" size={20} />Move down</button>
          <button type="button" className="btn quiet" disabled={isEmpty(value)} onClick={then(onCopy)}><Icon name="copy" size={20} />Copy to {weekday(next)}</button>
          <button type="button" className="btn quiet alert" onClick={onDelete}><Icon name="trash" size={20} />Delete section</button>
        </div>
      </div>
    </>
  );
}

type BoxProps<T> = { label: string; value: T; read: (text: string) => T; onValue: (value: T) => void; text?: boolean };
function Box<T extends string | number | null>({ label, value, read, onValue, text = false }: BoxProps<T>) {
  const [typed, setTyped] = useState('');
  // Keeps what is typed, such as "62," on the way to 62,5, until the value changes in another way.
  const shown = read(typed) === value ? typed : String(value ?? '');
  return (
    <label><small>{label}</small><input type="text" inputMode={text ? 'text' : 'decimal'} autoCapitalize="none" autoComplete="off" value={shown} onFocus={(e) => e.target.select()} onChange={(e) => { setTyped(e.target.value); onValue(read(e.target.value)); }} /></label>
  );
}

const UNIT_LABELS: Record<AmountUnit, string> = { reps: 'Reps', m: 'Meters', min: 'Minutes', s: 'Seconds', cal: 'Calories' };
/** How much of it: a number, and what it counts. */
function Amount({ item, units, usual, onChange }: { item: Item; units: AmountUnit[]; usual: AmountUnit; onChange: (p: Partial<Item>) => void }) {
  const { amount, unit } = amountOf(item.reps);
  /** Kept for an empty box, and for words such as "max". */
  const [last, setLast] = useState(usual);
  const by = unit ?? last;
  return (
    <div className="amount">
      <Box label={UNIT_LABELS[by]} text={by === 'reps'} value={amount} read={(t) => t.slice(0, 30)} onValue={(t) => { setLast(by); onChange({ reps: withUnit(t, by) }); }} />
      <Pick label={`Count ${item.name} in`} value={by} options={units.includes(by) ? units : [by, ...units]} names={UNIT_LABELS} onPick={(next) => { setLast(next); if (unit) onChange({ reps: withUnit(amount, next) }); }} />
    </div>
  );
}

/** A part of each person's best, the same weight for everyone, or only their body. */
function Weight({ item, loads, onChange }: { item: Item; loads: Load[]; onChange: (p: Partial<Item>) => void }) {
  const mine = useMember().settings.unit;
  /** Kept while the box is empty. What fits can still change when the library arrives. */
  const [picked, setPicked] = useState<Load | null>(null);
  const usual = loads.includes('body') && !loads.includes('pct') ? 'body' : loads[0]!;
  const by = item.kg !== null ? 'kg' : item.pct !== null ? 'pct' : picked && loads.includes(picked) ? picked : usual;
  const pick = (next: Load) => () => {
    if (next === by) return;
    onChange({ pct: null, kg: null });
    setPicked(next);
  };
  const names: Record<Load, [short: string, long: string]> = { pct: ['%', '% of best'], kg: [mine, UNIT_NAMES[mine]], body: ['Body weight', 'Body weight'] };
  return (
    <div className="weight" data-by={by}>
      {by === 'pct' && <Box key="pct" label="Weight" value={item.pct} read={(t) => number(t, 150)} onValue={(pct) => { setPicked('pct'); onChange({ pct, kg: null }); }} />}
      {by === 'kg' && <Box key="kg" label={loads.length > 1 ? 'Weight' : `Weight, ${mine}`} value={item.kg === null ? null : toUnit(item.kg, mine)} read={(t) => number(t, toUnit(1000, mine))} onValue={(v) => { setPicked('kg'); onChange({ pct: null, kg: v === null ? null : toKg(v, mine) }); }} />}
      {by === 'body' && <small>Weight</small>}
      {loads.length > 1 && (
        <div className="by" role="group" aria-label={`Weight of ${item.name} in`}>
          {loads.map((l) => <button key={l} type="button" aria-pressed={by === l} aria-label={names[l][1]} onClick={pick(l)}>{names[l][0]}</button>)}
        </div>
      )}
    </div>
  );
}
