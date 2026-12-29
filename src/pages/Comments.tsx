import { coachName, usePeople } from '../lib/data.ts';
import { dayMonth, iso, today, weekday } from '../lib/days.ts';
import { readBeside, useMarkRead, useMessagesOf, useReads, useUnsent, type Message } from '../lib/social.ts';
import { titleOf, type Part } from '../lib/workout.ts';
import { Sheet, SheetHead } from '../ui/Sheet.tsx';
import { Failed, Loading } from '../ui/State.tsx';
import { Attached, saysNothing, useAttached } from './SentMedia.tsx';
import { useMember } from './Shell.tsx';
import { clockTime, dayName, Older, WriteTo } from './Talk.tsx';
import './comments.css';

type Props = { me: string; ws: string; /** Whose result it is. */ clientId: string; partId: string; /** Whether they wrote something that isn't sent. */ onTyped?: (is: boolean) => void };

/** The name of who wrote. A client knows only themselves and the coaches. */
function useNames(ws: string) {
  const me = useMember();
  const people = usePeople(ws);
  return (id: string) => people.data?.members.find((p) => p.user_id === id)?.name ?? (me.role === 'client' || people.data ? coachName(me, id) : 'them');
}

/** What was said about one person's result, with a box to write in. The same words are in their talk. */
export function Comments({ me, ws, clientId, partId, onTyped }: Props) {
  const member = useMember();
  const { latest: messages, data: said, older } = useMessagesOf(member, clientId, { partId, often: true });
  const { reads } = useReads(member);
  const nameOf = useNames(ws);
  const unsent = useUnsent(member, 'messages');
  useMarkRead(member, clientId, readBeside(messages.data ?? [], partId, clientId, reads, member));
  const { attached } = useAttached(said.map((m) => m.id), true);
  // A coach's own training has nobody to talk to.
  if (clientId === me && member.role === 'coach') return null;
  const at = (m: Message) => {
    const day = iso(new Date(m.created_at));
    if (unsent.has(m.id)) return 'not sent yet';
    return day === today() ? clockTime.format(new Date(m.created_at)) : dayName(day);
  };
  return (
    <section className="comments" aria-label="Comments" onInput={(e) => onTyped?.((e.target as HTMLTextAreaElement).value !== '')}>
      {messages.isError && !messages.data ? <Failed retry={() => void messages.refetch()} /> : messages.isPending ? <Loading /> : (
        <>
          <Older {...older} />
          {said.length > 0 && (
            <ol>
              {said.map((m) => [m, attached(m.id)] as const).map(([m, files]) => (
                <li key={m.id} className={m.sender_id === me ? 'own' : ''}>
                  <p className="muted detail">{m.sender_id === me ? 'You' : nameOf(m.sender_id)}, {at(m)}</p>
                  {!saysNothing(m.body, files) && <p className="bubble">{m.body}</p>}
                  <Attached {...files} />
                </li>
              ))}
            </ol>
          )}
          <WriteTo key={`${clientId}|${partId}`} clientId={clientId} partId={partId} pictures to={member.role === 'client' ? member.coach : nameOf(clientId)} onSent={() => onTyped?.(false)} />
        </>
      )}
    </section>
  );
}

/** For the session: comments show once it is done, or when the coach already said something. */
export function SessionComments({ part, done, onTyped }: { part: Part; done: boolean; /** Whether they wrote something that isn't sent. */ onTyped: (is: boolean) => void }) {
  const me = useMember();
  const { data: said } = useMessagesOf(me, me.userId, { partId: part.id, enabled: me.role === 'client' });
  if (me.role !== 'client' || (!done && !said.length)) return null;
  return <Comments me={me.userId} ws={me.workspaceId} clientId={me.userId} partId={part.id} onTyped={onTyped} />;
}

/** The last comment on a card of today. `asks` offers to write the first one. */
export function LastComment({ part, asks, onOpen }: { part: Part; asks: boolean; onOpen: () => void }) {
  const me = useMember();
  const nameOf = useNames(me.workspaceId);
  const last = useMessagesOf(me, me.userId, { partId: part.id, enabled: me.role === 'client' }).data.at(-1);
  if (me.role !== 'client' || (!last && !asks)) return null;
  return (
    <div className="last-comment">
      {last && <p><span className="muted">{last.sender_id === me.userId ? 'You' : nameOf(last.sender_id)}:</span> {last.body}</p>}
      <button type="button" className="see small" onClick={onOpen}>Say something<span className="hide"> about {titleOf(part)}</span></button>
    </div>
  );
}

export function CommentsSheet({ part, onClose }: { part: Part; onClose: () => void }) {
  const me = useMember();
  return (
    <Sheet label={`Comments on ${titleOf(part)}`} onClose={onClose} guard>
      <SheetHead title={titleOf(part)} />
      <p className="muted detail">{weekday(part.day)} {dayMonth(part.day)}. {me.coach} sees what you write here.</p>
      <Comments me={me.userId} ws={me.workspaceId} clientId={me.userId} partId={part.id} />
    </Sheet>
  );
}
