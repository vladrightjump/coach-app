import { isHidden, whenWords } from '../../lib/when.ts';
import type { Part } from '../../lib/workout.ts';
import { Icon } from '../../ui/Icon.tsx';

/** "They see it on Sunday at 18:00", or nothing when people see all of these sections. */
export function laterWords(parts: Part[]): string {
  const at = parts.filter((p) => isHidden(p)).map((p) => Date.parse(p.visible_from!));
  if (!at.length) return '';
  const last = Math.max(...at);
  const together = at.length === parts.length && at.every((t) => t === last);
  return `They see ${together ? 'it' : 'all of it'} ${whenWords(new Date(last))}`;
}
export const Later = ({ words }: { words: string }) => <p className="later"><Icon name="clock" size={16} />{words}</p>;
