import { useEffect, useRef, useState } from 'react';
import { calm } from '../../lib/device.ts';
import type { Way } from '../../lib/format.ts';
import { recordTitle } from '../../lib/records.ts';
import { goalOf } from '../../lib/test.ts';
import type { Exercise, SectionKind } from '../../lib/types.ts';
import { allSame, loadsOf, MOST_SETS, sameOf, setsOf, typedSets, unitsOf, usualUnit, withPlan, withSame, type AmountUnit, type From, type Item, type PlanSet, type Same } from '../../lib/workout.ts';
import { Icon } from '../../ui/Icon.tsx';
import { Mark } from '../../ui/Mark.tsx';
import { Amount, Weight } from './Amount.tsx';
import { Box, whole } from './Box.tsx';
import { EachSet } from './EachSet.tsx';
import { useMember } from '../Shell.tsx';
import { RecordPicker } from './RecordPicker.tsx';
import { Trial } from './Trial.tsx';

type CardProps = { item: Item; mark: string; way: Way; exercise: Exercise | undefined; section: SectionKind; first: boolean; added: boolean; onChange: (p: Partial<Item>) => void; onUp: () => void; onDelete: () => void };
/** One exercise with everything a coach sets for it. */
export function ExerciseCard({ item, mark, way, exercise, section, first, added, onChange, onUp, onDelete }: CardProps) {
  const ref = useRef<HTMLLIElement>(null);
  useEffect(() => { if (added) ref.current?.scrollIntoView({ block: 'center', behavior: calm() ? 'auto' : 'smooth' }); }, [added]);
  // The first one has no button to move it up, so its name gets the focus that the button had.
  const raised = useRef(false);
  useEffect(() => { if (first && raised.current) ref.current?.querySelector<HTMLElement>('.move-top b')?.focus({ preventScroll: true }); raised.current = false; }, [first]);
  const loads = loadsOf(item, exercise);
  const same = sameOf(item);
  /** Rows stay open while the coach changes them, also when the sets happen to be the same for a moment. */
  const [opened, setOpened] = useState(!same);
  const each = Boolean(item.plan) && (opened || !same);
  const was = useRef(each);
  // The button that was tapped is gone, so the one in its place gets the focus.
  useEffect(() => { if (was.current !== each) ref.current?.querySelector<HTMLElement>('.each-toggle')?.focus({ preventScroll: true }); was.current = each; }, [each]);
  /** A whole new version of the exercise, also without a plan or a record it had before. */
  const replace = (next: Item) => onChange({ plan: undefined, ...next, from: next.plan?.some((s) => s.by === 'record') ? next.from : undefined });
  const { unit } = useMember().settings;
  /** What waits for a record: one set by its place, or all of them. */
  const [asking, setAsking] = useState<number | 'all' | null>(null);
  function count(from: From) {
    // The record says how many, so an amount beside it would say it twice.
    const how = (old: { by: PlanSet['by']; load: number | null }) => ({ by: 'record' as const, load: old.by === 'record' || old.by === 'pct' ? old.load : null, ...(['reps', 'hold'].includes(goalOf(from.key)) ? { reps: '' } : {}) });
    if (asking === 'all') replace({ ...withSame(item, { ...same!, ...how(same!) }), from });
    else replace({ ...withPlan(item, item.plan!.map((s, i) => (i === asking || s.by === 'record' ? { ...s, ...how(s) } : s))), from });
  }
  const all = (patch: Partial<Same>) => replace(withSame(item, { ...same!, ...patch }));
  function line(text: string, unit: AmountUnit) {
    const next = typedSets(item, text, unit);
    if (!next) return all({ reps: text.slice(0, 30) });
    setOpened(!sameOf(next));
    replace(next);
  }
  /** With more sets than this they can't be set one by one, and how hard they feel is kept for each one. */
  const paced = !loads.length && exercise?.measure === 'distance_time';
  const few = way === 'sets' && (item.sets ?? 1) <= MOST_SETS;
  /** Outside sets only shown for what already has them, and kept while the box is empty. */
  const [had] = useState({ sets: way === 'sets' || item.sets !== null, rest: way === 'sets' || item.rest !== null });
  return (
    <li ref={ref}>
      <div className="move-top">
        <b tabIndex={-1}><Mark>{mark}</Mark>{item.name}</b>
        {!first && <button type="button" className="ic" aria-label={`Move ${item.name} up`} onClick={() => { raised.current = true; onUp(); }}><Icon name="up" size={20} /></button>}
        <button type="button" className="ic" aria-label={`Delete ${item.name}`} onClick={onDelete}><Icon name="trash" size={20} /></button>
      </div>
      {each ? <EachSet item={item} loads={loads} onChange={(p) => replace({ ...item, ...p })} onRecord={setAsking} onClose={() => { setOpened(false); replace(allSame(item)); }} /> : item.test ? <Trial item={item} test={item.test} exercise={exercise} loads={loads} onChange={onChange} /> : (way !== 'tabata' || loads.length > 0) && <div className="boxes" data-few={!had.sets && !had.rest}>
        {had.sets && <Box label="Sets" value={item.sets} read={whole(item.plan ? MOST_SETS : 50)} onValue={(sets) => all({ sets })} />}
        {way !== 'tabata' && <Amount item={item} units={unitsOf(exercise)} usual={usualUnit(exercise, section)} onLine={way === 'sets' ? line : undefined} onChange={all} />}
        {had.rest && <Box label="Rest, s" value={item.rest} read={whole(1800)} onValue={(rest) => onChange({ rest })} />}
        {(loads.length > 0 || (paced && few)) && <Weight item={item} loads={loads} sets={few} onRecord={() => setAsking('all')} onChange={(by, load) => all({ by, load })} />}
      </div>}
      {item.from && <p className="detail counts-from">Counts from {recordTitle(item.from.name, item.from.key, unit)}</p>}
      {few && !item.test && !each && <button type="button" className="see small each each-toggle" onClick={() => { setOpened(true); onChange(withPlan(item, setsOf(item))); }}>Set each one</button>}
      {asking !== null && <RecordPicker item={item} exercise={exercise} onPick={count} onClose={() => setAsking(null)} />}
    </li>
  );
}
