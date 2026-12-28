import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLibrary } from '../lib/data.ts';
import { dayNumber, shortWeekday, weekday } from '../lib/days.ts';
import { calm, usePhone } from '../lib/device.ts';
import { FIELDS, formatOf, FORMATS, keep, markOf, oneAmount, runAs, WAY_HINTS, WAY_NAMES, withFormat, type Format, type Kept, type Way } from '../lib/format.ts';
import { GOAL_HINTS, GOAL_NAMES, goalsOf, hasLoad, testFrom, withGoal, type Goal } from '../lib/test.ts';
import { SECTIONS, type Exercise, type SectionKind } from '../lib/types.ts';
import { toKg, toUnit, UNIT_NAMES } from '../lib/units.ts';
import { allSame, amountOf, isEmpty, itemFrom, loadsOf, MOST_LOAD, MOST_SETS, ownName, setsOf, timeAndEffort, titleOf, unitsOf, usualUnit, withPlan, withUnit, type AmountUnit, type Item, type Line, type Load, type PartDraft, type PlanSet, type SetBy } from '../lib/workout.ts';
import { ExerciseSearch } from '../ui/ExerciseSearch.tsx';
import { Icon } from '../ui/Icon.tsx';
import { KindPicker } from '../ui/KindPicker.tsx';
import { Mark } from '../ui/Mark.tsx';
import { Pick } from '../ui/Pick.tsx';
import { Stepper } from '../ui/Roll.tsx';
import { Sheet, SheetHead, useClose } from '../ui/Sheet.tsx';
import { useToast } from '../ui/Toast.tsx';
import { useMember } from './Shell.tsx';

export const MINUTES: Record<SectionKind, number> = { warm_up: 10, strength: 20, engine: 20, easy: 10, cooldown: 10, test: 20 };
/** The most exercises the database keeps in one section. */
export const MOST_ITEMS = 30;
const number = (text: string, max: number): number | null => {
  const n = Number(text.replace(',', '.'));
  return text.trim() && Number.isFinite(n) && n > 0 ? Math.min(max, n) : null;
};
const whole = (max: number) => (text: string) => {
  const n = number(text, max);
  return n && Math.max(1, Math.round(n));
};
/** The same list with the entry at `at` one place up (-1) or down (1). */
const moved = <T,>(all: T[], at: number, by: -1 | 1): T[] => (all[at] === undefined || all[at + by] === undefined ? all : all.with(at + by, all[at]).with(at, all[at + by]!));

export type Change = (change: (old: PartDraft) => PartDraft) => void;
type SectionProps = {
  letter: string;
  value: PartDraft;
  /** Just added, so the coach can type at once. */
  fresh: boolean;
  onChange: Change;
  onMore: () => void;
  /** Opens the ready-made fitness tests. */
  onReady: () => void;
  /** What it is dragged by. */
  handle: ReactNode;
};
/** A test has one result for each exercise, or one for all of it. */
const TEST_WAYS: Way[] = ['sets', 'for_time', 'amrap'];
const TEST_NAMES = { ...WAY_NAMES, sets: 'One by one' };
const TEST_HINTS = { ...WAY_HINTS, sets: 'A result for each exercise', for_time: 'One time for all of it', amrap: 'Rounds in a set time' };
/** What each effort feels like, by its number. */
const EFFORTS = ['Not set', 'Very easy', 'Easy', 'Easy', 'Steady', 'Steady', 'Hard', 'Hard', 'Very hard', 'Nearly all out', 'All out'];
const NO_LINE: Line = { query: '', sets: null, reps: null, pct: null, kg: null };

