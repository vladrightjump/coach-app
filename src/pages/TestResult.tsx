import { useState } from 'react';
import { keyOf, lastResult, valueText } from '../lib/test.ts';
import { useLog } from '../lib/training.ts';
import { MOST, STEP, toKg, toUnit, UNIT_NAMES, weight, type Unit } from '../lib/units.ts';
import { firstNumber, prescription, target, type Item, type Part, type SetLog } from '../lib/workout.ts';
import { Icon } from '../ui/Icon.tsx';
import { Stepper } from '../ui/Roll.tsx';
import { TimeForm } from '../ui/TimeForm.tsx';
import { useToast } from '../ui/Toast.tsx';

type Props = { part: Part; item: Item; best: number | undefined; all: SetLog[]; userId: string; unit: Unit; isLast: boolean; onNext: () => void };
const COUNTS = { reps: { name: 'reps', unit: 'reps', step: 1, max: 10_000 }, distance: { name: 'meters', unit: 'm', step: 10, max: 100_000 }, calories: { name: 'calories', unit: 'cal', step: 1, max: 10_000 } } as const;

/** One result for one exercise, starting from the last one. */
export function TestResult({ part, item, best, all, userId, unit, isLast, onNext }: Props) {
  const log = useLog(userId);
  const toast = useToast();
  const goal = item.test ?? 'weight';
  const key = keyOf({ ...item, test: goal });
  const own = all.find((s) => s.part_id === part.id && s.item_id === item.id);
  const last = lastResult(all, item.exercise_id, key, part.day);
  /** What they see: pounds for some, and kilograms, meters and the rest as they are kept. */
  const [shown, setShown] = useState(() => {
    const from = own?.value ?? last ?? (goal === 'weight' ? best : undefined) ?? 0;
    return goal === 'weight' ? toUnit(from, unit) : from;
  });

  function save(value: number) {
    const load = goal === 'weight' ? value : goal === 'reps' ? target(item, best, unit) : null;
    const reps = goal === 'weight' ? firstNumber(item.reps) || 1 : goal === 'reps' ? value : null;
    log({ table: 'set_logs', kind: 'save', row: { workspace_id: part.workspace_id, part_id: part.id, user_id: userId, item_id: item.id, set_no: 1, exercise_id: item.exercise_id, day: part.day, kg: load, reps, planned_kg: null, done_at: new Date().toISOString(), test: key, value } });
    if (reps === 1) keepBest(value);
    onNext();
  }
  /** A 1 rep max above their best becomes it. When that result is corrected or removed, the best goes with it. */
  function keepBest(value: number | null) {
    if (goal !== 'weight') return;
    const fromHere = own?.reps === 1 && own.value === best;
    const kg = fromHere ? Math.max(value ?? 0, last ?? 0) : Math.max(value ?? 0, best ?? 0);
    if (kg === (best ?? 0)) return;
    const row = { workspace_id: part.workspace_id, user_id: userId, exercise_id: item.exercise_id };
    log(kg ? { table: 'best_lifts', kind: 'save', row: { ...row, kg, updated_at: new Date().toISOString() } } : { table: 'best_lifts', kind: 'remove', row });
    if (kg) toast({ text: kg > (best ?? 0) ? `${weight(kg, unit)} is your new best in ${item.name}` : `Your best in ${item.name} is ${weight(kg, unit)} again` });
  }
  function remove() {
    if (!own) return;
    log({ table: 'set_logs', kind: 'remove', row: { ...own } });
    keepBest(null);
  }
  const timed = goal === 'time' || goal === 'hold';
  const count = goal === 'weight' ? { name: UNIT_NAMES[unit], unit, step: STEP[unit], max: MOST[unit] } : timed ? null : COUNTS[goal];
  const value = goal === 'weight' ? toKg(shown, unit) : shown;
  return (
    <>
      <div className="between">
        <p className="muted">{prescription(item, best, unit)}</p>
        <button type="button" className="ic" aria-label="Remove this result" disabled={!own} onClick={remove}><Icon name="again" /></button>
      </div>
      {timed && <TimeForm start={own?.value ?? null} last={last} onSave={save} />}
      {count && (
        <div className="foot">
          <Stepper big label={count.name} unit={count.unit} value={shown} onChange={(v) => setShown(goal === 'weight' ? v : Math.round(v))} step={count.step} min={0} max={count.max} />
          {last !== null && <p className="muted detail last">Last time {valueText(goal, last, unit)}</p>}
          <button type="button" className="btn wide tall" disabled={!value} onClick={() => save(value)}>{value ? `Save ${valueText(goal, value, unit)}` : 'Save your result'}</button>
        </div>
      )}
      <button type="button" className="btn quiet wide" onClick={onNext}>{isLast ? (own ? 'Finish' : 'Finish without this one') : own ? 'Next test' : 'Skip this one'}</button>
    </>
  );
}
