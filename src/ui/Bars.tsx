import type { CSSProperties } from 'react';

export type Bar = { id: string; /** For a screen reader: the day and the result. */ label: string; value: number; /** What the plan asked for, as a line over the bar. */ goal?: number | null };
/** Results over time, one to pick at a time. */
export function Bars({ bars, at, onPick }: { bars: Bar[]; at: number; onPick: (at: number) => void }) {
  const every = bars.flatMap((b) => [b.value, b.goal ?? b.value]);
  const [low, high] = [Math.min(...every), Math.max(...every)];
  const height = (v: number) => `${high === low ? 70 : 28 + 72 * ((v - low) / (high - low))}%`;
  return (
    <div className="bars">
      {bars.map((b, i) => (
        <button key={b.id} type="button" aria-pressed={i === at} aria-label={b.label} onClick={() => onPick(i)}>
          <span style={{ height: height(b.value), '--i': i } as CSSProperties} />
          {typeof b.goal === 'number' && <i style={{ bottom: height(b.goal) }} />}
        </button>
      ))}
    </div>
  );
}
