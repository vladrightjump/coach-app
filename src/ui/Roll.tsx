import { Icon } from './Icon.tsx';

/** A number whose digits slide to their new value, like a counter. */
export function Roll({ value }: { value: string | number }) {
  const text = String(value);
  return (
    <span className="roll">
      <span className="hide">{text}</span>
      <span aria-hidden="true">
        {[...text].map((c, i) =>
          // Counted from the right, so the last digit stays itself when the number grows.
          /\d/.test(c) ? <span key={text.length - i} className="digit"><span style={{ transform: `translateY(-${Number(c) * 10}%)` }}>{'0123456789'.split('').map((d) => <i key={d}>{d}</i>)}</span></span> : <span key={text.length - i}>{c}</span>,
        )}
      </span>
    </span>
  );
}

type Props = { label: string; value: number; onChange: (v: number) => void; step: number; min: number; max: number; unit?: string; big?: boolean };
export function Stepper({ label, value, onChange, step, min, max, unit, big = false }: Props) {
  const to = (v: number) => onChange(Math.min(max, Math.max(min, Math.round(v * 100) / 100)));
  return (
    <div className={big ? 'step big' : 'step'} role="group" aria-label={label}>
      <button type="button" className="ic" aria-label={`Less ${label}`} disabled={value <= min} onClick={() => to(value - step)}><Icon name="minus" /></button>
      <label className="count">
        <Roll value={value} />{unit && <small>{unit}</small>}
        <input type="number" inputMode="decimal" aria-label={label} value={value} min={min} max={max} step="any" onFocus={(e) => e.target.select()} onChange={(e) => { const v = e.target.valueAsNumber; if (!Number.isNaN(v)) to(v); }} />
      </label>
      <button type="button" className="ic" aria-label={`More ${label}`} disabled={value >= max} onClick={() => to(value + step)}><Icon name="plus" /></button>
    </div>
  );
}
