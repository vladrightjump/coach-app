import { useRecords } from '../lib/history.ts';
import type { Op } from '../lib/outbox.ts';
import { ONE_REP, recordKey } from '../lib/records.ts';
import { keyOf, lastResult } from '../lib/test.ts';
import { useLog } from '../lib/training.ts';
import { weight, type Unit } from '../lib/units.ts';
import { firstNumber, prescription, target, type Item, type Part, type SetLog } from '../lib/workout.ts';
import { Icon } from '../ui/Icon.tsx';
import { useToast } from '../ui/Toast.tsx';
import { ValueForm } from './ValueForm.tsx';

type Props = { part: Part; item: Item; best: number | undefined; all: SetLog[]; userId: string; unit: Unit; isLast: boolean; onNext: () => void; /** After the result was taken back. */ onRemoved: () => void };

/** One result for one exercise, starting from the last one. */
export function TestResult({ part, item, best, all, userId, unit, isLast, onNext, onRemoved }: Props) {
  const log = useLog(userId);
  const { tested } = useRecords(userId, part.workspace_id, userId);
  const toast = useToast();
  const asked = { ...item, test: item.test ?? ('weight' as const) };
  const goal = asked.test;
  const key = keyOf(asked);
  const own = all.find((s) => s.part_id === part.id && s.item_id === item.id);
  const last = lastResult(all, item.exercise_id, key, part.day);

  function save(value: number) {
    const load = goal === 'weight' ? value : goal === 'reps' ? target(item, best, unit) : null;
    const reps = goal === 'weight' ? firstNumber(item.reps) || 1 : goal === 'reps' ? value : null;
    send({ table: 'set_logs', kind: 'save', row: { workspace_id: part.workspace_id, part_id: part.id, user_id: userId, item_id: item.id, set_no: 1, exercise_id: item.exercise_id, day: part.day, kg: load, reps, planned_kg: null, done_at: new Date().toISOString(), test: key, value } });
    onNext();
  }
  /** The best follows a 1 rep max, also when that is corrected or removed. The database does the same. */
  function send(op: Op) {
    log(op);
    if (recordKey(asked) !== ONE_REP) return;
    const kg = tested(op, best);
    if (kg && kg !== best) toast({ text: kg > (best ?? 0) ? `${weight(kg, unit)} is your new best in ${item.name}` : `Your best in ${item.name} is ${weight(kg, unit)} again` });
  }
  return (
    <>
      <div className="between">
        <p className="muted">{prescription(item, best, unit)}</p>
        <button type="button" className="ic" aria-label="Remove this result" disabled={!own} onClick={() => { if (!own) return; send({ table: 'set_logs', kind: 'remove', row: { ...own } }); onRemoved(); }}><Icon name="again" /></button>
      </div>
      <ValueForm goal={goal} unit={unit} start={own?.value ?? last ?? (goal === 'weight' ? best : undefined) ?? null} last={last} onSave={save} />
      <button type="button" className="btn quiet wide" onClick={onNext}>{isLast ? (own ? 'Finish' : 'Finish without this one') : own ? 'Next test' : 'Skip this one'}</button>
    </>
  );
}
