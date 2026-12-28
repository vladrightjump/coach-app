import { useState, type ReactNode } from 'react';
import { useLibrary } from '../lib/data.ts';
import { useRecords } from '../lib/history.ts';
import { dayText, groupOf, GROUPS, isNew, linesOf, recordText, recordTitle, sinceLast, type RecordLine } from '../lib/records.ts';
import type { Exercise } from '../lib/types.ts';
import { Icon } from '../ui/Icon.tsx';
import { Failed, Loading } from '../ui/State.tsx';
import { AddRecord, RecordSheet } from './RecordSheet.tsx';
import { useMember } from './Shell.tsx';
import './records.css';

const SEARCH_PAST = 10;
type Shown = RecordLine & { exercise: Exercise; title: string };

/** Everything someone can do best, in groups. `head` gets the button that adds one. */
export function Records({ userId, head }: { userId: string; head: (add: ReactNode) => ReactNode }) {
  const me = useMember();
  const { unit } = me.settings;
  const library = useLibrary(me.workspaceId);
  const records = useRecords(me.userId, me.workspaceId, userId);
  const [open, setOpen] = useState<Shown | 'new' | null>(null);
  const [typed, setTyped] = useState('');
  const exercises = new Map(library.data?.map((e) => [e.id, e]));
  const lines = linesOf(records.data ?? []).flatMap((l): Shown[] => { const exercise = exercises.get(l.exerciseId); return exercise ? [{ ...l, exercise, title: recordTitle(exercise.name, l.key, unit) }] : []; });
  const words = lines.length > SEARCH_PAST ? typed.toLowerCase().split(/\s+/).filter(Boolean) : [];
  const found = lines.filter((l) => { const text = [l.title, ...l.exercise.synonyms].join(' ').toLowerCase(); return words.every((w) => text.includes(w)); });
  const failed = [records, library].some((q) => q.isError && !q.data);
  const ready = Boolean(records.data && library.data);
  const saves = { library: library.data ?? [], add: records.add, remove: records.remove, userId };
  return (
    <>
      <section className="records" aria-label="Records">
        {head(lines.length > 0 && <button type="button" className="chip" onClick={() => setOpen('new')}><Icon name="plus" size={20} />Add<span className="hide"> a record</span></button>)}
        {failed ? <Failed retry={() => { void records.refetch(); void library.refetch(); }} /> : !ready ? <Loading /> : !lines.length ? (
          <div className="empty">
            <p className="muted">{userId === me.userId ? 'Your best lifts, times and distances show up here, with how they change.' : 'No records yet.'}</p>
            <button type="button" className="btn" onClick={() => setOpen('new')}>{userId === me.userId ? 'Add your first record' : 'Add their first record'}</button>
          </div>
        ) : (
          <>
            {lines.length > SEARCH_PAST && <input type="search" className="in" aria-label="Search records" placeholder="Search records" value={typed} onChange={(e) => setTyped(e.target.value)} />}
            {!found.length && <p className="muted" role="status">No record with “{typed.trim()}”.</p>}
            {/* Benchmarks are the last group, and have results of whole sections. */}
            {GROUPS.map(({ id, name }) => {
              const all = found.filter((l) => groupOf(l.key, l.exercise) === id);
              return all.length > 0 && (
                <div key={id}>
                  <h3>{name}</h3>
                  <ul>
                    {all.map((l) => (
                      <li key={l.id}>
                        <button type="button" onClick={() => setOpen(l)}>
                          <span><b>{l.title}</b> <span className="muted detail">{isNew(l) ? 'New this week' : dayText(l.now.day)}</span></span>
                          <span><b>{recordText(l.key, l.now.value, unit)}</b> {l.before && <span className="muted detail">{sinceLast(l, unit)}</span>}</span>
                          <Icon name="right" size={20} />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </>
        )}
      </section>
      {open === 'new' && <AddRecord {...saves} lines={lines} onClose={() => setOpen(null)} />}
      {/* After the last result is deleted the old line stays in the sheet while it closes. */}
      {open && open !== 'new' && <RecordSheet {...saves} line={lines.find((l) => l.id === open.id) ?? open} exercise={open.exercise} title={open.title} onClose={() => setOpen(null)} />}
    </>
  );
}
