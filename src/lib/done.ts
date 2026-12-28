import { today } from './days.ts';
import type { Exercise } from './types.ts';
import { isFor, isLogged, setsOf, type Part, type PartLog, type SetLog } from './workout.ts';

/** How one section went for one person. `open` is still to come, `missed` is over. */
export type Did = 'done' | 'started' | 'open' | 'missed';
export const DID_WORDS: Record<Did, string> = { done: 'Done', started: 'Started', open: 'Not yet', missed: 'Not done' };
type Ids = Pick<PartLog, 'part_id' | 'user_id'>;
export type Results = { logs: Ids[]; sets: Ids[] };

const has = (rows: Ids[], part: Pick<Part, 'id'>, userId: string) => rows.some((r) => r.part_id === part.id && r.user_id === userId);
/** Finished is what people said they finished. Some sets, or even all of them, are a start. */
export function didOf(part: Pick<Part, 'id' | 'day'>, userId: string, { logs, sets }: Results, now = today()): Did {
  if (has(logs, part, userId)) return 'done';
  if (has(sets, part, userId)) return 'started';
  return part.day < now ? 'missed' : 'open';
}

type Around = { teams?: { id: string; people: string[] }[]; ownDays?: Set<string> };
export type Count = { done: number; of: number; people: { id: string; did: Did }[] };
/** How a section went for everyone who has it, finished ones first. People with their own version of the day aren't in the shared one. */
export function countOf(part: Part, people: string[], results: Results, { teams, ownDays }: Around, now = today()): Count {
  const order: Did[] = ['done', 'started', 'open', 'missed'];
  const all = people.filter((id) => isFor(part, id, teams, ownDays)).map((id) => ({ id, did: didOf(part, id, results, now) })).sort((a, b) => order.indexOf(a.did) - order.indexOf(b.did));
  return { done: all.filter((p) => p.did === 'done').length, of: all.length, people: all };
}
/** "3 of 5", or nothing when nobody has the section. */
export const countText = ({ done, of }: Pick<Count, 'done' | 'of'>) => (of ? `${done} of ${of}` : '');

/** "2 of 5 sets", for a section that was started. Counts only what people log set by set. */
export function setsText(part: Pick<Part, 'id' | 'items'>, userId: string, sets: SetLog[], exercises: Map<string, Exercise>): string {
  const items = part.items.filter((i) => isLogged(i, exercises.get(i.exercise_id)));
  const of = items.reduce((n, i) => n + setsOf(i).length, 0);
  const ids = new Set(items.map((i) => i.id));
  const done = sets.filter((s) => s.part_id === part.id && s.user_id === userId && ids.has(s.item_id)).length;
  return of ? `${done} of ${Math.max(of, done)} ${of === 1 ? 'set' : 'sets'}` : '';
}