/** One section of a day: a card for each exercise, and a way to add the next one. */
export function Section({ letter, value, fresh, onChange, onMore, onReady, handle }: SectionProps) {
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
  const test = value.kind === 'test';
  /** Each exercise is a test of its own. */
  const single = test && way === 'sets';
  /** What the exercises had before another way to run it was picked. */
  const kept = useRef<Kept>(new Map());
  function run(next: Way) {
    if (next === way) return;
    keep(value, kept.current);
    setAdded(null);
    onChange((old) => {
      const ran = runAs(old, next, kept.current);
      if (!test || next !== 'sets') return ran;
      return { ...ran, items: ran.items.map((i) => (i.test ? i : { ...testFrom(byId.get(i.exercise_id) ?? { id: i.exercise_id, name: i.name, measure: 'weight_reps' }, { ...NO_LINE, reps: i.reps || null }), id: i.id })) };
    });
  }
  const items = (change: (all: Item[]) => Item[]) => onChange((old) => ({ ...old, items: change(old.items) }));
  function remove(item: Item, at: number) {
    items((all) => all.filter((x) => x.id !== item.id));
    toast({ text: `${item.name} deleted`, undo: () => items((all) => all.toSpliced(at, 0, item)) });
  }
  const search = (
    <ExerciseSearch compact autoFocus={fresh || phone} browse={phone} unit={me.settings.unit} library={library} label="Add an exercise" make={single ? testFrom : undefined} create={{ ws: me.workspaceId, kind: value.kind === 'test' ? 'strength' : value.kind }}
      onPick={(e, line) => {
        let item = single ? testFrom(e, line) : itemFrom(e, line);
        // Rounds take the place of sets, unless the coach typed them.
        if (format && line.plan) item = { ...oneAmount(item), sets: null };
        else if (format && !line.sets) item.sets = null;
        if (way === 'tabata') item.reps = '';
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
        {timeAndEffort(value) && <span className="muted detail">{timeAndEffort(value)}</span>}
        <button type="button" className="ic" aria-label={`More for ${title}`} aria-haspopup="dialog" onClick={onMore}><Icon name="more" /></button>
      </div>
      <div className="run">
        <div className="way">
          <small aria-hidden="true">How it runs</small>
          <Pick label={`How ${title} runs`} value={way} options={test ? TEST_WAYS : ['sets', ...FORMATS]} names={test ? TEST_NAMES : WAY_NAMES} hints={test ? TEST_HINTS : WAY_HINTS} shown={(test ? TEST_NAMES : WAY_NAMES)[way]} onPick={run} />
        </div>
        {format && <Numbers key={way} format={format} several={value.items.length > 1} onChange={(f) => onChange((old) => withFormat(old, f))} />}
      </div>
      {value.items.length > 0 && (
        <ul className="moves">
          {value.items.map((i, n) => (
            <ExerciseCard key={`${i.id} ${way}`} item={i} mark={markOf(value, letter, n)} way={way} exercise={byId.get(i.exercise_id)} section={value.kind} first={n === 0} added={phone && added === i.id} onChange={(p) => items((all) => all.map((x) => (x.id === i.id ? { ...x, ...p } : x)))}
              onUp={() => items((all) => moved(all, n, -1))} onDelete={() => remove(i, n)} />
          ))}
        </ul>
      )}
      {value.items.length < MOST_ITEMS && (phone ? <button type="button" className="btn quiet wide" onClick={() => setFinding(true)}><Icon name="plus" size={20} />Add an exercise</button> : search)}
      {test && (single || !value.items.length) && value.items.length < MOST_ITEMS && <button type="button" className="btn quiet wide" disabled={!library.length} onClick={onReady}>Pick a fitness test</button>}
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

type CardProps = { item: Item; mark: string; way: Way; exercise: Exercise | undefined; section: SectionKind; first: boolean; added: boolean; onChange: (p: Partial<Item>) => void; onUp: () => void; onDelete: () => void };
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
      {item.plan ? <EachSet item={item} loads={loads} onChange={onChange} /> : item.test ? <Trial item={item} test={item.test} exercise={exercise} loads={loads} onChange={onChange} /> : (way !== 'tabata' || loads.length > 0) && <div className="boxes" data-few={!had.sets && !had.rest}>
        {had.sets && <Box label="Sets" value={item.sets} read={whole(50)} onValue={(sets) => onChange({ sets })} />}
        {way !== 'tabata' && <Amount item={item} units={unitsOf(exercise)} usual={usualUnit(exercise, section)} onChange={onChange} />}
        {had.rest && <Box label="Rest, s" value={item.rest} read={whole(1800)} onValue={(rest) => onChange({ rest })} />}
        {loads.length > 0 && <Weight item={item} loads={loads} onChange={onChange} />}
      </div>}
      {way === 'sets' && !item.test && !item.plan && <button type="button" className="see small each" onClick={() => onChange(withPlan(item, setsOf(item).slice(0, MOST_SETS)))}>Set each one</button>}
    </li>
  );
}

type By = SetBy | 'none';
const BY_NAMES: Record<By, string> = { pct: '% of best', kg: 'Kilograms', rpe: 'RPE', rir: 'RIR', body: '% of body weight', none: 'No weight' };
const BY_HINTS: Record<By, string> = { pct: 'Each person gets their own weight', kg: 'The same for everyone', rpe: 'How hard it feels, 10 is the most', rir: 'Reps left at the end of the set', body: 'Each person gets their own weight', none: 'Only the reps count' };
/** A row for each set, when they aren't all the same. */
function EachSet({ item, loads, onChange }: { item: Item; loads: Load[]; onChange: (p: Partial<Item>) => void }) {
  const mine = useMember().settings.unit;
  const plan = item.plan!;
  const save = (next: PlanSet[]) => onChange(withPlan(item, next));
  const set = (n: number, patch: Partial<PlanSet>) => save(plan.map((s, i) => (i === n ? { ...s, ...patch } : s)));
  const ways: By[] = [...(loads.includes('pct') ? (['pct'] as const) : []), 'kg', 'rpe', 'rir', 'body', 'none'];
  const shown: Record<By, string> = { pct: '%', kg: mine, rpe: 'RPE', rir: 'RIR', body: '% body', none: 'None' };
  return (
    <div className="each-set">
      <ol aria-label={`Sets of ${item.name}`}>
        {plan.map((s, n) => {
          const by = s.by ?? 'none';
          return (
            // Sets have no name of their own, only a place.
            // oxlint-disable-next-line react/no-array-index-key
            <li key={n} data-warm={Boolean(s.warm)}>
              <button type="button" className="nth" aria-pressed={Boolean(s.warm)} aria-label={`Set ${n + 1} is a warm-up`} onClick={() => set(n, { warm: s.warm ? undefined : true })}>{s.warm ? 'W' : n + 1}</button>
              <Box label={n ? '' : 'Reps'} name={`Reps of set ${n + 1}`} text value={s.reps} read={(t) => t.slice(0, 30)} onValue={(reps) => set(n, { reps })} />
              <div className="amount">
                {by === 'none' ? <small aria-hidden="true">{n ? '' : 'Weight'}</small> : <Box key={by} label={n ? '' : 'Weight'} name={`Weight of set ${n + 1}`} value={by === 'kg' && s.load !== null ? toUnit(s.load, mine) : s.load}
                  read={(t) => (by === 'rir' && t.trim() === '0' ? 0 : number(t, by === 'kg' ? toUnit(MOST_LOAD.kg, mine) : MOST_LOAD[by]))} onValue={(v) => set(n, { load: v !== null && by === 'kg' ? toKg(v, mine) : v })} />}
                <Pick label={`Weight of set ${n + 1} in`} value={by} options={ways.includes(by) ? ways : [by, ...ways]} names={{ ...BY_NAMES, kg: UNIT_NAMES[mine].replace(/^./, (c) => c.toUpperCase()) }} hints={BY_HINTS} shown={shown[by]} onPick={(next) => { if (next !== by) set(n, { by: next === 'none' ? null : next, load: null }); }} />
              </div>
              <button type="button" className="ic" aria-label={`Delete set ${n + 1}`} disabled={plan.length === 1} onClick={() => save(plan.toSpliced(n, 1))}><Icon name="x" size={18} /></button>
            </li>
          );
        })}
      </ol>
      <div className="each-foot">
        <button type="button" className="btn quiet" disabled={plan.length >= MOST_SETS} onClick={() => save([...plan, { ...plan.at(-1)! }])}><Icon name="plus" size={18} />Add a set</button>
        <Box label="Rest, s" value={item.rest} read={whole(1800)} onValue={(rest) => onChange({ rest })} />
        <button type="button" className="see small" onClick={() => onChange({ plan: undefined, ...allSame(item) })}>All the same</button>
      </div>
      <p className="muted detail">Tap a number to make that set a warm-up.</p>
    </div>
  );
}

/** What a test finds out, and how much is asked for. */
function Trial({ item, test, exercise, loads, onChange }: { item: Item; test: Goal; exercise: Exercise | undefined; loads: Load[]; onChange: (p: Partial<Item>) => void }) {
  const goals = goalsOf(exercise);
  const minutes = (label: string) => <Box label={label} value={Number(amountOf(item.reps).amount) || null} read={whole(600)} onValue={(n) => onChange({ reps: n ? `${n} min` : '' })} />;
  return (
    <div className="boxes" data-test={test}>
      <div className="goal">
        <small aria-hidden="true">What counts</small>
        <Pick label={`What counts in ${item.name}`} value={test} options={goals.includes(test) ? goals : [test, ...goals]} names={GOAL_NAMES} hints={GOAL_HINTS} shown={GOAL_NAMES[test]} onPick={(next) => { if (next !== test) onChange(withGoal(next, exercise?.measure === 'distance_time')); }} />
      </div>
      {test === 'weight' && <Box label="Reps" value={Number(item.reps) || null} read={whole(50)} onValue={(n) => onChange({ reps: n ? String(n) : '' })} />}
      {test === 'reps' && minutes('Limit, min')}
      {(test === 'distance' || test === 'calories') && minutes('Minutes')}
      {test === 'time' && <Amount item={item} units={unitsOf(exercise).filter((u) => u !== 'min' && u !== 's')} usual={exercise?.measure === 'distance_time' ? 'm' : 'reps'} onChange={onChange} />}
      {hasLoad(test) && loads.length > 0 && <Weight item={item} loads={loads} onChange={onChange} />}
    </div>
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
  /** Saves it as a template. */
  onKeep: () => void;
  onDelete: () => void;
  onClose: () => void;
};
/** Everything about a section that isn't an exercise. */
export function SectionSheet(props: SettingsProps) {
  return <Sheet label={`${titleOf(props.value)} settings`} onClose={props.onClose}><Settings {...props} /></Sheet>;
}

function Settings({ value, fresh, days, first, last, next, onChange, onMove, onCopy, onKeep, onDelete }: SettingsProps) {
  const close = useClose();
  const set = (patch: Partial<PartDraft>) => onChange((old) => ({ ...old, ...patch }));
  const [name, setName] = useState(() => ownName(value));
  const then = (act: () => void) => () => { act(); close(); };
  return (
    <>
      <SheetHead title={titleOf(value)} />
      <div className="stack settings">
        <label className="field">Name<input className="in" value={name} onChange={(e) => { setName(e.target.value); set({ name: e.target.value }); }} placeholder={SECTIONS.find((k) => k.id === value.kind)!.name} maxLength={80} autoComplete="off" enterKeyHint="done" onKeyDown={(e) => { if (e.key === 'Enter') close(); }} /></label>
        {/* What a test asks for doesn't fit another kind. */}
        {value.kind !== 'test' && <KindPicker start={value.kind} onChange={(kind) => onChange((old) => ({ ...old, kind, ...(fresh && old.minutes === MINUTES[old.kind] ? { minutes: MINUTES[kind] } : {}) }))} />}
        <div className="between"><b>Minutes</b><Stepper label="minutes" value={value.minutes ?? 0} onChange={(v) => set({ minutes: Math.round(v) || null })} step={5} min={0} max={600} /></div>
        <div className="between"><span><b>Effort</b><small className="muted detail effort">{EFFORTS[value.effort ?? 0]}</small></span><Stepper label="effort" value={value.effort ?? 0} onChange={(v) => set({ effort: Math.round(v) || null })} step={1} min={0} max={10} /></div>
        {days.length > 0 && (
          <fieldset className="pickday"><legend>Day</legend>
            {days.map((d) => <button key={d} type="button" aria-pressed={d === value.day} aria-label={weekday(d)} onClick={then(() => set({ day: d }))}><small>{shortWeekday(d)}</small><b>{dayNumber(d)}</b></button>)}
          </fieldset>
        )}
        <div className="acts">
          <button type="button" className="btn quiet" disabled={first} onClick={then(() => onMove(-1))}><Icon name="up" size={20} />Move up</button>
          <button type="button" className="btn quiet turn" disabled={last} onClick={then(() => onMove(1))}><Icon name="up" size={20} />Move down</button>
          <button type="button" className="btn quiet" disabled={isEmpty(value)} onClick={then(onCopy)}><Icon name="copy" size={20} />Copy to {weekday(next)}</button>
          <button type="button" className="btn quiet" disabled={isEmpty(value)} onClick={onKeep}><Icon name="plus" size={20} />Save as template</button>
          <button type="button" className="btn quiet alert" onClick={onDelete}><Icon name="trash" size={20} />Delete section</button>
        </div>
      </div>
    </>
  );
}

type BoxProps<T> = { label: string; /** Said instead of the label, when the label alone isn't clear. */ name?: string; value: T; read: (text: string) => T; onValue: (value: T) => void; text?: boolean };
function Box<T extends string | number | null>({ label, name, value, read, onValue, text = false }: BoxProps<T>) {
  const [typed, setTyped] = useState('');
  // Keeps what is typed, such as "62," on the way to 62,5, until the value changes in another way.
  const shown = read(typed) === value ? typed : String(value ?? '');
  return (
    <label><small>{label}</small><input type="text" aria-label={name} inputMode={text ? 'text' : 'decimal'} autoCapitalize="none" autoComplete="off" value={shown} onFocus={(e) => e.target.select()} onChange={(e) => { setTyped(e.target.value); onValue(read(e.target.value)); }} /></label>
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
