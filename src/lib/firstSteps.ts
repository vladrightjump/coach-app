import { usePeople } from './data.ts';
import { useHasPlan } from './training.ts';

export type FirstSteps = { /** A section is in the plan. */ written: boolean; /** A link was made for someone. */ invited: boolean; /** Someone joined. */ joined: boolean; /** Nothing is left, so the list goes away. */ done: boolean };
export function stepsOf({ written, invites, clients }: { written: boolean; invites: number; clients: number }): FirstSteps {
  const joined = clients > 0;
  return { written, invited: joined || invites > 0, joined, done: written && joined };
}
/** What a new coach did already. Undefined while it loads. A coach who joins a group that runs has nothing left to do. */
export function useFirstSteps(ws: string, enabled = true): FirstSteps | undefined {
  const people = usePeople(ws);
  const plan = useHasPlan(ws, enabled);
  return people.data && plan.data !== undefined ? stepsOf({ written: plan.data, invites: people.data.invites.filter((i) => i.role === 'client').length, clients: people.data.clients.length }) : undefined;
}
