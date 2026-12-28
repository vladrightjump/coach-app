import { FunctionsHttpError } from '@supabase/supabase-js';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from '@tanstack/react-router';
import { useState, type FormEvent } from 'react';
import { explain } from '../lib/errors.ts';
import { supabase } from '../lib/supabase.ts';
import { Password } from '../ui/Password.tsx';
import { Failed, Loading } from '../ui/State.tsx';

const MESSAGES: Record<string, string> = {
  password_invalid: 'Use a password of 10 to 72 characters that is hard to guess.',
  link_invalid: 'This link was already used or has expired. Ask your coach for a new one.',
};

/** Where a new password link opens. */
export function Reset() {
  const { token } = useParams({ from: '/reset/$token' });
  const navigate = useNavigate();
  const client = useQueryClient();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const preview = useQuery({
    queryKey: ['reset', token],
    staleTime: Infinity,
    queryFn: async () => {
      const { data, error: failure } = await supabase.rpc('password_reset_preview', { token });
      if (failure) throw failure;
      return (data as { person: string; email: string }[])[0] ?? null;
    },
  });

  async function save(email: string, password: string) {
    const { error: failure } = await supabase.functions.invoke('reset-password', { body: { token, password } });
    if (failure) {
      const body = failure instanceof FunctionsHttpError ? await failure.context.json().catch(() => null) : null;
      return setError(MESSAGES[body?.error] ?? explain(failure));
    }
    // If this fails, the new password still works on the sign-in page.
    await supabase.auth.signInWithPassword({ email, password });
    await navigate({ to: '/', replace: true });
    client.removeQueries({ queryKey: ['reset'] });
  }

  async function submit(e: FormEvent<HTMLFormElement>, email: string) {
    e.preventDefault();
    const password = String(new FormData(e.currentTarget).get('password'));
    setBusy(true);
    setError('');
    try {
      await save(email, password);
    } finally {
      setBusy(false);
    }
  }

  if (preview.isPending) return <main className="gate"><Loading /></main>;
  if (preview.isError) return <main className="gate"><Failed retry={() => void preview.refetch()} /></main>;
  if (!preview.data) {
    return (
      <main className="gate">
        <h1>This link has ended</h1>
        <p className="muted">It was already used or it expired. Ask your coach for a new one.</p>
        <a className="btn quiet" href="/">Go to sign in</a>
      </main>
    );
  }
  const { person, email } = preview.data;
  return (
    <main className="gate">
      <div>
        <h1>Hi {person}</h1>
        <p className="muted" style={{ marginTop: 12 }}>Choose a new password. You'll be signed out on your other devices.</p>
      </div>
      <form onSubmit={(e) => void submit(e, email)}>
        {/* Shown, so people know which email to sign in with, and password managers save the pair. */}
        <label className="field">Your email<input className="in" name="email" type="email" autoComplete="username" value={email} readOnly /></label>
        <Password label="New password" hint="At least 10 characters" isNew />
        {error && <p className="alert detail" role="alert">{error}</p>}
        <button className="btn wide" disabled={busy}>{busy ? 'Saving' : 'Save and sign in'}</button>
      </form>
    </main>
  );
}
