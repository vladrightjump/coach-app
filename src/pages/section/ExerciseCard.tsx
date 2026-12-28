import { useEffect, useRef, useState } from 'react';
import { calm } from '../../lib/device.ts';
import type { Way } from '../../lib/format.ts';
import type { Exercise, SectionKind } from '../../lib/types.ts';
import { allSame, loadsOf, MOST_SETS, sameOf, setsOf, typedSets, unitsOf, usualUnit, withPlan, withSame, type AmountUnit, type Item, type Same } from '../../lib/workout.ts';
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
  const same = sameOf(item);
  /** Rows stay open while the coach changes them, also when the sets happen to be the same for a moment. */
  const [opened, setOpened] = useState(!same);
  const each = Boolean(item.plan) && (opened || !same);
  const was = useRef(each);
  // The button that was tapped is gone, so the one in its place gets the focus.
  useEffect(() => { if (was.current !== each) ref.current?.querySelector<HTMLElement>('.each-toggle')?.focus({ preventScroll: true }); was.current = each; }, [each]);
  /** A whole new version of the exercise, also without a plan it had before. */
  const replace = (next: Item) => onChange({ plan: undefined, ...next });
  const all = (patch: Partial<Same>) => replace(withSame(item, { ...same!, ...patch }));
  function line(text: string, unit: AmountUnit) {
    const next = typedSets(item, text, unit);
    if (!next) return all({ reps: text.slice(0, 30) });
    setOpened(!sameOf(next));
    replace(next);
  }
  /** With more sets than this they can't be set one by one, and how hard they feel is kept for each one. */
  const few = way === 'sets' && (item.sets ?? 1) <= MOST_SETS;
  /** Outside sets only shown for what already has them, and kept while the box is empty. */
  const [had] = useState({ sets: way === 'sets' || item.sets !== null, rest: way === 'sets' || item.rest !== null });
  return (
    <li ref={ref}>
      <div className="move-top">
        <b><Mark>{mark}</Mark>{item.name}</b>
        {!first && <button type="button" className="ic" aria-label={`Move ${item.name} up`} onClick={onUp}><Icon name="up" size={20} /></button>}
        <button type="button" className="ic" aria-label={`Delete ${item.name}`} onClick={onDelete}><Icon name="trash" size={20} /></button>
      </div>
      {each ? <EachSet item={item} loads={loads} onChange={onChange} onClose={() => { setOpened(false); replace(allSame(item)); }} /> : item.test ? <Trial item={item} test={item.test} exercise={exercise} loads={loads} onChange={onChange} /> : (way !== 'tabata' || loads.length > 0) && <div className="boxes" data-few={!had.sets && !had.rest}>
        {had.sets && <Box label="Sets" value={item.sets} read={whole(item.plan ? MOST_SETS : 50)} onValue={(sets) => all({ sets })} />}
        {way !== 'tabata' && <Amount item={item} units={unitsOf(exercise)} usual={usualUnit(exercise, section)} onLine={way === 'sets' ? line : undefined} onChange={all} />}
        {had.rest && <Box label="Rest, s" value={item.rest} read={whole(1800)} onValue={(rest) => onChange({ rest })} />}
        {loads.length > 0 && <Weight item={item} loads={loads} sets={few} onChange={(by, load) => all({ by, load })} />}
      </div>}
      {few && !item.test && !each && <button type="button" className="see small each each-toggle" onClick={() => { setOpened(true); onChange(withPlan(item, setsOf(item))); }}>Set each one</button>}
    </li>
  );
}
