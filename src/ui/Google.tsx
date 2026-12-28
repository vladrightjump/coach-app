import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { explain } from '../lib/errors.ts';
import { supabase } from '../lib/supabase.ts';

/** Which ways to sign in are switched on in Supabase. */
function useGoogle() {
  const { data } = useQuery({
    queryKey: ['google'],
    staleTime: Infinity,
    queryFn: async (): Promise<boolean> => {
      const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: import.meta.env.VITE_SUPABASE_KEY } });
      if (!res.ok) throw new Error('settings');
      return ((await res.json()) as { external?: { google?: boolean } }).external?.google === true;
    },
  });
  return data ?? false;
}

/**
 * Signs in with Google and comes back to this page. Hidden until Google is switched on in Supabase.
 * It gives nobody access by itself: that still takes an invite.
 */
export function Google() {
  const on = useGoogle();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (!on) return null;
  async function go() {
    setBusy(true);
    setError('');
    const { error: failure } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      // Lets people with several Google accounts choose one.
      options: { redirectTo: location.origin + location.pathname, queryParams: { prompt: 'select_account' } },
    });
    if (failure) {
      setError(explain(failure));
      setBusy(false);
    }
  }
  return (
    <div className="other">
      <button type="button" className="btn quiet wide" disabled={busy} onClick={() => void go()}>
        <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
          <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
          <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
          <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
          <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
        </svg>
        Continue with Google
      </button>
      {error && <p className="alert detail" role="alert">{error}</p>}
      <p className="or muted detail">or</p>
    </div>
  );
}
