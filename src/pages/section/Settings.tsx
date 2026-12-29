import { useState, type ReactNode } from 'react';
import { useTeams, type Team } from '../../lib/data.ts';
import { dayNumber, shortWeekday, weekday } from '../../lib/days.ts';
import { formatOf } from '../../lib/format.ts';
import { plain } from '../../lib/rich.ts';
import { SECTIONS, type SectionKind } from '../../lib/types.ts';
import { scoreLine } from '../../lib/scores.ts';
import { alsoLine } from '../../lib/shared.ts';
import { isEmpty, ownName, titleOf, type PartDraft } from '../../lib/workout.ts';
import { Icon } from '../../ui/Icon.tsx';
import { KindPicker } from '../../ui/KindPicker.tsx';
import { PagedSheet, PageDone } from '../../ui/PagedSheet.tsx';
import { Stepper } from '../../ui/Roll.tsx';
import { SettingRow } from '../../ui/SettingRow.tsx';
import { useClose } from '../../ui/Sheet.tsx';
import { useMember } from '../Shell.tsx';
import { AlsoForPage } from './AlsoFor.tsx';
import { MediaPage } from './Media.tsx';
import { ScorePage } from './Score.tsx';
import { TipsPage } from './Tips.tsx';
import { versionsLine, VersionsPage } from './Versions.tsx';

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
  first?: boolean;
  last?: boolean;
  /** What the day after is called, for a copy. */
  next?: string;
  onChange: Change;
  /** The version whose exercises are open in the day. */
  version: string;
  onVersion: (id: string) => void;
  /** What can be done with it. Left out where the section stands alone. */
  onMove?: (by: -1 | 1) => void;
  onCopy?: () => void;
  /** Saves it as a template. */
  onKeep?: () => void;
  /** Saves it as a workout to compare. Left out when that can't be. */
  onBenchmark?: () => void;
  onDelete?: () => void;
  onClose: () => void;
};
const nameOfKind = (kind: SectionKind) => SECTIONS.find((k) => k.id === kind)!.name;
/** A setting with a page of its own. `now` says what is set in a few words, or null when it doesn't fit this section. */
type Page = Pick<SettingsProps, 'value' | 'fresh' | 'onChange' | 'version' | 'onVersion'> & { teams: Team[] };
type Line = { name: string; now: (value: PartDraft, teams: Team[]) => string | null; page: (props: Page) => ReactNode };
const LINES: Line[] = [
  // What a test asks for doesn't fit another kind.
  { name: 'Kind', now: (value) => (value.kind === 'test' ? null : nameOfKind(value.kind)), page: (props) => <KindPage {...props} /> },
  // The exercises of a test have their own results, unless it is one workout.
  { name: 'Score', now: (value) => (value.kind !== 'test' || formatOf(value) ? scoreLine(value) : null), page: ({ value, onChange }) => <ScorePage value={value} onChange={onChange} /> },
  { name: 'Tips for them', now: (value) => plain(value.tips ?? '').trim().split('\n')[0] || 'None', page: ({ value, onChange }) => <TipsPage value={value} onChange={onChange} /> },
  { name: 'Pictures and videos', now: (value) => String(value.media?.length || 'None'), page: ({ value, onChange }) => <MediaPage value={value} onChange={onChange} /> },
  { name: 'Versions', now: versionsLine, page: (props) => <VersionsPage {...props} /> },
  { name: 'Also for', now: alsoLine, page: (props) => <AlsoForPage {...props} /> },
];

function KindPage({ value, fresh, onChange }: Page) {
  return (
    <div className="stack kind-page">
      {value.kind !== 'test' && <KindPicker start={value.kind} onChange={(kind) => onChange((old) => ({ ...old, kind, ...(fresh && old.minutes === MINUTES[old.kind] ? { minutes: MINUTES[kind] } : {}) }))} />}
      <PageDone />
    </div>
  );
}

/** Everything about a section that isn't an exercise. */
export function SectionSheet(props: SettingsProps) {
  const { value, fresh, onChange, version, onVersion, onClose } = props;
  const { data: teams = [] } = useTeams(useMember().workspaceId);
  const title = titleOf(value);
  const pages = Object.fromEntries(LINES.map(({ name, page }) => [name, { title: name, content: page({ value, fresh, onChange, version, onVersion, teams }) }]));
  return <PagedSheet title={title} label={`${title} settings`} pages={pages} guard={false} onClose={onClose}><Settings {...props} teams={teams} /></PagedSheet>;
}

function Settings({ value, days, first, last, next, onChange, onMove, onCopy, onKeep, onBenchmark, onDelete, teams }: SettingsProps & { teams: Team[] }) {
  const close = useClose();
  const set = (patch: Partial<PartDraft>) => onChange((old) => ({ ...old, ...patch }));
  const [name, setName] = useState(() => ownName(value));
  const then = (act: () => void) => () => { act(); close(); };
  const lines = LINES.flatMap((l) => { const now = l.now(value, teams); return now === null ? [] : [<SettingRow key={l.name} name={l.name} value={now} page={l.name} />]; });
  return (
    <div className="stack section-settings">
      <label className="field">Name<input className="in" value={name} onChange={(e) => { setName(e.target.value); set({ name: e.target.value }); }} placeholder={nameOfKind(value.kind)} maxLength={80} autoComplete="off" enterKeyHint="done" onKeyDown={(e) => { if (e.key === 'Enter') close(); }} /></label>
      <div className="between"><b>Minutes</b><Stepper label="minutes" value={value.minutes ?? 0} onChange={(v) => set({ minutes: Math.round(v) || null })} step={5} min={0} max={600} /></div>
      <div className="between"><span><b>Effort</b><small className="muted detail effort">{EFFORTS[value.effort ?? 0]}</small></span><Stepper label="effort" value={value.effort ?? 0} onChange={(v) => set({ effort: Math.round(v) || null })} step={1} min={0} max={10} /></div>
      {days.length > 0 && (
        <fieldset className="pickday"><legend>Day</legend>
          {days.map((d) => <button key={d} type="button" aria-pressed={d === value.day} aria-label={weekday(d)} onClick={then(() => set({ day: d }))}><small>{shortWeekday(d)}</small><b>{dayNumber(d)}</b></button>)}
        </fieldset>
      )}
      {lines.length > 0 && <div>{lines}</div>}
      <div className="wrap section-acts">
        {/* A finger or a mouse drags the section by its handle, so these show up only for the keyboard and a screen reader. */}
        {onMove && !first && <button type="button" className="btn quiet by-key" onClick={then(() => onMove(-1))}><Icon name="up" size={18} />Move up</button>}
        {onMove && !last && <button type="button" className="btn quiet turn by-key" onClick={then(() => onMove(1))}><Icon name="up" size={18} />Move down</button>}
        {onCopy && <button type="button" className="btn quiet" disabled={isEmpty(value)} onClick={then(onCopy)}><Icon name="copy" size={18} />Copy to {next}</button>}
        {onKeep && <button type="button" className="btn quiet" disabled={isEmpty(value)} onClick={onKeep}><Icon name="library" size={18} />Save as a template</button>}
        {onBenchmark && <button type="button" className="btn quiet" disabled={isEmpty(value)} onClick={onBenchmark}><Icon name="score" size={18} />Save as a benchmark</button>}
        {onDelete && <button type="button" className="btn quiet alert" onClick={onDelete}><Icon name="trash" size={18} />Delete</button>}
      </div>
    </div>
  );
}
