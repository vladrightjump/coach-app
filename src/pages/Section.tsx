import { useState } from 'react';
import { useLibrary } from '../lib/data.ts';
import { dayNumber, shortWeekday, weekday } from '../lib/days.ts';
import { KINDS, type Exercise, type Kind } from '../lib/types.ts';
import { toKg, toUnit, UNIT_NAMES } from '../lib/units.ts';
import { isEmpty, itemFrom, ownName, prescription, titleOf, type Item, type PartDraft } from '../lib/workout.ts';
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
  /** The id of the one exercise that is open on the page. */
  open: string | null;
  onOpen: (id: string | null) => void;
  onChange: Change;
  onMore: () => void;
};

/** One section of a day: a line for each exercise, and a field that adds the next one. */
export function Section({ value, fresh, open, onOpen, onChange, onMore }: SectionProps) {
  const me = useMember();
  const { unit } = me.settings;
  const toast = useToast();
  const { data: library = [] } = useLibrary(me.workspaceId);
  const byId = new Map(library.map((e) => [e.id, e]));
  const [noting, setNoting] = useState(false);
  const title = titleOf(value);
  const items = (change: (all: Item[]) => Item[]) => onChange((old) => ({ ...old, items: change(old.items) }));
  function remove(item: Item, at: number) {
    items((all) => all.filter((x) => x.id !== item.id));
    toast({ text: `${item.name} deleted`, undo: () => items((all) => all.toSpliced(at, 0, item)) });
  }
  return (
    <>
      <div className="section-top">
        <h2>{title}</h2>
        {value.minutes && <span className="muted detail">{value.minutes} min</span>}
        <button type="button" className="ic" aria-label={`More for ${title}`} aria-haspopup="dialog" onClick={onMore}><Icon name="more" /></button>
      </div>
      {value.items.length > 0 && (
        <ul className="lines">
          {value.items.map((i, n) => (
            <Row key={i.id} item={i} exercise={byId.get(i.exercise_id)} open={open === i.id} first={n === 0} last={n === value.items.length - 1} summary={prescription(i, undefined, unit)}
              onToggle={() => onOpen(open === i.id ? null : i.id)} onChange={(p) => items((all) => all.map((x) => (x.id === i.id ? { ...x, ...p } : x)))}
              onMove={(by) => items((all) => moved(all, n, by))} onDelete={() => remove(i, n)} />
          ))}
        </ul>
      )}
      {value.items.length < MOST_ITEMS && (
        <ExerciseSearch compact autoFocus={fresh} unit={unit} library={library} label="Add an exercise" create={{ ws: me.workspaceId, kind: value.kind }}
          onPick={(e, line) => { onOpen(null); items((all) => [...all, itemFrom(e, line)]); }} />
      )}
      {value.note || noting
        ? <textarea className="in" aria-label={`Note for ${title}`} value={value.note} autoFocus={noting} onChange={(e) => { setNoting(true); onChange((old) => ({ ...old, note: e.target.value })); }} maxLength={4000} placeholder="3 rounds, 1 min rest between them" />
        : <button type="button" className="see small" onClick={() => setNoting(true)}>Add a note</button>}
    </>
  );
}

type RowProps = { item: Item; exercise: Exercise | undefined; summary: string; open: boolean; first: boolean; last: boolean; onToggle: () => void; onChange: (p: Partial<Item>) => void; onMove: (by: -1 | 1) => void; onDelete: () => void };
function Row({ item, exercise, summary, open, first, last, onToggle, onChange, onMove, onDelete }: RowProps) {
  const weighted = item.kg !== null || item.pct !== null || (exercise?.measure ?? 'weight_reps') === 'weight_reps';
  return (
    <li data-open={open}>
      <button type="button" className="row-top" aria-expanded={open} onClick={onToggle}><b>{item.name}</b><span className="muted">{summary}</span></button>
      {open && (
        <div className="row-body">
          <div className="boxes">
            <Box label="Sets" value={item.sets} read={whole(50)} onValue={(sets) => onChange({ sets })} />
            <Box label="Reps" text value={item.reps} read={(t) => t.slice(0, 40)} onValue={(reps) => onChange({ reps })} />
            {weighted && <Load item={item} onChange={onChange} />}
            {item.sets !== null && item.sets > 1 && <Box label="Rest, s" value={item.rest} read={whole(1800)} onValue={(rest) => onChange({ rest })} />}
          </div>
          <div className="row-tools">
            <button type="button" className="ic" aria-label={`Move ${item.name} up`} disabled={first} onClick={() => onMove(-1)}><Icon name="up" size={20} /></button>
            <button type="button" className="ic turn" aria-label={`Move ${item.name} down`} disabled={last} onClick={() => onMove(1)}><Icon name="up" size={20} /></button>
            <button type="button" className="btn quiet" onClick={onDelete}><Icon name="trash" size={20} />Delete</button>
          </div>
        </div>
      )}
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

function Load({ item, onChange }: { item: Item; onChange: (p: Partial<Item>) => void }) {
  const mine = useMember().settings.unit;
  const [by, setBy] = useState<'pct' | 'kg'>(item.kg !== null ? 'kg' : 'pct');
  return (
    <div className="load">
      {by === 'pct'
        ? <Box key="pct" label="Load" value={item.pct} read={(t) => number(t, 150)} onValue={(pct) => onChange({ pct, kg: null })} />
        : <Box key="kg" label="Load" value={item.kg === null ? null : toUnit(item.kg, mine)} read={(t) => number(t, toUnit(1000, mine))} onValue={(v) => onChange({ pct: null, kg: v === null ? null : toKg(v, mine) })} />}
      <button type="button" aria-label={by === 'pct' ? `Percent of their best. Change to ${UNIT_NAMES[mine]}` : `${UNIT_NAMES[mine].replace(/^./, (c) => c.toUpperCase())}. Change to percent of their best`}
        onClick={() => { onChange({ pct: null, kg: null }); setBy(by === 'pct' ? 'kg' : 'pct'); }}>
        {by === 'pct' ? '%' : mine}
      </button>
    </div>
  );
}
