import { useQueryClient } from '@tanstack/react-query';
import { Link, Outlet, useRouterState } from '@tanstack/react-router';
import { createContext, use } from 'react';
import { useMe } from '../lib/data.ts';
import { useSession } from '../lib/session.ts';
import { supabase } from '../lib/supabase.ts';
import type { Me } from '../lib/types.ts';
import { Icon } from '../ui/Icon.tsx';
import { Failed, Loading } from '../ui/State.tsx';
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
  const path = useRouterState({ select: (s) => s.location.pathname });
  // Clearing the cache keeps one person's data from showing to the next.
  const leave = async () => {
    await supabase.auth.signOut({ scope: 'local' });
    client.clear();
  };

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
    ? [{ to: '/', name: 'Exercises' }, { to: '/clients', name: 'Clients' }] as const
    : [{ to: '/', name: 'Today' }, { to: '/exercises', name: 'Exercises' }] as const;
  const at = Math.max(0, tabs.findIndex((t) => t.to === path));
  return (
    <MeContext value={me.data}>
      <div className="shell">
        <header className="bar">
          <nav className="seg" style={{ '--at': at } as React.CSSProperties} aria-label="Main">
            {tabs.map((t) => <Link key={t.to} to={t.to} activeOptions={{ exact: true }}>{t.name}</Link>)}
          </nav>
          <button type="button" className="ic" aria-label="Sign out" title="Sign out" onClick={() => void leave()}><Icon name="out" /></button>
        </header>
        <main><Outlet /></main>
      </div>
    </MeContext>
  );
}
