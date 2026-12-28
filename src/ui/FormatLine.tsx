import { formatHint, formatLine } from '../lib/format.ts';
import type { Part } from '../lib/workout.ts';

/** How a section runs, above its exercises. Nothing for sets. */
export function FormatLine({ part }: { part: Pick<Part, 'format' | 'score' | 'items'> }) {
  const line = formatLine(part);
  const hint = formatHint(part);
  return line ? <p className="how"><b>{line}</b>{hint && <span className="muted detail">{hint}</span>}</p> : null;
}
