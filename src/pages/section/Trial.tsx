import { GOAL_HINTS, GOAL_NAMES, goalsOf, hasLoad, withGoal, type Goal } from '../../lib/test.ts';
import type { Exercise } from '../../lib/types.ts';
import { amountOf, sameOf, unitsOf, withSame, type Item, type Load } from '../../lib/workout.ts';
import { Pick } from '../../ui/Pick.tsx';
import { Amount, Weight } from './Amount.tsx';
import { Box, whole } from './Box.tsx';

/** What a test finds out, and how much is asked for. */
export function Trial({ item, test, exercise, loads, onChange }: { item: Item; test: Goal; exercise: Exercise | undefined; loads: Load[]; onChange: (p: Partial<Item>) => void }) {
  const goals = goalsOf(exercise);
  const minutes = (label: string) => <Box label={label} value={Number(amountOf(item.reps).amount) || null} read={whole(600)} onValue={(n) => onChange({ reps: n ? `${n} min` : '' })} />;
  return (
    <div className="boxes" data-test={test}>
      <div className="goal">
        <small aria-hidden="true">What counts</small>
        <Pick label={`What counts in ${item.name}`} value={test} options={goals.includes(test) ? goals : [test, ...goals]} names={GOAL_NAMES} hints={GOAL_HINTS} shown={GOAL_NAMES[test]} onPick={(next) => { if (next !== test) onChange(withGoal(next, exercise?.measure === 'distance_time')); }} />
      </div>
      {test === 'weight' && <Box label="Reps" value={Number(item.reps) || null} read={whole(50)} onValue={(n) => onChange({ reps: n ? String(n) : '' })} />}
      {test === 'reps' && minutes('Limit, min')}
      {(test === 'distance' || test === 'calories') && minutes('Minutes')}
      {test === 'time' && <Amount item={item} units={unitsOf(exercise).filter((u) => u !== 'min' && u !== 's')} usual={exercise?.measure === 'distance_time' ? 'm' : 'reps'} onChange={onChange} />}
      {hasLoad(test) && loads.length > 0 && <Weight item={item} loads={loads} onChange={(by, load) => onChange(withSame(item, { ...sameOf(item)!, by, load }))} />}
    </div>
  );
}
