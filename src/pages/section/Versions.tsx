import { addVersion, changeVersion, hasVersions, MAIN, MOST_VERSIONS, removeVersion, versionsOf } from '../../lib/versions.ts';
import type { Part, PartDraft } from '../../lib/workout.ts';
import { Icon } from '../../ui/Icon.tsx';
import { PageDone } from '../../ui/PagedSheet.tsx';
import { Segment } from '../../ui/Segment.tsx';
import { useToast } from '../../ui/Toast.tsx';
import type { Change } from './Settings.tsx';
import './versions.css';

type Has = Pick<Part, 'items' | 'versions'>;
/** The versions of a section next to each other, to choose one. */
export function VersionTabs({ part, value, onChange }: { part: Has; value: string; onChange: (id: string) => void }) {
  return <div className="versions"><Segment label="Version" options={versionsOf(part).map((v, i) => ({ value: v.id, name: v.name || `Version ${i + 1}` }))} value={value} onChange={onChange} /></div>;
}
/** "Only one", or the names of all of them. */
export const versionsLine = (part: Has) => (hasVersions(part) ? versionsOf(part).map((v) => v.name).join(', ') : 'Only one');

const NAMES = ['Easier', 'Harder', 'Beginner', 'Intermediate', 'Advanced'];
type Props = { value: PartDraft; /** The id of the one that is open, here and in the day. */ version: string; onVersion: (id: string) => void; onChange: Change };

/** Names the versions of a section and says who each one is for. Their exercises are written in the day. */
export function VersionsPage({ value, version, onVersion, onChange }: Props) {
  const toast = useToast();
  const all = versionsOf(value);
  const now = all.find((v) => v.id === version) ?? all[0]!;
  const set = (words: { name?: string; about?: string }) => onChange((old) => changeVersion(old, now.id, words));
  const free = NAMES.filter((n) => !all.some((v) => v.name.trim().toLowerCase() === n.toLowerCase()));
  function add() {
    const { versions } = addVersion(value);
    onChange((old) => ({ ...old, versions }));
    onVersion(versions!.at(-1)!.id);
  }
  function remove() {
    const { versions } = value;
    onChange((old) => removeVersion(old, now.id));
    onVersion(MAIN);
    toast({ text: `${now.name || 'The version'} deleted. Results stay`, undo: () => onChange((old) => ({ ...old, versions })) });
  }
  return (
    <div className="stack">
      {hasVersions(value) ? (
        <>
          <VersionTabs part={value} value={now.id} onChange={onVersion} />
          <label className="field">Name<input className="in" value={now.name} onChange={(e) => set({ name: e.target.value })} maxLength={40} autoComplete="off" /></label>
          {now.id !== MAIN && free.length > 0 && <div className="wrap" role="group" aria-label="Names to pick">{free.map((n) => <button key={n} type="button" className="chip" onClick={() => set({ name: n })}>{n}</button>)}</div>}
          <label className="field">Who it is for<input className="in" value={now.about} onChange={(e) => set({ about: e.target.value })} maxLength={200} autoComplete="off" placeholder="New to barbells, or coming back after a break" /></label>
          <p className="muted detail">The exercises of this version are in the day, behind this sheet. All versions share the score and how it runs.</p>
        </>
      ) : <p className="muted">Everyone does the same exercises. Add a version when some people need easier or harder ones. Each person picks theirs before they start.</p>}
      <div className="wrap">
        {all.length < MOST_VERSIONS && <button type="button" className="btn quiet" onClick={add}><Icon name="plus" size={18} />Add a version</button>}
        {now.id !== MAIN && <button type="button" className="btn quiet alert" onClick={remove}><Icon name="trash" size={18} />Delete this one</button>}
      </div>
      <PageDone />
    </div>
  );
}
