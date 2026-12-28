import { useState } from 'react';
import { mediaIn, nameOfMedia, sentText } from '../../lib/media.ts';
import { useAddresses, useMediaOf, useUploads } from '../../lib/mediaHooks.ts';
import type { PartDraft } from '../../lib/workout.ts';
import { Icon } from '../../ui/Icon.tsx';
import { MediaWords } from '../../ui/MediaTiles.tsx';
import { PageDone } from '../../ui/PagedSheet.tsx';
import { Thumb } from '../../ui/Thumb.tsx';
import { MediaSheet } from '../MediaSheet.tsx';
import { useMember } from '../Shell.tsx';
import type { Change } from './Settings.tsx';

/** What a section shows, in the order people see it. */
export function MediaPage({ value, onChange }: { value: PartDraft; onChange: Change }) {
  const me = useMember();
  const [choosing, setChoosing] = useState(false);
  const ids = value.media ?? [];
  const found = useMediaOf(me.workspaceId, ids);
  const media = mediaIn({ media: ids }, found.data);
  const { data: addresses } = useAddresses(media);
  const { uploads } = useUploads(me);
  const set = (by: (old: string[]) => string[]) => onChange((old) => ({ ...old, media: by(old.media ?? []) }));
  /** Before the one above it in the list, also when one that was deleted is between them. */
  const up = (id: string, above: string) => set((old) => { const rest = old.filter((x) => x !== id); return rest.toSpliced(rest.indexOf(above), 0, id); });
  return (
    <div className="stack">
      {ids.length === 0 && <p className="muted">Show how something is done, or what the hall looks like. They see it before they start.</p>}
      {ids.length > 0 && !found.data && <p className="muted" role="status">{found.isError ? "The pictures and videos didn't load. They are still in this section." : 'Loading'}</p>}
      {media.length > 0 && (
        <ul className="media-list">
          {media.map((m, n) => {
            const sending = uploads.find((u) => u.id === m.id);
            return (
              <li key={m.id}>
                <Thumb item={m} address={addresses?.get(m.id)} />
                <MediaWords item={m} say={sending && (sending.state === 'refused' ? "Couldn't be sent" : sentText(sending))} />
                {n > 0 && <button type="button" className="ic" aria-label={`Move ${nameOfMedia(m)} up`} onClick={() => up(m.id, media[n - 1]!.id)}><Icon name="up" size={20} /></button>}
                <button type="button" className="ic" aria-label={`Take ${nameOfMedia(m)} out`} onClick={() => set((old) => old.filter((x) => x !== m.id))}><Icon name="x" size={20} /></button>
              </li>
            );
          })}
        </ul>
      )}
      <button type="button" className="btn quiet wide" onClick={() => setChoosing(true)}><Icon name="image" size={20} />Choose or add</button>
      <PageDone />
      {choosing && <MediaSheet chosen={ids} onChange={set} onClose={() => setChoosing(false)} />}
    </div>
  );
}
