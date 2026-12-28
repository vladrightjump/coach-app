/** Notes and tips are kept as plain text with a few marks: **bold**, _italic_, [text](https://…) and a line of --- between two parts. */
export type Span = { text: string; bold?: true; italic?: true; href?: string };
export type Block = { kind: 'rule' } | { kind: 'text'; /** Line breaks stay in the text. */ spans: Span[] };

// Nothing but https becomes a link, and nothing ever becomes HTML: whoever shows it sets text.
const MARKS = /\[([^[\]\n]+)\]\((https:\/\/(?:[^\s()"<>]|\([^\s()"<>]*\))+)\)|\*\*([^\s*](?:[^*\n]*[^\s*])?)\*\*|_([^\s_](?:[^_\n]*[^\s_])?)_/g;
const inWord = (c: string | undefined) => c !== undefined && /[\p{L}\p{N}_]/u.test(c);

function spansOf(text: string, style: Omit<Span, 'text'> = {}): Span[] {
  const out: Span[] = [];
  let at = 0;
  const say = (to: number) => { if (to > at) out.push({ text: text.slice(at, to), ...style }); };
  for (const m of text.matchAll(MARKS)) {
    const [all, label, href, bold, italic] = m;
    // Names like snake_case and 2_000 are not italic.
    if (italic !== undefined && (inWord(text[m.index - 1]) || inWord(text[m.index + all.length]))) continue;
    say(m.index);
    out.push(...(href !== undefined ? spansOf(label!, { ...style, href }) : bold !== undefined ? spansOf(bold, { ...style, bold: true }) : spansOf(italic!, { ...style, italic: true })));
    at = m.index + all.length;
  }
  say(text.length);
  return out;
}

/** What a note says, as plain data. A note without marks is one block with its text as it is. */
export function parse(text: string): Block[] {
  const out: Block[] = [];
  let lines: string[] = [];
  const close = () => {
    if (lines.some((l) => l.trim())) out.push({ kind: 'text', spans: spansOf(lines.join('\n')) });
    lines = [];
  };
  for (const line of text.split('\n')) {
    if (line.trim() !== '---') { lines.push(line); continue; }
    close();
    out.push({ kind: 'rule' });
  }
  close();
  return out;
}
/** The words without the marks, for one line in a list. */
export const plain = (text: string) => parse(text).flatMap((b) => (b.kind === 'text' ? [b.spans.map((s) => s.text).join('')] : [])).join('\n');
