/** Clients who train on their own, clients in a team, or both. */
export type Group = 'one' | 'teams' | 'all';
export const GROUPS: { value: Group; name: string }[] = [{ value: 'one', name: '1:1' }, { value: 'teams', name: 'Teams' }, { value: 'all', name: 'All' }];

/** Someone in a team is found under that team, so they aren't among the 1:1 clients. */
export const inTeam = (teams: { people: string[] }[], id: string) => teams.some((t) => t.people.includes(id));

/** What the coach looked at last, so coming back to a page shows the same. A reload forgets it. */
export const kept: { clients: Group | null; filter: string; search: string; plan: Group | null; /** Whose plan. */ who: string | undefined } = { clients: null, filter: 'all', search: '', plan: null, who: undefined };
