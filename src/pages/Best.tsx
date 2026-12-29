import { useState } from 'react';
import { saveBody } from '../lib/social.ts';
import { useRecords } from '../lib/history.ts';
import { today } from '../lib/days.ts';
import { aimToday, askedBy, askFor, ONE_REP } from '../lib/records.ts';
import { goalOf } from '../lib/test.ts';
import type { Exercise } from '../lib/types.ts';
import { amountOfSet, type Item } from '../lib/workout.ts';
import { ValueForm } from './ValueForm.tsx';
import { useLog } from '../lib/training.ts';
import { MOST, STEP, toKg, toUnit, UNIT_NAMES } from '../lib/units.ts';
import { Stepper } from '../ui/Roll.tsx';
import { Sheet, SheetHead, useClose } from '../ui/Sheet.tsx';
import { useMember } from './Shell.tsx';
import './records.css';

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
  const close = useClose();
  return (
    <>
      <SheetHead title="Your body weight" />
      <div className="stack">
        <p className="muted">{me.role === 'client' ? `Only you and ${me.coach} see it.` : 'Only you and other coaches here see it.'}</p>
        <Stepper big label={UNIT_NAMES[unit]} unit={unit} value={load} onChange={setLoad} step={1} min={toUnit(20, unit)} max={toUnit(400, unit)} />
        <button type="button" className="btn wide tall" onClick={() => { saveBody(me, toKg(load, unit)); close(); }}>Save</button>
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
        <p className="muted">The most you can lift once. A good guess is fine.</p>
        <Stepper big label={UNIT_NAMES[unit]} unit={unit} value={load} onChange={setLoad} step={STEP[unit]} min={STEP[unit]} max={MOST[unit]} />
        <button type="button" className="btn wide tall"
          onClick={() => { log({ table: 'best_lifts', kind: 'save', row: { workspace_id: ws, user_id: userId, exercise_id: exercise.id, kg: toKg(load, unit), updated_at: new Date().toISOString() } }); close(); }}>
          Save
        </button>
      </div>
    </>
  );
}

/** Asks for the record an exercise counts from, and says what it makes of the plan while someone types. */
export function AskRecord({ item, exercise, onClose }: { item: Item; exercise: Exercise | undefined; onClose: () => void }) {
  const { unit } = useMember().settings;
  const title = askFor(item.from!, unit);
  return <Sheet label={title} className={`card record ${exercise?.kind ?? 'engine'}`} onClose={onClose}><SheetHead title={title} /><Asked item={item} /></Sheet>;
}
function Asked({ item }: { item: Item }) {
  const me = useMember();
  const { unit } = me.settings;
  const { add } = useRecords(me.userId, me.workspaceId, me.userId);
  const close = useClose();
  const from = item.from!;
  const goal = goalOf(from.key);
  const set = askedBy(item);
  const gives = goal === 'weight' ? 'your weight' : goal === 'reps' || goal === 'hold' ? 'how much to do' : 'your pace';
  const about = (value: number) => {
    const aim = aimToday(from, set, value, unit);
    return aim && <p className="between ask-today" aria-live="polite"><span>{amountOfSet(set)} today</span><b>{aim}</b></p>;
  };
  return (
    <div className="stack">
      <p>{me.role === 'client' ? me.coach : 'The plan'} {me.role === 'client' ? 'planned' : 'has'} {set.load}% of it, so the app can tell you {gives}.{from.key === ONE_REP ? ' It is the most you can lift once.' : ''} A good guess is fine.</p>
      <ValueForm goal={goal} unit={unit} start={goal === 'weight' ? toKg(toUnit(60, unit), unit) : null} last={null} about={about}
        onSave={(value) => { add({ user_id: me.userId, exercise_id: from.exercise_id, key: from.key, value, day: today() }); close(); }} />
      <button type="button" className="see small" onClick={close}>I don't know it</button>
    </div>
  );
}
