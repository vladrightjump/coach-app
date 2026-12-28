import { lengthText, type Media } from '../lib/media.ts';
import { Icon } from './Icon.tsx';
import './media-view.css';

/** A picture or video, small. It opens large when there is an `onOpen`. */
export function Thumb({ item, address, onOpen }: { item: Media; address?: string; onOpen?: () => void }) {
  const video = item.kind === 'video';
  const name = `${item.name || (video ? 'Video' : item.kind === 'link' ? 'Link' : 'Picture')}${item.seconds ? `, ${lengthText(item.seconds)}` : ''}`;
  const inside = (
    <>
      {address && item.kind === 'picture' && <img src={address} alt="" loading="lazy" />}
      {/* Without the time, phones show nothing until it plays. */}
      {address && video && <video src={`${address}#t=0.1`} preload="metadata" muted playsInline tabIndex={-1} aria-hidden="true" />}
      {video && <><i aria-hidden="true"><Icon name="play" /></i>{item.seconds !== null && <small aria-hidden="true">{lengthText(item.seconds)}</small>}</>}
    </>
  );
  return onOpen ? <button type="button" className="thumb" aria-label={`Open ${name}`} onClick={onOpen}>{inside}</button> : <span className="thumb" role="img" aria-label={name}>{inside}</span>;
}
