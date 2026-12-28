import { Link, useSearch } from '@tanstack/react-router';
import { useState } from 'react';
import { usePeople } from '../lib/data.ts';
import { usePhone } from '../lib/device.ts';
import { unread, useMessages, useReads } from '../lib/social.ts';
import { inWords } from '../lib/needs.ts';
import { Face } from '../ui/Face.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Failed, Loading } from '../ui/State.tsx';
import { useMember } from './Shell.tsx';
import { Talk } from './Talk.tsx';

/** A client's talk with their coach. */
export function Messages() {
  const me = useMember();
  return (
    <div className="narrow page-talk">
      <div className="head">
        <span className="tools title">
          <Link to="/today" className="ic back" aria-label="Back to today"><Icon name="left" size={26} /></Link>
          <Face name={me.coach} />
          <h1 className="small">{me.coach}</h1>
        </span>
      </div>
      <Talk clientId={me.userId} to={me.coach} />
    </div>
  );
}

/** Every client's talk, the ones that wait for an answer first. */
export function Inbox() {
  const me = useMember();
  const phone = usePhone();
  const { who } = useSearch({ from: '/app/inbox' });
  const people = usePeople(me.workspaceId);
  const messages = useMessages(me, true);
  const { reads } = useReads(me);
  const [first, setFirst] = useState<string | null>(null);
  if (people.isError || (messages.isError && !messages.data)) return <Failed retry={() => { void people.refetch(); void messages.refetch(); }} />;
  if (people.isPending || messages.isPending) return <Loading />;
  const news = unread(messages.data, reads, me);
  const talks = people.data.clients
    .map((p) => ({ ...p, last: messages.data!.filter((m) => m.client_id === p.user_id).at(-1) }))
    .map((p) => ({ ...p, waits: p.last?.sender_id === p.user_id }))
    .sort((a, b) => Number(b.waits) - Number(a.waits) || (b.last?.created_at ?? '').localeCompare(a.last?.created_at ?? '') || a.name.localeCompare(b.name));
  const waiting = talks.filter((t) => t.waits).length;
  // Stays on the same person when the order changes, so nothing typed moves to someone else.
  if (!first && talks[0]) setFirst(talks[0].user_id);
  const open = talks.find((t) => t.user_id === (who ?? (phone ? undefined : first)));
  if (phone && open) {
    return (
      <div className="page-talk">
        <div className="head">
          <span className="tools title">
            <Link to="/inbox" className="ic back" aria-label="Back to the inbox"><Icon name="left" size={26} /></Link>
            <h1 className="small">{open.name}</h1>
          </span>
          <Link to="/clients/$id" params={{ id: open.user_id }} className="btn quiet">Open page</Link>
        </div>
        <Talk key={open.user_id} clientId={open.user_id} to={open.name} />
      </div>
    );
  }
  return (
    <>
      <div className="head"><h1>{waiting ? `${inWords(waiting).replace(/^./, (c) => c.toUpperCase())} to answer` : talks.length ? 'Everyone has an answer' : 'Inbox'}</h1></div>
      {!talks.length ? (
        <div className="empty"><h3>No clients yet</h3><p className="muted">Messages with your clients show up here.</p><Link to="/clients" className="btn">Invite someone</Link></div>
      ) : (
        <div className="inbox">
          <ul className="rows">
            {talks.map((t) => (
              <li key={t.user_id}>
                <Link to="/inbox" search={{ who: t.user_id }} className="row" aria-current={open?.user_id === t.user_id ? 'true' : undefined}>
                  <Face name={t.name} />
                  <span><b>{t.name}</b><span className="muted detail cut">{t.last ? `${t.last.sender_id === me.userId ? 'You: ' : ''}${t.last.body}` : 'Nothing written yet'}</span></span>
                  {news.has(t.user_id) && <span className="news" role="img" aria-label="New" />}
                </Link>
              </li>
            ))}
          </ul>
          {open && (
            <section className="talk-box" aria-label={open.name}>
              <div className="between"><h2>{open.name}</h2><Link to="/clients/$id" params={{ id: open.user_id }} className="btn quiet">Open page</Link></div>
              <Talk key={open.user_id} clientId={open.user_id} to={open.name} />
            </section>
          )}
        </div>
      )}
    </>
  );
}
