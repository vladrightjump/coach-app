import { useState } from 'react';
import { clock } from '../lib/workout.ts';
import { Icon } from './Icon.tsx';

/** Starts from the last time, so most people only change a digit or two. */
export function TimeForm({ start, last, onSave }: { start: number | null; last: number | null; onSave: (seconds: number) => void }) {
  const [typed, setTyped] = useState<{ min: string; sec: string } | null>(null);
  const from = start ?? last;
  const { min, sec } = typed ?? { min: from ? String(Math.floor(from / 60)) : '', sec: from ? String(from % 60).padStart(2, '0') : '' };
  const seconds = Number(min || 0) * 60 + Number(sec || 0);
  const valid = seconds > 0 && seconds <= 86_400 && Number(sec || 0) < 60;
  const digits = (s: string, n: number) => s.replace(/\D/g, '').slice(0, n);
  const add = (by: number) => {
    const next = Math.min(86_400, Math.max(0, seconds + by));
    setTyped({ min: String(Math.floor(next / 60)), sec: String(next % 60).padStart(2, '0') });
  };
  const column = (name: 'minutes' | 'seconds', value: string, by: number) => (
    <div role="group" aria-label={name}>
      <button type="button" className="ic" aria-label={`More ${name}`} onClick={() => add(by)}><Icon name="plus" /></button>
      <input aria-label={name} inputMode="numeric" value={value} placeholder={by === 60 ? '0' : '00'} autoComplete="off" onFocus={(e) => e.target.select()}
        onChange={(e) => setTyped(by === 60 ? { min: digits(e.target.value, 3), sec } : { min, sec: digits(e.target.value, 2) })} />
      <button type="button" className="ic" aria-label={`Less ${name}`} disabled={seconds < by} onClick={() => add(-by)}><Icon name="minus" /></button>
    </div>
  );
  return (
    <form className="timing" onSubmit={(e) => { e.preventDefault(); if (valid) onSave(seconds); }}>
      <div className="foot">
        <div className="time">{column('minutes', min, 60)}<b>:</b>{column('seconds', sec, 1)}</div>
        <p className="muted detail last">{last ? `Last time ${clock(last)}` : 'Minutes and seconds'}</p>
        <button className="btn wide tall" disabled={!valid}>{valid ? `Save ${clock(seconds)}` : 'Save your time'}</button>
      </div>
    </form>
  );
}
