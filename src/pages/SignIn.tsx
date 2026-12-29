import { useState, type FormEvent } from 'react';
import { explain } from '../lib/errors.ts';
import { supabase } from '../lib/supabase.ts';
import { Google } from '../ui/Google.tsx';
import { Password } from '../ui/Password.tsx';
import { Pile } from '../ui/Pile.tsx';

export function SignIn() {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError('');
    const { error: failure } = await supabase.auth.signInWithPassword({
      email: String(form.get('email')).trim(),
      password: String(form.get('password')),
    });
    if (failure) setError(explain(failure));
    setBusy(false);
  }
  return (
    <main className="gate">
      <Pile />
      <h1>Welcome back</h1>
      <Google />
      <form onSubmit={submit}>
        <label className="field">Email<input className="in" name="email" type="email" autoComplete="username" autoCapitalize="none" required /></label>
        <Password label="Password" />
        {error && <p className="alert detail" role="alert">{error}</p>}
        <button className="btn wide" disabled={busy}>{busy ? 'Signing in' : 'Sign in'}</button>
      </form>
      <p className="muted detail">New here? Open the invite link your coach sent you. Forgot your password? Ask your coach for a new password link. <a href="/privacy">Privacy</a></p>
    </main>
  );
}
