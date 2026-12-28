import { useState } from 'react';
import { downloadOf, type Media } from '../lib/media.ts';
import { Icon } from './Icon.tsx';
import { Sheet, SheetHead } from './Sheet.tsx';
import { Loading } from './State.tsx';
import './media-view.css';

type Props = { media: Media[]; address: (id: string) => string | undefined; start?: number; onClose: () => void };

/** Pictures and videos, large. */
export function MediaView({ media, address, start = 0, onClose }: Props) {
  const [at, setAt] = useState(start);
  const item = media[Math.min(at, media.length - 1)];
  if (!item) return null;
  const title = item.name || (item.kind === 'video' ? 'Video' : item.kind === 'link' ? 'Link' : 'Picture');
  const url = address(item.id);
  return (
    <Sheet label={title} className="media-view" onClose={onClose}>
      <SheetHead title={title} />
      {item.kind === 'link' ? <a className="btn wide" href={item.url!} target="_blank" rel="noreferrer">Open the link</a>
        : !url ? <Loading />
        : item.kind === 'picture' ? <img src={url} alt={title} /> : <Player key={item.id} item={item} url={url} />}
      {media.length > 1 && (
        <div className="between">
          <button type="button" className="ic" aria-label="The one before" disabled={at === 0} onClick={() => setAt(at - 1)}><Icon name="left" /></button>
          <span className="muted detail">{at + 1} of {media.length}</span>
          <button type="button" className="ic" aria-label="The next one" disabled={at >= media.length - 1} onClick={() => setAt(at + 1)}><Icon name="right" /></button>
        </div>
      )}
    </Sheet>
  );
}

function Player({ item, url }: { item: Media; url: string }) {
  // The address changes within the hour, and a new one would start the video again.
  const [src] = useState(url);
  const [cant, setCant] = useState(false);
  if (cant) {
    return (
      <div className="stack">
        <p role="alert">This browser can't play this video. Save it, and open it in another app.</p>
        <a className="btn wide" href={downloadOf(url, item)} download>Save the video</a>
      </div>
    );
  }
  return (
    // oxlint-disable-next-line jsx-a11y/media-has-caption -- people film themselves, there are no captions
    <video src={src} controls playsInline onError={() => setCant(true)}
      // Some browsers play only the sound of a video from an iPhone.
      onLoadedMetadata={(e) => { if (!e.currentTarget.videoWidth) setCant(true); }} />
  );
}
