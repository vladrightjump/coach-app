import { useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { usePhone } from '../lib/device.ts';
import { explain } from '../lib/errors.ts';
import { ACCEPT, findMedia, KINDS, MOST_MEDIA, sentText, sizeText, type Media } from '../lib/media.ts';
import { useAddresses, useMediaActions, useMediaLibrary, useUploads, uploadsOf } from '../lib/mediaHooks.ts';
import { addressOf } from '../lib/rich.ts';
import type { Upload } from '../lib/uploads.ts';
import { Icon } from '../ui/Icon.tsx';
import { MediaWords } from '../ui/MediaTiles.tsx';
import { ONLY_HTTPS } from '../ui/NoteBox.tsx';
import { Sheet, SheetHead, useClose } from '../ui/Sheet.tsx';
import { Failed, Loading } from '../ui/State.tsx';
import { Thumb } from '../ui/Thumb.tsx';
import { useMember } from './Shell.tsx';
import './media.css';

/** Files from this phone or computer, or a link. `onDone` comes once nothing was refused. */
export function AddMedia({ onAdd, onDone }: { onAdd?: (id: string) => void; onDone?: () => void }) {
  const me = useMember();
  const phone = usePhone();
  const { keep } = useUploads(me);
  const { addLink } = useMediaActions(me);
  const files = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  /** Files that can't be added, and why. */
  const [refused, setRefused] = useState<{ id: string; name: string; why: string }[]>([]);
  const [url, setUrl] = useState('');
  const [name, setName] = useState('');
  const [wrong, setWrong] = useState('');
  const [id, setId] = useState(() => crypto.randomUUID());
  const error = useId();

  async function send(picked: File[]) {
    setBusy(true);
    const not: typeof refused = [];
    for (const file of picked) await keep(file).then(onAdd, (e: unknown) => not.push({ id: crypto.randomUUID(), name: file.name, why: explain(e) }));
    setRefused(not);
    setBusy(false);
    if (!not.length) onDone?.();
  }
  function link(e: FormEvent) {
    e.preventDefault();
    e.stopPropagation(); // The sheet around it can stand in a form of its own.
    const to = addressOf(url);
    if (!to) return setWrong(ONLY_HTTPS);
    addLink.mutate({ id, url: to, name: name.trim() || new URL(to).hostname.replace(/^www\./, '').slice(0, 80) }, {
      onSuccess: () => { onAdd?.(id); setId(crypto.randomUUID()); setUrl(''); setName(''); onDone?.(); },
      onError: (err) => setWrong(explain(err)),
    });
  }
  return (
    <div className="stack">
      <input ref={files} type="file" hidden multiple accept={ACCEPT} aria-label="Pictures and videos to add" onChange={(e) => { const all = [...(e.target.files ?? [])]; e.target.value = ''; if (all.length) void send(all); }} />
      <button type="button" className="btn wide tall" disabled={busy} onClick={() => files.current!.click()}>{busy ? 'Getting ready' : `Choose from this ${phone ? 'phone' : 'computer'}`}</button>
      <p className="muted detail">Pictures, and videos up to 50 MB. A longer video can go on YouTube, with its link here.</p>
      {refused.length > 0 && <ul className="refused" role="alert">{refused.map((r) => <li key={r.id} className="detail"><b>{r.name}</b>{r.why}</li>)}</ul>}
      <form className="stack link-form" onSubmit={link} noValidate>
        <label className="field">Or paste a link<input className="in" type="url" inputMode="url" placeholder="https://" autoComplete="off" maxLength={2000} value={url} aria-invalid={Boolean(wrong)} aria-describedby={wrong ? error : undefined} onChange={(e) => { setUrl(e.target.value); setWrong(''); }} /></label>
        {wrong && <p id={error} className="detail" role="alert">{wrong}</p>}
        {url.trim() && <label className="field">Name<input className="in" autoComplete="off" maxLength={80} placeholder="Wall ball tips" value={name} onChange={(e) => setName(e.target.value)} /></label>}
        <button type="submit" className="btn quiet wide" disabled={!url.trim() || addLink.isPending}>{addLink.isPending ? 'Adding' : 'Add the link'}</button>
      </form>
    </div>
  );
}

/** A file on its way: how far it is, or why it stands still. `running` is true while any file is being sent. */
export function UploadCard({ upload: u, running, onDrop }: { upload: Upload; running: boolean; onDrop?: () => void }) {
  const { retry, drop } = useUploads(useMember());
  const still = u.state === 'refused' || (u.state === 'waiting' && !running);
  const says = u.state === 'refused' ? "The server didn't take this file. It can be a picture, or a video in MP4, MOV or WebM up to 50 MB."
    : u.state === 'sending' ? sentText(u)
    : running ? `Waits for the one before it, ${sizeText(u.size)}`
    : `Stopped${u.sent ? ` at ${sentText(u)}` : ''}. It goes on when there is a connection.`;
  return (
    <div className="upload" role="group" aria-label={`Upload of ${u.name}`}>
      <b>{u.name}</b>
      <span className="bar" role="progressbar" aria-label={u.name} aria-valuenow={Math.round((u.sent / u.size) * 100)}><i style={{ transform: `scaleX(${u.sent / u.size})` }} /></span>
      <p className="muted detail" role={still ? 'status' : undefined}>{says}{u.kept === false && ' Keep the app open until this is sent.'}</p>
      <div className="wrap">
        {still && <button type="button" className="btn quiet" onClick={() => retry(u.id)}>Try again</button>}
        <button type="button" className="btn quiet" onClick={() => { onDrop?.(); void drop(u.id); }}>{still ? 'Remove' : 'Stop'}</button>
      </div>
    </div>
  );
}

const ANY = { text: '', kind: null as Media['kind'] | null };
export type By = typeof ANY;
export function MediaFinder({ by, onChange }: { by: By; onChange: (by: By) => void }) {
  return <div className="template-finder"><Icon name="search" /><input type="search" className="in" aria-label="Find a picture or video" placeholder="Find a picture or video" autoComplete="off" value={by.text} onChange={(e) => onChange({ ...by, text: e.target.value })} /></div>;
}
export const useMediaFinder = () => useState<By>(ANY);

type GridProps = { by: By; onChange: (by: By) => void; /** One of them. */ tile: (item: Media, address: string | undefined) => ReactNode; onDrop?: (id: string) => void; /** Shown while there is nothing at all. */ none: ReactNode };
/** Everything in the library, with what is on its way first. */
export function MediaGrid({ by, onChange, tile, onDrop, none }: GridProps) {
  const me = useMember();
  const library = useMediaLibrary(me.workspaceId);
  const { uploads: all } = useUploads(me);
  const uploads = uploadsOf(all, null);
  const { data: addresses } = useAddresses(library.data ?? []);
  if (!library.data) return library.isError ? <Failed retry={() => void library.refetch()} /> : <Loading />;
  // Until the whole file is there, the upload stands for it.
  const there = library.data.filter((m) => !uploads.some((u) => u.id === m.id));
  if (!there.length && !uploads.length) return none;
  const found = findMedia(there, by);
  const chips = [{ id: null, name: 'All' }, ...KINDS];
  return (
    <>
      <div className="chips" role="group" aria-label="Show">{chips.map((c) => <button key={c.name} type="button" className="chip" aria-pressed={by.kind === c.id} onClick={() => onChange({ ...by, kind: c.id })}>{c.name}</button>)}</div>
      <p className="hide" role="status">{found.length} found</p>
      <ul className="media-grid" aria-label="Library">
        {uploads.map((u) => <li key={u.id}><UploadCard upload={u} running={all.some((x) => x.state === 'sending')} onDrop={() => onDrop?.(u.id)} /></li>)}
        {found.map((m) => <li key={m.id}>{tile(m, addresses?.get(m.id))}</li>)}
      </ul>
      {!found.length && there.length > 0 && <div className="empty"><h3>Nothing fits</h3><button type="button" className="btn quiet" onClick={() => onChange(ANY)}>Show everything</button></div>}
    </>
  );
}

type SheetProps = { chosen: string[]; /** Works on what is chosen by then, because a file takes a moment. */ onChange: (change: (old: string[]) => string[]) => void; onClose: () => void };
/** The library over a section, to choose from it or to add something new. */
export function MediaSheet({ chosen, onChange, onClose }: SheetProps) {
  const [by, setBy] = useMediaFinder();
  const [adding, setAdding] = useState(false);
  const full = chosen.length >= MOST_MEDIA;
  const flip = (id: string) => onChange((old) => (old.includes(id) ? old.filter((x) => x !== id) : [...old, id].slice(0, MOST_MEDIA)));
  const add = (id: string) => onChange((old) => [...old, id].slice(0, MOST_MEDIA));
  return (
    <Sheet label="Your pictures and videos" className="full media-sheet" onClose={onClose}>
      <SheetHead title="Your pictures and videos" />
      <div className="stack">
        {adding ? <AddMedia onAdd={add} onDone={() => setAdding(false)} /> : <button type="button" className="btn quiet wide" disabled={full} onClick={() => setAdding(true)}><Icon name="plus" size={20} />Add new</button>}
        <MediaFinder by={by} onChange={setBy} />
        {full && <p className="detail" role="status">A section has room for {MOST_MEDIA}. Take one out to add another.</p>}
        <MediaGrid by={by} onChange={setBy} onDrop={(id) => onChange((old) => old.filter((x) => x !== id))} none={<p className="muted">Your library is empty. What you add here stays in it for other sections.</p>}
          tile={(m, address) => {
            const on = chosen.includes(m.id);
            return (
              <button type="button" className="media-tile" role="checkbox" aria-checked={on} disabled={full && !on} onClick={() => flip(m.id)}>
                <Thumb item={m} address={address} /><span className="check" aria-hidden="true"><Icon name="check" size={18} /></span><MediaWords item={m} />
              </button>
            );
          }} />
      </div>
      <Foot />
    </Sheet>
  );
}
function Foot() {
  return <div className="media-foot"><button type="button" className="btn wide tall" onClick={useClose()}>Done</button></div>;
}
