import type { ReactNode } from 'react';
import { parse, type Span } from '../lib/rich.ts';
import './media.css';

function Words({ text, bold, italic, href, flat }: Span & { flat: boolean }): ReactNode {
  let words: ReactNode = text;
  if (italic) words = <em>{words}</em>;
  if (bold) words = <strong>{words}</strong>;
  return href && !flat ? <a href={href} target="_blank" rel="noopener noreferrer">{words}</a> : words;
}
/** A note or tips with what the coach marked in them. What was typed only ever becomes text, never HTML.
 * `flat` is for a card that is a button or a link itself, where a link can't be another one. */
export function Note({ text, className = '', flat = false }: { text: string; className?: string; flat?: boolean }) {
  const [Box, Text] = flat ? (['span', 'span'] as const) : (['div', 'p'] as const);
  return (
    <Box className={`rich steps ${className}`}>
      {/* oxlint-disable react/no-array-index-key -- the parts of a text have only a place */}
      {parse(text).map((b, i) => (b.kind === 'rule'
        ? flat ? <span key={i} className="rule" /> : <hr key={i} />
        : <Text key={i}>{b.spans.map((s, n) => <Words key={n} {...s} flat={flat} />)}</Text>))}
      {/* oxlint-enable react/no-array-index-key */}
    </Box>
  );
}
