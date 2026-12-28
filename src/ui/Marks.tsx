import { Icon, type IconName } from './Icon.tsx';

const MARKS = { later: ['clock', "They don't see it yet"], teams: ['group', 'For several teams'], score: ['score', 'Score'], tips: ['tip', 'Tips'], media: ['image', 'Pictures and videos'] } as const satisfies Record<string, readonly [IconName, string]>;
export type MarkName = keyof typeof MARKS;

/** What else is in a section. The order is always the same, and what isn't there has no mark. */
export function Marks({ has }: { has: readonly MarkName[] }) {
  const shown = (Object.keys(MARKS) as MarkName[]).filter((m) => has.includes(m));
  if (!shown.length) return null;
  return <span className="marks">{shown.map((m) => <span key={m} role="img" aria-label={MARKS[m][1]} title={MARKS[m][1]}><Icon name={MARKS[m][0]} size={16} /></span>)}</span>;
}
