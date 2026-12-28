import { useEffect, useRef, useState } from 'react';
import { calm } from '../../lib/device.ts';
import type { Way } from '../../lib/format.ts';
import type { Exercise, SectionKind } from '../../lib/types.ts';
import { loadsOf, MOST_SETS, setsOf, unitsOf, usualUnit, withPlan, type Item } from '../../lib/workout.ts';
import { Icon } from '../../ui/Icon.tsx';
import { Mark } from '../../ui/Mark.tsx';
import { Amount, Weight } from './Amount.tsx';
import { Box, whole } from './Box.tsx';
import { EachSet } from './EachSet.tsx';
import { Trial } from './Trial.tsx';

type CardProps = { item: Item; mark: string; way: Way; exercise: Exercise | undefined; section: SectionKind; first: boolean; added: boolean; onChange: (p: Partial<Item>) => void; onUp: () => void; onDelete: () => void };
/** One exercise with everything a coach sets for it. */
export function ExerciseCard({ item, mark, way, exercise, section, first, added, onChange, onUp, onDelete }: CardProps) {
  const ref = useRef<HTMLLIElement>(null);
  useEffect(() => { if (added) ref.current?.scrollIntoView({ block: 'center', behavior: calm() ? 'auto' : 'smooth' }); }, [added]);
  const loads = loadsOf(item, exercise);
  /** Outside sets only shown for what already has them, and kept while the box is empty. */
  const [had] = useState({ sets: way === 'sets' || item.sets !== null, rest: way === 'sets' || item.rest !== null });
  return (
    <li ref={ref}>
      <div className="move-top">
        <b><Mark>{mark}</Mark>{item.name}</b>
        {!first && <button type="button" className="ic" aria-label={`Move ${item.name} up`} onClick={onUp}><Icon name="up" size={20} /></button>}
        <button type="button" className="ic" aria-label={`Delete ${item.name}`} onClick={onDelete}><Icon name="trash" size={20} /></button>
      </div>
      {item.plan ? <EachSet item={item} loads={loads} onChange={onChange} /> : item.test ? <Trial item={item} test={item.test} exercise={exercise} loads={loads} onChange={onChange} /> : (way !== 'tabata' || loads.length > 0) && <div className="boxes" data-few={!had.sets && !had.rest}>
        {had.sets && <Box label="Sets" value={item.sets} read={whole(50)} onValue={(sets) => onChange({ sets })} />}
        {way !== 'tabata' && <Amount item={item} units={unitsOf(exercise)} usual={usualUnit(exercise, section)} onChange={onChange} />}
        {had.rest && <Box label="Rest, s" value={item.rest} read={whole(1800)} onValue={(rest) => onChange({ rest })} />}
        {loads.length > 0 && <Weight item={item} loads={loads} onChange={onChange} />}
      </div>}
      {way === 'sets' && !item.test && !item.plan && <button type="button" className="see small each" onClick={() => onChange(withPlan(item, setsOf(item).slice(0, MOST_SETS)))}>Set each one</button>}
    </li>
  );
}
