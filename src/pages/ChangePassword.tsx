import { useState, type FormEvent } from 'react';
import { explain } from '../lib/errors.ts';
import { supabase } from '../lib/supabase.ts';
import { Password } from '../ui/Password.tsx';
import { SheetHead, useClose } from '../ui/Sheet.tsx';
import { useToast } from '../ui/Toast.tsx';

/** For someone who is signed in and knows their password. */
export function ChangePassword({ email }: { email: string }) {
  const close = useClose();
  const toast = useToast();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function change(old: string, password: string) {
    // A phone left open shouldn't be enough to take over the account.
    const known = await supabase.auth.signInWithPassword({ email, password: old });
    if (known.error) return setError(known.error.code === 'invalid_credentials' ? "Your current password isn't right." : explain(known.error));
    const { error: failure } = await supabase.auth.updateUser({ password });
    if (failure) return setError(explain(failure));
    const others = await supabase.auth.signOut({ scope: 'others' });
    toast({ text: others.error ? "Your password is changed, but your other devices couldn't be signed out" : 'Your password is changed' });
    close();
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError('');
    try {
      await change(String(form.get('current')), String(form.get('password')));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <SheetHead title="Change your password" />
      <form onSubmit={(e) => void submit(e)}>
        <input type="email" name="email" autoComplete="username" value={email} readOnly hidden />
        <Password label="Current password" name="current" />
        <Password label="New password" hint="At least 10 characters. Your other devices are signed out." isNew />
        {error && <p className="alert detail" role="alert">{error}</p>}
        <button className="btn wide tall" disabled={busy}>{busy ? 'Saving' : 'Save'}</button>
      </form>
    </>
  );
}
