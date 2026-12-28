import { useState, type ReactNode } from 'react';
import { valueText, type Goal } from '../lib/test.ts';
import { MOST, STEP, toKg, toUnit, UNIT_NAMES, type Unit } from '../lib/units.ts';
import { Stepper } from '../ui/Roll.tsx';
import { TimeForm } from '../ui/TimeForm.tsx';

const COUNTS = { reps: { name: 'reps', unit: 'reps', step: 1, max: 10_000 }, distance: { name: 'meters', unit: 'm', step: 10, max: 100_000 }, calories: { name: 'calories', unit: 'cal', step: 1, max: 10_000 } } as const;
type Props = { goal: Goal; unit: Unit; /** What the field starts with. */ start: number | null; last: number | null; /** What the typed value means, above the button. */ about?: (value: number) => ReactNode; onSave: (value: number) => void };

/** Asks for one result and saves it in kilograms, reps, seconds, meters or calories. */
export function ValueForm({ goal, unit, start, last, about, onSave }: Props) {
  /** What they see: pounds for some, and the rest as it is kept. */
  const [shown, setShown] = useState(goal === 'weight' ? toUnit(start ?? 0, unit) : (start ?? 0));
  if (goal === 'time' || goal === 'hold') return <TimeForm start={start} last={last} about={about} onSave={onSave} />;
  const count = goal === 'weight' ? { name: UNIT_NAMES[unit], unit, step: STEP[unit], max: MOST[unit] } : COUNTS[goal];
  const value = goal === 'weight' ? toKg(shown, unit) : shown;
  return (
    <div className="foot">
      <Stepper big label={count.name} unit={count.unit} value={shown} onChange={(v) => setShown(goal === 'weight' ? v : Math.round(v))} step={count.step} min={0} max={count.max} />
      {last !== null && <p className="muted detail last">Last time {valueText(goal, last, unit)}</p>}
      {value > 0 && about?.(value)}
      <button type="button" className="btn wide tall" disabled={!value} onClick={() => onSave(value)}>{value ? `Save ${valueText(goal, value, unit)}` : 'Save your result'}</button>
    </div>
  );
}
