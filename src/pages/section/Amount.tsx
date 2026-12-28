import { useState } from 'react';
import { toKg, toUnit, UNIT_NAMES } from '../../lib/units.ts';
import { amountOf, withUnit, type AmountUnit, type Item, type Load } from '../../lib/workout.ts';
import { Pick } from '../../ui/Pick.tsx';
import { useMember } from '../Shell.tsx';
import { Box, number } from './Box.tsx';

const UNIT_LABELS: Record<AmountUnit, string> = { reps: 'Reps', m: 'Meters', min: 'Minutes', s: 'Seconds', cal: 'Calories' };
/** How much of it: a number, and what it counts. */
export function Amount({ item, units, usual, onChange }: { item: Item; units: AmountUnit[]; usual: AmountUnit; onChange: (p: Partial<Item>) => void }) {
  const { amount, unit } = amountOf(item.reps);
  /** Kept for an empty box, and for words such as "max". */
  const [last, setLast] = useState(usual);
  const by = unit ?? last;
  return (
    <div className="amount">
      <Box label={UNIT_LABELS[by]} text={by === 'reps'} value={amount} read={(t) => t.slice(0, 30)} onValue={(t) => { setLast(by); onChange({ reps: withUnit(t, by) }); }} />
      <Pick label={`Count ${item.name} in`} value={by} options={units.includes(by) ? units : [by, ...units]} names={UNIT_LABELS} onPick={(next) => { setLast(next); if (unit) onChange({ reps: withUnit(amount, next) }); }} />
    </div>
  );
}

/** A part of each person's best, the same weight for everyone, or only their body. */
export function Weight({ item, loads, onChange }: { item: Item; loads: Load[]; onChange: (p: Partial<Item>) => void }) {
  const mine = useMember().settings.unit;
  /** Kept while the box is empty. What fits can still change when the library arrives. */
  const [picked, setPicked] = useState<Load | null>(null);
  const usual = loads.includes('body') && !loads.includes('pct') ? 'body' : loads[0]!;
  const by = item.kg !== null ? 'kg' : item.pct !== null ? 'pct' : picked && loads.includes(picked) ? picked : usual;
  const pick = (next: Load) => () => {
    if (next === by) return;
    onChange({ pct: null, kg: null });
    setPicked(next);
  };
  const names: Record<Load, [short: string, long: string]> = { pct: ['%', '% of best'], kg: [mine, UNIT_NAMES[mine]], body: ['Body weight', 'Body weight'] };
  return (
    <div className="weight" data-by={by}>
      {by === 'pct' && <Box key="pct" label="Weight" value={item.pct} read={(t) => number(t, 150)} onValue={(pct) => { setPicked('pct'); onChange({ pct, kg: null }); }} />}
      {by === 'kg' && <Box key="kg" label={loads.length > 1 ? 'Weight' : `Weight, ${mine}`} value={item.kg === null ? null : toUnit(item.kg, mine)} read={(t) => number(t, toUnit(1000, mine))} onValue={(v) => { setPicked('kg'); onChange({ pct: null, kg: v === null ? null : toKg(v, mine) }); }} />}
      {by === 'body' && <small>Weight</small>}
      {loads.length > 1 && (
        <div className="by" role="group" aria-label={`Weight of ${item.name} in`}>
          {loads.map((l) => <button key={l} type="button" aria-pressed={by === l} aria-label={names[l][1]} onClick={pick(l)}>{names[l][0]}</button>)}
        </div>
      )}
    </div>
  );
}
