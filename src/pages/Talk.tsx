import { Link } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { dayMonth, iso, today, addDays, weekday } from '../lib/days.ts';
import { useMarkRead, useMessages, useReads, useSendMessage, useUnsent, type Message } from '../lib/social.ts';
import { usePartsOf } from '../lib/training.ts';
import { titleOf, type Part } from '../lib/workout.ts';
import { Icon } from '../ui/Icon.tsx';
import { Failed, Loading } from '../ui/State.tsx';
import { useMember } from './Shell.tsx';
import './talk.css';

export const clockTime = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
export const dayName = (d: string) => (d === today() ? 'Today' : d === addDays(today(), -1) ? 'Yesterday' : dayMonth(d));

/** The conversation of one client with their coach. `to` is who the reader writes to. */
export function Talk({ clientId, to }: { clientId: string; to: string }) {
  const me = useMember();
  const messages = useMessages(me, true);
  const { reads } = useReads(me);
  const unsent = useUnsent(me, 'messages');
  const mine = (messages.data ?? []).filter((m) => m.client_id === clientId);
  const last = mine.at(-1);
  const theirs = mine.findLast((m) => m.sender_id !== me.userId);
  const seen = reads?.find((r) => r.client_id === clientId)?.read_at;
  const parts = usePartsOf(mine.map((m) => m.part_id));

  useMarkRead(me, clientId, theirs && reads && (!seen || Date.parse(theirs.created_at) > Date.parse(seen)) ? theirs.created_at : null);

  if (messages.isError && !messages.data) return <Failed retry={() => void messages.refetch()} />;
  if (messages.isPending) return <Loading />;
  return (
    <div className="talk">
      <ol aria-label={`Messages with ${to}`}>
        {!mine.length && <li className="muted detail when">Nothing written yet.</li>}
        {mine.map((m, i) => {
          const day = iso(new Date(m.created_at));
          const first = i === 0 || iso(new Date(mine[i - 1]!.created_at)) !== day;
          return (
            <li key={m.id} className={m.sender_id === me.userId ? 'own' : ''}>
              {first && <p className="muted detail when">{dayName(day)}</p>}
              {m.part_id && <About message={m} part={parts.data?.get(m.part_id)} known={parts.isSuccess && !parts.isPlaceholderData} />}
              <p className="bubble" title={clockTime.format(new Date(m.created_at))}>{m.body}</p>
              {unsent.has(m.id) && <Unsent />}
            </li>
          );
        })}
      </ol>
      <WriteTo clientId={clientId} to={to} />
      <End of={last?.id} />
    </div>
  );
}

/** Keeps the newest message in sight. */
export function End({ of }: { of: string | undefined }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [of]);
  return <div ref={end} />;
}
/** Under a message that waits for a signal. It comes a moment later, so nothing jumps when a message goes out at once. */
export function Unsent() {
  const [late, setLate] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLate(true), 1500);
    return () => clearTimeout(timer);
  }, []);
  return late && <p className="muted detail unsent">Not sent yet</p>;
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
export function WriteTo({ clientId, to, partId = null, replies, onSent }: { clientId: string; to: string; /** The section it is about, for a comment on a result. */ partId?: string | null; replies?: string[]; onSent?: () => void }) {
  const send = useSendMessage(useMember());
  return <WriteBox to={to} replies={replies} onSend={(text) => { send(clientId, text, partId); onSent?.(); }} />;
}

/** The box itself, for a person or for a team. */
export function WriteBox({ to, replies = [], onSend }: { to: string; replies?: string[]; onSend: (text: string) => void }) {
  const [text, setText] = useState('');
  const box = useRef<HTMLTextAreaElement>(null);
  function go() {
    if (!text.trim()) return;
    onSend(text);
    setText('');
  }
  return (
    <form className="write" onSubmit={(e) => { e.preventDefault(); go(); }}>
      {replies.length > 0 && <div className="wrap">{replies.map((r) => <button key={r} type="button" className="chip" onClick={() => { setText(r); box.current?.focus(); }}>{r}</button>)}</div>}
      <div className="inline">
        <textarea ref={box} className="in" rows={1} aria-label={`Write to ${to}`} placeholder={`Write to ${to}`} value={text} maxLength={2000} enterKeyHint="send"
          onChange={(e) => setText(e.target.value)}
          // On a phone, Enter makes a new line and the button sends.
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && matchMedia('(pointer: fine)').matches) { e.preventDefault(); go(); } }} />
        <button className="btn" aria-label="Send" disabled={!text.trim()}><Icon name="up" /></button>
      </div>
    </form>
  );
}
