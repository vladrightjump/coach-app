import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useLibrary } from '../../lib/data.ts';
import { useRecords } from '../../lib/history.ts';
import { recordKey, usualKeys } from '../../lib/records.ts';
import { goalOf, testFrom } from '../../lib/test.ts';
import type { Exercise } from '../../lib/types.ts';
import { scheme, type From, type Item } from '../../lib/workout.ts';
import { ExerciseSearch } from '../../ui/ExerciseSearch.tsx';
import { Icon } from '../../ui/Icon.tsx';
import { Sheet, SheetHead, useClose } from '../../ui/Sheet.tsx';
import { Failed, Loading } from '../../ui/State.tsx';
import { useMember } from '../Shell.tsx';

type Some = Pick<Exercise, 'id' | 'name' | 'measure'>;
type Props = { item: Item; exercise: Exercise | undefined; onPick: (from: From) => void };
const nameOf = (key: string) => scheme({ sets: null, reps: key.split('|')[1]!, test: goalOf(key) });

/** Which record a percentage counts from: one of the exercise itself first, then what people have, then any other. */
export function RecordPicker({ onClose, ...props }: Props & { onClose: () => void }) {
  // Inside the colored card it would take the colors of the card.
  return createPortal(<Sheet label="Count from which record?" className="full" onClose={onClose}><SheetHead title="Count from which record?" /><Choices {...props} /></Sheet>, document.body);
}

function Choices({ item, exercise, onPick }: Props) {
  const me = useMember();
  const close = useClose();
  const library = useLibrary(me.workspaceId);
  const records = useRecords(me.userId, me.workspaceId, null);
  const [other, setOther] = useState<Some | null>(null);
  if ([library, records].some((q) => q.isError && !q.data)) return <Failed retry={() => { void library.refetch(); void records.refetch(); }} />;
  if (!library.data || !records.data) return <Loading />;

  const byId = new Map(library.data.map((e) => [e.id, e]));
  /** How many people have each record. */
  const have = new Map<string, Set<string>>();
  // One at a certain weight is a result of its own, and nobody plans a part of it.
  for (const r of records.data.filter((x) => x.key.endsWith('||'))) { const id = `${r.exercise_id} ${r.key}`; have.set(id, (have.get(id) ?? new Set()).add(r.user_id)); }
  const pick = (e: Some, key: string) => { onPick({ exercise_id: e.id, name: e.name, key }); close(); };
  const keysOf = (e: Some) => [...new Set([...usualKeys(e), ...[...have.keys()].filter((id) => id.startsWith(`${e.id} `)).map((id) => id.slice(e.id.length + 1))])];
  const own: Some = exercise ?? { id: item.exercise_id, name: item.name, measure: 'weight_reps' };
  const row = (e: Some, key: string, named = false) => {
    const many = have.get(`${e.id} ${key}`)?.size ?? 0;
    const chosen = item.from?.exercise_id === e.id && item.from.key === key;
    return (
      <button key={`${e.id} ${key}`} type="button" aria-pressed={chosen} onClick={() => pick(e, key)}>
        <span><b>{named ? `${e.name}, ${nameOf(key).replace(/^./, (c) => c.toLowerCase())}` : nameOf(key)}</b><span className="muted detail">{many ? `${many} ${many === 1 ? 'person has' : 'people have'} it` : 'Nobody has it yet, so the app asks for it'}</span></span>
        {chosen && <Icon name="check" size={20} />}
      </button>
    );
  };
  const shown = [own, ...(other && other.id !== own.id ? [other] : [])];
  const theirs = [...have].map(([id, people]) => ({ exercise: byId.get(id.slice(0, id.indexOf(' '))), key: id.slice(id.indexOf(' ') + 1), people: people.size }))
    .flatMap(({ exercise: e, ...r }) => (e && !shown.some((s) => s.id === e.id) ? [{ exercise: e, ...r }] : []))
    .sort((a, b) => b.people - a.people || a.exercise.name.localeCompare(b.exercise.name) || a.key.localeCompare(b.key));
  return (
    <div className="ready record-picker">
      <ExerciseSearch library={library.data} label="Another exercise or distance" example="Run 3000 m" unit={me.settings.unit} make={testFrom}
        onPick={(e, line) => { if (line.reps) pick(e, recordKey({ ...testFrom(e, line), kg: null, test: testFrom(e, line).test! })); else setOther(e); }} />
      {shown.toReversed().map((e) => <section key={e.id} aria-label={e.name}><h3>{e.name}</h3>{keysOf(e).map((key) => row(e, key))}</section>)}
      {theirs.length > 0 && <section aria-label="Other records people have"><h3>Other records people have</h3>{theirs.map((r) => row(r.exercise, r.key, true))}</section>}
    </div>
  );
}
