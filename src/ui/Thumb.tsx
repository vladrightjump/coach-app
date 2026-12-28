import { useState } from 'react';
import { aboutMedia, youtubeOf, type Media } from '../lib/media.ts';
import { thumbnail } from '../lib/youtube.ts';
import { Icon } from './Icon.tsx';
import './media.css';

/** A small look at a picture, video or link. It fills the width it gets, and is a button when it opens something. */
export function Thumb({ item, address, onOpen }: { item: Media; address?: string; onOpen?: () => void }) {
  const [broken, setBroken] = useState<string | null>(null);
  const clip = youtubeOf(item);
  const src = clip ? thumbnail(clip.id) : item.kind === 'link' ? undefined : address;
  const shows = src !== undefined && broken !== src;
  const inside = (
    <>
      {shows && (item.kind === 'video'
        // The first picture of the video. Without the time phones show nothing.
        ? <video src={`${src}#t=0.1`} preload="metadata" muted playsInline tabIndex={-1} aria-hidden="true" onError={() => setBroken(src)} />
        : <img src={src} alt="" loading="lazy" onError={() => setBroken(src)} />)}
      {(!shows || item.kind !== 'picture') && <i><Icon name={item.kind === 'picture' ? 'image' : item.kind === 'video' || clip ? 'play' : 'link'} /></i>}
    </>
  );
  return onOpen
    ? <button type="button" className="thumb" aria-label={`Open ${item.name ? `${item.name}, ` : ''}${aboutMedia(item)}`} onClick={onOpen}>{inside}</button>
    : <span className="thumb">{inside}</span>;
}
