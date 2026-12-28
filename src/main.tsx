import '@fontsource-variable/onest';
import './tokens.css';
import './app.css';
import type { Session } from '@supabase/supabase-js';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createRootRoute, createRoute, createRouter, Navigate, Outlet, RouterProvider } from '@tanstack/react-router';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { SessionContext } from './lib/session.ts';
import { supabase } from './lib/supabase.ts';
import { Clients } from './pages/Clients.tsx';
import { Exercises } from './pages/Exercises.tsx';
import { Join } from './pages/Join.tsx';
import { Shell, useMember } from './pages/Shell.tsx';
import { Today } from './pages/Today.tsx';
import { You } from './pages/You.tsx';
import { ToastProvider } from './ui/Toast.tsx';

const Home = () => (useMember().role === 'coach' ? <Navigate to="/exercises" replace /> : <Today />);
const CoachOnly = () => (useMember().role === 'coach' ? <Clients /> : <Navigate to="/" />);

const root = createRootRoute({ component: Outlet, notFoundComponent: () => <Navigate to="/" /> });
const join = createRoute({ getParentRoute: () => root, path: '/join/$token', component: Join });
const shell = createRoute({ getParentRoute: () => root, id: 'app', component: Shell });
const home = createRoute({ getParentRoute: () => shell, path: '/', component: Home });
const exercises = createRoute({ 
  getParentRoute: () => shell,
  path: '/exercises',
  component: Exercises,
  // The open exercise is in the address, so the back button closes it.
  validateSearch: (search): { open?: string } => (typeof search.open === 'string' ? { open: search.open } : {}),
});
const you = createRoute({ getParentRoute: () => shell, path: '/you', component: You });
const clients = createRoute({ getParentRoute: () => shell, path: '/clients', component: CoachOnly });
const router = createRouter({ routeTree: root.addChildren([join, shell.addChildren([home, exercises, clients, you])]) });
declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}

const queries = new QueryClient();

function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  useEffect(() => {
    // Fires once with the saved session, then on every change.
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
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
