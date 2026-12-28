import { usePeople, useTeams, type Person } from '../../lib/data.ts';
import { addDays, today, weekOf } from '../../lib/days.ts';
import { useLabels } from '../../lib/labels.ts';
import { stateOf, type Reach, type State } from '../../lib/needs.ts';
import { useStarts } from '../../lib/programHooks.ts';
import { NO_PLAN, useReach } from '../../lib/reach.ts';
import { useMessages } from '../../lib/social.ts';
import { useOwnDays, useParts, useRows } from '../../lib/training.ts';
import { isFor, type Feedback } from '../../lib/workout.ts';
import { useMember } from '../Shell.tsx';

export type Row = Person & { state: State; reach: Reach; /** What they said in the last seven days. */ felt: Feedback[] };

/** How everyone's week goes, the ones who wait for the coach first. */
export function useStates() {
  const me = useMember();
  const people = usePeople(me.workspaceId);
  const days = weekOf(today());
  const range = { user: null, from: days[0]!, to: days[6]! };
  const teams = useTeams(me.workspaceId);
  const labels = useLabels(me.workspaceId);
  const own = useOwnDays(me.workspaceId, range.from, range.to);
  const week = useParts(me.workspaceId, range.from, range.to);
  const reach = useReach(me.workspaceId);
  const logs = useRows('part_logs', me.userId, me.workspaceId, range);
  const sets = useRows('set_logs', me.userId, me.workspaceId, range);
  // The last seven days always start before this week does, or with it.
  const feedback = useRows('feedback', me.userId, me.workspaceId, { ...range, from: addDays(today(), -6) });
  const messages = useMessages(me);
  const starts = useStarts(me.workspaceId, null);
  const queries = [people, teams, labels, own, week, reach, logs, sets, feedback, messages, starts];
  const ready = queries.every((q) => q.data);
  const of = <T extends { user_id: string }>(rows: T[] | undefined, id: string) => (rows ?? []).filter((r) => r.user_id === id);
  const rows: Row[] = !ready ? [] : people.data!.clients
    .map((p) => {
      const felt = of(feedback.data, p.user_id);
      const goes = reach.data!.get(p.user_id) ?? NO_PLAN;
      return {
        ...p, felt, reach: goes,
        state: stateOf({
          userId: p.user_id, joined: p.joined_at, unit: me.settings.unit, reach: goes, given: starts.data!.some((s) => s.user_id === p.user_id && !s.first_day && s.sections > 0),
          parts: week.data!.filter((x) => isFor(x, p.user_id, teams.data, own.data)),
          logs: of(logs.data, p.user_id), sets: of(sets.data, p.user_id), feedback: felt.filter((f) => f.day >= range.from),
          messages: messages.data!.filter((m) => m.client_id === p.user_id),
        }),
      };
    })
    .sort((a, b) => Number(b.state.needs) - Number(a.state.needs) || a.name.localeCompare(b.name));
  return { rows, ready, people, teams, labels, isError: queries.some((q) => q.isError && !q.data), refetch: () => queries.forEach((q) => void q.refetch()) };
}
