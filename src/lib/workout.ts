import type { Exercise, Kind } from './types.ts';

export type Item = {
  id: string;
  exercise_id: string;
  name: string;
  sets: number | null;
  /** Free text, because coaches write "5", "8-10", "30 s" and "500 m". */
  reps: string;
  pct: number | null;
  kg: number | null;
  /** Seconds between sets. */
  rest: number | null;
};
export type Score = 'done' | 'time';
export type Part = {
  id: string;
  workspace_id: string;
  /** For one person, for a team, or for everyone when both are null. */
  user_id: string | null;
  team_id: string | null;
  day: string;
  position: number;
  kind: Kind;
  name: string;
  note: string;
  minutes: number | null;
  score: Score;
  items: Item[];
};
export type PartDraft = Omit<Part, 'id' | 'workspace_id'>;

export type SetLog = { workspace_id: string; part_id: string; user_id: string; item_id: string; set_no: number; exercise_id: string; day: string; kg: number | null; reps: number | null; done_at: string };
export type PartLog = { workspace_id: string; part_id: string; user_id: string; day: string; seconds: number | null; done_at: string };
export type Feedback = { workspace_id: string; user_id: string; day: string; feel: number; energy: number; pain: string; note: string; sent_at: string };
export type Best = { workspace_id: string; user_id: string; exercise_id: string; kg: number; updated_at: string };

export const FEEL = ['Very easy', 'Easy', 'About right', 'Hard', 'All out'];
export const ENERGY = ['Empty', 'Low', 'Okay', 'Good', 'Full'];

/** The nearest weight you can build with the usual plates. */
export const toPlates = (kg: number) => Math.round(kg / 2.5) * 2.5;
/** What someone should lift, or null when it depends on a best they haven't set. */
export function target(item: Item, best: number | undefined): number | null {
  if (item.kg !== null) return item.kg;
  return item.pct !== null && best ? toPlates((best * item.pct) / 100) : null;
}

export function scheme(item: Item): string {
  const reps = item.reps.trim();
  if (item.sets && reps) return `${item.sets} × ${reps}`;
  if (item.sets) return item.sets === 1 ? '1 set' : `${item.sets} sets`;
  return reps;
}
/** One line for an item, such as "5 × 5 at 80%" or "5 × 5 at 80 kg". */
export function prescription(item: Item, best?: number): string {
  const kg = target(item, best);
  const load = kg !== null ? `${kg} kg` : item.pct !== null ? `${item.pct}%` : '';
  return [scheme(item), load].filter(Boolean).join(scheme(item) ? ' at ' : '');
}

export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`;
export const firstNumber = (s: string) => Number(/\d+/.exec(s)?.[0] ?? 0);

export type Line = { query: string; sets: number | null; reps: string | null; pct: number | null; kg: number | null };
/** Reads what a coach types in one go: "back squat 5x5 80%". What is left is the exercise to look for. */
export function parseLine(text: string): Line {
  const line: Line = { query: text, sets: null, reps: null, pct: null, kg: null };
  const take = (pattern: RegExp, use: (m: RegExpExecArray) => boolean) => {
    const m = pattern.exec(line.query);
    if (m && use(m)) line.query = `${line.query.slice(0, m.index)} ${line.query.slice(m.index + m[0].length)}`;
  };
  const number = (s: string) => Number(s.replace(',', '.'));
  take(/(?:^|\s)(\d{1,2})\s*[x×*]\s*(\d{1,4}(?:\s*-\s*\d{1,4})?)(?:\s*(min|m|km|sec|s|cal))?(?=[\s@]|$)/i, (m) => {
    line.sets = Number(m[1]);
    line.reps = m[2]!.replace(/\s/g, '') + (m[3] ? ` ${m[3].toLowerCase()}` : '');
    return line.sets > 0;
  });
  if (line.sets === 0) line.sets = line.reps = null;
  take(/(?:(?:\s|^)(?:at|@)\s*|\s|^|@)(\d{1,3}(?:[.,]\d)?)\s*%/i, (m) => {
    const pct = number(m[1]!);
    if (pct < 1 || pct > 150) return false;
    line.pct = pct;
    return true;
  });
  take(/(?:(?:\s|^)(?:at|@)\s*|\s|^|@)(\d{1,3}(?:[.,]\d{1,2})?)\s*kg\b/i, (m) => {
    line.kg = number(m[1]!);
    if (line.kg) line.pct = null;
    return true;
  });
  line.query = line.query.replace(/\s+/g, ' ').trim();
  return line;
}

export const newId = () => crypto.randomUUID();
export function itemFrom(exercise: Pick<Exercise, 'id' | 'name' | 'measure'>, line: Line): Item {
  const lift = exercise.measure === 'weight_reps';
  return {
    id: newId(),
    exercise_id: exercise.id,
    name: exercise.name,
    sets: line.sets ?? (lift ? 3 : null),
    reps: line.reps ?? (lift ? '8' : ''),
    pct: lift ? line.pct : null,
    kg: lift ? line.kg : null,
    rest: null,
  };
}

/** Items people log set by set. The rest is done or not done. */
export const isLogged = (item: Item, exercise: Exercise | undefined) =>
  Boolean(item.sets) && (item.pct !== null || item.kg !== null || exercise?.measure === 'weight_reps' || (exercise?.measure === 'reps' && /^\d+(-\d+)?$/.test(item.reps)));

/** True when a part is in someone's plan. */
export const isFor = (part: Part, userId: string, teams: { id: string; people: string[] }[] = []) =>
  part.team_id ? teams.some((t) => t.id === part.team_id && t.people.includes(userId)) : part.user_id === null || part.user_id === userId;

export const inOrder = (parts: Part[]) => parts.slice().sort((a, b) => a.day.localeCompare(b.day) || a.position - b.position || a.id.localeCompare(b.id));

/** The best set of each day for one exercise, oldest first. */
export function history(sets: SetLog[], exerciseId: string): { day: string; kg: number; reps: number }[] {
  const days = new Map<string, { day: string; kg: number; reps: number }>();
  for (const s of sets) {
    if (s.exercise_id !== exerciseId) continue;
    const now = { day: s.day, kg: s.kg ?? 0, reps: s.reps ?? 0 };
    const top = days.get(s.day);
    if (!top || now.kg > top.kg || (now.kg === top.kg && now.reps > top.reps)) days.set(s.day, now);
  }
  return [...days.values()].sort((a, b) => a.day.localeCompare(b.day));
}
