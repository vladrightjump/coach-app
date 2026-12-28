import { useEffect, useRef, useState } from 'react';
import { useLibrary } from '../lib/data.ts';
import { dayNumber, shortWeekday, weekday } from '../lib/days.ts';
import { calm, usePhone } from '../lib/device.ts';
import { KINDS, type Exercise, type Kind } from '../lib/types.ts';
import { toKg, toUnit, UNIT_NAMES } from '../lib/units.ts';
import { isEmpty, itemFrom, ownName, titleOf, type Item, type PartDraft } from '../lib/workout.ts';
import { ExerciseSearch } from '../ui/ExerciseSearch.tsx';
import { Icon } from '../ui/Icon.tsx';
import { KindPicker } from '../ui/KindPicker.tsx';
import { Stepper } from '../ui/Roll.tsx';
import { Toggle } from '../ui/Segment.tsx';
import { Sheet, SheetHead, useClose } from '../ui/Sheet.tsx';
import { useToast } from '../ui/Toast.tsx';
import { useMember } from './Shell.tsx';

export const MINUTES: Record<Kind, number> = { warm_up: 10, strength: 20, engine: 20, easy: 30 };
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
  value: PartDraft;
  /** Just added, so the coach can type at once. */
  fresh: boolean;
  onChange: Change;
  onMore: () => void;
};

/** One section of a day: a card for each exercise, and a way to add the next one. */
export function Section({ value, fresh, onChange, onMore }: SectionProps) {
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
  const items = (change: (all: Item[]) => Item[]) => onChange((old) => ({ ...old, items: change(old.items) }));
  function remove(item: Item, at: number) {
    items((all) => all.filter((x) => x.id !== item.id));
    toast({ text: `${item.name} deleted`, undo: () => items((all) => all.toSpliced(at, 0, item)) });
  }
  const search = (
    <ExerciseSearch compact autoFocus={fresh || phone} browse={phone} unit={me.settings.unit} library={library} label="Add an exercise" create={{ ws: me.workspaceId, kind: value.kind }}
      onPick={(e, line) => {
        const item = itemFrom(e, line);
        items((all) => [...all, item]);
        setAdded(item.id);
        setFinding(false);
      }} />
  );
  return (
    <>
      <div className="section-top">
        <h2>{title}</h2>
        {value.minutes && <span className="muted detail">{value.minutes} min</span>}
        <button type="button" className="ic" aria-label={`More for ${title}`} aria-haspopup="dialog" onClick={onMore}><Icon name="more" /></button>
      </div>
      {value.items.length > 0 && (
        <ul className="moves">
          {value.items.map((i, n) => (
            <ExerciseCard key={i.id} item={i} exercise={byId.get(i.exercise_id)} first={n === 0} added={phone && added === i.id} onChange={(p) => items((all) => all.map((x) => (x.id === i.id ? { ...x, ...p } : x)))}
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

type CardProps = { item: Item; exercise: Exercise | undefined; first: boolean; added: boolean; onChange: (p: Partial<Item>) => void; onUp: () => void; onDelete: () => void };
/** One exercise with everything a coach sets for it. */
function ExerciseCard({ item, exercise, first, added, onChange, onUp, onDelete }: CardProps) {
  const ref = useRef<HTMLLIElement>(null);
  useEffect(() => { if (added) ref.current?.scrollIntoView({ block: 'center', behavior: calm() ? 'auto' : 'smooth' }); }, [added]);
  // Every exercise can carry weight: a vest on pull-ups, a sled, a wall ball. A part of a best only fits a lift, so the rest start in kg.
  const lift = item.pct !== null || (exercise?.measure ?? 'weight_reps') === 'weight_reps';
  return (
    <li ref={ref}>
      <div className="move-top">
        <b>{item.name}</b>
        {!first && <button type="button" className="ic" aria-label={`Move ${item.name} up`} onClick={onUp}><Icon name="up" size={20} /></button>}
        <button type="button" className="ic" aria-label={`Delete ${item.name}`} onClick={onDelete}><Icon name="trash" size={20} /></button>
      </div>
      <div className="boxes">
        <Box label="Sets" value={item.sets} read={whole(50)} onValue={(sets) => onChange({ sets })} />
        <Box label="Reps" text value={item.reps} read={(t) => t.slice(0, 40)} onValue={(reps) => onChange({ reps })} />
        <Box label="Rest, s" value={item.rest} read={whole(1800)} onValue={(rest) => onChange({ rest })} />
        <Weight item={item} lift={lift} onChange={onChange} />
      </div>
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
        <Toggle label="They log their time" checked={value.score === 'time'} onChange={(on) => set({ score: on ? 'time' : 'done' })} />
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

/** Either a part of each person's best, or the same weight for everyone. */
function Weight({ item, lift, onChange }: { item: Item; lift: boolean; onChange: (p: Partial<Item>) => void }) {
  const mine = useMember().settings.unit;
  const [by, setBy] = useState<'pct' | 'kg'>(item.kg !== null || !lift ? 'kg' : 'pct');
  const pick = (next: 'pct' | 'kg') => () => {
    if (next === by) return;
    onChange({ pct: null, kg: null });
    setBy(next);
  };
  return (
    <div className="weight">
      {by === 'pct'
        ? <Box key="pct" label="Weight" value={item.pct} read={(t) => number(t, 150)} onValue={(pct) => onChange({ pct, kg: null })} />
        : <Box key="kg" label="Weight" value={item.kg === null ? null : toUnit(item.kg, mine)} read={(t) => number(t, toUnit(1000, mine))} onValue={(v) => onChange({ pct: null, kg: v === null ? null : toKg(v, mine) })} />}
      <div className="by" role="group" aria-label={`Weight of ${item.name} in`}>
        <button type="button" aria-pressed={by === 'pct'} onClick={pick('pct')}>% of best</button>
        <button type="button" aria-pressed={by === 'kg'} aria-label={UNIT_NAMES[mine]} onClick={pick('kg')}>{mine}</button>
      </div>
    </div>
  );
}
