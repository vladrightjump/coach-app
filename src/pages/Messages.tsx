import { Link, useSearch } from '@tanstack/react-router';
import { useState, type ReactNode } from 'react';
import { coachName, usePeople } from '../lib/data.ts';
import { iso, today } from '../lib/days.ts';
import { usePhone } from '../lib/device.ts';
import { unread, useMessages, useReads, type Message } from '../lib/social.ts';
import type { Me } from '../lib/types.ts';
import { useTeamSizes, useTeamTalks, type TeamTalk as Chat } from '../lib/teamChat.ts';
import { inWords, isPersonal } from '../lib/needs.ts';
import { Face } from '../ui/Face.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Failed, Loading } from '../ui/State.tsx';
import { useMember } from './Shell.tsx';
import { clockTime, dayName, Talk } from './Talk.tsx';
import { ChatReaders, readersText, TeamTalk } from './TeamTalk.tsx';

/** What stands in a list for a chat: who wrote last, and what. */
const lastIn = ({ team, last }: Chat, me: string) => (last ? `${last.sender_id === me ? 'You' : last.sender_name}: ${last.body}` : team.chat ? 'Nothing written yet' : 'Off');
/** The last words of a talk, with who wrote them when it isn't who the row is about. */
const wordsOf = ({ sender_id, body }: Message, me: Me, about: string | undefined) => `${sender_id === me.userId ? 'You: ' : sender_id === about ? '' : `${coachName(me, sender_id)}: `}${body}`;
const New = () => <span className="news" role="img" aria-label="New" />;

/** One talk over the whole page of a phone. */
function TalkPage({ back, name, about, action, children }: { back: ReactNode; name: string; about?: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <div className="narrow page-talk">
      <div className="head">
        <span className="tools title">{back}<Face name={name} /><span className="talk-name"><h1 className="small">{name}</h1>{about}</span></span>
        {action}
      </div>
      {children}
    </div>
  );
}

/** A client's talk with their coach. With a team chat there is a list first, the coach on top. */
export function Messages() {
  const me = useMember();
  const { team, open } = useSearch({ from: '/app/messages' });
  const chats = useTeamTalks(me, true);
  // Once the talk opened by itself it stays, so a chat that is turned on meanwhile doesn't take away what someone is writing.
  const [alone, setAlone] = useState<boolean | null>(null);
  if (alone === null && !chats.isPending) setAlone(!chats.talks.length);
  const toList = <Link to="/messages" className="ic back" aria-label="Back to messages"><Icon name="left" size={26} /></Link>;
  const toToday = <Link to="/today" className="ic back" aria-label="Back to today"><Icon name="left" size={26} /></Link>;
  if (team) {
    const chat = chats.talks.find((t) => t.team.id === team);
    if (chat) return <TalkPage back={toList} name={chat.team.name} about={<ChatReaders team={chat.team} />}><TeamTalk key={team} team={chat.team} /></TalkPage>;
    if (chats.isPending) return <Loading />;
    if (chats.isError) return <Failed retry={chats.refetch} />;
    return <div className="empty"><h3>You can't open this chat</h3><p className="muted">It is off, or you aren't in this team now.</p><Link to="/messages" className="btn">Your messages</Link></div>;
  }
  if (alone === null) return <Loading />;
  if (alone || open) return <TalkPage back={alone ? toToday : toList} name={me.coach}><Talk clientId={me.userId} to={me.coach} /></TalkPage>;
  return (
    <div className="narrow">
      <div className="head"><span className="tools title">{toToday}<h1>Messages</h1></span></div>
      <Talks chats={chats.talks} />
    </div>
  );
}

