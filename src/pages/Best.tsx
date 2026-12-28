import { useState } from 'react';
import { explain } from '../lib/errors.ts';
import { useSaveBody } from '../lib/social.ts';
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

/** What someone weighs. Plans can ask for a part of it. */
export function BodySheet({ start, onClose }: { start: number | null; onClose: () => void }) {
  return <Sheet label="Your body weight" onClose={onClose}><Body start={start} /></Sheet>;
}
function Body({ start }: { start: number | null }) {
  const me = useMember();
  const { unit } = me.settings;
  const [load, setLoad] = useState(toUnit(start ?? 75, unit));
  const save = useSaveBody(me);
  const close = useClose();
  return (
    <>
      <SheetHead title="Your body weight" />
      <div className="stack">
        <p className="muted">{me.role === 'client' ? `Only you and ${me.coach} see it.` : 'Only you and other coaches here see it.'}</p>
        <Stepper big label={UNIT_NAMES[unit]} unit={unit} value={load} onChange={setLoad} step={1} min={toUnit(20, unit)} max={toUnit(400, unit)} />
        {save.isError && <p className="alert detail" role="alert">{explain(save.error)}</p>}
        <button type="button" className="btn wide tall" disabled={save.isPending} onClick={() => save.mutate(toKg(load, unit), { onSuccess: close })}>Save</button>
      </div>
    </>
  );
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
