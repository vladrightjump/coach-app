import { useEffect, useRef, useState } from 'react';
import { downloadOf, nameOfMedia, youtubeOf, type Media } from '../lib/media.ts';
import { embed } from '../lib/youtube.ts';
import { Icon } from './Icon.tsx';
import { Sheet, SheetHead } from './Sheet.tsx';
import './media.css';

type Props = { media: Media[]; /** Where the file of an item is, once that is known. */ address: (id: string) => string | undefined; start?: number; onClose: () => void };
/** Pictures and videos, large, one at a time. */
export function MediaView({ media, address, start = 0, onClose }: Props) {
  const [wanted, setAt] = useState(start);
  // One can be deleted while it is open.
  const at = Math.min(wanted, media.length - 1);
  const item = media[at];
  const go = (by: -1 | 1) => { if (media[at + by]) setAt(at + by); };
  const inside = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // In the whole sheet, because it opens with the focus on its close button.
    const dialog = inside.current!.closest('dialog')!;
    const keys = (e: KeyboardEvent) => {
      // A video uses these keys itself.
      if (e.target instanceof HTMLVideoElement || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      e.preventDefault();
      go(e.key === 'ArrowLeft' ? -1 : 1);
    };
    dialog.addEventListener('keydown', keys);
    return () => dialog.removeEventListener('keydown', keys);
  });
  return (
    <Sheet label={item ? nameOfMedia(item) : 'Pictures and videos'} className="viewer" onClose={onClose}>
      <SheetHead title={item ? nameOfMedia(item) : 'Pictures and videos'} />
      <div ref={inside} className="view">
        {item ? <Large key={item.id} item={item} address={address(item.id)} /> : <p className="muted">This was deleted.</p>}
        {media.length > 1 && (
          <div className="between">
            <button type="button" className="ic" aria-label="Previous" aria-disabled={at === 0} onClick={() => go(-1)}><Icon name="left" /></button>
            <span className="muted detail" role="status">{at + 1} of {media.length}</span>
            <button type="button" className="ic" aria-label="Next" aria-disabled={at === media.length - 1} onClick={() => go(1)}><Icon name="right" /></button>
          </div>
        )}
      </div>
    </Sheet>
  );
}

/** One of them, as large as there is room. */
export function Large({ item, address }: { item: Media; address: string | undefined }) {
  const [broken, setBroken] = useState<string | null>(null);
  const clip = youtubeOf(item);
  if (clip) return <div className="large"><iframe src={embed(clip.id, clip.start)} title={nameOfMedia(item)} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" /></div>;
  if (item.kind === 'link') return <div className="large words"><p>{item.url}</p><a className="btn" href={item.url ?? undefined} target="_blank" rel="noopener noreferrer">Open the link</a></div>;
  if (!item.arrived) return <div className="large words"><p>It is still on its way. It shows up here once all of it has arrived.</p></div>;
  if (!address) return <div className="large" role="status" aria-label="Loading" />;
  if (broken === address) return (
    <div className="large words" role="alert">
      <p>{item.kind === 'video' ? "This browser can't play this video. Save it, and open it in another app." : "This picture didn't load. Check your connection, then open it again."}</p>
      {item.kind === 'video' && <a className="btn" href={downloadOf(address, item)} rel="noopener noreferrer">Save the video</a>}
    </div>
  );
  return (
    <div className="large">
      {item.kind === 'video'
        ? <Player src={address} name={nameOfMedia(item)} onBroken={() => setBroken(address)} />
        : <img src={address} alt={nameOfMedia(item)} onError={() => setBroken(address)} />}
    </div>
  );
}
function Player({ src, name, onBroken }: { src: string; name: string; onBroken: () => void }) {
  // The address changes within the hour, and a new one would start the video again. So it is only used once the old one stops working.
  const [used, setUsed] = useState(src);
  const back = useRef<{ at: number; plays: boolean } | null>(null);
  return (
    // oxlint-disable-next-line jsx-a11y/media-has-caption -- filmed on a phone, there are no words to show
    <video src={used} controls playsInline preload="metadata" aria-label={name}
      onError={({ currentTarget: v }) => {
        if (used === src) return onBroken();
        back.current = { at: v.currentTime, plays: !v.paused };
        setUsed(src);
      }}
      onLoadedMetadata={({ currentTarget: v }) => {
        // Some browsers play only the sound of a video from an iPhone.
        if (!v.videoWidth) return onBroken();
        if (!back.current) return;
        v.currentTime = back.current.at;
        if (back.current.plays) void v.play().catch(() => undefined);
        back.current = null;
      }} />
  );
}
