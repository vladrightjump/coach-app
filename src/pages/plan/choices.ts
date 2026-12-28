import type { Person, Team } from '../../lib/data.ts';
import type { Target } from '../../lib/spread.ts';

/** Someone a plan can be for: everyone, a team or one person. */
export type Choice = { target: Target; name: string; /** How many are in a team. */ people?: number };

export const keyOf = (t: Target) => t.user_id ?? t.team_id ?? 'all';
export const choicesOf = (me: string, members: Person[], teams: Team[] = []): Choice[] => [
  { target: { user_id: null, team_id: null }, name: 'Everyone' },
  ...teams.map((t) => ({ target: { user_id: null, team_id: t.id }, name: t.name, people: t.people.length })),
  ...members.map((m) => ({ target: { user_id: m.user_id, team_id: null }, name: m.user_id === me ? 'Me' : m.name })),
];

/** More than this many don't fit in one calm row, or in a list without a search. */
export const FEW = 7;
/** The first few, and the chosen one when it isn't among them. */
export const shownOf = (all: Choice[], chosen: string) => all.filter((c, i) => i < FEW || keyOf(c.target) === chosen);

const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
/** Every word starts a word of the name. Accents don't matter. */
export function findChoices(all: Choice[], text: string): Choice[] {
  const asked = plain(text).split(/\s+/).filter(Boolean);
  return all.filter((c) => {
    const words = plain(c.name).split(/[\s-]+/);
    return asked.every((a) => words.some((w) => w.startsWith(a)));
  });
}
