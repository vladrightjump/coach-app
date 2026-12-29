import { today } from './days.ts';
import { DID_WORDS, didOf, setsText, type Did } from './done.ts';
import { loggedText, stoppedText } from './scores.ts';
import { goalOf, isTest, valueText } from './test.ts';
import type { Exercise } from './types.ts';
import { toUnit, weight, type Unit } from './units.ts';
import { inVersion, isGone, versionFor } from './versions.ts';
import { amountOfSet, loadText, prescription, setsOf, shareOfSet, type Item, type Part, type PartLog, type PlanSet, type SetLog } from './workout.ts';

type Rows = { logs: PartLog[]; sets: SetLog[] };
/** Every weight, or only one when they are all the same: "82.5, 82.5, 80 kg". */
const weights = (kgs: number[], unit: Unit) => { const all = kgs.map((kg) => toUnit(kg, unit)); return `${new Set(all).size === 1 ? all[0] : all.join(', ')} ${unit}`; };
const ownSets = (part: Pick<Part, 'id'>, userId: string, sets: SetLog[]) => sets.filter((s) => s.part_id === part.id && s.user_id === userId).toSorted((a, b) => a.set_no - b.set_no);

/** The section with the weights that were planned when its sets were logged, so a new best or body weight changes only what comes after. `own` are the sets of one person. */
export function asLogged(part: Part, own: SetLog[]): Part {
  const saved = own.filter((s) => s.part_id === part.id && s.planned_kg).toSorted((a, b) => a.set_no - b.set_no);
  if (!saved.length) return part;
  const change = (item: Item): Item => {
    const sets = new Map(saved.filter((s) => s.item_id === item.id).map((s) => [s.set_no, s.planned_kg!]));
    if (!sets.size) return item;
    // Sets that are all the same have one weight, also for the ones that weren't lifted.
    if (!item.plan) return { ...item, kg: [...sets.values()].at(-1)! };
    return { ...item, plan: item.plan.map((s, i) => (sets.has(i + 1) ? { ...s, by: 'kg', load: sets.get(i + 1)!, told: { load: '', share: shareOfSet(s) } } : s)) };
  };
  return { ...part, items: part.items.map(change), ...(part.versions && { versions: part.versions.map((v) => (v.items ? { ...v, items: v.items.map(change) } : v)) }) };
}

/** The section with the exercises this person did, started or has as written. When the coach took their version away, the exercises are the ones they logged. */
export function asDone(part: Part, userId: string, { logs, sets }: Rows, exercises: Map<string, Exercise>): Part {
  const log = logs.find((l) => l.part_id === part.id && l.user_id === userId);
  const own = ownSets(part, userId, sets);
  if (!isGone(part, log)) return asLogged(inVersion(part, versionFor(part, { log, sets: own })), own);
  const items = [...new Map(own.map((s) => [s.item_id, s])).values()].map((s): Item => ({ id: s.item_id, exercise_id: s.exercise_id, name: exercises.get(s.exercise_id)?.name ?? 'An exercise', sets: null, reps: '', pct: null, kg: null, rest: null, ...(s.test ? { test: goalOf(s.test) } : { plan: [] }) }));
  return { ...part, items };
}

/** "1 of 4 sets", for someone who finished with fewer sets than planned. Nothing when all of them are there, or none was logged. */
function fewOf(part: Part, own: SetLog[], userId: string, exercises: Map<string, Exercise>): string {
  const text = isTest(part) || !own.length ? '' : setsText(part, userId, own, exercises);
  const [done, of] = text.split(' of ').map((n) => parseInt(n));
  return done && done < of! ? text : '';
}

const MOST_LETTERS = 60;
/** What a section says about one person: "16:18", "3 rounds + 10", "82.5, 82.5, 80 kg", "75 kg, 1 of 4 sets", "2 of 5 sets" or "Done". Nothing before they start. */
export function resultOf(section: Part, userId: string, { logs, sets }: Rows, exercises: Map<string, Exercise>, unit: Unit): string {
  const part = asDone(section, userId, { logs, sets }, exercises);
  const did = didOf(part, userId, { logs, sets });
  if (did === 'started') return setsText(part, userId, sets, exercises) || DID_WORDS.started;
  if (did !== 'done') return '';
  const log = logs.find((l) => l.part_id === part.id && l.user_id === userId)!;
  const whole = [loggedText(log, unit).replace(/\s+/g, ' '), stoppedText(part, log)].filter(Boolean).join('. ');
  // Words can be a whole story, and this is one line.
  if (whole) return whole.length > MOST_LETTERS ? `${whole.slice(0, MOST_LETTERS - 1)}…` : whole;
  const own = ownSets(part, userId, sets);
  const lifts = part.items.map((i) => own.filter((s) => s.item_id === i.id));
  const all = lifts.flat();
  if (isTest(part)) {
    const [one] = all;
    if (all.length > 1) return `${all.length} results`;
    return one?.test && one.value ? valueText(goalOf(one.test), one.value, unit) : DID_WORDS.done;
  }
  const few = fewOf(part, own, userId, exercises);
  const lifted = lifts.map((l) => l.flatMap((s) => s.kg || [])).filter((l) => l.length);
  // One lift has room for every set. Of several, the heaviest set of each says enough.
  if (lifted.length > 1) return [...lifted.map((l) => weight(Math.max(...l), unit)), few].filter(Boolean).join(', ');
  if (lifted[0]) return [weights(lifted[0], unit), few].filter(Boolean).join(', ');
  if (few) return few;
  return all.length ? `${all.length} ${all.length === 1 ? 'set' : 'sets'}` : DID_WORDS.done;
}
type Said = { did: Did; text: string; /** "1 of 4 sets", when they finished with fewer than planned. */ few?: string };
/** What a section says about someone in a plan: the result, a quiet "Not done" once the day is over, and nothing before that. */
export function wentOf(part: Part, userId: string, rows: Rows, exercises: Map<string, Exercise>, unit: Unit, now = today()): Said {
  const did = didOf(part, userId, rows, now);
  if (did === 'missed') return { did, text: DID_WORDS.missed };
  const few = did === 'done' && fewOf(asDone(part, userId, rows, exercises), ownSets(part, userId, rows.sets), userId, exercises);
  return { did, text: resultOf(part, userId, rows, exercises, unit), ...(few && { few }) };
}

