import { Link } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { coachName } from '../lib/data.ts';
import { explain } from '../lib/errors.ts';
import { useSendWithMedia } from '../lib/mediaHooks.ts';
import { dayMonth, iso, today, addDays, weekday } from '../lib/days.ts';
import { useMarkRead, useMessagesOf, useReads, useSendMessage, useUnsent, type Message, type OlderMessages } from '../lib/social.ts';
import { usePartsOf } from '../lib/training.ts';
import { titleOf, type Part } from '../lib/workout.ts';
import { Icon } from '../ui/Icon.tsx';
import { Failed, Loading } from '../ui/State.tsx';
import { useLate } from './late.ts';
import { Attached, PickedFile, PickFile, saysNothing, useAttached, usePicked } from './SentMedia.tsx';
import { useMember } from './Shell.tsx';
import './talk.css';

export const clockTime = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
export const dayName = (d: string) => (d === today() ? 'Today' : d === addDays(today(), -1) ? 'Yesterday' : dayMonth(d));

/** The conversation of one client with their coach. `to` is who the reader writes to. */
export function Talk({ clientId, to }: { clientId: string; to: string }) {
  const me = useMember();
  const { latest: messages, data: mine, older } = useMessagesOf(me, clientId, { often: true });
  const { reads } = useReads(me);
  const unsent = useUnsent(me, 'messages');
  const last = mine.at(-1);
  const theirs = mine.findLast((m) => m.sender_id !== me.userId);
  const seen = reads?.find((r) => r.client_id === clientId)?.read_at;
  const { ready, attached } = useAttached(mine.map((m) => m.id), true);
  const parts = usePartsOf(mine.map((m) => m.part_id));
  /** Who the reader expects on the other side. Coaches share the talks, so once another one wrote, every name is said. */
  const expected = me.role === 'coach' ? clientId : me.coaches[0]?.id;
  const several = mine.some((m) => m.sender_id !== me.userId && m.sender_id !== expected);

  useMarkRead(me, clientId, theirs && reads && (!seen || Date.parse(theirs.created_at) > Date.parse(seen)) ? theirs.created_at : null);

  if (messages.isError && !messages.data) return <Failed retry={() => void messages.refetch()} />;
  if (messages.isPending) return <Loading />;
  return (
    <div className="talk">
      <Older {...older} />
      <ol aria-label={`Messages with ${to}`}>
        {!mine.length && !older.isLoading && !older.failed && <li className="muted detail when">Nothing written yet.</li>}
        {mine.map((m, i) => {
          const day = iso(new Date(m.created_at));
          const files = attached(m.id);
          const first = i === 0 || iso(new Date(mine[i - 1]!.created_at)) !== day;
          return (
            <li key={m.id} className={m.sender_id === me.userId ? 'own' : ''}>
              {first && <p className="muted detail when">{dayName(day)}</p>}
              {several && m.sender_id !== me.userId && (first || mine[i - 1]!.sender_id !== m.sender_id) && <p className="muted detail writer">{m.sender_id === clientId ? to : coachName(me, m.sender_id)}</p>}
              {m.part_id && <About message={m} part={parts.data?.get(m.part_id)} known={parts.isSuccess && !parts.isPlaceholderData} />}
              {!saysNothing(m.body, files) && <p className="bubble" title={clockTime.format(new Date(m.created_at))}>{m.body}</p>}
              <Attached {...files} />
              {unsent.has(m.id) && <Unsent />}
            </li>
          );
        })}
      </ol>
      <WriteTo clientId={clientId} to={to} pictures />
      {/* Pictures come after the words, and push them up. */}
      <End of={`${last?.id}|${ready}|${last && attached(last.id).sent.length}`} />
    </div>
  );
}

