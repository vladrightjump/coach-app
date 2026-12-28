import { useMember } from '../pages/Shell.tsx';
import type { Part } from '../lib/workout.ts';
import { Icon } from './Icon.tsx';
import { MediaTiles } from './MediaTiles.tsx';
import { Note } from './Note.tsx';

/** What comes with a workout: the tips of the coach, and what to look at. */
export function Extras({ part: { tips, media = [] } }: { part: Pick<Part, 'tips' | 'media'> }) {
  const me = useMember();
  return (
    <>
      {tips?.trim() && (
        <section className="tips" aria-label="Tips">
          <h3><Icon name="tip" size={18} />From {me.coach}</h3>
          <Note text={tips} />
        </section>
      )}
      <MediaTiles ws={me.workspaceId} ids={media} all={me.role === 'coach'} />
    </>
  );
}
