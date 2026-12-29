import { useState, type FormEvent } from 'react';
import { usePeople, useTeams } from '../lib/data.ts';
import { dayMonth, weekday } from '../lib/days.ts';
import { explain } from '../lib/errors.ts';
import { nameOfMedia, type Media } from '../lib/media.ts';
import { useAddresses, useMediaActions, useMediaLibrary, useMediaUses, type Use } from '../lib/mediaHooks.ts';
import { many } from '../lib/workout.ts';
import { Icon } from '../ui/Icon.tsx';
import { MediaWords } from '../ui/MediaTiles.tsx';
import { Large } from '../ui/MediaView.tsx';
import { Sheet, SheetHead, useClose } from '../ui/Sheet.tsx';
import { Thumb } from '../ui/Thumb.tsx';
import { useToast } from '../ui/Toast.tsx';
import { LibraryHead, useOpened } from './Library.tsx';
import { AddMedia, MediaFinder, MediaGrid, useMediaFinder } from './MediaSheet.tsx';
import { useMember } from './Shell.tsx';

/** The pictures, videos and links of the coaches, ready for any section. */
export function MediaLibrary() {
  const { workspaceId } = useMember();
  const { data } = useMediaLibrary(workspaceId);
  const { open: openId, show, hide } = useOpened('/media');
  const [by, setBy] = useMediaFinder();
  const [adding, setAdding] = useState(false);
  const open = data?.find((m) => m.id === openId);
  return (
    <>
      <LibraryHead action={<button type="button" className="btn" onClick={() => setAdding(true)}><Icon name="plus" />New picture or video</button>}><MediaFinder by={by} onChange={setBy} /></LibraryHead>
      <MediaGrid by={by} onChange={setBy}
        tile={(m, address) => <button type="button" className="media-tile" aria-haspopup="dialog" onClick={() => show(m.id)}><Thumb item={m} address={address} /><MediaWords item={m} /></button>}
        none={(
          <div className="empty">
            <h2>No pictures or videos yet</h2>
            <p className="muted">Add a picture, a video or a link once, then put it in any section to show how something is done.</p>
          </div>
        )} />
      {adding && <Sheet label="Add to the library" onClose={() => setAdding(false)}><SheetHead title="Add to the library" /><Adding /></Sheet>}
      {open && <Sheet key={open.id} label={nameOfMedia(open)} className="viewer" onClose={hide}><SheetHead title={nameOfMedia(open)} /><Item item={open} /></Sheet>}
    </>
  );
}
const Adding = () => <AddMedia onDone={useClose()} />;

const MOST_USES = 6;
const WHAT = { section: 'template', day: 'template of a day', week: 'template of a week', program: 'program', benchmark: 'benchmark' };
/** The places it is used, in words. */
function useWords() {
  const { workspaceId } = useMember();
  const { data: people } = usePeople(workspaceId);
  const { data: teams } = useTeams(workspaceId);
  return (u: Use) => {
    if (u.kind !== 'plan') return `${u.name}, ${WHAT[u.kind]}`;
    const who = u.user_id ? people?.members.find((m) => m.user_id === u.user_id)?.name : u.team_id ? teams?.find((t) => t.id === u.team_id)?.name : 'all clients';
    return `${u.name} on ${weekday(u.day!)} ${dayMonth(u.day!)}${who ? `, for ${who}` : ''}`;
  };
}
function Uses({ uses }: { uses: Use[] }) {
  const words = useWords();
  return (
    <ul className="uses">
      {uses.slice(0, MOST_USES).map((u) => <li key={`${u.kind} ${u.id}`}>{words(u)}</li>)}
      {uses.length > MOST_USES && <li>and {many(uses.length - MOST_USES, 'more place')}</li>}
    </ul>
  );
}

function Item({ item }: { item: Media }) {
  const me = useMember();
  const toast = useToast();
  const { data: addresses } = useAddresses([item]);
  const uses = useMediaUses(item.id);
  const { rename } = useMediaActions(me);
  const [name, setName] = useState(item.name);
  const [deleting, setDeleting] = useState(false);
  const said = name.trim();
  function submit(e: FormEvent) {
    e.preventDefault();
    rename.mutate({ id: item.id, name: said }, { onSuccess: () => toast({ text: 'The name is saved' }), onError: (err) => toast({ text: explain(err) }) });
  }
  return (
    <div className="stack media-item">
      <Large item={item} address={addresses?.get(item.id)} />
      <form onSubmit={submit}>
        <label className="field" htmlFor="media-name">Name</label>
        <div className="inline">
          <input id="media-name" className="in" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="off" />
          {said !== item.name && <button type="submit" className="btn" disabled={!said || rename.isPending}>Save</button>}
        </div>
      </form>
      <section>
        <h3>Where it is used</h3>
        {uses.data ? uses.data.length ? <Uses uses={uses.data} /> : <p className="muted">Nowhere yet. Add it to a section in its settings, under Pictures and videos.</p>
          : uses.isError ? <p className="detail">This didn't load. <button type="button" className="see small" onClick={() => void uses.refetch()}>Try again</button></p>
          : <p className="muted" role="status">Looking</p>}
      </section>
      <button type="button" className="btn quiet alert" disabled={!uses.data} onClick={() => setDeleting(true)}><Icon name="trash" size={18} />Delete</button>
      {deleting && <Sheet label={`Delete ${nameOfMedia(item)}?`} onClose={() => setDeleting(false)}><SheetHead title={`Delete ${nameOfMedia(item)}?`} /><Ask item={item} uses={uses.data!} /></Sheet>}
    </div>
  );
}
/** Deleting is for good, so it says first what else changes. */
function Ask({ item, uses }: { item: Media; uses: Use[] }) {
  const close = useClose();
  const toast = useToast();
  const { remove } = useMediaActions(useMember());
  return (
    <div className="stack">
      {uses.length > 0 && <><p>It is used in {many(uses.length, 'place')}, and disappears there too:</p><Uses uses={uses} /></>}
      <p>You can't undo this.</p>
      {remove.isError && <p className="alert detail" role="alert">{explain(remove.error)}</p>}
      {/* The item leaves the library, and its sheet closes with it. */}
      <button type="button" className="btn wide tall danger" disabled={remove.isPending} onClick={() => remove.mutateAsync(item.id).then(() => toast({ text: `${nameOfMedia(item)} deleted` }), () => undefined)}>{remove.isPending ? 'Deleting' : uses.length ? 'Delete it everywhere' : 'Delete'}</button>
      <button type="button" className="btn quiet wide" onClick={close}>Keep it</button>
    </div>
  );
}