/** Above a talk that goes back further than what is shown. */
export function Older({ isLoading, failed, more, busy, show }: OlderMessages) {
  if (isLoading) return <Loading />;
  if (failed) return <p className="muted detail when" role="alert">Older messages didn't load. <button type="button" className="see small" onClick={show}>Try again</button></p>;
  return more && <p className="when"><button type="button" className="see small" aria-disabled={busy} onClick={busy ? undefined : show}>{busy ? 'Loading' : 'Show older'}</button></p>;
}
/** Keeps the newest message in sight. */
export function End({ of }: { of: string | undefined }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [of]);
  return <div ref={end} />;
}
/** Under a message that waits for a signal. It comes a moment later, so nothing jumps when a message goes out at once. */
export function Unsent() {
  return useLate(true) && <p className="muted detail unsent">Not sent yet</p>;
}

/** The section a comment is about, which it opens: the day for a coach, the session for the client. */
function About({ message, part, known }: { message: Message; part: Part | undefined; known: boolean }) {
  const me = useMember();
  // The space is there before the name is, so the talk doesn't move.
  if (!part) return <p className="about muted detail">{known ? 'About a section that is no longer in the plan' : ''}</p>;
  const name = `${titleOf(part)}, ${weekday(part.day)} ${dayMonth(part.day)}`;
  return me.role === 'coach'
    ? <Link to="/day" search={{ day: part.day, who: message.client_id, part: part.id }} className="about see small">{name}</Link>
    : <Link to="/today" search={{ day: part.day, part: part.id }} className="about see small">{name}</Link>;
}

/** A box to write in, with ready answers when there are any. */
export function WriteTo({ clientId, to, partId = null, pictures, replies, onSent }: { clientId: string; to: string; /** A picture or video can go with it. */ pictures?: boolean; /** The section it is about, for a comment on a result. */ partId?: string | null; replies?: string[]; onSent?: () => void }) {
  const me = useMember();
  const send = useSendMessage(me);
  const { mutateAsync: sendWith } = useSendWithMedia(me);
  async function go(body: string, file: File | undefined) {
    if (file) await sendWith({ clientId, body, partId, file });
    else send(clientId, body, partId);
    onSent?.();
  }
  return <WriteBox to={to} replies={replies} pictures={pictures} onSend={go} />;
}

/** The box itself, for a person or for a team. */
export function WriteBox({ to, replies = [], pictures = false, onSend }: { to: string; replies?: string[]; pictures?: boolean; /** When it fails, nothing was sent, and the words and the file stay. */ onSend: (text: string, file: File | undefined) => Promise<void> | void }) {
  const [text, setText] = useState('');
  const box = useRef<HTMLTextAreaElement>(null);
  const { picked, why, setWhy, pick, clear } = usePicked();
  const [busy, setBusy] = useState(false);
  async function go() {
    if (busy || (!text.trim() && !picked)) return;
    setBusy(true);
    try {
      await onSend(text, picked?.file);
      setText('');
      clear();
    } catch (e) {
      setWhy(explain(e));
    }
    setBusy(false);
  }
  return (
    <form className="write" onSubmit={(e) => { e.preventDefault(); void go(); }}>
      {replies.length > 0 && <div className="wrap">{replies.map((r) => <button key={r} type="button" className="chip" onClick={() => { setText(r); box.current?.focus(); }}>{r}</button>)}</div>}
      {picked && <PickedFile picked={picked} onDrop={clear} />}
      {why && <p className="alert detail why" role="alert">{why}</p>}
      <div className="inline">
        {pictures && <PickFile onPick={pick} />}
        <textarea ref={box} className="in" rows={1} aria-label={`Write to ${to}`} placeholder={`Write to ${to}`} value={text} readOnly={busy} maxLength={2000} enterKeyHint="send"
          onChange={(e) => setText(e.target.value)}
          // On a phone, Enter makes a new line and the button sends.
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && matchMedia('(pointer: fine)').matches) { e.preventDefault(); void go(); } }} />
        <button className="btn" aria-label="Send" disabled={busy || (!text.trim() && !picked)}><Icon name="up" /></button>
      </div>
    </form>
  );
}
