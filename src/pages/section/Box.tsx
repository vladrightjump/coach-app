import { useState } from 'react';

export const number = (text: string, max: number): number | null => {
  const n = Number(text.replace(',', '.'));
  return text.trim() && Number.isFinite(n) && n > 0 ? Math.min(max, n) : null;
};
export const whole = (max: number) => (text: string) => {
  const n = number(text, max);
  return n && Math.max(1, Math.round(n));
};

type BoxProps<T> = { label: string; /** Said instead of the label, when the label alone isn't clear. */ name?: string; value: T; read: (text: string) => T; onValue: (value: T) => void; /** Called with what was typed when the coach is done with the box. */ onDone?: (text: string) => void; text?: boolean };
export function Box<T extends string | number | null>({ label, name, value, read, onValue, onDone, text = false }: BoxProps<T>) {
  const [typed, setTyped] = useState('');
  // Keeps what is typed, such as "62," on the way to 62,5, until the value changes in another way.
  const shown = read(typed) === value ? typed : String(value ?? '');
  return (
    <label><small>{label}</small><input type="text" aria-label={name} inputMode={text ? 'text' : 'decimal'} autoCapitalize="none" autoComplete="off" value={shown} onFocus={(e) => e.target.select()} onChange={(e) => { setTyped(e.target.value); onValue(read(e.target.value)); }} onBlur={(e) => onDone?.(e.target.value)} onKeyDown={(e) => { if (!onDone || e.key !== 'Enter') return; e.preventDefault(); /* Or it would press the button that gets the focus next. */ e.currentTarget.blur(); }} /></label>
  );
}
