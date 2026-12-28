// One section for several teams: whose plan it is in, how it is counted and what a copy keeps.
import { expect, it } from 'vitest';
import type { Team } from '../src/lib/data.ts';
import { countedIn, countOf, type Results } from '../src/lib/done.ts';
import { loosen, spread } from '../src/lib/spread.ts';
import { isFor, type Part, type PartDraft } from '../src/lib/workout.ts';
import { alsoFor, alsoLine, inWords, teamsOf } from '../src/lib/shared.ts';

const teams = [{ id: 'a', name: 'Morning', people: ['dan', 'eva'] }, { id: 'b', name: 'Evening', people: ['eva', 'ion'] }, { id: 'c', name: 'Weekend', people: ['out'] }] as Team[];
const part: Part = { id: 'p', workspace_id: 'ws', user_id: null, team_id: 'a', also_teams: ['b'], day: '2027-01-04', position: 1, kind: 'engine', name: 'Engine', note: '', minutes: 20, score: 'time', format: null, items: [], own_day: false };
const members = ['dan', 'eva', 'ion', 'out'].map((user_id) => ({ user_id, role: 'client' as const }));

it('someone in both teams has it once, and is counted once in each', () => {
  const rows: Results = { logs: [{ part_id: 'p', user_id: 'eva' }], sets: [] };
  expect([part].filter((p) => isFor(p, 'eva', teams))).toHaveLength(1);
  const count = (team?: string[]) => { const { done, of } = countOf(part, countedIn(part, members, rows, team), rows, { teams }, part.day); return [done, of]; };
  expect([count(teams[0]!.people), count(teams[1]!.people), count(teams[2]!.people), count()]).toEqual([[1, 2], [1, 2], [0, 0], [1, 3]]);
});
it('says in each plan who else has it', () => {
  expect([alsoFor(part, teams, 'a'), alsoFor(part, teams, 'b'), alsoFor(part, teams, null), alsoFor({ ...part, also_teams: [] }, teams, 'a')]).toEqual(['Also for Evening', 'Also for Morning', 'Also for Morning and Evening', '']);
  expect([inWords(['A', 'B', 'C']), inWords(['A']), inWords([])]).toEqual(['A, B and C', 'A', '']);
  expect(teamsOf(part, teams).map((t) => t.name)).toEqual(['Morning', 'Evening']);
  expect([alsoLine(part, teams), alsoLine({ ...part, also_teams: [] }, teams), alsoLine({ ...part, team_id: null }, teams), alsoLine(part, teams.slice(0, 1))]).toEqual(['Evening', 'Only Morning', null, null]);
});
it('a copy keeps the other teams only in the plan it was written in', () => {
  const copy = (kept: boolean, user_id: string | null, team_id: string | null): PartDraft => spread(loosen([part], part.day, kept), [{ user_id, team_id }], '2027-01-11', { next: () => 1, own: () => false })[0]!.draft;
  expect(copy(true, null, 'a')).toMatchObject({ team_id: 'a', also_teams: ['b'] });
  for (const [who, team] of [[null, 'b'], [null, 'c'], [null, null], ['dan', null]] as const) expect(copy(true, who, team).also_teams).toBeUndefined();
  // What is sent to chosen people, or kept as a template, is only for who is chosen.
  expect(copy(false, null, 'a').also_teams).toBeUndefined();
  expect([loosen([part], part.day)[0], copy(true, null, 'a')].some((s) => 'shared' in s!)).toBe(false);
});
