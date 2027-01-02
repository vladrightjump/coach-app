import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from '@tanstack/react-router';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { useState, type FormEvent } from 'react';
import { explain } from '../lib/errors.ts';
import { pictureOf, useLook } from '../lib/look.ts';
import { useSession } from '../lib/session.ts';
import { supabase } from '../lib/supabase.ts';
import { Google } from '../ui/Google.tsx';
import { Password } from '../ui/Password.tsx';
import { Failed, Loading } from '../ui/State.tsx';
import { SignOut } from './SignOut.tsx';

type Preview = { workspace_name: string; person: string; role: 'coach' | 'client'; /** Null while the group has the icon of the app. */ icon: string | null };
const MESSAGES: Record<string, string> = {
  email_exists: 'This email already has an account. Sign in with it below, then join.',
  email_invalid: 'Check the email address.',
  password_invalid: 'Use a password of 10 to 72 characters that is hard to guess.',
  invite_invalid: 'This link was already used or has expired. Ask for a new one.',
};

export function Join() {
  const { token } = useParams({ from: '/join/$token' });
  const session = useSession();
  const navigate = useNavigate();
  const client = useQueryClient();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [known, setKnown] = useState(false);
  const preview = useQuery({
    queryKey: ['invite', token],
    staleTime: Infinity,
    queryFn: async () => {
      const { data, error: failure } = await supabase.rpc('invite_preview', { token });
      if (failure) throw failure;
      return (data as Preview[])[0] ?? null;
    },
  });

  // Before they join, so the name and the icon are there when they add the app. A link that ended says nothing about the group.
  const invited = preview.data ?? undefined;
  useLook(invited && (invited.icon ? { name: invited.workspace_name, icon: invited.icon } : null));

  async function accept() {
    const { error: failure } = await supabase.rpc('accept_invite', { token });
    if (failure?.message === 'already_member') return setError(preview.data?.role === 'coach' ? "This account is already in this group, and a client can't become a coach with it. Use an account with another email." : 'This account is already in this group. To join as someone else, use another account.');
    if (failure) return setError(MESSAGES[failure.message] ?? explain(failure));
    await client.invalidateQueries({ queryKey: ['me'] });
    // The first thing a client sees is the plan that waited for them, if there is one.
    await (preview.data?.role === 'client' ? navigate({ to: '/today', search: { first: true }, replace: true }) : navigate({ to: '/', replace: true }));
  }

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await work();
    } finally {
      setBusy(false);
    }
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const email = String(form.get('email')).trim();
    const password = String(form.get('password'));
    void run(async () => {
      if (!known) {
        const { error: failure } = await supabase.functions.invoke('join', { body: { token, email, password } });
        if (failure) {
          const body = failure instanceof FunctionsHttpError ? await failure.context.json().catch(() => null) : null;
          if (body?.error === 'email_exists') setKnown(true);
          return setError(MESSAGES[body?.error] ?? explain(failure));
        }
      }
      const { error: failure } = await supabase.auth.signInWithPassword({ email, password });
      if (failure) {
        setKnown(true);
        return setError(explain(failure));
      }
      await accept();
    });
  }

  if (preview.isPending || session === undefined) return <main className="gate"><Loading /></main>;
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
  const { workspace_name, person, role, icon } = preview.data;
  return (
    <main className="gate">
      <div>
        {icon && <img className="app-icon" src={pictureOf(icon)} alt="" />}
        <h1>Hi {person}</h1>
        <p className="muted" style={{ marginTop: 12 }}>You're joining {workspace_name}{role === 'coach' ? ' as a coach' : ''}.{role === 'coach' && " You'll see every client with their results, messages and notes, and you can write their plans. If you already train here, join with another email."}{role === 'client' && ' Your coach will see your workouts, results and notes. The group sees your scores, such as times and rounds, unless you hide them.'}</p>
      </div>
      {session ? (
        <>
          <p>You're signed in as {session.user.email}.</p>
          {error && <p className="alert detail" role="alert">{error}</p>}
          <button type="button" className="btn wide" disabled={busy} onClick={() => void run(accept)}>Join with this account</button>
          <SignOut words="Use another account" onLeft={() => { setError(''); setKnown(false); }} />
        </>
      ) : (
        <>
          <Google />
          <form onSubmit={submit}>
            <label className="field">Email<input className="in" name="email" type="email" autoComplete="username" autoCapitalize="none" required /></label>
            <Password key={String(known)} label={known ? 'Password' : 'Choose a password'} hint={known ? undefined : 'At least 10 characters'} isNew={!known} />
            {error && <p className="alert detail" role="alert">{error}</p>}
            <button className="btn wide" disabled={busy}>{busy ? 'Joining' : 'Join'}</button>
            {!known && <button type="button" className="btn quiet wide" onClick={() => { setKnown(true); setError(''); }}>I already have an account</button>}
            {known && <button type="button" className="btn quiet wide" onClick={() => { setKnown(false); setError(''); }}>I'm new here</button>}
          </form>
        </>
      )}
    </main>
  );
}
