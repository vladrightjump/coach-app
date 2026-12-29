import { useState, type ReactNode } from 'react';
import { clock } from '../lib/workout.ts';
import { Icon } from './Icon.tsx';

type Typed = { min: string; sec: string };
const DAY = 86_400;
export const digits = (s: string, most: number) => s.replace(/\D/g, '').slice(0, most);
const secondsOf = ({ min, sec }: Typed) => Number(min || 0) * 60 + Number(sec || 0);

/** Minutes and seconds, to type or to change step by step. */
export function TimeBox({ min, sec, onChange }: Typed & { onChange: (typed: Typed) => void }) {
  const seconds = secondsOf({ min, sec });
  const add = (by: number) => {
    const next = Math.min(DAY, Math.max(0, seconds + by));
    onChange({ min: String(Math.floor(next / 60)), sec: String(next % 60).padStart(2, '0') });
  };
  const column = (name: 'minutes' | 'seconds', value: string, by: number) => (
    <div role="group" aria-label={name}>
      <button type="button" className="ic" aria-label={`More ${name}`} onClick={() => add(by)}><Icon name="plus" /></button>
      <input aria-label={name} inputMode="numeric" value={value} placeholder={by === 60 ? '0' : '00'} autoComplete="off" onFocus={(e) => e.target.select()}
        onChange={(e) => onChange(by === 60 ? { min: digits(e.target.value, 3), sec } : { min, sec: digits(e.target.value, 2) })} />
      <button type="button" className="ic" aria-label={`Less ${name}`} disabled={seconds < by} onClick={() => add(-by)}><Icon name="minus" /></button>
    </div>
  );
  return <div className="time">{column('minutes', min, 60)}<b>:</b>{column('seconds', sec, 1)}</div>;
}

/** Starts from the last time, so most people only change a digit or two. */
export function TimeForm({ start, last, about, onSave }: { start: number | null; last: number | null; /** What the typed time means, above the button. */ about?: (seconds: number) => ReactNode; onSave: (seconds: number) => void }) {
  const [typed, setTyped] = useState<Typed | null>(null);
  const from = start ?? last;
  const shown = typed ?? { min: from ? String(Math.floor(from / 60)) : '', sec: from ? String(from % 60).padStart(2, '0') : '' };
  const seconds = secondsOf(shown);
  const valid = seconds > 0 && seconds <= DAY && Number(shown.sec || 0) < 60;
  return (
    <form className="timing" onSubmit={(e) => { e.preventDefault(); if (valid) onSave(seconds); }}>
      <div className="foot">
        <TimeBox {...shown} onChange={setTyped} />
        <p className="muted detail last">{last ? `Last time ${clock(last)}` : 'Minutes and seconds'}</p>
        {valid && about?.(seconds)}
        <button className="btn wide tall" disabled={!valid}>{valid ? `Save ${clock(seconds)}` : 'Save your time'}</button>
      </div>
    </form>
  );
}
