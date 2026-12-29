import { useEffect, useRef, useState } from 'react';
import { isDay, today } from '../lib/days.ts';
import type { useRecords } from '../lib/history.ts';
import { BARS, dayText, paceOver, percentTable, platesFor, recordKey, recordText, sinceLast, type Rec, type RecordLine } from '../lib/records.ts';
import { goalOf, testFrom } from '../lib/test.ts';
import type { Exercise } from '../lib/types.ts';
import { toKg, toPlates, toUnit, weight, type Unit } from '../lib/units.ts';
import { amountOf, clock, type Item } from '../lib/workout.ts';
import { Bars } from '../ui/Bars.tsx';
import { ExerciseSearch } from '../ui/ExerciseSearch.tsx';
import { Icon } from '../ui/Icon.tsx';
import { PagedSheet, usePages } from '../ui/PagedSheet.tsx';
import { Segment } from '../ui/Segment.tsx';
import { Sheet, SheetHead, useClose } from '../ui/Sheet.tsx';
import { useToast } from '../ui/Toast.tsx';
import { Trial } from './section/Trial.tsx';
import { useMember } from './Shell.tsx';
import { ValueForm } from './ValueForm.tsx';

const LATEST = 8;
type Saves = Pick<ReturnType<typeof useRecords>, 'add' | 'remove'> & { userId: string; library: Exercise[]; onClose: () => void };
type Props = Saves & { line: RecordLine; exercise: Exercise; title: string };

/** One record: how it went over time, parts of it, and every result. */
export function RecordSheet(props: Props) {
  const { line, title, onClose, exercise } = props;
  return (
    <PagedSheet title={title} className={`card record ${exercise.kind}`} pages={{ add: { title: `${title}, new result`, content: <AddResult {...props} /> } }} onClose={onClose}>
      <Content key={line.now.id} {...props} />
    </PagedSheet>
  );
}

function Content({ line, exercise, remove }: Props) {
  const { unit } = useMember().settings;
  const { open } = usePages();
  const { key, now, before, best } = line;
  const shown = line.all.slice(-LATEST);
  const [picked, setPicked] = useState(shown.length - 1);
  const one = shown[picked] ?? now;
  const [number, counted] = recordText(key, one.value, unit).split(' ');
  const change = sinceLast(line, unit);
  const said = one !== now ? dayText(one.day) : !before ? `One result so far, ${dayText(now.day)}` : change.startsWith('Same') ? `Same as on ${dayText(before.day)}` : `${change} since ${dayText(before.day)}`;
  return (
    <>
      <div className="record-body">
        <div>
          <p className="kg huge">{number}{counted && <small>{counted}</small>}</p>
          <p className="muted detail" aria-live="polite">{said}</p>
        </div>
        {shown.length > 1 && <Bars at={picked} onPick={setPicked} bars={shown.map((r) => ({ id: r.id, value: r.value, text: recordText(key, r.value, unit).split(' ')[0]!, label: `${dayText(r.day)}, ${recordText(key, r.value, unit)}` }))} />}
        {shown.length > 1 && goalOf(key) === 'time' && <p className="muted detail">A shorter bar is a faster time.</p>}
        <section>
          <h3>Percent of the best, {recordText(key, best, unit)}</h3>
          {goalOf(key) === 'weight' && ['', 'barbell'].includes(exercise.equipment) ? <Loads recordKey={key} best={best} unit={unit} /> : <Parts recordKey={key} best={best} unit={unit} over={paceOver(exercise.name)} />}
        </section>
        <Every line={line} unit={unit} remove={remove} />
      </div>
      <div className="record-foot"><button type="button" className="btn wide tall" data-page="add" onClick={() => open('add')}>Add a result</button></div>
    </>
  );
}

