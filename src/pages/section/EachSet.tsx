import { toKg, toUnit, UNIT_NAMES } from '../../lib/units.ts';
import { allSame, MOST_LOAD, MOST_SETS, withPlan, type Item, type Load, type PlanSet, type SetBy } from '../../lib/workout.ts';
import { Icon } from '../../ui/Icon.tsx';
import { Pick } from '../../ui/Pick.tsx';
import { useMember } from '../Shell.tsx';
import { Box, number, whole } from './Box.tsx';

type By = SetBy | 'none';
const BY_NAMES: Record<By, string> = { pct: '% of best', kg: 'Kilograms', rpe: 'RPE', rir: 'RIR', body: '% of body weight', none: 'No weight' };
const BY_HINTS: Record<By, string> = { pct: 'Each person gets their own weight', kg: 'The same for everyone', rpe: 'How hard it feels, 10 is the most', rir: 'Reps left at the end of the set', body: 'Each person gets their own weight', none: 'Only the reps count' };
/** A row for each set, when they aren't all the same. */
export function EachSet({ item, loads, onChange }: { item: Item; loads: Load[]; onChange: (p: Partial<Item>) => void }) {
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
