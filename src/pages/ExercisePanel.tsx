import { useState, type FormEvent } from 'react';
import { useArchive, useInstructions, useVideoActions } from '../lib/data.ts';
import { explain } from '../lib/errors.ts';
import { MEASURES, type Exercise, type Video } from '../lib/types.ts';
import { embed, parseYouTube, thumbnail } from '../lib/youtube.ts';
import { Icon } from '../ui/Icon.tsx';
import { useToast } from '../ui/Toast.tsx';
import { capital } from './Exercises.tsx';

type Props = { exercise: Exercise; coach: boolean; ws: string; onClose: () => void; onEdit: () => void };

export function ExercisePanel({ exercise, coach, ws, onClose, onEdit }: Props) {
  const instructions = useInstructions(exercise.id);
  const archive = useArchive(ws);
  const { add, remove, makeFirst } = useVideoActions(ws);
  const toast = useToast();
  const [watching, setWatching] = useState<string | null>(null);
  const [linkError, setLinkError] = useState('');
  const failed = (e: unknown) => toast({ text: explain(e) });
  const main = exercise.videos.find((v) => v.id === watching) ?? exercise.videos.find((v) => !v.unavailable);

  function addVideo(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const link = parseYouTube(String(new FormData(form).get('link')));
    if (!link) return setLinkError('Paste a link to one YouTube video.');
    if (exercise.videos.some((v) => v.youtube_id === link.id)) return setLinkError('This exercise already has that video.');
    setLinkError('');
    add.mutate({ exercise, link }, { onSuccess: () => form.reset(), onError: (err) => setLinkError(explain(err)) });
  }
  function drop() {
    archive.mutate({ id: exercise.id, archived: true }, {
      onSuccess: () => {
        toast({ text: `${exercise.name} deleted`, undo: () => archive.mutate({ id: exercise.id, archived: false }, { onError: failed }) });
        onClose();
      },
      onError: failed,
    });
  }
  const clip = (v: Video) => v.title || 'YouTube video';

  return (
    <aside className={`card panel ${exercise.kind}`} aria-label={exercise.name}>
      <header>
        <h2>{exercise.name}</h2>
        <span style={{ display: 'flex', flex: 'none' }}>
          {coach && <button type="button" className="ic" aria-label="Edit" onClick={onEdit}><Icon name="edit" /></button>}
          {coach && <button type="button" className="ic" aria-label="Delete" disabled={archive.isPending} onClick={drop}><Icon name="trash" /></button>}
          <button type="button" className="ic" aria-label="Close" onClick={onClose}><Icon name="x" /></button>
        </span>
      </header>
      <p className="muted detail">
        {[MEASURES.find((m) => m.id === exercise.measure)!.name, capital(exercise.equipment), capital(exercise.muscles.join(', '))].filter(Boolean).join(' · ')}
      </p>
      {main && (watching === main.id ? (
        <div className="player">
          <iframe src={embed(main.youtube_id, main.start_seconds)} title={clip(main)} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
        </div>
      ) : (
        <button type="button" className="player" aria-label={`Play ${clip(main)}`} onClick={() => setWatching(main.id)}>
          <img src={thumbnail(main.youtube_id)} alt="" />
          <i><Icon name="play" size={28} /></i>
        </button>
      ))}
      {(exercise.videos.length > 1 || (coach && exercise.videos.length > 0)) && (
        <section>
          <h3>Videos</h3>
          {exercise.videos.map((v, i) => (
            <div key={v.id} className="clip">
              <button type="button" disabled={v.unavailable} aria-pressed={v.id === main?.id} onClick={() => setWatching(v.id)}>
                <span className="pic" aria-hidden="true" style={{ background: 'rgba(12, 12, 13, 0.07)' }}>{!v.unavailable && <img src={thumbnail(v.youtube_id)} alt="" loading="lazy" />}</span>
                <span>{clip(v)}{v.unavailable && <b> No longer on YouTube</b>}</span>
              </button>
              {coach && i > 0 && <button type="button" className="ic" aria-label={`Use ${clip(v)} first`} title="Use first" disabled={makeFirst.isPending} onClick={() => makeFirst.mutate({ exercise, video: v }, { onError: failed })}><Icon name="up" size={20} /></button>}
              {coach && <button type="button" className="ic" aria-label={`Remove ${clip(v)}`} disabled={remove.isPending} onClick={() => remove.mutate(v, { onError: failed })}><Icon name="x" size={20} /></button>}
            </div>
          ))}
        </section>
      )}
      {coach && (
        <section>
          <form onSubmit={addVideo} noValidate style={{ gap: 8 }}>
            <label className="field" htmlFor="video-link">Add a YouTube video</label>
            <div className="inline">
              <input id="video-link" className="in" name="link" type="url" inputMode="url" placeholder="Paste the link" autoComplete="off" aria-describedby="video-error" />
              <button className="btn" disabled={add.isPending}>{add.isPending ? 'Adding' : 'Add'}</button>
            </div>
            <p id="video-error" className="detail" role="alert" style={{ fontWeight: 600 }}>{linkError}</p>
          </form>
        </section>
      )}
      {instructions.data && (
        <section><h3>How to do it</h3><p className="steps" style={{ marginTop: 6 }}>{instructions.data}</p></section>
      )}
      {instructions.isError && <section><p className="detail">The notes didn't load. <button type="button" style={{ textDecoration: 'underline' }} onClick={() => void instructions.refetch()}>Try again</button></p></section>}
      {coach && exercise.synonyms.length > 0 && (
        <section><h3>Also found as</h3><p className="muted detail" style={{ marginTop: 6 }}>{exercise.synonyms.join(', ')}</p></section>
      )}
    </aside>
  );
}
