import { addDays, dayMonth, daysBetween, iso, monday, today, weekday } from './days.ts';
import type { Message } from './social.ts';
import type { Kind } from './types.ts';
import { toUnit, type Unit } from './units.ts';
import type { Feedback, Part, PartLog, SetLog } from './workout.ts';

/** How far someone's plan goes: the last day with something in it, and the day the coach set by hand for the next plan. */
export type Reach = {
  last: string | null;
  due: string | null;
  /** The last planned day at the moment the coach set the due day. */
  plannedTo: string | null;
};
export type RunwayState = { state: 'good' | 'soon' | 'out' | 'none'; words: string };
const near = (day: string, now: string) => (daysBetween(now, day) < 7 ? weekday(day) : dayMonth(day));
/** The due day decides until a plan goes past it and past what was there when it was set. Then the app counts by itself again. */
export const dueDay = ({ last, due, plannedTo }: Reach) => (due && !(last && last > due && last > (plannedTo ?? '')) ? due : null);
/** Good when something is planned after tomorrow, soon when tomorrow is the last day, out when nothing comes after today. */
export function runwayOf(reach: Reach, now = today()): RunwayState {
  const due = dueDay(reach);
  const end = due ?? reach.last;
  if (!end) return { state: 'none', words: 'No plan yet' };
  const tomorrow = addDays(now, 1);
  if (end > tomorrow) return { state: 'good', words: due ? `Due ${end < addDays(now, 7) ? 'on ' : ''}${near(end, now)}` : `Until ${near(end, now)}` };
  if (end === tomorrow) return { state: 'soon', words: due ? 'Due tomorrow' : 'Until tomorrow' };
  return { state: 'out', words: due ? (end === now ? 'Due today' : `Was due ${dayMonth(end)}`) : end === now ? 'Runs out today' : 'Nothing after today' };
}

/** What one client did this week. Everything is already only theirs, except the messages. */
export type Week = { userId: string; joined: string; parts: Part[]; reach: Reach; logs: PartLog[]; sets: SetLog[]; feedback: Feedback[]; messages: Message[]; unit: Unit };
export type State = {
  text: string;
  /** Why, as a color. Null when all is well. */
  tint: Kind | null;
  needs: boolean;
  why: 'new' | 'pain' | 'message' | 'missed' | 'load' | 'out' | null;
  runway: RunwayState;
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
  const base = { done: [...days].filter((d) => trained.has(d)).length, planned: days.size, last: latest(w.feedback, (f) => f.day), runway: runwayOf(w.reach, now) };
  const ahead = w.reach.last !== null && w.reach.last > now;
  if (!days.size && !ahead && Date.parse(`${now}T23:59:59`) - Date.parse(w.joined) < 7 * 86_400_000) return { ...base, text: 'Just joined. Write the first week', tint: 'easy', needs: true, why: 'new' };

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
  // Only a longer plan answers this one, so it doesn't matter what was written since.
  const out = base.runway.state !== 'out' ? undefined : { why: 'out' as const, text: dueDay(w.reach) ? 'Their next plan is due' : w.reach.last === now ? 'The plan runs out today' : 'Nothing planned after today', tint: 'warm_up' as const };
  const open = found.find((f) => Date.parse(f.at) > answered) ?? out;
  const show = open ?? found[0];
  if (show) return { ...base, text: show.text, tint: open ? show.tint : null, needs: Boolean(open), why: show.why };
  return { ...base, text: days.size ? 'On plan' : ahead && w.reach.last! < addDays(monday(now), 14) ? 'Starts next week' : 'Nothing planned this week', tint: null, needs: false, why: null };
}

/** Taps that fill in a first answer. The coach can still change it. */
export const REPLIES: Record<'pain' | 'missed' | 'other', string[]> = {
  pain: ['Skip it this week', 'Send me a video of a set', "Let's talk today"],
  missed: ['Everything okay?', 'Shall I move it to another day?', 'No worries, start again on Monday'],
  other: ['Great work', 'How did it feel?', 'Keep the same weight next week'],
};
