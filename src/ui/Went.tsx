import type { Did } from '../lib/done.ts';
import { Icon } from './Icon.tsx';

/** How a section went, in one line: a check when it is finished, and three dots on the way. Nothing without words. */
export function Went({ did, text }: { did: Did; text: string }) {
  if (!text) return null;
  return (
    <span className="went" data-did={did}>
      {did === 'done' ? <Icon name="check" size={16} /> : did === 'started' && <Icon name="more" size={16} />}
      <b>{did === 'done' && !text.startsWith('Done') && <span className="hide">Done, </span>}{text}</b>
    </span>
  );
}
