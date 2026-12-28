import { useState } from 'react';
import { dayNumber, shortWeekday, weekday } from '../../lib/days.ts';
import { SECTIONS, type SectionKind } from '../../lib/types.ts';
import { isEmpty, ownName, titleOf, type PartDraft } from '../../lib/workout.ts';
import { Icon } from '../../ui/Icon.tsx';
import { KindPicker } from '../../ui/KindPicker.tsx';
import { Stepper } from '../../ui/Roll.tsx';
import { Sheet, SheetHead, useClose } from '../../ui/Sheet.tsx';

export const MINUTES: Record<SectionKind, number> = { warm_up: 10, strength: 20, engine: 20, easy: 10, cooldown: 10, test: 20 };
/** What each effort feels like, by its number. */
const EFFORTS = ['Not set', 'Very easy', 'Easy', 'Easy', 'Steady', 'Steady', 'Hard', 'Hard', 'Very hard', 'Nearly all out', 'All out'];

export type Change = (change: (old: PartDraft) => PartDraft) => void;
type SettingsProps = {
  value: PartDraft;
  /** New sections take the usual minutes of their kind until those are changed. */
  fresh: boolean;
  /** The days it can go to. Empty when it has to stay. */
  days: string[];
  first: boolean;
  last: boolean;
  /** The day after, for a copy. */
  next: string;
  onChange: Change;
  onMove: (by: -1 | 1) => void;
  onCopy: () => void;
  /** Saves it as a template. */
  onKeep: () => void;
  onDelete: () => void;
  onClose: () => void;
};
/** Everything about a section that isn't an exercise. */
export function SectionSheet(props: SettingsProps) {
  return <Sheet label={`${titleOf(props.value)} settings`} onClose={props.onClose}><Settings {...props} /></Sheet>;
}

function Settings({ value, fresh, days, first, last, next, onChange, onMove, onCopy, onKeep, onDelete }: SettingsProps) {
  const close = useClose();
  const set = (patch: Partial<PartDraft>) => onChange((old) => ({ ...old, ...patch }));
  const [name, setName] = useState(() => ownName(value));
  const then = (act: () => void) => () => { act(); close(); };
  return (
    <>
      <SheetHead title={titleOf(value)} />
      <div className="stack settings">
        <label className="field">Name<input className="in" value={name} onChange={(e) => { setName(e.target.value); set({ name: e.target.value }); }} placeholder={SECTIONS.find((k) => k.id === value.kind)!.name} maxLength={80} autoComplete="off" enterKeyHint="done" onKeyDown={(e) => { if (e.key === 'Enter') close(); }} /></label>
        {/* What a test asks for doesn't fit another kind. */}
        {value.kind !== 'test' && <KindPicker start={value.kind} onChange={(kind) => onChange((old) => ({ ...old, kind, ...(fresh && old.minutes === MINUTES[old.kind] ? { minutes: MINUTES[kind] } : {}) }))} />}
        <div className="between"><b>Minutes</b><Stepper label="minutes" value={value.minutes ?? 0} onChange={(v) => set({ minutes: Math.round(v) || null })} step={5} min={0} max={600} /></div>
        <div className="between"><span><b>Effort</b><small className="muted detail effort">{EFFORTS[value.effort ?? 0]}</small></span><Stepper label="effort" value={value.effort ?? 0} onChange={(v) => set({ effort: Math.round(v) || null })} step={1} min={0} max={10} /></div>
        {days.length > 0 && (
          <fieldset className="pickday"><legend>Day</legend>
            {days.map((d) => <button key={d} type="button" aria-pressed={d === value.day} aria-label={weekday(d)} onClick={then(() => set({ day: d }))}><small>{shortWeekday(d)}</small><b>{dayNumber(d)}</b></button>)}
          </fieldset>
        )}
        <div className="acts">
          <button type="button" className="btn quiet" disabled={first} onClick={then(() => onMove(-1))}><Icon name="up" size={20} />Move up</button>
          <button type="button" className="btn quiet turn" disabled={last} onClick={then(() => onMove(1))}><Icon name="up" size={20} />Move down</button>
          <button type="button" className="btn quiet" disabled={isEmpty(value)} onClick={then(onCopy)}><Icon name="copy" size={20} />Copy to {weekday(next)}</button>
          <button type="button" className="btn quiet" disabled={isEmpty(value)} onClick={onKeep}><Icon name="plus" size={20} />Save as template</button>
          <button type="button" className="btn quiet alert" onClick={onDelete}><Icon name="trash" size={20} />Delete section</button>
        </div>
      </div>
    </>
  );
}
