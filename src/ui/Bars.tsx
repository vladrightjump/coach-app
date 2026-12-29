import type { CSSProperties } from 'react';
import './bars.css';

export type Bar = { id: string; /** For a screen reader: the day and the result. */ label: string; value: number; /** The value as it stands on the bar, without its unit. */ text: string; /** What the plan asked for, as a line over the bar. */ goal?: number | null };
/** Results over time, one to pick at a time. The heights only show which is more, so each bar has its value. */
export function Bars({ bars, at, onPick }: { bars: Bar[]; at: number; onPick: (at: number) => void }) {
  const every = bars.flatMap((b) => [b.value, b.goal ?? b.value]);
  const [low, high] = [Math.min(...every), Math.max(...every)];
  /** A part of the room under the values. */
  const height = (v: number) => (high === low ? 0.7 : 0.28 + 0.72 * ((v - low) / (high - low)));
  return (
    <div className="bars" data-many={bars.length > 6}>
      {bars.map((b, i) => (
        <button key={b.id} type="button" aria-pressed={i === at} aria-label={b.label} style={{ '--h': height(b.value), '--i': i } as CSSProperties} onClick={() => onPick(i)}>
          <small style={{ '--h': height(Math.max(b.value, b.goal ?? b.value)) } as CSSProperties}>{b.text}</small>
          <span />
          {typeof b.goal === 'number' && <i style={{ '--h': height(b.goal) } as CSSProperties} />}
        </button>
      ))}
    </div>
  );
}
