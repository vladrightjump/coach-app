import type { Team } from './data.ts';
import type { Part, PartDraft } from './workout.ts';

type Shared = Pick<Part, 'team_id' | 'also_teams'>;
/** Every team that has a section, the one it was written for first. */
export const teamsOf = ({ team_id, also_teams = [] }: Shared, teams: Team[] = []): Team[] => [team_id, ...also_teams].flatMap((id) => teams.find((t) => t.id === id) ?? []);
/** "Morning and Evening", or "Morning, Evening and Weekend". */
export const inWords = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : (names[0] ?? ''));
/** "Also for Evening", as it is said in the plan of one of the teams. Nothing for one team. */
export function alsoFor(part: Shared, teams: Team[] | undefined, from: string | null | undefined): string {
  const others = part.also_teams?.length ? teamsOf(part, teams).filter((t) => t.id !== from) : [];
  return others.length ? `Also for ${inWords(others.map((t) => t.name))}` : '';
}
/** What the settings say, or null when no other team can have it. */
export function alsoLine(value: PartDraft, teams: Team[]): string | null {
  if (!value.team_id || teams.length < 2) return null;
  const [home, ...others] = teamsOf(value, teams);
  return others.length ? others.map((t) => t.name).join(', ') : home ? `Only ${home.name}` : 'One team';
}
