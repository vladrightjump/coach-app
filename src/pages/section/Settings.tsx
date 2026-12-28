import { useState, type ReactNode } from 'react';
import { dayNumber, shortWeekday, weekday } from '../../lib/days.ts';
import { formatOf, withFormat } from '../../lib/format.ts';
import { SECTIONS, type SectionKind } from '../../lib/types.ts';
import { isEmpty, ownName, titleOf, type PartDraft, type Score } from '../../lib/workout.ts';
import { Icon } from '../../ui/Icon.tsx';
import { KindPicker } from '../../ui/KindPicker.tsx';
import { PagedSheet, PageDone } from '../../ui/PagedSheet.tsx';
import { Stepper } from '../../ui/Roll.tsx';
import { SettingRow } from '../../ui/SettingRow.tsx';
import { useClose } from '../../ui/Sheet.tsx';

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
/** A setting with a page of its own. `now` says what is set in a few words, or null when it doesn't fit this section. */
type Line = { name: string; now: (value: PartDraft) => string | null; page: (props: { value: PartDraft; onChange: Change }) => ReactNode };
const LINES: Line[] = [
  { name: 'Score', now: (value) => (formatOf(value) ? SCORES[value.score] : null), page: (props) => <ScorePage {...props} /> },
];

/** Everything about a section that isn't an exercise. */
export function SectionSheet(props: SettingsProps) {
  const { value, onChange, onClose } = props;
  const title = titleOf(value);
  const pages = Object.fromEntries(LINES.map(({ name, page }) => [name, { title: name, content: page({ value, onChange }) }]));
  return <PagedSheet title={title} label={`${title} settings`} pages={pages} onClose={onClose}><Settings {...props} /></PagedSheet>;
}

function Settings({ value, fresh, days, first, last, next, onChange, onMove, onCopy, onKeep, onDelete }: SettingsProps) {
  const close = useClose();
  const set = (patch: Partial<PartDraft>) => onChange((old) => ({ ...old, ...patch }));
  const [name, setName] = useState(() => ownName(value));
  const then = (act: () => void) => () => { act(); close(); };
  const lines = LINES.flatMap((l) => { const now = l.now(value); return now === null ? [] : [<SettingRow key={l.name} name={l.name} value={now} page={l.name} />]; });
  return (
    <div className="stack section-settings">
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
      {lines.length > 0 && <div>{lines}</div>}
      <div className="wrap section-acts">
        <button type="button" className="btn quiet" disabled={first} onClick={then(() => onMove(-1))}><Icon name="up" size={18} />Move up</button>
        <button type="button" className="btn quiet turn" disabled={last} onClick={then(() => onMove(1))}><Icon name="up" size={18} />Move down</button>
        <button type="button" className="btn quiet" disabled={isEmpty(value)} onClick={then(onCopy)}><Icon name="copy" size={18} />Copy to {weekday(next)}</button>
        <button type="button" className="btn quiet" disabled={isEmpty(value)} onClick={onKeep}><Icon name="library" size={18} />Save as template</button>
        <button type="button" className="btn quiet alert" onClick={onDelete}><Icon name="trash" size={18} />Delete</button>
      </div>
    </div>
  );
}

const SCORES: Record<Score, string> = { time: 'Time', rounds: 'Rounds and reps', done: 'Only that it is done' };
/** What people log for the whole section. */
function ScorePage({ value, onChange }: { value: PartDraft; onChange: Change }) {
  const format = formatOf(value);
  const usual = withFormat(value, format).score;
  return (
    <div className="stack">
      <div className="field" role="group" aria-label="What counts">
        <span aria-hidden="true">What counts</span>
        {/* An old section for time has no format of its own, and would turn into sets without one. */}
        <div className="wrap">{(['time', 'rounds', 'done'] as const).map((s) => <button key={s} type="button" className="chip" aria-pressed={value.score === s} onClick={() => onChange((old) => ({ ...old, format: formatOf(old), score: s }))}>{SCORES[s]}</button>)}</div>
      </div>
      <p className="muted detail">{value.score === usual ? 'This is the usual one for how it runs.' : `The usual one for how it runs is: ${SCORES[usual].toLowerCase()}.`}</p>
      <PageDone />
    </div>
  );
}
