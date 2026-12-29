import type { Exercise } from '../lib/types.ts';
import { thumbnail } from '../lib/youtube.ts';
import { Icon } from './Icon.tsx';

/** A small picture of an exercise: its first video that still plays, or a drawing on the color of its kind. */
export function Pic({ exercise }: { exercise: Pick<Exercise, 'kind' | 'videos'> }) {
  const video = exercise.videos.find((v) => !v.unavailable);
  return <span className={`pic ${exercise.kind}`} data-drawn={!video} aria-hidden="true">{video ? <img src={thumbnail(video.youtube_id)} alt="" loading="lazy" /> : <Icon name="weights" size={24} />}</span>;
}
