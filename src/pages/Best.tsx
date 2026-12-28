import { useState } from 'react';
import { useLog } from '../lib/training.ts';
import { Stepper } from '../ui/Roll.tsx';
import { Sheet, SheetHead, useClose } from '../ui/Sheet.tsx';

type Props = { ws: string; userId: string; me: string; exercise: { id: string; name: string }; start: number | undefined; onClose: () => void };

/** Sets the most someone can lift once. Percentages in their plan use it. */
export function BestSheet(props: Props) {
  return <Sheet label={props.exercise.name} onClose={props.onClose}><Content {...props} /></Sheet>;
}

function Content({ ws, userId, me, exercise, start }: Props) {
  const [kg, setKg] = useState(start ?? 60);
  const log = useLog(me);
  const close = useClose();
  return (
    <>
      <SheetHead title={exercise.name} />
      <div className="stack">
        <p className="muted">{userId === me ? 'The most you can lift once. A good guess is fine.' : 'The most they can lift once.'}</p>
        <Stepper big label="kilograms" unit="kg" value={kg} onChange={setKg} step={2.5} min={1} max={1000} />
        <button type="button" className="btn wide tall"
          onClick={() => { log({ table: 'best_lifts', kind: 'save', row: { workspace_id: ws, user_id: userId, exercise_id: exercise.id, kg, updated_at: new Date().toISOString() } }); close(); }}>
          Save
        </button>
      </div>
    </>
  );
}