function Talks({ chats }: { chats: Chat[] }) {
  const me = useMember();
  const messages = useMessages(me, true);
  const { reads } = useReads(me);
  const sizes = useTeamSizes(me.workspaceId).data;
  const last = messages.data?.at(-1);
  const when = (at: string | undefined) => at && <time className="muted detail" dateTime={at}>{iso(new Date(at)) === today() ? clockTime.format(new Date(at)) : dayName(iso(new Date(at)))}</time>;
  return (
    <ul className="rows talks">
      <li>
        <Link to="/messages" search={{ open: 'coach' }} className="row">
          <Face name={me.coach} />
          <span><b>{me.coach}</b><span className="muted detail cut">{last ? wordsOf(last, me, me.coaches[0]?.id) : messages.data && 'Nothing written yet'}</span></span>
          {when(last?.created_at)}
          {unread(messages.data, reads, me).size > 0 && <New />}
        </Link>
      </li>
      {chats.map((c) => (
        <li key={c.team.id}>
          <Link to="/messages" search={{ team: c.team.id }} className="row">
            <Face name={c.team.name} />
            <span><b>{c.team.name}{sizes?.has(c.team.id) && `, ${readersText(me, sizes.get(c.team.id)!)}`}</b><span className="muted detail cut">{lastIn(c, me.userId)}</span></span>
            {when(c.last?.created_at)}
            {c.isNew && <New />}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Every client's talk and the chats of teams, the ones that wait for an answer first. */
export function Inbox() {
  const me = useMember();
  const phone = usePhone();
  const { who, team } = useSearch({ from: '/app/inbox' });
  const people = usePeople(me.workspaceId);
  const messages = useMessages(me, true);
  const { reads } = useReads(me);
  const chats = useTeamTalks(me, true);
  const [first, setFirst] = useState<string | null>(null);
  const titled = (inside: ReactNode) => <><div className="head"><h1>Inbox</h1></div>{inside}</>;
  if (people.isError || (messages.isError && !messages.data) || chats.isError) return titled(<Failed retry={() => { void people.refetch(); void messages.refetch(); chats.refetch(); }} />);
  if (people.isPending || messages.isPending || chats.isPending) return titled(<Loading />);
  const news = unread(messages.data, reads, me);
  const withPeople = people.data.clients.map((p) => {
    const talk = messages.data!.filter((m) => m.client_id === p.user_id);
    const last = talk.at(-1);
    return { id: p.user_id, name: p.name, team: null, at: last?.created_at ?? '', waits: talk.findLast(isPersonal)?.sender_id === p.user_id, isNew: news.has(p.user_id), says: last ? wordsOf(last, me, p.user_id) : messages.full ? 'Nothing lately' : 'Nothing written yet' };
  });
  // Nobody waits for an answer in a chat. It has its place by when something was written.
  const withTeams = chats.talks.map((c) => ({ id: c.team.id, name: c.team.name, team: c.team, at: c.last?.created_at ?? '', waits: false, isNew: c.isNew, says: lastIn(c, me.userId) }));
  const talks = [...withPeople, ...withTeams].sort((a, b) => Number(b.waits) - Number(a.waits) || b.at.localeCompare(a.at) || a.name.localeCompare(b.name));
  const waiting = talks.filter((t) => t.waits).length;
  // Stays on the same person when the order changes, so nothing typed moves to someone else.
  if (!first && talks[0]) setFirst(talks[0].id);
  const open = talks.find((t) => t.id === (team ?? who ?? (phone ? undefined : first)));
  const inside = open && (open.team ? <TeamTalk key={open.id} team={open.team} /> : <Talk key={open.id} clientId={open.id} to={open.name} />);
  const about = open?.team && <ChatReaders team={open.team} />;
  const page = open && !open.team && <Link to="/clients/$id" params={{ id: open.id }} className="btn quiet">Open page</Link>;
  if (phone && open) return <TalkPage back={<Link to="/inbox" className="ic back" aria-label="Back to the inbox"><Icon name="left" size={26} /></Link>} name={open.name} about={about} action={page}>{inside}</TalkPage>;
  return (
    <>
      <div className="head"><h1>{waiting ? `${inWords(waiting).replace(/^./, (c) => c.toUpperCase())} to answer` : talks.some((t) => t.isNew) ? 'New messages' : talks.length ? 'Everyone has an answer' : 'Inbox'}</h1></div>
      {!talks.length ? (
        <div className="empty"><h2>No clients yet</h2><p className="muted">Messages with your clients show up here.</p><Link to="/clients" className="btn">Invite someone</Link></div>
      ) : (
        <div className="inbox">
          <ul className="rows">
            {talks.map((t) => (
              <li key={t.id}>
                <Link to="/inbox" search={t.team ? { team: t.id } : { who: t.id }} className="row" aria-current={open?.id === t.id ? 'true' : undefined}>
                  <Face name={t.name} />
                  <span><b>{t.name}{t.team && <small className="muted"> Team</small>}</b><span className="muted detail cut">{t.says}</span></span>
                  {t.isNew && <New />}
                </Link>
              </li>
            ))}
          </ul>
          {open && (
            <section className="talk-box" aria-label={open.name}>
              <div className="between"><div className="talk-name"><h2>{open.name}</h2>{about}</div>{page}</div>
              {inside}
            </section>
          )}
        </div>
      )}
    </>
  );
}
