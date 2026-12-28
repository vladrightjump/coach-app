import { iso, today } from './days.ts';
import type { Message } from './social.ts';
import type { Kind } from './types.ts';
import { toUnit, type Unit } from './units.ts';
import type { Feedback, Part, PartLog, SetLog } from './workout.ts';

/** What one client did this week. Everything is already only theirs, except the messages. */
export type Week = { userId: string; joined: string; parts: Part[]; /** Something is planned after this week. */ ahead: boolean; logs: PartLog[]; sets: SetLog[]; feedback: Feedback[]; messages: Message[]; unit: Unit };
export type State = {
  text: string;
  /** Why, as a color. Null when all is well. */
  tint: Kind | null;
  needs: boolean;
  why: 'new' | 'pain' | 'message' | 'missed' | 'load' | null;
  done: number;
  planned: number;
  last: Feedback | undefined;
};

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
export const inWords = (n: number) => WORDS[n] ?? String(n);
const OFF_PLAN = 5;
const latest = <T,>(rows: T[], by: (row: T) => string) => rows.reduce<T | undefined>((a, b) => (!a || by(b) > by(a) ? b : a), undefined);

/**
 * Says how someone's week goes, and if they wait for the coach. Pain comes first.
 * Writing to them after it happened counts as an answer.
 */
export function stateOf(w: Week, now = today()): State {
  const joined = iso(new Date(w.joined));
  const days = new Set(w.parts.map((p) => p.day));
  const trained = new Set([...w.logs.map((l) => l.day), ...w.sets.map((s) => s.day)]);
  const base = { done: [...days].filter((d) => trained.has(d)).length, planned: days.size, last: latest(w.feedback, (f) => f.day) };
  if (!days.size && !w.ahead && Date.parse(`${now}T23:59:59`) - Date.parse(w.joined) < 7 * 86_400_000) return { ...base, text: 'Just joined. Write the first week', tint: 'easy', needs: true, why: 'new' };

  const talk = w.messages.filter((m) => m.client_id === w.userId);
  const answered = Date.parse(latest(talk.filter((m) => m.sender_id !== w.userId), (m) => m.created_at)?.created_at ?? '1970-01-01T00:00:00Z');
  const found: { why: NonNullable<State['why']>; text: string; tint: Kind; at: string }[] = [];
  const hurt = latest(w.feedback.filter((f) => f.pain), (f) => f.day);
  if (hurt) found.push({ why: 'pain', text: /^(knee|back|shoulder)$/i.test(hurt.pain) ? `${hurt.pain} pain` : 'Has pain', tint: 'engine', at: hurt.sent_at });
  const wrote = latest(talk, (m) => m.created_at);
  if (wrote && wrote.sender_id === w.userId) found.push({ why: 'message', text: 'Wrote to you', tint: 'strength', at: wrote.created_at });
  const missed = [...days].filter((d) => d < now && d >= joined && !trained.has(d)).sort();
  if (missed.length) found.push({ why: 'missed', text: missed.length === 1 ? 'Missed a workout' : `Missed ${inWords(missed.length)} workouts`, tint: 'warm_up', at: new Date(`${missed.at(-1)}T23:59:59`).toISOString() });
  const warmUp = (s: SetLog) => Boolean(w.parts.find((p) => p.id === s.part_id)?.items.find((i) => i.id === s.item_id)?.plan?.[s.set_no - 1]?.warm);
  const off = latest(w.sets.filter((s) => !warmUp(s) && s.kg !== null && s.planned_kg && Math.abs(s.kg - s.planned_kg) >= OFF_PLAN), (s) => s.done_at);
  if (off) {
    const by = off.kg! - off.planned_kg!;
    found.push({ why: 'load', text: `${toUnit(Math.abs(by), w.unit)} ${w.unit} ${by > 0 ? 'over' : 'under'} the plan`, tint: 'strength', at: off.done_at });
  }
  const open = found.find((f) => Date.parse(f.at) > answered);
  const show = open ?? found[0];
  if (show) return { ...base, text: show.text, tint: open ? show.tint : null, needs: Boolean(open), why: show.why };
  return { ...base, text: days.size ? 'On plan' : w.ahead ? 'Starts next week' : 'Nothing planned this week', tint: null, needs: false, why: null };
}

/** Taps that fill in a first answer. The coach can still change it. */
export const REPLIES: Record<'pain' | 'missed' | 'other', string[]> = {
  pain: ['Skip it this week', 'Send me a video of a set', "Let's talk today"],
  missed: ['Everything okay?', 'Shall I move it to another day?', 'No worries, start again on Monday'],
  other: ['Great work', 'How did it feel?', 'Keep the same weight next week'],
};
