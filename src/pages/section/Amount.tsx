import { useState } from 'react';
import { shortKey } from '../../lib/records.ts';
import { amountOf, sameOf, withUnit, type AmountUnit, type Item, type Load, type SetBy } from '../../lib/workout.ts';
import { Pick } from '../../ui/Pick.tsx';
import { Box } from './Box.tsx';
import { LoadBox, wayName, waysOf, type By } from './Load.tsx';

const UNIT_LABELS: Record<AmountUnit, string> = { reps: 'Reps', m: 'Meters', min: 'Minutes', s: 'Seconds', cal: 'Calories' };
/** Words of a weight, so what is typed is more than an amount. */
const LOADED = /[@%]|kg|lb|rpe|rir/i;
/** How much of it: a number, and what it counts. */
export function Amount({ item, units, usual, onLine, onChange }: { item: Item; units: AmountUnit[]; usual: AmountUnit; /** Reads sets and weights typed into the same box. */ onLine?: (text: string, unit: AmountUnit) => void; onChange: (p: { reps: string }) => void }) {
  const { amount, unit } = amountOf(item.reps);
  /** Kept for an empty box, and for words such as "max". */
  const [last, setLast] = useState(usual);
  const by = unit ?? last;
  return (
    <div className="amount">
      <Box label={UNIT_LABELS[by]} text={by === 'reps'} value={amount} read={(t) => t.slice(0, onLine && LOADED.test(t) ? 160 : 30)} onDone={onLine && ((t) => { if (LOADED.test(t) || /\dx\d/i.test(t)) onLine(t, by); })} onValue={(t) => { setLast(by); onChange({ reps: withUnit(t, by) }); }} />
      <Pick label={`Count ${item.name} in`} value={by} options={units.includes(by) ? units : [by, ...units]} names={UNIT_LABELS} onPick={(next) => { setLast(next); if (unit) onChange({ reps: withUnit(amount, next) }); }} />
    </div>
  );
}

/** One way to say how heavy it is for the whole exercise. */
export function Weight({ item, loads, sets = false, onChange, onRecord = () => {} }: { item: Item; loads: Load[]; /** It has sets, so how hard they feel fits too. */ sets?: boolean; onChange: (by: SetBy | null, load: number | null) => void; onRecord?: () => void }) {
  const now = sameOf(item)!;
  const ways = waysOf(loads, sets);
  /** Kept while the box is empty. What fits can still change when the library arrives. */
  const [picked, setPicked] = useState<By | null>(null);
  const usual = !loads.length ? 'none' : loads.includes('body') && !loads.includes('pct') ? 'none' : loads[0] === 'pct' ? 'pct' : 'kg';
  const by = now.by ?? (picked && ways.includes(picked) ? picked : usual);
  return <LoadBox label={wayName(loads)} name={wayName(loads)} menu={`${wayName(loads)} of ${item.name}`} by={by} of={item.from && shortKey(item.from.key)} onRecord={onRecord} load={now.load} ways={ways} onChange={(next, load) => { setPicked(next); onChange(next === 'none' ? null : next, load); }} />;
}
