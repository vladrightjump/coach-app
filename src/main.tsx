import '@fontsource-variable/onest';
import './tokens.css';
import './app.css';
import './ui/parts.css';
import './pages/templates.css';
import type { Session } from '@supabase/supabase-js';
import { MutationCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createRootRoute, createRoute, createRouter, Navigate, Outlet, redirect, retainSearchParams, RouterProvider } from '@tanstack/react-router';
import { StrictMode, useEffect, useState, type ComponentType } from 'react';
import { createRoot } from 'react-dom/client';
import { isDay } from './lib/days.ts';
import { kept } from './lib/groups.ts';
import { registerWorker } from './lib/push.ts';
import { SessionContext } from './lib/session.ts';
import { supabase } from './lib/supabase.ts';
import { Benchmarks } from './pages/Benchmarks.tsx';
import { keepUploading } from './lib/uploads.ts';
import { Client } from './pages/Client.tsx';
import { Clients } from './pages/Clients.tsx';
import { Day, ProgramDay } from './pages/Day.tsx';
import { Exercises } from './pages/Exercises.tsx';
import { Group } from './pages/Group.tsx';
import { Join } from './pages/Join.tsx';
import { MediaLibrary } from './pages/Media.tsx';
import { Inbox, Messages } from './pages/Messages.tsx';
import { isTab, type Tab } from './pages/plan/Beside.tsx';
import { Plan } from './pages/Plan.tsx';
import { Privacy } from './pages/Privacy.tsx';
import { Program } from './pages/Program.tsx';
import { Programs } from './pages/Programs.tsx';
import { Progress } from './pages/Results.tsx';
import { Reset } from './pages/Reset.tsx';
import { Shell, useMember } from './pages/Shell.tsx';
import { Templates } from './pages/Templates.tsx';
import { Today } from './pages/Today.tsx';
import { You } from './pages/You.tsx';
import { ToastProvider } from './ui/Toast.tsx';

const Home = () => (useMember().role === 'coach' ? <Navigate to="/plan" replace /> : <Navigate to="/today" replace />);
const forCoach = (Page: ComponentType) =>
  function CoachOnly() {
    return useMember().role === 'coach' ? <Page /> : <Navigate to="/" replace />;
  };
const forClient = (Page: ComponentType) =>
  function ClientOnly() {
    return useMember().role === 'client' ? <Page /> : <Navigate to="/inbox" replace />;
  };

