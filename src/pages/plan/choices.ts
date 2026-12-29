import type { Person, Team } from '../../lib/data.ts';
import { inTeam, type Group } from '../../lib/groups.ts';
import type { Target } from '../../lib/spread.ts';

/** Someone a plan can be for: everyone, a team or one person. */
export type Choice = { target: Target; name: string; /** The name behind "Me". */ person?: string; /** How many are in a team. */ people?: number; /** Listed under the team that is open. */ inside?: boolean; /** Another coach. They can have a plan, but aren't a client. */ coach?: boolean };

export const keyOf = (t: Target) => t.user_id ?? t.team_id ?? 'all';
export const choicesOf = (me: string, members: Person[], teams: Team[] = []): Choice[] => [
  { target: { user_id: null, team_id: null }, name: 'All clients' },
  ...teams.map((t) => ({ target: { user_id: null, team_id: t.id }, name: t.name, people: t.people.length })),
  ...members.map((m) => ({ target: { user_id: m.user_id, team_id: null }, name: m.user_id === me ? 'Me' : m.name, ...(m.user_id === me && { person: m.name }), ...(m.role === 'coach' && m.user_id !== me && { coach: true }) })),
];

/** Which group shows who is chosen. The coach's own plan is always with the 1:1 ones. */
export const groupOf = (who: string | null, me: string, teams: Team[]): Group => (who && (who === me || !inTeam(teams, who)) ? 'one' : 'teams');
/** One group of the choices. Under the open team are its people. */
export function choicesIn(group: Group, all: Choice[], me: string, teams: Team[], open: string | null, chosen: string): Choice[] {
  if (group === 'all') return all;
  const people = all.filter((c) => c.target.user_id);
  if (group === 'one') return people.filter((c) => (!c.coach || keyOf(c.target) === chosen) && groupOf(c.target.user_id, me, teams) === 'one');
  return all.filter((c) => !c.target.user_id).flatMap((c) => {
    const team = teams.find((t) => t.id === c.target.team_id && t.id === open);
    return [c, ...people.filter((p) => p.target.user_id !== me && team?.people.includes(p.target.user_id!)).map((p) => ({ ...p, inside: true }))];
  });
}

/** More than this many don't fit in one calm row, or in a list without a search. */
export const FEW = 7;
/** The first few, and the chosen one when it isn't among them. The people of the open team have their own few, and their team always stays. */
export function shownOf(all: Choice[], chosen: string): Choice[] {
  let [few, inside] = [0, 0];
  return all.filter((c, i) => (c.inside ? inside++ : few++) < FEW || keyOf(c.target) === chosen || (!c.inside && all[i + 1]?.inside));
}

const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
/** Every word starts a word of the name. Accents don't matter. */
export function findChoices(all: Choice[], text: string): Choice[] {
  const asked = plain(text).split(/\s+/).filter(Boolean);
  return all.filter((c) => {
    const words = plain(c.name).split(/[\s-]+/);
    return asked.every((a) => words.some((w) => w.startsWith(a)));
  });
}
