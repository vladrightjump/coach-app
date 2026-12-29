import { addDays, dayMonth, daysBetween, iso, monday, today, weekday } from './days.ts';
import type { Label } from './labels.ts';
import type { Message } from './social.ts';
import type { Kind } from './types.ts';
import { toUnit, type Unit } from './units.ts';
import { ENERGY, FEEL, type Feedback, type Part, type PartLog, type SetLog } from './workout.ts';
import { versionsOf } from './versions.ts';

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

/** The same words for a narrow row, where the color next to them helps. "Until" stays, because a plan can also be due. */
export const shortReach = (words: string) => ({ 'No plan yet': 'No plan', 'Nothing after today': 'Empty' })[words] ?? words;

/** How one day felt: what one person said, or the average of a team. */
export type Felt = { feel: number; energy: number; said: number; pain: string[]; note: string };
export function feltOn(rows: Feedback[], day: string): Felt | null {
  const on = rows.filter((f) => f.day === day);
  if (!on.length) return null;
  const mean = (of: (f: Feedback) => number) => on.reduce((sum, f) => sum + of(f), 0) / on.length;
  return { feel: mean((f) => f.feel), energy: mean((f) => f.energy), said: on.length, pain: [...new Set(on.filter((f) => f.pain).map((f) => f.pain.toLowerCase()))], note: on.length === 1 ? on[0]!.note : '' };
}
/** "Hard, energy low. Pain: knee". With the size of a team it says that it is an average, and of how many. */
export function feltWords({ feel, energy, said, pain }: Felt, of?: number): string {
  const words = `${FEEL[Math.round(feel) - 1]}${of ? ' on average' : ''}, energy ${ENERGY[Math.round(energy) - 1]!.toLowerCase()}${of ? `, ${said} of ${of} answered` : ''}`;
  return pain.length ? `${words}. Pain: ${pain.join(', ')}` : words;
}
/** Today and the six days before it. */
export const lastDays = (now = today()) => Array.from({ length: 7 }, (_, i) => addDays(now, i - 6));
/** The last seven days for a screen reader. */
export function answersOf(rows: Feedback[], now = today()): string {
  const words = lastDays(now).flatMap((d) => {
    const felt = feltOn(rows, d);
    return felt ? [`${weekday(d)} ${FEEL[Math.round(felt.feel) - 1]!.toLowerCase()}${felt.pain.length ? ' with pain' : ''}`] : [];
  });
  return words.join(', ') || 'Nothing said';
}

type Listed = { user_id: string; state: Pick<State, 'needs' | 'runway'> };
/** 'all', 'needs', 'out', or a team or label such as 'team:id'. */
export function inFilter({ user_id, state }: Listed, filter: string, teams: { id: string; people: string[] }[], labels: Label[]): boolean {
  if (filter === 'needs') return state.needs;
  if (filter === 'out') return state.runway.state === 'soon' || state.runway.state === 'out';
  const group = teams.find((t) => filter === `team:${t.id}`) ?? labels.find((l) => filter === `label:${l.id}`);
  return !group || group.people.includes(user_id);
}

/** What one client did this week. Everything is already only theirs, except the messages. */
export type Week = { userId: string; joined: string; parts: Part[]; reach: Reach; logs: PartLog[]; sets: SetLog[]; feedback: Feedback[]; messages: Message[]; unit: Unit; /** A program waits until they pick its first day. */ given?: boolean };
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
/** What counts as asking or answering in a talk. The same words to several people answer nobody. */
export const isPersonal = (m: Message) => !m.to_many || m.sender_id === m.client_id;
const latest = <T,>(rows: T[], by: (row: T) => string) => rows.reduce<T | undefined>((a, b) => (!a || by(b) > by(a) ? b : a), undefined);

/**
 * Says how someone's week goes, and if they wait for the coach. Pain comes first.
 * Writing to them after it happened counts as an answer, unless the same words went to several people.
 */
export function stateOf(w: Week, now = today()): State {
  const joined = iso(new Date(w.joined));
  const days = new Set(w.parts.map((p) => p.day));
  const trained = new Set([...w.logs.map((l) => l.day), ...w.sets.map((s) => s.day)]);
  const base = { done: [...days].filter((d) => trained.has(d)).length, planned: days.size, last: latest(w.feedback, (f) => f.day), runway: runwayOf(w.reach, now) };
  const ahead = w.reach.last !== null && w.reach.last > now;
  if (!days.size && !ahead && Date.parse(`${now}T23:59:59`) - Date.parse(w.joined) < 7 * 86_400_000) return w.given ? { ...base, text: 'Just joined. Has a plan to start', tint: null, needs: false, why: null } : { ...base, text: 'Just joined. Write the first week', tint: 'easy', needs: true, why: 'new' };

  const talk = w.messages.filter((m) => m.client_id === w.userId && isPersonal(m));
  const answered = Date.parse(latest(talk.filter((m) => m.sender_id !== w.userId), (m) => m.created_at)?.created_at ?? '1970-01-01T00:00:00Z');
  const found: { why: NonNullable<State['why']>; text: string; tint: Kind; at: string }[] = [];
  const hurt = latest(w.feedback.filter((f) => f.pain), (f) => f.day);
  if (hurt) found.push({ why: 'pain', text: /^(knee|back|shoulder)$/i.test(hurt.pain) ? `${hurt.pain} pain` : 'Has pain', tint: 'engine', at: hurt.sent_at });
  const wrote = latest(talk, (m) => m.created_at);
  if (wrote && wrote.sender_id === w.userId) found.push({ why: 'message', text: 'Wrote to you', tint: 'strength', at: wrote.created_at });
  const missed = [...days].filter((d) => d < now && d >= joined && !trained.has(d)).sort();
  if (missed.length) found.push({ why: 'missed', text: missed.length === 1 ? 'Missed a workout' : `Missed ${inWords(missed.length)} workouts`, tint: 'warm_up', at: new Date(`${missed.at(-1)}T23:59:59`).toISOString() });
  const warmUp = (s: SetLog) => w.parts.some((p) => p.id === s.part_id && versionsOf(p).some((v) => v.items.some((i) => i.id === s.item_id && i.plan?.[s.set_no - 1]?.warm)));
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
