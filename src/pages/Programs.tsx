import { Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { usePeople } from '../lib/data.ts';
import { usePrograms, useStarts } from '../lib/programHooks.ts';
import { aboutProgram, whoLine } from '../lib/programs.ts';
import { Icon } from '../ui/Icon.tsx';
import { Failed, Loading } from '../ui/State.tsx';
import { LibraryHead } from './Library.tsx';
import { NEW, ProgramForm } from './ProgramForm.tsx';
import './programs.css';
import { useMember } from './Shell.tsx';

/** Every program of the coach, with who is on it. */
export function Programs() {
  const me = useMember();
  const navigate = useNavigate();
  const programs = usePrograms(me.workspaceId);
  const starts = useStarts(me.workspaceId, null);
  const people = usePeople(me.workspaceId);
  const [archived, setArchived] = useState(false);
  const [text, setText] = useState('');
  const [making, setMaking] = useState(false);
  const needed = [programs, starts, people];
  const all = programs.data ?? [];
  const old = all.some((p) => p.archived_at);
  // Bringing the last one back leaves nothing behind the chip.
  const showOld = archived && old;
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  const listed = all.filter((p) => Boolean(p.archived_at) === showOld);
  const found = listed.filter((p) => { const said = `${p.name} ${p.level}`.toLowerCase(); return words.every((w) => said.includes(w)); });
  const names = new Map(people.data?.members.map((m) => [m.user_id, m.user_id === me.userId ? 'Me' : m.name]));
  return (
    <>
      <LibraryHead action={<button type="button" className="btn" onClick={() => setMaking(true)}><Icon name="plus" />New program</button>}>
        {all.length > 0 && <div className="template-finder"><Icon name="search" /><input type="search" className="in" aria-label="Find a program" placeholder="Find a program" value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" /></div>}
      </LibraryHead>
      {needed.some((q) => q.isError && !q.data) ? <Failed retry={() => needed.forEach((q) => void q.refetch())} /> : needed.some((q) => !q.data) ? <Loading /> : !all.length ? (
        <div className="empty">
          <h2>No programs yet</h2>
          <p className="muted">A program is written as Day 1, Day 2 and so on. Write it once, and give it to anyone on any day.</p>
        </div>
      ) : (
        <>
          {old && (
            <div className="chips program-chips" role="group" aria-label="Show">
              <button type="button" className="chip" aria-pressed={!showOld} onClick={() => setArchived(false)}>In use</button>
              <button type="button" className="chip" aria-pressed={showOld} onClick={() => setArchived(true)}>Archived</button>
            </div>
          )}
          <ul className="rows programs">
            {found.map((p) => (
              <li key={p.id}>
                <Link to="/programs/$id" params={{ id: p.id }} className="row">
                  <span><b>{p.name}</b><span className="muted detail">{aboutProgram(p)}</span></span>
                  <span className="for">{p.level}</span>
                  <span className="who-on">{whoLine(starts.data!.filter((s) => s.program_id === p.id), names)}</span>
                  <Icon name="right" size={18} />
                </Link>
              </li>
            ))}
          </ul>
          {!found.length && <p className="muted" role="status">{listed.length ? 'No program has that in its name.' : 'All your programs are archived.'}</p>}
        </>
      )}
      {making && <ProgramForm title="New program" button="Write its days" start={NEW} parts={[]} onSaved={(id) => void navigate({ to: '/programs/$id', params: { id } })} onClose={() => setMaking(false)} />}
    </>
  );
}
