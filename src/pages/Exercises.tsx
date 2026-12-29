import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useDeferredValue, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { recheckVideos, useLibrary } from '../lib/data.ts';
import { isPhone } from '../lib/device.ts';
import { buildIndex, search } from '../lib/search.ts';
import { KINDS, type Exercise, type Kind } from '../lib/types.ts';
import { thumbnail } from '../lib/youtube.ts';
import { Icon } from '../ui/Icon.tsx';
import { SearchField } from '../ui/SearchField.tsx';
import { Failed, Loading, NoneFits } from '../ui/State.tsx';
import { ExerciseForm } from './ExerciseForm.tsx';
import { ExercisePanel } from './ExercisePanel.tsx';
import { LibraryHead, useOpened } from './Library.tsx';
import { useMember } from './Shell.tsx';

const PAGE = 40;
const NONE: Exercise[] = [];
/** The search field. Only this page has one with this name around it. */
const FIELD = '.exercise-finder input';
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
  const [form, setForm] = useState<{ exercise: Exercise | null; name: string } | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const query = useDeferredValue(text);

  const { open: openId, show, hide } = useOpened('/exercises');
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

  // Loads more rows a little before the end of the list comes into view.
  useEffect(() => {
    const el = more.current;
    if (!el) return;
    const watcher = new IntersectionObserver(([entry]) => entry?.isIntersecting && setShown((n) => n + PAGE), { rootMargin: '600px' });
    watcher.observe(el);
    return () => watcher.disconnect();
  }, [shown, found]);
  useEffect(() => {
    const slash = (e: globalThis.KeyboardEvent) => {
      if (e.key !== '/' || document.querySelector('dialog[open]') || (e.target as Element).closest('input, textarea, select')) return;
      e.preventDefault();
      document.querySelector<HTMLElement>(FIELD)?.focus();
    };
    addEventListener('keydown', slash);
    return () => removeEventListener('keydown', slash);
  }, []);

  /** A new search starts again at the top of the list. */
  const reset = () => {
    setShown(PAGE);
    if (scrollY) scrollTo({ top: 0 });
  };
  const showAll = () => { setKind(null); setEquipment(''); setOnlyVideo(false); reset(); };
  const rows = () => [...(list.current?.querySelectorAll<HTMLButtonElement>('.row') ?? [])];
  function keys(e: KeyboardEvent) {
    if (e.key === 'Enter' && e.target instanceof HTMLInputElement) {
      if (isPhone()) e.target.blur(); // Puts the keyboard away to show the results.
      else if (found[0]) show(found[0].id);
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const all = rows();
    const at = all.indexOf(document.activeElement as HTMLButtonElement) + (e.key === 'ArrowDown' ? 1 : -1);
    e.preventDefault();
    if (at < 0) document.querySelector<HTMLElement>(FIELD)?.focus();
    else all[at]?.focus();
  }

  const finder = (
    // oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- arrow keys move between the field and the rows
    <div className="exercise-finder" onKeyDown={keys}><SearchField label="Find an exercise" hint="Back squat, wall balls, RDL" value={text} onChange={(t) => { setText(t); reset(); }} /></div>
  );
  return (
    <>
      {coach
        ? <LibraryHead action={<button type="button" className="btn" onClick={() => setForm({ exercise: null, name: text.trim() })}><Icon name="plus" />New exercise</button>}>{finder}</LibraryHead>
        : <><div className="head"><span className="tools title"><Link to="/you" className="ic back" aria-label="Back to you"><Icon name="left" size={26} /></Link><h1>Exercises</h1></span></div>{finder}</>}
      {library.isPending ? <Loading /> : library.isError ? <Failed retry={() => void library.refetch()} /> : (
        <div className="library">
          {/* oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- arrow keys move between the field and the rows inside */}
          <div onKeyDown={keys}>
            <div className="chips" role="group" aria-label="Show">
              <button type="button" className="chip" aria-pressed={!kind && !equipment && !onlyVideo} onClick={showAll}>All</button>
              {KINDS.map((k) => (
                <button key={k.id} type="button" className="chip" aria-pressed={kind === k.id} onClick={() => { setKind(kind === k.id ? null : k.id); reset(); }}><i className={k.id} />{k.name}</button>
              ))}
              <button type="button" className="chip" aria-pressed={onlyVideo} onClick={() => { setOnlyVideo(!onlyVideo); reset(); }}>With video</button>
              <label className="chip kit" data-on={Boolean(equipment)}>
                <Icon name="filter" size={18} />{equipment ? capital(equipment) : 'Equipment'}
                <select aria-label="Equipment" value={equipment} onChange={(e) => { setEquipment(e.target.value); reset(); }}>
                  <option value="">All equipment</option>
                  {kit.map((k) => <option key={k} value={k}>{capital(k)}</option>)}
                </select>
              </label>
            </div>
            <p className="muted detail" role="status" style={{ margin: '4px 0 8px' }}>{found.length === 1 ? '1 exercise' : `${found.length} exercises`}</p>
            <div className="rows" ref={list}>
              {found.slice(0, shown).map((e) => {
                const video = e.videos.find((v) => !v.unavailable);
                return (
                  <button key={e.id} type="button" className="row" aria-current={e.id === openId} onClick={() => show(e.id)}>
                    <span className={`pic ${e.kind}`} aria-hidden="true">{video && <img src={thumbnail(video.youtube_id)} alt="" loading="lazy" />}</span>
                    <span><b>{e.name}</b><span className="muted detail">{capital([e.equipment, ...e.muscles.slice(0, 2)].filter(Boolean).join(', ') || 'Bodyweight')}</span></span>
                    {coach && e.videos.length > 0 && !video && <span className="alert detail">Video gone</span>}
                  </button>
                );
              })}
            </div>
            {found.length > shown && <button type="button" ref={more} className="btn quiet wide" style={{ marginTop: 12 }} onClick={() => setShown(shown + PAGE)}>Show more</button>}
            {library.isSuccess && !all.length ? <div className="empty"><h3>Nothing here yet</h3></div> : !found.length && (
              <NoneFits what="exercise" onAll={() => { setText(''); showAll(); }}>
                {coach && text.trim() && <button type="button" className="btn" onClick={() => setForm({ exercise: null, name: text.trim() })}><Icon name="plus" size={20} />Create “{text.trim()}”</button>}
              </NoneFits>
            )}
          </div>
          {open
            ? <ExercisePanel key={open.id} exercise={open} coach={coach} ws={me.workspaceId} onClose={hide} onEdit={() => setForm({ exercise: open, name: open.name })} />
            : <aside className="panel idle template-panel"><h2>Pick an exercise</h2><p className="muted">{coach ? 'Its videos and notes open here, and you can add your own.' : 'Its videos and notes open here.'}</p><p className="muted detail">Press / to search, the arrows to move and Enter to open.</p></aside>}
        </div>
      )}
      {form && (
        <ExerciseForm ws={me.workspaceId} exercise={form.exercise} name={form.name} onClose={() => setForm(null)}
          onSaved={show} />
      )}
    </>
  );
}
