import { useEffect, useRef, useState } from 'react';
import { dayMonth, iso, today, addDays } from '../lib/days.ts';
import { useMessages, useReads, useSendMessage } from '../lib/social.ts';
import { Icon } from '../ui/Icon.tsx';
import { Failed, Loading } from '../ui/State.tsx';
import { useMember } from './Shell.tsx';

const clockTime = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
const dayName = (d: string) => (d === today() ? 'Today' : d === addDays(today(), -1) ? 'Yesterday' : dayMonth(d));

/** The conversation of one client with their coach. `to` is who the reader writes to. */
export function Talk({ clientId, to }: { clientId: string; to: string }) {
  const me = useMember();
  const messages = useMessages(me, true);
  const { reads, mark } = useReads(me);
  const end = useRef<HTMLDivElement>(null);
  const mine = (messages.data ?? []).filter((m) => m.client_id === clientId);
  const last = mine.at(-1);
  const theirs = mine.findLast((m) => m.sender_id !== me.userId);
  const seen = reads?.find((r) => r.client_id === clientId)?.read_at;

  useEffect(() => {
    // Only while someone looks at it, so a phone in a pocket doesn't read anything.
    const look = () => {
      if (document.visibilityState !== 'visible' || !theirs || !reads) return;
      if (!seen || Date.parse(theirs.created_at) > Date.parse(seen)) mark({ clientId, at: theirs.created_at });
    };
    look();
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, [theirs, reads, seen, clientId, mark]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [last?.id]);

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
              <p className="bubble" title={clockTime.format(new Date(m.created_at))}>{m.body}</p>
            </li>
          );
        })}
      </ol>
      <WriteTo clientId={clientId} to={to} />
      <div ref={end} />
    </div>
  );
}

/** A box to write in, with ready answers when there are any. */
export function WriteTo({ clientId, to, replies = [], onSent }: { clientId: string; to: string; replies?: string[]; onSent?: () => void }) {
  const me = useMember();
  const send = useSendMessage(me);
  const [text, setText] = useState('');
  const box = useRef<HTMLTextAreaElement>(null);
  function go() {
    if (!text.trim()) return;
    send(clientId, text);
    setText('');
    onSent?.();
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