/** The same under lines from `liftLines`. With several lifts those have the numbers, and next to their names. `score` is the result of the whole section, which they never say. */
export const onlyOnce = <T extends Said>(went: T, lines: string[], score: string): T => (went.did === 'done' && lines.length > 1 && !score ? { ...went, text: [DID_WORDS.done, went.few].filter(Boolean).join(', ') } : went);

/** What someone's plan is counted from. */
export type About = { best: Map<string, number>; unit: Unit; body: number | null | undefined };
const setText = (set: PlanSet, kg: number | null | undefined, { best, unit, body }: About, exercise: string) => {
  const load = kg ? weight(kg, unit) : loadText(set, best.get(exercise), unit, body);
  return !load ? amountOfSet(set) : [set.reps.trim(), load].filter(Boolean).join(load.endsWith(` ${unit}`) ? ' × ' : ' at ');
};
const didText = ({ test, value, kg, reps }: SetLog, unit: Unit) =>
  test && value ? valueText(goalOf(test), value, unit) : kg ? [reps, weight(kg, unit)].filter((v) => v !== null).join(' × ') : `${reps ?? 0} ${reps === 1 ? 'rep' : 'reps'}`;
/** Each set as it was planned and as it was lifted. The plan is the one they saw, also after a new best. A set that is only planned, or only lifted, leaves the other side empty. */
export function setRows(item: Item, own: SetLog[], about: About): { no: number; planned: string; lifted: string }[] {
  const plan = item.test ? [] : setsOf(item);
  const done = new Map(own.filter((s) => s.item_id === item.id).map((s) => [s.set_no, s]));
  const last = Math.max(plan.length, ...done.keys());
  return Array.from({ length: last }, (_, i) => {
    const [set, log] = [plan[i], done.get(i + 1)];
    return { no: i + 1, planned: set ? setText(set, log?.planned_kg, about, item.exercise_id) : !plan.length && log?.planned_kg ? weight(log.planned_kg, about.unit) : item.test && !i ? prescription(item, undefined, about.unit) : '', lifted: log ? didText(log, about.unit) : '' };
  });
}
/** Planned against lifted in one line for each exercise with sets. What `resultOf` says already isn't said again. Give it the section from `asDone`. */
export function liftLines(part: Part, userId: string, rows: Rows, about: About): string[] {
  const own = ownSets(part, userId, rows.sets);
  const finished = didOf(part, userId, rows) === 'done';
  const logged = part.items.map((item) => ({ item, sets: own.filter((s) => s.item_id === item.id) })).filter((l) => l.sets.length);
  return logged.map(({ item, sets }) => {
    if (item.test) return `${item.name}: ${sets.map((s) => didText(s, about.unit)).join(', ')}`;
    const kgs = sets.flatMap((s) => s.kg || []);
    const goals = sets.flatMap((s) => s.planned_kg || []);
    const loads = (item.plan ?? []).map((set, i) => { const goal = sets.find((s) => s.set_no === i + 1)?.planned_kg; return goal ? weight(goal, about.unit) : loadText(set, about.best.get(item.exercise_id), about.unit, about.body); }).filter(Boolean);
    // Sets that differ are told by their loads. Their reps are in the plan next to it.
    const planned = `planned ${goals.length === sets.length ? weights(goals, about.unit) : loads.length ? [...new Set(loads)].join(', ') : prescription(item, about.best.get(item.exercise_id), about.unit, about.body)}`;
    const said = finished && logged.length === 1 && kgs.length > 0;
    const known = !item.plan || item.plan.length > 0 || goals.length > 0;
    const line = [known && planned, !said && (kgs.length ? `lifted ${weights(kgs, about.unit)}` : `did ${sets.map((s) => s.reps ?? 0).join(', ')}`)].filter(Boolean).join(', ');
    return logged.length > 1 && line ? `${item.name}: ${line}` : line.replace(/^./, (l) => l.toUpperCase());
  });
}