const root = createRootRoute({ component: Outlet, notFoundComponent: () => <Navigate to="/" /> });
const join = createRoute({ getParentRoute: () => root, path: '/join/$token', component: Join });
const privacy = createRoute({ getParentRoute: () => root, path: '/privacy', component: Privacy });
const reset = createRoute({ getParentRoute: () => root, path: '/reset/$token', component: Reset });
const shell = createRoute({ getParentRoute: () => root, id: 'app', component: Shell });
const home = createRoute({ getParentRoute: () => shell, path: '/', component: Home });
// What is open is in the address, so the back button closes it.
const opened = (search: Record<string, unknown>): { open?: string } => (typeof search.open === 'string' ? { open: search.open } : {});
const exercises = createRoute({ getParentRoute: () => shell, path: '/exercises', component: Exercises, validateSearch: opened });
const templates = createRoute({ getParentRoute: () => shell, path: '/templates', component: forCoach(Templates), validateSearch: opened });
const programs = createRoute({ getParentRoute: () => shell, path: '/programs', component: forCoach(Programs), validateSearch: opened });
/** A day of a program, from 1. */
const numbered = (day: unknown): { day?: number } => (Number.isInteger(day) && Number(day) > 0 ? { day: Number(day) } : {});
const program = createRoute({ getParentRoute: () => shell, path: '/programs/$id', component: forCoach(Program), validateSearch: (search): { day?: number } => numbered(search.day) });
const programDay = createRoute({ getParentRoute: () => shell, path: '/programs/$id/day', component: forCoach(ProgramDay), validateSearch: (search): { day?: number; part?: string } => ({ ...numbered(search.day), ...(typeof search.part === 'string' || typeof search.part === 'number' ? { part: String(search.part) } : {}) }) });
const you = createRoute({ getParentRoute: () => shell, path: '/you', component: You });
const benchmarks = createRoute({ getParentRoute: () => shell, path: '/benchmarks', component: forCoach(Benchmarks), validateSearch: opened });
const media = createRoute({ getParentRoute: () => shell, path: '/media', component: forCoach(MediaLibrary), validateSearch: opened });
const clients = createRoute({ getParentRoute: () => shell, path: '/clients', component: forCoach(Clients) });
const client = createRoute({ getParentRoute: () => shell, path: '/clients/$id', component: forCoach(Client) });
/** What is open beside the plan stays in the address through a look at a day. */
const keepBeside = retainSearchParams<{ beside?: Tab }>(['beside']);
const plan = createRoute({
  getParentRoute: () => shell,
  path: '/plan',
  component: forCoach(Plan),
  validateSearch: (search): { day?: string; who?: string; view?: 'month'; beside?: Tab } => ({
    ...(isDay(search.day) ? { day: search.day } : {}),
    ...(typeof search.who === 'string' ? { who: search.who } : {}),
    ...(search.view === 'month' ? { view: 'month' as const } : {}),
    ...(isTab(search.beside) ? { beside: search.beside } : {}),
  }),
  search: { middlewares: [keepBeside] },
  // The tab opens the plan that was open last. On the page, no `who` is the plan for all.
  beforeLoad: ({ search, cause }) => {
    if (cause !== 'stay' && !search.who && kept.who) throw redirect({ to: '/plan', search: { ...search, who: kept.who }, replace: true });
  },
});
const dayPage = createRoute({
  getParentRoute: () => shell,
  path: '/day',
  component: forCoach(Day),
  validateSearch: (search): { day?: string; who?: string; part?: string; beside?: Tab } => ({
    ...(isDay(search.day) ? { day: search.day } : {}),
    ...(typeof search.who === 'string' ? { who: search.who } : {}),
    ...(typeof search.part === 'string' ? { part: search.part } : {}),
    ...(isTab(search.beside) ? { beside: search.beside } : {}),
  }),
  search: { middlewares: [keepBeside] },
});
const inbox = createRoute({
  getParentRoute: () => shell,
  path: '/inbox',
  component: forCoach(Inbox),
  validateSearch: (search): { who?: string; team?: string } => (typeof search.team === 'string' ? { team: search.team } : typeof search.who === 'string' ? { who: search.who } : {}),
});
const messages = createRoute({
  getParentRoute: () => shell,
  path: '/messages',
  component: forClient(Messages),
  // With a team chat there is a list first, and the talk with the coach opens from it.
  validateSearch: (search): { team?: string; open?: 'coach' } => (typeof search.team === 'string' ? { team: search.team } : search.open === 'coach' ? { open: 'coach' } : {}),
});
const group = createRoute({
  getParentRoute: () => shell,
  path: '/group',
  component: Group,
  validateSearch: (search): { part?: string } => (typeof search.part === 'string' ? { part: search.part } : {}),
});
const now = createRoute({
  getParentRoute: () => shell,
  path: '/today',
  component: Today,
  validateSearch: (search): { day?: string; view?: 'week'; part?: string; /** They just joined. */ first?: true } => ({ ...(search.first === true ? { first: true as const } : {}), ...(isDay(search.day) ? { day: search.day } : {}), ...(typeof search.part === 'string' ? { part: search.part } : {}), ...(search.view === 'week' ? { view: 'week' as const } : {}) }),
});
const progress = createRoute({ getParentRoute: () => shell, path: '/progress', component: Progress });
const router = createRouter({ routeTree: root.addChildren([join, privacy, reset, shell.addChildren([home, plan, dayPage, now, messages, group, inbox, progress, exercises, templates, programs, program, programDay, benchmarks, media, clients, client, you])]) });
declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}

const queries = new QueryClient({
  // Someone who was removed from the group is told so at the first thing they can't do.
  mutationCache: new MutationCache({ onError: (e) => { if ((e as { code?: unknown }).code === '42501') void queries.invalidateQueries({ queryKey: ['me'] }); } }),
});
registerWorker();

function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  useEffect(() => {
    let last: string | undefined;
    // Fires once with the saved session, then on every change, also of another tab.
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      // Before anyone else can see it, so what one person read never shows to the next.
      if (last && next?.user.id !== last) queries.clear();
      last = next?.user.id;
      setSession(next);
    });
    return () => data.subscription.unsubscribe();
  }, []);
  const user = session?.user.id;
  useEffect(() => (user ? keepUploading(user, queries) : undefined), [user]);
  useEffect(() => {
    // A tapped notice opens its page here when the app is already open.
    const open = (e: MessageEvent) => {
      const to: unknown = e.data?.open;
      if (typeof to === 'string' && to.startsWith('/') && !to.startsWith('//')) router.history.push(to);
    };
    navigator.serviceWorker?.addEventListener('message', open);
    return () => navigator.serviceWorker?.removeEventListener('message', open);
  }, []);
  return (
    <SessionContext value={session}>
      <RouterProvider router={router} />
    </SessionContext>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queries}>
      <ToastProvider>
        <App />
      </ToastProvider>
    </QueryClientProvider>
  </StrictMode>,
);
