import { DID_WORDS, didOf, setsText } from './done.ts';
import { loggedText } from './scores.ts';
import { goalOf, isTest, valueText } from './test.ts';
import type { Exercise } from './types.ts';
import { toUnit, type Unit } from './units.ts';
import type { Part, PartLog, SetLog } from './workout.ts';

const MOST_LETTERS = 60;
/** What a section says about one person: "16:18", "3 rounds + 10", "82.5, 82.5, 80 kg", "2 of 5 sets" or "Done". Nothing before they start. */
export function resultOf(part: Part, userId: string, { logs, sets }: { logs: PartLog[]; sets: SetLog[] }, exercises: Map<string, Exercise>, unit: Unit): string {
  const did = didOf(part, userId, { logs, sets });
  if (did === 'started') return setsText(part, userId, sets, exercises) || DID_WORDS.started;
  if (did !== 'done') return '';
  const whole = loggedText(logs.find((l) => l.part_id === part.id && l.user_id === userId)!, unit).replace(/\s+/g, ' ');
  // Words can be a whole story, and this is one line.
  if (whole) return whole.length > MOST_LETTERS ? `${whole.slice(0, MOST_LETTERS - 1)}…` : whole;
  const own = sets.filter((s) => s.part_id === part.id && s.user_id === userId).toSorted((a, b) => a.set_no - b.set_no);
  const lifts = part.items.map((i) => own.filter((s) => s.item_id === i.id));
  const all = lifts.flat();
  if (isTest(part)) {
    const [one] = all;
    if (all.length > 1) return `${all.length} results`;
    return one?.test && one.value ? valueText(goalOf(one.test), one.value, unit) : DID_WORDS.done;
  }
  const weights = lifts.map((l) => l.filter((s) => s.kg).map((s) => toUnit(s.kg!, unit))).filter((l) => l.length);
  // One lift has room for every set. Of several, the heaviest set of each says enough.
  if (weights.length > 1) return weights.map((l) => `${Math.max(...l)} ${unit}`).join(', ');
  const [only] = weights;
  if (only) return `${new Set(only).size === 1 ? only[0] : only.join(', ')} ${unit}`;
  return all.length ? `${all.length} ${all.length === 1 ? 'set' : 'sets'}` : DID_WORDS.done;
}
