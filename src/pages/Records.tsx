import { useState, type ReactNode } from 'react';
import { benchmarkLines, isNewBest, useBenchmarkResults, type BenchmarkLine, type Doer } from '../lib/benchmarks.ts';
import { useLibrary } from '../lib/data.ts';
import { monday, today } from '../lib/days.ts';
import { useRecords } from '../lib/history.ts';
import { dayText, groupOf, GROUPS, isNew, linesOf, recordText, recordTitle, sinceLast, type Group, type RecordLine } from '../lib/records.ts';
import { loggedText, sinceText } from '../lib/scores.ts';
import type { Exercise } from '../lib/types.ts';
import { Icon } from '../ui/Icon.tsx';
import { SearchField } from '../ui/SearchField.tsx';
import { Failed } from '../ui/State.tsx';
import { Waiting } from '../ui/Waiting.tsx';
import { BenchmarkSheet } from './BenchmarkSheet.tsx';
import { AddRecord, RecordSheet } from './RecordSheet.tsx';
import { useMember } from './Shell.tsx';
import './records.css';

const SEARCH_PAST = 10;
type Shown = RecordLine & { exercise: Exercise; title: string };
export type Compared = BenchmarkLine & { mine: Doer; title: string };
/** A record or a benchmark, as the list shows it. */
type Row = { id: string; group: Group; title: string; words: string; isNew: boolean; day: string; result: string; since: string; onOpen: () => void };

/** Everything someone can do best, in groups. `head` gets the button that adds one. */
export function Records({ userId, head }: { userId: string; head: (add: ReactNode) => ReactNode }) {
  const me = useMember();
  const { unit } = me.settings;
  const library = useLibrary(me.workspaceId);
  const records = useRecords(me.userId, me.workspaceId, userId);
  const results = useBenchmarkResults(me.workspaceId, userId);
  const [open, setOpen] = useState<Shown | 'new' | null>(null);
  const [compared, setCompared] = useState<Compared | null>(null);
  const [typed, setTyped] = useState('');
  const exercises = new Map(library.data?.map((e) => [e.id, e]));
  const lines = linesOf(records.data ?? []).flatMap((l): Shown[] => { const exercise = exercises.get(l.exerciseId); return exercise ? [{ ...l, exercise, title: recordTitle(exercise.name, l.key, unit) }] : []; });
  const benchmarks = benchmarkLines(results.data ?? []).map((l): Compared => ({ ...l, mine: l.people[0]!, title: [l.name, l.version].filter(Boolean).join(', ') }));
  const rows: Row[] = [
    ...lines.map((l): Row => ({ id: l.id, group: groupOf(l.key, l.exercise), title: l.title, words: [l.title, ...l.exercise.synonyms].join(' ').toLowerCase(), isNew: isNew(l), day: l.now.day, result: recordText(l.key, l.now.value, unit), since: l.before ? sinceLast(l, unit) : '', onOpen: () => setOpen(l) })),
    ...benchmarks.map((l): Row => ({ id: l.id, group: 'benchmarks', title: l.title, words: l.title.toLowerCase(), isNew: isNewBest(l, l.mine, monday(today())), day: l.mine.now.day, result: loggedText(l.mine.now, unit), since: l.mine.before ? sinceText(l.score, l.mine.now, l.mine.before, unit) : '', onOpen: () => setCompared(l) })),
  ];
  const words = rows.length > SEARCH_PAST ? typed.toLowerCase().split(/\s+/).filter(Boolean) : [];
  const found = rows.filter((r) => words.every((w) => r.words.includes(w)));
  const failed = [records, library].some((q) => q.isError && !q.data);
  // Records are on the phone without a connection, so they don't wait for benchmarks. Only an empty list does.
  const ready = Boolean(records.data && library.data) && (lines.length > 0 || !results.isLoading);
  const saves = { library: library.data ?? [], add: records.add, remove: records.remove, userId };
  return (
    <>
      <section className="records" aria-label="Records">
        {head(rows.length > 0 && <button type="button" className="chip" onClick={() => setOpen('new')}><Icon name="plus" size={20} />Add<span className="hide"> a record</span></button>)}
        {failed ? <Failed retry={() => { void records.refetch(); void library.refetch(); }} /> : !ready ? <Waiting of={[records, library, results]} /> : !rows.length ? (
          <div className="empty">
            <p className="muted">{userId === me.userId ? 'Your best lifts, times and distances show up here, with how they change.' : 'No records yet.'}</p>
            <button type="button" className="btn" onClick={() => setOpen('new')}>{userId === me.userId ? 'Add your first record' : 'Add their first record'}</button>
          </div>
        ) : (
          <>
            {rows.length > SEARCH_PAST && <SearchField label="Search records" value={typed} onChange={setTyped} />}
            {!found.length && <p className="muted" role="status">No record with “{typed.trim()}”.</p>}
            {GROUPS.map(({ id, name }) => {
              const all = found.filter((r) => r.group === id);
              return all.length > 0 && (
                <div key={id}>
                  <h3>{name}</h3>
                  <ul>
                    {all.map((r) => (
                      <li key={r.id}>
                        <button type="button" onClick={r.onOpen}>
                          <span><b>{r.title}</b> <span className="muted detail">{r.isNew ? 'New this week' : dayText(r.day)}</span></span>
                          <span><b>{r.result}</b> {r.since && <span className="muted detail">{r.since}</span>}</span>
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
        {ready && results.isError && !results.data && <p className="muted detail">Benchmarks didn't load. <button type="button" className="see small" onClick={() => void results.refetch()}>Try again</button></p>}
      </section>
      {compared && <BenchmarkSheet line={compared} onClose={() => setCompared(null)} />}
      {open === 'new' && <AddRecord {...saves} lines={lines} onClose={() => setOpen(null)} />}
      {/* After the last result is deleted the old line stays in the sheet while it closes. */}
      {open && open !== 'new' && <RecordSheet {...saves} line={lines.find((l) => l.id === open.id) ?? open} exercise={open.exercise} title={open.title} onClose={() => setOpen(null)} />}
    </>
  );
}
