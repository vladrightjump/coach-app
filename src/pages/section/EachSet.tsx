import { shortKey } from '../../lib/records.ts';
import { MOST_SETS, withPlan, type Item, type Load, type PlanSet } from '../../lib/workout.ts';
import { Icon } from '../../ui/Icon.tsx';
import { Box, whole } from './Box.tsx';
import { LoadBox, wayName, waysOf } from './Load.tsx';

/** A row for each set, when they aren't all the same. */
export function EachSet({ item, loads, onChange, onRecord, onClose }: { item: Item; loads: Load[]; onChange: (p: Partial<Item>) => void; /** Asks which record this set counts from. */ onRecord: (set: number) => void; /** Makes them all the same. */ onClose: () => void }) {
  const plan = item.plan!;
  const save = (next: PlanSet[]) => onChange(withPlan(item, next));
  const set = (n: number, patch: Partial<PlanSet>) => save(plan.map((s, i) => (i === n ? { ...s, ...patch } : s)));
  const ways = waysOf(loads, true);
  return (
    <div className="each-set">
      <ol aria-label={`Sets of ${item.name}`}>
        {plan.map((s, n) => (
          // Sets have no name of their own, only a place.
          // oxlint-disable-next-line react/no-array-index-key
          <li key={n} data-warm={Boolean(s.warm)}>
            <button type="button" className="nth" aria-pressed={Boolean(s.warm)} aria-label={`Set ${n + 1} is a warm-up`} onClick={() => set(n, { warm: s.warm ? undefined : true })}>{s.warm ? 'W' : n + 1}</button>
            <Box label={n ? '' : 'Reps'} name={`Reps of set ${n + 1}`} text value={s.reps} read={(t) => t.slice(0, 30)} onValue={(reps) => set(n, { reps })} />
            <LoadBox label={n ? '' : wayName(loads)} name={`${wayName(loads)} of set ${n + 1}`} by={s.by ?? 'none'} load={s.load} ways={ways} of={item.from && shortKey(item.from.key)} onRecord={() => onRecord(n)} onChange={(by, load) => set(n, { by: by === 'none' ? null : by, load })} />
            <button type="button" className="ic" aria-label={`Delete set ${n + 1}`} disabled={plan.length === 1} onClick={() => save(plan.toSpliced(n, 1))}><Icon name="x" size={18} /></button>
          </li>
        ))}
      </ol>
      <div className="each-foot">
        <button type="button" className="btn quiet" disabled={plan.length >= MOST_SETS} onClick={() => save([...plan, { ...plan.at(-1)! }])}><Icon name="plus" size={18} />Add a set</button>
        <Box label="Rest, s" value={item.rest} read={whole(1800)} onValue={(rest) => onChange({ rest })} />
        <button type="button" className="see small each-toggle" onClick={onClose}>All the same</button>
      </div>
      <p className="muted detail">Tap a number to make that set a warm-up.</p>
    </div>
  );
}
