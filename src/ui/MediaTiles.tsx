import { useState } from 'react';
import { aboutMedia, isLost, mediaIn, nameOfMedia, youtubeOf, type Media } from '../lib/media.ts';
import { useAddresses, useMediaOf, useUploads } from '../lib/mediaHooks.ts';
import { useMember } from '../pages/Shell.tsx';
import { MediaView } from './MediaView.tsx';
import { Thumb } from './Thumb.tsx';
import './media.css';

/** What something is, under its picture. */
export function MediaWords({ item, say }: { item: Media; say?: string }) {
  const me = useMember();
  const isSending = useUploads(me).uploads.some((u) => u.id === item.id);
  return <span className="media-words"><b>{nameOfMedia(item)}</b><small>{say ?? (item.arrived ? aboutMedia(item) : isLost(item, me.userId) && !isSending ? "It didn't arrive. Add it again." : 'On its way')}</small></span>;
}

type Props = { ws: string; /** The ids a section has, in its order. */ ids: string[]; /** Also what isn't there yet. People who train see it once it is. */ all?: boolean };
/** The pictures, videos and links of a section. Links open in a new tab, everything else opens large. */
export function MediaTiles({ ws, ids, all = false }: Props) {
  const found = useMediaOf(ws, ids);
  const media = mediaIn({ media: ids }, found.data).filter((m) => all || m.arrived);
  const { data: addresses } = useAddresses(media);
  const [open, setOpen] = useState<string | null>(null);
  const large = media.filter((m) => m.kind !== 'link' || youtubeOf(m));
  if (!ids.length) return null;
  if (!found.data) return found.isError
    ? <p className="detail">The pictures and videos didn't load. <button type="button" className="see small" onClick={() => void found.refetch()}>Try again</button></p>
    : <ul className="media-tiles" role="status" aria-label="Loading">{ids.map((id) => <li key={id}><span className="thumb" /></li>)}</ul>;
  return (
    <>
      <ul className="media-tiles" aria-label="Pictures and videos">
        {media.map((m) => {
          const inside = <><Thumb item={m} address={addresses?.get(m.id)} /><MediaWords item={m} /></>;
          return (
            <li key={m.id}>
              {large.includes(m)
                ? <button type="button" className="media-tile" aria-haspopup="dialog" onClick={() => setOpen(m.id)}>{inside}</button>
                : <a className="media-tile" href={m.url!} target="_blank" rel="noopener noreferrer">{inside}<span className="hide">Opens in a new tab</span></a>}
            </li>
          );
        })}
      </ul>
      {open && <MediaView media={large} start={large.findIndex((m) => m.id === open)} address={(id) => addresses?.get(id)} onClose={() => setOpen(null)} />}
    </>
  );
}
