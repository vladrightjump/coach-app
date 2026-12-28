import { useQueryClient } from '@tanstack/react-query';
import { useDeferredValue, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { recheckVideos, useLibrary } from '../lib/data.ts';
import { buildIndex, search } from '../lib/search.ts';
import { KINDS, type Exercise, type Kind } from '../lib/types.ts';
import { thumbnail } from '../lib/youtube.ts';
import { Icon } from '../ui/Icon.tsx';
import { Failed, Loading } from '../ui/State.tsx';
import { ExerciseForm } from './ExerciseForm.tsx';
import { ExercisePanel } from './ExercisePanel.tsx';
import { useMember } from './Shell.tsx';

const PAGE = 40;
const NONE: Exercise[] = [];
export const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function Exercises() {
  const me = useMember();
  const coach = me.role === 'coach';
  const library = useLibrary(me.workspaceId);
  const client = useQueryClient();
  const [text, setText] = useState('');
  const [kind, setKind] = useState<Kind | null>(null);
  const [equipment, setEquipment] = useState('');
  const [onlyVideo, setOnlyVideo] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const [openId, setOpenId] = useState<string | null>(null);
  const [form, setForm] = useState<{ exercise: Exercise | null; name: string } | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const query = useDeferredValue(text);

  const all = library.data ?? NONE;
  const index = useMemo(() => buildIndex(all), [all]);
  const kit = useMemo(() => [...new Set(all.map((e) => e.equipment).filter(Boolean))].sort(), [all]);
  const found = useMemo(
    () => search(index, query).filter((e) => (!kind || e.kind === kind) && (!equipment || e.equipment === equipment) && (!onlyVideo || e.hasVideo)),
    [index, query, kind, equipment, onlyVideo],
  );
  const open = all.find((e) => e.id === openId) ?? null;

  const checked = useRef(false);
  useEffect(() => {
    if (!coach || !library.data || checked.current) return;
    checked.current = true;
    recheckVideos(library.data)
      .then((changed) => (changed ? client.invalidateQueries({ queryKey: ['library', me.workspaceId] }) : undefined))
      .catch((e: unknown) => console.warn('Could not check the videos again', e));
  }, [coach, library.data, client, me.workspaceId]);

  const reset = () => setShown(PAGE);
  const rows = () => [...(list.current?.querySelectorAll<HTMLButtonElement>('.row') ?? [])];
  function keys(e: KeyboardEvent) {
    if (e.key === 'Enter' && e.target instanceof HTMLInputElement && found[0]) return setOpenId(found[0].id);
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const all = rows();
    const at = all.indexOf(document.activeElement as HTMLButtonElement) + (e.key === 'ArrowDown' ? 1 : -1);
    e.preventDefault();
    if (at < 0) document.getElementById('find')?.focus();
    else all[at]?.focus();
  }

  return (
    <>
      <div className="head">
        <h1>Exercises</h1>
        {coach && <button type="button" className="btn" onClick={() => setForm({ exercise: null, name: text.trim() })}><Icon name="plus" size={20} />New exercise</button>}
      </div>
      {library.isPending ? <Loading /> : library.isError ? <Failed retry={() => void library.refetch()} /> : (
        <div className="library">
          {/* oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- arrow keys move between the field and the rows inside */}
          <div onKeyDown={keys}>
            <div className="finder">
              <Icon name="search" />
              <input id="find" className="in" type="search" value={text} placeholder="Back squat, wall balls, RDL" aria-label="Find an exercise" autoComplete="off" spellCheck={false} enterKeyHint="search"
                onChange={(e) => { setText(e.target.value); reset(); }} />
            </div>
            <div className="chips">
              {KINDS.map((k) => (
                <button key={k.id} type="button" className="chip" aria-pressed={kind === k.id} onClick={() => { setKind(kind === k.id ? null : k.id); reset(); }}>{k.name}</button>
              ))}
              <button type="button" className="chip" aria-pressed={onlyVideo} onClick={() => { setOnlyVideo(!onlyVideo); reset(); }}>With video</button>
              <select className="chip" aria-label="Equipment" value={equipment} onChange={(e) => { setEquipment(e.target.value); reset(); }}>
                <option value="">All equipment</option>
                {kit.map((k) => <option key={k} value={k}>{capital(k)}</option>)}
              </select>
            </div>
            <p className="muted detail" role="status" style={{ margin: '4px 12px 8px' }}>{found.length === 1 ? '1 exercise' : `${found.length} exercises`}</p>
            <div className="rows" ref={list}>
              {found.slice(0, shown).map((e) => {
                const video = e.videos.find((v) => !v.unavailable);
                return (
                  <button key={e.id} type="button" className="row" aria-current={e.id === openId} onClick={() => setOpenId(e.id)}>
                    <span className={`pic ${e.kind}`} aria-hidden="true">{video && <img src={thumbnail(video.youtube_id)} alt="" loading="lazy" />}</span>
                    <span><b>{e.name}</b><span className="muted detail">{capital([e.equipment, ...e.muscles.slice(0, 2)].filter(Boolean).join(', ') || 'Bodyweight')}</span></span>
                    {coach && e.videos.length > 0 && !video && <span className="alert detail">Video gone</span>}
                  </button>
                );
              })}
            </div>
            {found.length > shown && <button type="button" className="btn quiet wide" style={{ marginTop: 12 }} onClick={() => setShown(shown + PAGE)}>Show more</button>}
            {!found.length && (
              <div className="empty">
                <h3>{text.trim() ? `Nothing called “${text.trim()}”` : 'Nothing here yet'}</h3>
                {(kind || equipment || onlyVideo) && <button type="button" className="btn quiet" onClick={() => { setKind(null); setEquipment(''); setOnlyVideo(false); }}>Clear the filters</button>}
                {coach && text.trim() && <button type="button" className="btn" onClick={() => setForm({ exercise: null, name: text.trim() })}><Icon name="plus" size={20} />Create it</button>}
              </div>
            )}
          </div>
          {open
            ? <ExercisePanel key={open.id} exercise={open} coach={coach} ws={me.workspaceId} onClose={() => setOpenId(null)} onEdit={() => setForm({ exercise: open, name: open.name })} />
            : <aside className="card strength panel idle"><h2>Pick an exercise</h2><p className="muted" style={{ marginTop: 8 }}>{coach ? 'Its videos and notes open here. Paste a YouTube link to add a video.' : 'Its videos and notes open here.'}</p></aside>}
        </div>
      )}
      {form && (
        <ExerciseForm ws={me.workspaceId} exercise={form.exercise} name={form.name} onClose={() => setForm(null)}
          onSaved={(id) => { setForm(null); setOpenId(id); }} />
      )}
    </>
  );
}
