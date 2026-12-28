import { useState } from 'react';

type Props = { label: string; hint?: string; isNew?: boolean };

export function Password({ label, hint, isNew = false }: Props) {
  const [seen, setSeen] = useState(false);
  return (
    <div className="field">
      <label htmlFor="password">{label}</label>
      <span className="secret">
        <input id="password" className="in" name="password" type={seen ? 'text' : 'password'} autoComplete={isNew ? 'new-password' : 'current-password'}
          minLength={isNew ? 10 : undefined} maxLength={72} autoCapitalize="none" spellCheck={false} required />
        <button type="button" aria-pressed={seen} onClick={() => setSeen(!seen)}>{seen ? 'Hide' : 'Show'}</button>
      </span>
      {hint && <small>{hint}</small>}
    </div>
  );
}
