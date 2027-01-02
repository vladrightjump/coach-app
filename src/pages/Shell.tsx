import { useQueryClient } from '@tanstack/react-query';
import { Link, Outlet, useRouterState } from '@tanstack/react-router';
import { createContext, use, useEffect, type ReactNode } from 'react';
import { useMe } from '../lib/data.ts';
import { useLook } from '../lib/look.ts';
import { allowNotices, noticesAllowed } from '../lib/push.ts';
import { keepSending, outboxFor } from '../lib/outbox.ts';
import { useSession } from '../lib/session.ts';
import { unread, useMessages, useReads, zone } from '../lib/social.ts';
import { supabase } from '../lib/supabase.ts';
import { useTeamTalks } from '../lib/teamChat.ts';
import type { Me } from '../lib/types.ts';
import { Icon } from '../ui/Icon.tsx';
import { Failed } from '../ui/State.tsx';
import { Waiting } from '../ui/Waiting.tsx';
import { useToast } from '../ui/Toast.tsx';
import { inLibrary } from './Library.tsx';
import { Questions } from './Questions.tsx';
import { SignIn } from './SignIn.tsx';
import { SignOut } from './SignOut.tsx';

const MeContext = createContext<Me | null>(null);
export function useMember(): Me {
  const me = use(MeContext);
  if (!me) throw new Error('useMember needs a signed-in member');
  return me;
}

export function Shell() {
  const session = useSession();
  const me = useMe(session?.user.id);
  const client = useQueryClient();
  const toast = useToast();
  const path = useRouterState({ select: (s) => s.location.pathname });

  // A tab starts at its top. Opening an exercise keeps the place in the list.
  // In braces, because newer browsers give back a promise, which isn't a cleanup.
  useEffect(() => { scrollTo(0, 0); }, [path]);

  useLook(me.data && (me.data.look && { name: me.data.workspace, icon: me.data.look.icon }));

  const userId = me.data?.userId;
  const ws = me.data?.workspaceId;
  useEffect(() => {
    if (!userId) return;
    return keepSending(outboxFor(userId), client, () => toast({ text: "Something you sent wasn't saved. Your coach may have changed the plan." }));
  }, [userId, client, toast]);

  // Signing out forgets the phone, and browsers change the address now and then.
  const settings = me.data?.settings;
  const wants = Boolean(userId && settings && (settings.remind || settings.cheer_notes || settings.message_notes || settings.team_notes));
  useEffect(() => {
    if (wants && noticesAllowed()) void allowNotices();
  }, [wants]);
  const place = settings?.time_zone;
  useEffect(() => {
    // Reminders come at 8 in the morning where the person is now.
    if (wants && userId && ws && place !== zone()) void supabase.from('settings').update({ time_zone: zone() }).eq('workspace_id', ws).eq('user_id', userId).then();
  }, [wants, place, userId, ws]);

  if (session === null) return <SignIn />;
  if (session === undefined || me.isPending) return <main className="gate"><Waiting of={[me]} /></main>;
  if (me.isError && !me.data) return <main className="gate"><Failed retry={() => void me.refetch()} /></main>;
  if (!me.data) {
    return (
      <main className="gate">
        <h1>You're not in a group yet</h1>
        <p className="muted">Open the invite link your coach sent you while you're signed in as {session.user.email}.</p>
        <SignOut className="btn quiet" />
      </main>
    );
  }
  if (!me.data.asked) return <MeContext value={me.data}><Questions /></MeContext>;
  const page = <main key={path}><Outlet /></main>;
  return (
    <MeContext value={me.data}>
      <div className="shell">
        {me.data.role === 'coach' ? <CoachTabs path={path} me={me.data} /> : (
          <Tabs path={path} tabs={[{ to: '/today', name: 'Today', icon: 'today' }, { to: '/group', name: 'Group', icon: 'group' }, { to: '/progress', name: 'Progress', icon: 'chart' }]} />
        )}
        {page}
      </div>
    </MeContext>
  );
}

function CoachTabs({ path, me }: { path: string; me: Me }) {
  const messages = useMessages(me);
  const { reads } = useReads(me);
  const news = unread(messages.data, reads, me).size + useTeamTalks(me).talks.filter((t) => t.isNew).length;
  // A day opens from the plan, a coach's own training from the You tab, and all parts of the library from one.
  const at = path === '/day' ? '/plan' : inLibrary(path) ? '/exercises' : path === '/today' || path === '/group' ? '/you' : path;
  return (
    <Tabs path={at} tabs={[
      { to: '/plan', name: 'Plan', icon: 'today' },
      { to: '/clients', name: 'Clients', icon: 'people' },
      { to: '/exercises', name: 'Library', icon: 'library' },
      { to: '/inbox', name: 'Inbox', icon: 'chat', extra: news > 0 && <span className="number" aria-label={`${news} new`}>{news}</span> },
      { to: '/you', name: 'You', icon: 'person' },
    ]} />
  );
}

type Tab = { to: string; name: string; icon: Parameters<typeof Icon>[0]['name']; extra?: ReactNode };
function Tabs({ tabs, path }: { tabs: Tab[]; path: string }) {
  const at = tabs.findIndex((t) => path === t.to || path.startsWith(`${t.to}/`));
  return (
    <nav className="seg" data-none={at < 0} style={{ '--at': Math.max(0, at), '--n': tabs.length } as React.CSSProperties} aria-label="Main">
      {tabs.map((t, i) => (
        <Link key={t.to} to={t.to} activeOptions={{ includeSearch: false }} aria-current={i === at ? 'page' : undefined}>
          <Icon name={t.icon} />
          <span>{t.name}{t.extra}</span>
        </Link>
      ))}
    </nav>
  );
}
