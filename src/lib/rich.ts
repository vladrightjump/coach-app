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

/** A text with a selection in it, as a text box has. */
export type Edit = { text: string; from: number; to: number };
const SIGNS = { bold: '**', italic: '_' };
export type Style = keyof typeof SIGNS;
const has = (s: string, sign: string) => s.length > 2 * sign.length && s.startsWith(sign) && s.endsWith(sign);
/** The word around the selection. */
function widen({ text, from, to }: Edit): [number, number] {
  while (from > 0 && inWord(text[from - 1]) && text[from - 1] !== '_') from--;
  while (to < text.length && inWord(text[to]) && text[to] !== '_') to++;
  return [from, to];
}
/** Makes the selection bold or italic, or takes that away again. Each line gets its own marks, because they don't go on over a line break. */
export function restyle(edit: Edit, style: Style): Edit {
  const { text } = edit;
  const [sign, other] = style === 'bold' ? [SIGNS.bold, SIGNS.italic] : [SIGNS.italic, SIGNS.bold];
  // Half a word can't be italic, and without a selection it is about the word at the caret.
  let [from, to] = [edit.from, edit.to];
  while (from < to && /\s/.test(text[from]!)) from++;
  while (from < to && /\s/.test(text[to - 1]!)) to--;
  if (from === to || style === 'italic') [from, to] = widen({ text, from, to });
  const put = (words: string, a: number, b: number, before = 0) => ({ text: text.slice(0, a) + words + text.slice(b), from: a + before, to: a + words.length - before });
  if (from === to) return put(sign + sign, from, to, sign.length);
  // Marks right around the selection, also behind the other ones.
  for (let [a, b] = [from, to]; ;) {
    if (text.slice(0, a).endsWith(sign) && text.startsWith(sign, b)) return put(text.slice(a, b), a - sign.length, b + sign.length);
    if (!text.slice(0, a).endsWith(other) || !text.startsWith(other, b)) break;
    [a, b] = [a - other.length, b + other.length];
  }
  const lines = text.slice(from, to).split('\n');
  const skip = (l: string) => !l.trim() || l.trim() === '---';
  const off = lines.every((l) => skip(l) || has(l.trim(), sign));
  const words = lines.map((l) => (skip(l) ? l : l.replace(l.trim(), () => { const w = l.trim(); return off ? w.slice(sign.length, -sign.length) : has(w, sign) ? w : sign + w + sign; }))).join('\n');
  return !off && lines.length === 1 ? put(words, from, to, sign.length) : put(words, from, to);
}
/** An address typed or pasted by hand, complete with https. Null when it can't be opened safely. */
export function addressOf(typed: string): string | null {
  const text = typed.trim();
  const full = /^[a-z][a-z\d+.-]*:(?!\d)/i.test(text) ? text : `https://${text}`;
  if (/\s/.test(text) || !URL.canParse(full)) return null;
  const url = new URL(full);
  return url.protocol === 'https:' && url.hostname.includes('.') && !url.username && !url.password ? url.href : null;
}
/** Turns the selection into a link. `href` comes from `addressOf`. */
export function linkTo(edit: Edit, href: string): Edit {
  const [from, to] = edit.from === edit.to ? widen(edit) : [edit.from, edit.to];
  const label = plain(edit.text.slice(from, to)).replace(/[[\]\s]+/g, ' ').trim() || new URL(href).hostname.replace(/^www\./, '');
  const link = `[${label}](${href.replace(/[()"<>]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)})`;
  return { text: edit.text.slice(0, from) + link + edit.text.slice(to), from: from + link.length, to: from + link.length };
}
/** Puts a dividing line under the line of the selection. */
export function divide({ text, to }: Edit): Edit {
  const end = text.indexOf('\n', to);
  const [before, after] = end < 0 ? [text, ''] : [text.slice(0, end), text.slice(end + 1)];
  const start = `${before}${before && !before.endsWith('\n') ? '\n' : ''}---\n`;
  return { text: start + after, from: start.length, to: start.length };
}
