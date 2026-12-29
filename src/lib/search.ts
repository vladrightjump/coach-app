import { parseLine, type Line } from './workout.ts';

export type Searchable = { name: string; synonyms: string[]; hasVideo?: boolean };
type Phrase = { words: string[]; joined: string; isName: boolean };
export type Index<T> = { item: T; phrases: Phrase[] }[];

const clean = (s: string) =>
  s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9а-я&]+/g, ' ').trim();
/** Drops a plural s, so "pull ups" finds Pull-Up. */
const single = (w: string) => (w.length >= 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);
const wordsOf = (s: string) => clean(s).split(' ').filter(Boolean).map(single);

export function buildIndex<T extends Searchable>(items: T[]): Index<T> {
  return items.map((item) => ({
    item,
    phrases: [item.name, ...item.synonyms].map((text, i) => {
      const words = wordsOf(text);
      return { words, joined: words.join(''), isName: i === 0 };
    }),
  }));
}

/** True when a and b are at most `max` typing mistakes apart (a swap counts as one). */
function near(a: string, b: string, max: number): boolean {
  if (Math.abs(a.length - b.length) > max) return false;
  let before: number[] = [];
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1];
      let cost = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + (same ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cost = Math.min(cost, before[j - 2]! + 1);
      row.push(cost);
    }
    before = prev;
    prev = row;
  }
  return prev[b.length]! <= max;
}

function wordScore(typed: string, word: string): number {
  if (typed === word) return 1;
  if (word.startsWith(typed)) return 0.85;
  if (typed.length >= 3 && word.includes(typed)) return 0.55;
  const max = typed.length >= 7 ? 2 : typed.length >= 4 ? 1 : 0;
  if (max && (near(typed, word, max) || near(typed, word.slice(0, typed.length), max))) return 0.45;
  return 0;
}

function phraseScore(typed: string[], joined: string, p: Phrase): number {
  if (p.joined === joined) return 2;
  let total = 0;
  for (const t of typed) {
    let best = 0;
    for (const w of p.words) best = Math.max(best, wordScore(t, w));
    if (!best) {
      total = 0;
      break;
    }
    total += best;
  }
  // "pullup" and "pull up" are the same thing to the person typing.
  const glued = joined.length >= 3 && p.joined.startsWith(joined) ? 0.9 : 0;
  const score = Math.max(total / typed.length, glued);
  if (!score) return 0;
  const starts = p.words[0]?.startsWith(typed[0]!) ? 0.1 : 0;
  return score + starts - Math.min(p.words.length, 10) * 0.02;
}

/** Best matches first. When two match equally, `first` says which goes up, then the one with more other names, because people talk about it more, then the shorter name. An empty search returns everything in its own order. */
export function search<T extends Searchable>(index: Index<T>, text: string, first: (item: T) => number = () => 0): T[] {
  const typed = wordsOf(text);
  if (!typed.length) return index.map((e) => e.item);
  const joined = typed.join('');
  const found: { item: T; score: number }[] = [];
  for (const { item, phrases } of index) {
    let score = 0;
    for (const p of phrases) score = Math.max(score, phraseScore(typed, joined, p) - (p.isName ? 0 : 0.03));
    if (score > 0) found.push({ item, score: score + (item.hasVideo ? 0.05 : 0) });
  }
  return found.sort((a, b) => b.score - a.score || first(b.item) - first(a.item) || b.item.synonyms.length - a.item.synonyms.length || a.item.name.length - b.item.name.length || a.item.name.localeCompare(b.item.name)).map((f) => f.item);
}

const NUMBER = '\\d{1,4}(?:\\s*-\\s*\\d{1,4})?';
/** Amounts that only make sense once no name has them: "30 burpees", "burpees x30", "max pull-ups" and "squat 3 sets". */
const LOOSE: [RegExp, (n: string) => Partial<Line>][] = [
  [/^max(?:\s+reps)?(?:\s+of)?\s+|\s+max(?:\s+reps)?$/i, () => ({ reps: 'max' })],
  [/(?:^|\s+)(\d{1,2})\s*sets?(?:\s+of)?(?:\s+|$)/i, (n) => ({ sets: Number(n) || null })],
  [new RegExp(`^(?:[x×*]\\s*)?(${NUMBER})(?:\\s*[x×*]|\\s*reps?)?(?:\\s+of)?\\s+`, 'i'), (n) => ({ reps: n.replace(/\s/g, '') })],
  [new RegExp(`\\s+(?:[x×*]\\s*)?(${NUMBER})(?:\\s*[x×*]|\\s*reps?)?$`, 'i'), (n) => ({ reps: n.replace(/\s/g, '') })],
];
/** What is left of a line without anything that says how much. */
const withoutAmounts = (query: string) => query.split(/\s+/).filter((w) => !/\d/.test(w) && !/^(?:[x×*@]|reps?|sets?|of|at|max)$/i.test(w)).join(' ');
/** Reads a typed line with the library beside it, because a number can be an amount or a part of a name. */
export function readLine<T extends Searchable>(index: Index<T>, text: string): Line {
  const whole = wordsOf(text).join('');
  const line = parseLine(text);
  if (!whole || !line.query) return line;
  // "Row 500 m" can be the name of one.
  if (index.some((e) => e.phrases.some((p) => p.joined === whole))) return { ...parseLine(''), query: text.trim() };
  const fits = (query: string) => /\p{L}/u.test(query) && search(index, query).length > 0;
  if (fits(line.query)) return line;
  let now = line;
  for (const [pattern, read] of LOOSE) {
    const m = pattern.exec(now.query);
    const said = m && read(m[1] ?? '');
    if (!said || (said.reps && now.reps) || (said.sets && now.sets)) continue;
    now = { ...now, ...said, query: `${now.query.slice(0, m.index)} ${now.query.slice(m.index + m[0].length)}`.trim() };
    if (fits(now.query)) return now;
  }
  // Something in it can't be read. The exercise is still the one to add, not a new one with numbers in its name.
  const query = withoutAmounts(line.query);
  return fits(query) ? { ...now, query } : line;
}
