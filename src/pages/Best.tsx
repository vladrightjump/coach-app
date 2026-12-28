import { useState } from 'react';
import { useLog } from '../lib/training.ts';
import { MOST, STEP, toKg, toUnit, UNIT_NAMES } from '../lib/units.ts';
import { Stepper } from '../ui/Roll.tsx';
import { Sheet, SheetHead, useClose } from '../ui/Sheet.tsx';
import { useMember } from './Shell.tsx';

type Props = { ws: string; userId: string; me: string; exercise: { id: string; name: string }; start: number | undefined; onClose: () => void };

/** Sets the most someone can lift once. Percentages in their plan use it. */
export function BestSheet(props: Props) {
  return <Sheet label={props.exercise.name} onClose={props.onClose}><Content {...props} /></Sheet>;
}

function Content({ ws, userId, me, exercise, start }: Props) {
  const { unit } = useMember().settings;
  const [load, setLoad] = useState(toUnit(start ?? 60, unit));
  const log = useLog(me);
  const close = useClose();
  return (
    <>
      <SheetHead title={exercise.name} />
      <div className="stack">
        <p className="muted">{userId === me ? 'The most you can lift once. A good guess is fine.' : 'The most they can lift once.'}</p>
        <Stepper big label={UNIT_NAMES[unit]} unit={unit} value={load} onChange={setLoad} step={STEP[unit]} min={STEP[unit]} max={MOST[unit]} />
        <button type="button" className="btn wide tall"
          onClick={() => { log({ table: 'best_lifts', kind: 'save', row: { workspace_id: ws, user_id: userId, exercise_id: exercise.id, kg: toKg(load, unit), updated_at: new Date().toISOString() } }); close(); }}>
          Save
        </button>
      </div>
    </>
  );
}
