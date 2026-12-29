import { useState, type FormEvent } from 'react';
import { aboutBenchmark, benchmarkLines, findBenchmarks, linesFor, readyBenchmarks, sectionOf, useBenchmarkResults, useBenchmarks, useSaveBenchmark, type Benchmark, type BenchmarkLine } from '../lib/benchmarks.ts';
import { useLibrary, usePeople, useTeams } from '../lib/data.ts';
import { today } from '../lib/days.ts';
import { isPhone, usePhone } from '../lib/device.ts';
import { explain } from '../lib/errors.ts';
import { dayText } from '../lib/records.ts';
import { compare, headOf, loggedText } from '../lib/scores.ts';
import { goneFrom, MOST_TAGS, tagsFrom, tagsIn, useTemplateActions } from '../lib/templates.ts';
import { usePartActions, type DaySave } from '../lib/training.ts';
import { newId, titleOf, type PartDraft } from '../lib/workout.ts';
import { Icon } from '../ui/Icon.tsx';
import { SearchField } from '../ui/SearchField.tsx';
import { CloseWith, Sheet, SheetHead, startsHere, useClose } from '../ui/Sheet.tsx';
import { Failed, Loading } from '../ui/State.tsx';
import { useToast } from '../ui/Toast.tsx';
import { LibraryHead, useOpened } from './Library.tsx';
import { choicesOf } from './plan/choices.ts';
import { NewSection } from './NewSection.tsx';
import { SendSheet } from './SendSheet.tsx';
import { useMember } from './Shell.tsx';
import { EditForm, WrittenSection } from './Templates.tsx';
import { FIND, Gone, TagsField } from './TemplatesSheet.tsx';

const YOURS = 'Yours';
const doers = (lines: BenchmarkLine[]) => new Set(lines.flatMap((l) => l.people.map((p) => p.userId))).size;
const about = (b: Benchmark) => { const says = aboutBenchmark(b.part); return !b.own ? says : `${YOURS}, ${/^[A-Z][a-z]/.test(says) ? says[0]!.toLowerCase() + says.slice(1) : says}`; };

