import { useId, useState } from 'react';

type Props = { label: string; hint?: string; isNew?: boolean; name?: string };

export function Password({ label, hint, isNew = false, name = 'password' }: Props) {
  const [seen, setSeen] = useState(false);
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <span className="secret">
        <input id={id} className="in" name={name} type={seen ? 'text' : 'password'} autoComplete={isNew ? 'new-password' : 'current-password'}
          minLength={isNew ? 10 : undefined} maxLength={72} autoCapitalize="none" spellCheck={false} required />
        <button type="button" aria-pressed={seen} onClick={() => setSeen(!seen)}>{seen ? 'Hide' : 'Show'}</button>
      </span>
      {hint && <small>{hint}</small>}
    </div>
  );
}
