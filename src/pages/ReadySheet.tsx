import { useState } from 'react';
import { useLibrary } from '../lib/data.ts';
import { aboutBenchmark, findBenchmarks, sectionOf, useBenchmarks } from '../lib/benchmarks.ts';
import { READY, type Ready } from '../lib/ready.ts';
import type { Loose } from '../lib/spread.ts';
import { aboutOf, findTemplates, goneFrom, KIND_NAMES, useTemplates } from '../lib/templates.ts';
import { Icon } from '../ui/Icon.tsx';
import { Sheet, SheetHead } from '../ui/Sheet.tsx';
import { Failed, Loading } from '../ui/State.tsx';
import { useMember } from './Shell.tsx';
import { Gone } from './TemplatesSheet.tsx';
import './section.css';

/** Known tests, added to a section the coach can still change. */
export function ReadySheet({ title, all, onPick, onClose }: { title: string; all: Ready[]; onPick: (ready: Ready) => void; onClose: () => void }) {
  return (
    <Sheet label={title} className="full" onClose={onClose}>
      <SheetHead title={title} />
      <div className="ready">{all.map((r) => <Row key={r.name} name={r.name} about={r.about} onPick={() => onPick(r)} />)}</div>
    </Sheet>
  );
}

function Row({ name, about, gone = [], onPick }: { name: string; about: string; gone?: string[]; onPick: () => void }) {
  return <button type="button" onClick={onPick}><span><b>{name}</b><span className="muted detail">{about}</span><Gone names={gone} /></span><Icon name="plus" size={20} /></button>;
}

type LibraryProps = {
  onSections: (parts: Loose[]) => void;
  onReady: (ready: Ready) => void;
  /** Saves the open day. Left out when it is empty. */
  onKeep: (() => void) | undefined;
  onClose: () => void;
};
/** Everything that can go into a day at once: the coach's own templates and benchmarks first, then the known workouts. */
export function LibrarySheet({ onSections, onReady, onKeep, onClose }: LibraryProps) {
  const me = useMember();
  const { data, isError, refetch } = useTemplates(me.workspaceId);
  const benchmarks = useBenchmarks(me.workspaceId);
  const { data: library } = useLibrary(me.workspaceId);
  const [text, setText] = useState('');
  const [only, setOnly] = useState<string | null>(null);
  const mine = (['section', 'day'] as const).map((k) => ({ name: KIND_NAMES[k], rows: (data ?? []).filter((t) => t.kind === k) }));
  const yours = { name: 'Your benchmarks', rows: benchmarks.data ?? [] };
  const names = [...mine, yours, ...READY.map((g) => ({ name: g.name, rows: g.all }))].filter((g) => g.rows.length).map((g) => g.name);
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  const fits = (r: Ready) => { const all = `${r.name} ${r.about} ${r.moves.map((m) => m[0]).join(' ')}`.toLowerCase(); return words.every((w) => all.includes(w)); };
  const groups = [
    ...mine.map(({ name, rows }) => ({ name, rows: findTemplates(rows, text).map((t) => <Row key={t.id} name={t.name} about={aboutOf(t)} gone={library && goneFrom(t, library)} onPick={() => onSections(t.parts)} />) })),
    { name: yours.name, rows: findBenchmarks(yours.rows, text).map((b) => <Row key={b.id} name={b.name} about={aboutBenchmark(b.part)} onPick={() => onSections([sectionOf(b)])} />) },
    // The exercises of a known workout come from the coach's own library, so that has to be here first.
    ...READY.map(({ name, all }) => ({ name, rows: library ? all.filter(fits).map((r) => <Row key={r.name} name={r.name} about={r.about} onPick={() => onReady(r)} />) : [] })),
  ].filter((g) => g.rows.length && (!only || g.name === only));
  return (
    <Sheet label="From your library" className="full" onClose={onClose}>
      <SheetHead title="From your library" />
      <div className="ready from-library">
        <input type="search" className="in" aria-label="Find in your library" placeholder="Name or exercise" value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" />
        <div className="chips" role="group" aria-label="Show">{[null, ...names].map((n) => <button key={n} type="button" className="chip" aria-pressed={only === n} onClick={() => setOnly(n)}>{n ?? 'All'}</button>)}</div>
        {(isError && !data) || (benchmarks.isError && !benchmarks.data) ? <Failed retry={() => { void refetch(); void benchmarks.refetch(); }} /> : (!data || !benchmarks.data) && <Loading />}
        {groups.map((g) => <section key={g.name} aria-label={g.name}><h3>{g.name}</h3>{g.rows}</section>)}
        {!groups.length && data && benchmarks.data && library && <p className="muted">Nothing has that in it.</p>}
        {onKeep && <button type="button" className="btn quiet" onClick={onKeep}><Icon name="library" size={20} />Save this day as a template</button>}
      </div>
    </Sheet>
  );
}
