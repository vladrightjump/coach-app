import { Link } from '@tanstack/react-router';
import { useState, type FormEvent } from 'react';
import { useArchive, useInstructions, useVideoActions } from '../lib/data.ts';
import { usePhone } from '../lib/device.ts';
import { explain } from '../lib/errors.ts';
import { MEASURES, type Exercise, type Video } from '../lib/types.ts';
import { embed, parseYouTube, thumbnail } from '../lib/youtube.ts';
import { CloseWith, Sheet, SheetHead, useClose } from '../ui/Sheet.tsx';
import { Icon } from '../ui/Icon.tsx';
import { useToast } from '../ui/Toast.tsx';
import { useMember } from './Shell.tsx';

type Props = { exercise: Exercise; coach: boolean; ws: string; onClose: () => void; onEdit: () => void };

/** As tall as what is in it, unless there is a video or the coach can change it. */
const tall = (exercise: Exercise, coach = false) => (coach || exercise.hasVideo ? 'full ' : '');

/** A sheet over the list on phones, a panel beside it on desktop. */
export function ExercisePanel(props: Props) {
  const phone = usePhone();
  const { exercise, onClose } = props;
  if (phone) return <Sheet label={exercise.name} className={`card ${tall(exercise, props.coach)}${exercise.kind}`} onClose={onClose}><Content {...props} /></Sheet>;
  return (
    <aside className={`card panel ${exercise.kind}`} aria-label={exercise.name}>
      <CloseWith value={onClose}><Content {...props} /></CloseWith>
    </aside>
  );
}

/** The same exercise over any other page, only to look at. */
export function ExerciseSheet({ exercise, ws, onClose }: Pick<Props, 'exercise' | 'ws' | 'onClose'>) {
  return <Sheet label={exercise.name} className={`card ${tall(exercise)}${exercise.kind}`} onClose={onClose}><Content exercise={exercise} ws={ws} coach={false} onClose={onClose} onEdit={() => {}} /></Sheet>;
}

function Content({ exercise, coach, ws, onEdit }: Props) {
  const me = useMember();
  const close = useClose();
  const instructions = useInstructions(exercise.id);
  const archive = useArchive(ws);
  const { add, remove, makeFirst } = useVideoActions(ws);
  const toast = useToast();
  const [watching, setWatching] = useState<string | null>(null);
  const [link, setLink] = useState('');
  const [linkError, setLinkError] = useState('');
  const failed = (e: unknown) => toast({ text: explain(e) });
  const main = exercise.videos.find((v) => v.id === watching) ?? exercise.videos.find((v) => !v.unavailable);

  function addLink(text: string) {
    const link = parseYouTube(text);
    if (!link) return setLinkError('Copy the link of one YouTube video, then add it here.');
    if (exercise.videos.some((v) => v.youtube_id === link.id)) return setLinkError('This exercise already has that video.');
    setLinkError('');
    add.mutate({ exercise, link }, { onSuccess: () => setLink(''), onError: (err) => setLinkError(explain(err)) });
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (link.trim()) return addLink(link);
    try {
      const copied = await navigator.clipboard.readText();
      setLink(copied.slice(0, 500));
      addLink(copied);
    } catch {
      document.getElementById('video-link')?.focus(); // Not allowed to read it, so they paste by hand.
    }
  }
  function drop() {
    archive.mutate({ id: exercise.id, archived: true }, {
      onSuccess: () => {
        toast({ text: `${exercise.name} deleted`, undo: () => archive.mutate({ id: exercise.id, archived: false }, { onError: failed }) });
        close();
      },
      onError: failed,
    });
  }
  const clip = (v: Video) => v.title || 'YouTube video';

  return (
    <>
      <SheetHead title={exercise.name}>
        {coach && <button type="button" className="ic" aria-label="Edit" onClick={onEdit}><Icon name="edit" /></button>}
      </SheetHead>
      <p className="muted detail">
        {[MEASURES.find((m) => m.id === exercise.measure)!.name, exercise.equipment, exercise.muscles.join(', ')].filter(Boolean).join(', ')}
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
      {!main && !coach && (
        <section className="note">
          <p>There is no video{instructions.isSuccess && !instructions.data && ' and no note'} for this exercise yet.</p>
          {me.role === 'client' && <Link to="/messages" search={{ open: 'coach' }} className="btn quiet">Ask {me.coach} how to do it</Link>}
        </section>
      )}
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
          <form onSubmit={(e) => void submit(e)} noValidate style={{ gap: 8 }}>
            <label className="field" htmlFor="video-link">Add a YouTube video</label>
            <div className="inline">
              <input id="video-link" className="in" type="url" inputMode="url" placeholder="Link to the video" autoComplete="off" aria-describedby="video-error" value={link} onChange={(e) => setLink(e.target.value)} />
              <button className="btn" disabled={add.isPending}>{add.isPending ? 'Adding' : link.trim() ? 'Add' : 'Paste'}</button>
            </div>
            <p id="video-error" className="detail" role="alert" style={{ fontWeight: 600 }}>{linkError}</p>
          </form>
          <a className="btn quiet wide" href={`https://www.youtube.com/results?search_query=${encodeURIComponent(`${exercise.name} exercise`)}`} target="_blank" rel="noreferrer">Look for one on YouTube</a>
        </section>
      )}
      {instructions.data && (
        <section><h3>How to do it</h3><p className="steps" style={{ marginTop: 6 }}>{instructions.data}</p></section>
      )}
      {instructions.isError && <section><p className="detail">The notes didn't load. <button type="button" style={{ textDecoration: 'underline' }} onClick={() => void instructions.refetch()}>Try again</button></p></section>}
      {coach && exercise.synonyms.length > 0 && (
        <section><h3>Also found as</h3><p className="muted detail" style={{ marginTop: 6 }}>{exercise.synonyms.join(', ')}</p></section>
      )}
      {coach && <section><button type="button" className="btn quiet alert" disabled={archive.isPending} onClick={drop}><Icon name="trash" size={18} />Delete</button></section>}
    </>
  );
}
