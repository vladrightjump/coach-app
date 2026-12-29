import { Link } from '@tanstack/react-router';
import { unread, useMessages, useReads } from '../lib/social.ts';
import { useTeamTalks } from '../lib/teamChat.ts';
import { useMember } from '../pages/Shell.tsx';
import { Face } from './Face.tsx';
import { Icon } from './Icon.tsx';

/** Messages and the You page, at the top of a client's tabs. A coach has tabs for them. */
export function Corner() {
  const me = useMember();
  return me.role === 'client' ? <ForClient /> : null;
}

function ForClient() {
  const me = useMember();
  const messages = useMessages(me);
  const { reads } = useReads(me);
  const chats = useTeamTalks(me);
  const news = unread(messages.data, reads, me).size > 0 || chats.talks.some((t) => t.isNew);
  return (
    <span className="tools corner">
      <Link to="/messages" className="ic" aria-label={news ? 'Messages, something new' : 'Messages'}><Icon name="chat" />{news && <span className="news" />}</Link>
      <Link to="/you" className="ic" aria-label="You"><Face name={me.name} className="plain-face" /></Link>
    </span>
  );
}