type PartProps = { recordKey: string; best: number; unit: Unit };
/** Parts of a time, a distance or an amount. */
function Parts({ recordKey: key, best, unit, over }: PartProps & { over: number }) {
  const rows = percentTable(key, best, unit, over);
  const asked = key.split('|')[1]!;
  // Over that same distance the time says it already.
  const paced = rows[0]!.pace !== null && rows[0]!.pace !== best;
  return (
    <table className="parts">
      {paced && <thead><tr><th scope="col">Percent</th><th scope="col">{over === 1000 ? '1 km' : `${over} m`}</th><th scope="col">{asked}</th></tr></thead>}
      <tbody>{rows.map((r) => <tr key={r.pct}><th scope="row">{r.pct}%</th>{paced && <td>{clock(Math.round(r.pace!))}</td>}<td><b>{recordText(key, r.value, unit)}</b></td></tr>)}</tbody>
    </table>
  );
}

/** Parts of a lift, and the plates for the picked one. */
function Loads({ recordKey: key, best, unit }: PartProps) {
  const [pct, setPct] = useState(85);
  const [bar, setBar] = useState(BARS[unit][0]!);
  const rows = percentTable(key, best, unit);
  const kg = rows.find((r) => r.pct === pct)!.value;
  const plates = platesFor(kg, unit, bar);
  return (
    <>
      <div className="parts" role="radiogroup" aria-label="Percent">
        {rows.map((r) => (
          <label key={r.pct}>
            <input type="radio" name="percent" checked={r.pct === pct} onChange={() => setPct(r.pct)} />
            <span>{r.pct}%</span> <b>{weight(r.value, unit)}</b>
          </label>
        ))}
      </div>
      <div className="between bar-pick">
        <h3>Plates on each side for {weight(toPlates(kg, unit), unit)}</h3>
        <Segment label="The bar" options={BARS[unit].map((b) => ({ value: b, name: `${b} ${unit}` }))} value={bar} onChange={setBar} />
      </div>
      {!plates ? <p>The bar alone is heavier.</p> : !plates.length ? <p>Only the bar.</p> : (
        <div className="barbell" role="img" aria-label={`${listOf(plates.map(String))} ${unit} on each side`}>
          <i />{plates.toReversed().map((p, i) => <b key={i} style={{ height: `${36 + 64 * Math.sqrt(p / BIGGEST[unit])}%` }}>{p}</b>)}<i /><i />
        </div>
      )}
    </>
  );
}
const BIGGEST: Record<Unit, number> = { kg: 25, lb: 45 };
const listOf = (all: string[]) => (all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all.at(-1)}` : all.join());

/** Every result, the latest first. A wrong one can go. */
function Every({ line, unit, remove }: { line: RecordLine; unit: Unit; remove: (r: Rec) => void }) {
  const close = useClose();
  const toast = useToast();
  const list = useRef<HTMLUListElement>(null);
  /** The result that is asked about, and the one the question was closed for. */
  const [asked, setAsked] = useState<string | null>(null);
  const kept = useRef<string | null>(null);
  useEffect(() => {
    if (asked || !kept.current) return;
    list.current!.querySelector<HTMLElement>(`[data-id="${CSS.escape(kept.current)}"]`)?.focus();
    kept.current = null;
  }, [asked]);
  const text = (r: Rec) => recordText(line.key, r.value, unit);
  function drop(r: Rec) {
    remove(r);
    toast({ text: `${text(r)} deleted` });
    if (line.all.length === 1) close();
  }
  return (
    <section>
      <h3>All results</h3>
      <ul className="every" ref={list}>
        {line.all.toReversed().map((r) => (r.id === asked ? (
          <li key={r.id} className="question">
            <span>Delete {text(r)}?{r.part_id && <span className="muted detail">The workout keeps its result.</span>}</span>
            <span className="tools">
              {/* oxlint-disable-next-line jsx-a11y/no-autofocus -- it takes the place of the button that was pressed */}
              <button type="button" className="btn quiet" autoFocus onClick={() => { kept.current = r.id; setAsked(null); }}>Keep it</button>
              <button type="button" className="btn danger" onClick={() => drop(r)}>Delete</button>
            </span>
          </li>
        ) : (
          <li key={r.id}>
            <span><b>{text(r)}</b> <span className="muted detail">{r.part_id ? 'Test, ' : ''}{dayText(r.day)}</span></span>
            <button type="button" className="ic" data-id={r.id} aria-label={`Delete ${text(r)}, ${dayText(r.day)}`} onClick={() => setAsked(r.id)}><Icon name="trash" /></button>
          </li>
        )))}
      </ul>
    </section>
  );
}

function AddResult({ line, exercise, add, userId }: Props) {
  const { back } = usePages();
  return <Result recordKey={line.key} start={line.now.value} last={line.now.value} onSave={(value, day) => { add({ user_id: userId, exercise_id: exercise.id, key: line.key, value, day }); back(); }} />;
}

/** A result with its day. */
function Result({ recordKey: key, start, last, missing, onSave }: { recordKey: string; start: number | null; last: number | null; /** What has to be said first. */ missing?: string; onSave: (value: number, day: string) => void }) {
  const { unit } = useMember().settings;
  const [day, setDay] = useState(today());
  const [tried, setTried] = useState(false);
  const wrong = missing || (isDay(day) && day <= today() ? '' : 'Pick today or an earlier day.');
  return (
    <div className="stack">
      <label className="field">Day<input type="date" className="in" defaultValue={day} max={today()} onChange={(e) => setDay(e.target.value)} /></label>
      {tried && wrong && <p className="alert detail" role="alert">{wrong}</p>}
      <ValueForm key={goalOf(key)} goal={goalOf(key)} unit={unit} start={start} last={last} onSave={(value) => (wrong ? setTried(true) : onSave(value, day))} />
    </div>
  );
}

/** Any exercise, what counts in it, and the first result. */
export function AddRecord(props: Saves & { lines: RecordLine[] }) {
  const [picked, setPicked] = useState<{ exercise: Exercise; item: Item } | null>(null);
  return (
    <Sheet label="Add a record" className={picked ? `card record ${picked.exercise.kind}` : 'record'} guard={picked ? true : 'typed'} onClose={props.onClose}>
      <SheetHead title={picked?.exercise.name ?? 'Add a record'} />
      {picked ? <Asked {...props} {...picked} /> : <Search {...props} onPick={setPicked} />}
    </Sheet>
  );
}
function Search({ library, onPick }: Saves & { onPick: (p: { exercise: Exercise; item: Item }) => void }) {
  return (
    <ExerciseSearch library={library} label="Which exercise?" example="Back squat, or run 5 km" autoFocus
      onPick={(e, typed) => { const exercise = library.find((x) => x.id === e.id)!; onPick({ exercise, item: { ...testFrom(exercise, typed), kg: null } }); }} />
  );
}
function Asked({ exercise, item: first, lines, add, userId }: Saves & { lines: RecordLine[]; exercise: Exercise; item: Item }) {
  const close = useClose();
  const toast = useToast();
  const { unit } = useMember().settings;
  const [item, setItem] = useState(first);
  const goal = item.test!;
  const key = recordKey({ ...item, test: goal });
  const last = lines.find((l) => l.exerciseId === exercise.id && l.key === key)?.now.value ?? null;
  const missing = (goal === 'time' || goal === 'distance' || goal === 'calories') && !amountOf(item.reps).amount ? (goal === 'time' ? 'Say how much it is over.' : 'Say in how many minutes.') : undefined;
  return (
    <div className="stack">
      <Trial item={item} test={goal} exercise={exercise} loads={[]} onChange={(p) => setItem((i) => ({ ...i, ...p }))} />
      <Result recordKey={key} start={last ?? (goal === 'weight' ? toKg(toUnit(60, unit), unit) : null)} last={last} missing={missing}
        onSave={(value, day) => { add({ user_id: userId, exercise_id: exercise.id, key, value, day }); toast({ text: `${recordText(key, value, unit)} saved` }); close(); }} />
    </div>
  );
}
