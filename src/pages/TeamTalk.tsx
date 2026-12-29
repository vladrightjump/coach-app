import { useState } from 'react';
import { usePeople } from '../lib/data.ts';
import { iso } from '../lib/days.ts';
import { useUnsent } from '../lib/social.ts';
import type { Me } from '../lib/types.ts';
import { canDelete, newestUnread, useDeleteTeamMessage, useMarkTeamRead, useSendToTeam, useMessagesIn, useTeamReads, useTeamSizes, type TeamMessage, type TeamTalk as Talk } from '../lib/teamChat.ts';
import { Icon } from '../ui/Icon.tsx';
import { Sheet, SheetHead, useClose } from '../ui/Sheet.tsx';
import { Failed, Loading } from '../ui/State.tsx';
import { useMember } from './Shell.tsx';
import { clockTime, dayName, End, Older, Unsent, WriteBox } from './Talk.tsx';

export const peopleText = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`;

/** The coaches are in every chat, and the number is without them. */
export const readersText = (me: Pick<Me, 'coach' | 'coaches'>, people: number) => `${me.coaches.length > 1 ? `${me.coaches.length} coaches` : me.coach} and ${peopleText(people)}`;

/** Who reads along. Clients can't see who they are, only how many. */
export function ChatReaders({ team }: { team: Talk['team'] }) {
  const me = useMember();
  const size = useTeamSizes(me.workspaceId, team.chat).data?.get(team.id);
  return <p className="muted detail readers">{!team.chat ? 'Off' : size === undefined ? '' : `${readersText(me, size)} can read this`}</p>;
}

/** The chat of a team: everyone in it and the coaches. */
export function TeamTalk({ team }: { team: Talk['team'] }) {
  const me = useMember();
  const { latest: messages, data: all, older } = useMessagesIn(me, team.id);
  const { reads } = useTeamReads(me);
  const people = usePeople(me.workspaceId).data;
  const unsent = useUnsent(me, 'team_messages');
  const send = useSendToTeam(me);
  const [asked, setAsked] = useState<TeamMessage | null>(null);
  useMarkTeamRead(me, team.id, newestUnread(messages.data, team.id, reads, me));

  if (messages.isError && !messages.data) return <Failed retry={() => void messages.refetch()} />;
  if (messages.isPending) return <Loading />;
  const dayOf = (m: TeamMessage | undefined) => m && iso(new Date(m.created_at));
  // Only coaches can see who is in a team.
  const hasLeft = (id: string) => me.role === 'coach' && Boolean(people?.clients.some((p) => p.user_id === id)) && !team.people.includes(id);
  return (
    <div className="talk">
      <Older {...older} />
      <ol aria-label={`Messages with ${team.name}`}>
        {!all.length && !older.isLoading && !older.failed && <li className="muted detail when">Nothing written yet.</li>}
        {all.map((m, i) => {
          const before = all[i - 1];
          const newDay = dayOf(m) !== dayOf(before);
          const own = m.sender_id === me.userId;
          return (
            <li key={m.id} className={own ? 'own' : ''}>
              {newDay && <p className="muted detail when">{dayName(dayOf(m)!)}</p>}
              {!own && (newDay || before?.sender_id !== m.sender_id) && <p className="muted detail writer">{m.sender_name}{hasLeft(m.sender_id) && ', not in the team now'}</p>}
              <div className="bubble-row">
                <p className="bubble" title={clockTime.format(new Date(m.created_at))}>{m.body}</p>
                {canDelete(m, me) && <button type="button" className="ic drop" aria-label={`Delete “${m.body.slice(0, 40)}”`} onClick={() => setAsked(m)}><Icon name="trash" size={18} /></button>}
              </div>
              {unsent.has(m.id) && <Unsent />}
            </li>
          );
        })}
      </ol>
      {team.chat
        ? <WriteBox to={team.name} onSend={(text) => send(team.id, text)} />
        : <p className="muted detail chat-off">This chat is off. You can still read what was said.{me.role === 'coach' && ' To turn it on again, open the team under Clients.'}</p>}
      <End of={all.at(-1)?.id} />
      {asked && <Sheet label="Delete this message?" onClose={() => setAsked(null)}><AskDelete message={asked} /></Sheet>}
    </div>
  );
}

function AskDelete({ message }: { message: TeamMessage }) {
  const me = useMember();
  const remove = useDeleteTeamMessage(me);
  const close = useClose();
  return (
    <>
      <SheetHead title="Delete this message?" />
      <div className="stack">
        <blockquote className="quoted">{message.body}</blockquote>
        <p className="muted">It goes away for everyone in the team. You can't get it back.</p>
        <button type="button" className="btn wide tall danger" onClick={() => { remove(message); close(); }}>Delete the message</button>
        <button type="button" className="btn quiet wide" onClick={close}>Keep it</button>
      </div>
    </>
  );
}