/** Workouts to do again and compare: the own ones first, then the known ones. */
export function Benchmarks() {
  const me = useMember();
  const toast = useToast();
  const mine = useBenchmarks(me.workspaceId);
  const library = useLibrary(me.workspaceId);
  const results = useBenchmarkResults(me.workspaceId, null);
  const people = usePeople(me.workspaceId);
  const teams = useTeams(me.workspaceId);
  const { hide: archive } = useTemplateActions(me.workspaceId);
  const { saveDay } = usePartActions(me.workspaceId);
  const { open: openId, show, hide } = useOpened('/benchmarks');
  const [text, setText] = useState('');
  const [writing, setWriting] = useState(false);
  /** A tag, or the own ones. */
  const [only, setOnly] = useState<string | null>(null);
  const [doing, setDoing] = useState<'send' | 'edit' | null>(null);

  const needed = [mine, library, results, people, teams];
  const all = [...(mine.data ?? []), ...readyBenchmarks(library.data ?? [])];
  const members = people.data?.members ?? [];
  // Someone who left has no name to show.
  const lines = benchmarkLines((results.data ?? []).filter((r) => members.some((m) => m.user_id === r.user_id)));
  const found = findBenchmarks(all, text).filter((b) => !only || (only === YOURS ? b.own : b.tags.includes(only)));
  const open = all.find((b) => b.id === openId);
  const failed = (e: unknown) => toast({ text: explain(e) });
  const remove = (b: Benchmark) => archive.mutate({ id: b.id, hidden: true }, {
    onError: failed,
    onSuccess: () => { hide(); toast({ text: `${b.name} deleted`, undo: () => archive.mutate({ id: b.id, hidden: false }, { onError: failed }) }); },
  });
  const sent = (said: string, back: DaySave) => {
    setDoing(null);
    if (isPhone()) hide(); // An open sheet would keep Undo out of reach.
    toast({ text: said, undo: () => saveDay.mutate(back, { onError: failed }) });
  };
  const chips = [null, ...(mine.data?.length ? [YOURS] : []), ...tagsIn(all)];
  return (
    <>
      <LibraryHead action={<button type="button" className="btn" onClick={() => setWriting(true)}><Icon name="plus" />New benchmark</button>}><SearchField label="Find a benchmark" hint={FIND} value={text} onChange={setText} /></LibraryHead>
      {needed.some((q) => q.isError && !q.data) ? <Failed retry={() => needed.forEach((q) => void q.refetch())} /> : needed.some((q) => !q.data) ? <Loading /> : (
        <div className="library">
          <div className="template-list benchmark-list">
            <div className="chips" role="group" aria-label="Show">{chips.map((c) => <button key={c} type="button" className="chip" aria-pressed={only === c} onClick={() => setOnly(only === c ? null : c)}>{c ?? 'All'}</button>)}</div>
            <p className="hide" role="status">{found.length === 1 ? '1 benchmark' : `${found.length} benchmarks`}</p>
            <div className="rows">
              {found.map((b) => {
                const n = doers(linesFor(b, lines));
                return (
                  <button key={b.id} type="button" className="row template-row" aria-current={b.id === open?.id} onClick={() => show(b.id)}>
                    <span className="colors" aria-hidden="true"><i className={b.part.kind} /></span>
                    <span><b>{b.name}</b><span className="muted detail about">{about(b)}</span></span>
                    <span className="muted detail tags">{n ? `${n} did it` : 'Nobody yet'}</span>
                  </button>
                );
              })}
            </div>
            {!found.length && <div className="empty"><h3>No benchmark fits</h3><button type="button" className="btn quiet" onClick={() => { setText(''); setOnly(null); }}>Show all benchmarks</button></div>}
          </div>
          {open
            ? <Opened key={open.id} benchmark={open} lines={linesFor(open, lines)} names={new Map(members.map((m) => [m.user_id, m.name]))} gone={open.own ? goneFrom({ parts: [open.part] }, library.data!) : []} deleting={archive.isPending} onSend={() => setDoing('send')} onEdit={() => setDoing('edit')} onDelete={() => remove(open)} onClose={hide} />
            : <aside className="panel idle template-panel"><h2>Pick a benchmark</h2><p className="muted">You see the workout here, with everyone's best and last result.</p></aside>}
        </div>
      )}
      {writing && <NewSection what="benchmark" onSaved={(id) => { setWriting(false); show(id); }} onClose={() => setWriting(false)} />}
      {open && doing === 'edit' && <Sheet label="Name and tags" onClose={() => setDoing(null)}><SheetHead title="Name and tags" /><EditForm template={open} what="benchmark" taken={all} known={tagsIn(all)} /></Sheet>}
      {open && doing === 'send' && (
        <SendSheet verb="Add" what={open.name} sections={[sectionOf(open)]} first={today()} to={[]} choices={choicesOf(me.userId, members, teams.data)} onSent={sent} onClose={() => setDoing(null)} />
      )}
    </>
  );
}

type OpenedProps = { benchmark: Benchmark; lines: BenchmarkLine[]; names: Map<string, string>; gone: string[]; deleting: boolean; onSend: () => void; onEdit: () => void; onDelete: () => void; onClose: () => void };
/** A sheet over the list on phones, a panel beside it on desktop. */
function Opened(props: OpenedProps) {
  const { benchmark, onClose } = props;
  if (usePhone()) return <Sheet label={benchmark.name} className="full template-panel" onClose={onClose}><Inside {...props} /></Sheet>;
  return <aside className="panel template-panel" aria-label={benchmark.name}><CloseWith value={onClose}><Inside {...props} /></CloseWith></aside>;
}
function Inside({ benchmark: b, lines, names, gone, deleting, onSend, onEdit, onDelete }: OpenedProps) {
  const { unit } = useMember().settings;
  return (
    <>
      <SheetHead title={b.name} />
      <p className="muted detail">{[`${headOf(b.part)}.`, b.tags.join(', ')].filter(Boolean).join(' ')}</p>
      <Gone names={gone} />
      <WrittenSection letter="" part={b.part} />
      {!lines.length && <p className="muted">Nobody did it yet.</p>}
      {lines.map((l) => (
        <section key={l.id} aria-label={l.version || 'Everyone'}>
          <div className="between"><h3>{l.version || 'Everyone'}</h3><span className="muted detail">Best and last</span></div>
          <ul className="bests">
            {l.people.toSorted((x, y) => compare(l.score, l.better, x.best, y.best) || names.get(x.userId)!.localeCompare(names.get(y.userId)!)).map((p) => (
              <li key={p.userId}>
                <span><b>{names.get(p.userId)}</b> <span className="muted detail">{dayText(p.best.day)}</span></span>
                <span><b>{loggedText(p.best, unit)}</b> {p.before && <span className="muted detail">last {loggedText(p.now, unit)}</span>}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {b.own && <button type="button" className="btn quiet alert" disabled={deleting} onClick={onDelete}><Icon name="trash" size={18} />Delete</button>}
      <div className="template-actions">
        <button type="button" className="btn" onClick={onSend}>Add to the plan</button>
        {b.own && <button type="button" className="btn quiet" onClick={onEdit}>Name and tags</button>}
      </div>
    </>
  );
}

type SaveProps = { part: PartDraft; /** The saved section it is made from. */ from: string | null; onSaved: (id: string) => void; onClose: () => void };
/** Asks for a name and tags, and keeps the section to compare from then on. */
export function SaveBenchmark(props: SaveProps) {
  return <Sheet label="Save as a benchmark" onClose={props.onClose}><SheetHead title="Save as a benchmark" /><SaveForm {...props} /></Sheet>;
}
function SaveForm({ part, from, onSaved }: SaveProps) {
  const me = useMember();
  const toast = useToast();
  const close = useClose();
  const { data: mine = [] } = useBenchmarks(me.workspaceId);
  const save = useSaveBenchmark(me.workspaceId);
  const [id] = useState(newId);
  const [name, setName] = useState(() => titleOf(part));
  const [text, setText] = useState('');
  const all = [...mine, ...readyBenchmarks([])];
  const known = tagsIn(all);
  const tags = tagsFrom(text, known);
  const said = name.trim();
  const taken = all.some((b) => b.id !== id && b.name.toLowerCase() === said.toLowerCase());
  function submit(e: FormEvent) {
    e.preventDefault();
    save.mutate({ id, name: said, tags, part, from }, { onSuccess: () => { onSaved(id); toast({ text: `${said} is saved in your benchmarks` }); close(); } });
  }
  return (
    <form className="stack" onSubmit={submit}>
      <label className="field">Name<input ref={startsHere} className="in" value={name} onChange={(e) => setName(e.target.value)} onFocus={(e) => e.target.select()} maxLength={80} autoComplete="off" /></label>
      {taken ? <p className="detail" role="status">Another benchmark has this name. Choose a different one.</p> : <p className="muted detail">{headOf(part)}. Results are compared every time someone does it again.</p>}
      <TagsField text={text} known={known} onChange={setText} />
      {save.isError && <p className="alert detail" role="alert">{explain(save.error)}</p>}
      <button type="submit" className="btn wide tall" disabled={!said || taken || tags.length > MOST_TAGS || save.isPending}>Save the benchmark</button>
    </form>
  );
}
