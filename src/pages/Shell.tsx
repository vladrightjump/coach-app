import { useQueryClient } from '@tanstack/react-query';
import { Link, Outlet, useRouterState } from '@tanstack/react-router';
import { createContext, use, useEffect } from 'react';
import { useMe } from '../lib/data.ts';
import { useLeave } from '../lib/leave.ts';
import { keepSending, outboxFor } from '../lib/outbox.ts';
import { useSession } from '../lib/session.ts';
import type { Me } from '../lib/types.ts';
import { Icon } from '../ui/Icon.tsx';
import { Failed, Loading } from '../ui/State.tsx';
import { useToast } from '../ui/Toast.tsx';
import { SignIn } from './SignIn.tsx';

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
  const leave = useLeave();
  const toast = useToast();
  const path = useRouterState({ select: (s) => s.location.pathname });

  // A tab starts at its top. Opening an exercise keeps the place in the list.
  useEffect(() => scrollTo(0, 0), [path]);

  const userId = me.data?.userId;
  useEffect(() => {
    if (!userId) return;
    return keepSending(outboxFor(userId), client, () => toast({ text: "Something you logged wasn't saved. Your coach may have changed the plan." }));
  }, [userId, client, toast]);

  if (session === null) return <SignIn />;
  if (session === undefined || me.isPending) return <main className="gate"><Loading /></main>;
  if (me.isError) return <main className="gate"><Failed retry={() => void me.refetch()} /></main>;
  if (!me.data) {
    return (
      <main className="gate">
        <h1>You're not in a group yet</h1>
        <p className="muted">Open the invite link your coach sent you while you're signed in as {session.user.email}.</p>
        <button type="button" className="btn quiet" onClick={() => void leave()}>Sign out</button>
      </main>
    );
  }
  const tabs = me.data.role === 'coach'
    ? [{ to: '/plan', name: 'Plan', icon: 'today' }, { to: '/clients', name: 'Clients', icon: 'people' }, { to: '/exercises', name: 'Exercises', icon: 'weights' }, { to: '/you', name: 'You', icon: 'person' }] as const
    : [{ to: '/today', name: 'Today', icon: 'today' }, { to: '/progress', name: 'Progress', icon: 'chart' }, { to: '/exercises', name: 'Exercises', icon: 'weights' }, { to: '/you', name: 'You', icon: 'person' }] as const;
  const found = tabs.findIndex((t) => path === t.to || path.startsWith(`${t.to}/`));
  // A coach's own training opens from the You tab.
  const at = found < 0 ? tabs.length - 1 : found;
  return (
    <MeContext value={me.data}>
      <div className="shell">
        <nav className="seg" style={{ '--at': at } as React.CSSProperties} aria-label="Main">
          {tabs.map((t) => (
            <Link key={t.to} to={t.to} activeOptions={{ includeSearch: false }}>
              <Icon name={t.icon} />
              {t.name}
            </Link>
          ))}
        </nav>
        <main key={path}><Outlet /></main>
      </div>
    </MeContext>
  );
}
