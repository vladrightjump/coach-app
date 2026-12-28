import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { must } from './data.ts';
import type { Reach } from './needs.ts';
import { supabase } from './supabase.ts';

export const NO_PLAN: Reach = { last: null, due: null, plannedTo: null };
/** How far the plan of each client goes, by their id. Only for coaches. */
export function useReach(ws: string) {
  return useQuery({
    queryKey: ['reach', ws],
    staleTime: 30_000,
    queryFn: async () => new Map((must(await supabase.rpc('plan_reach', { ws })) as { user_id: string; last_day: string | null; due_on: string | null; planned_to: string | null }[]).map((r): [string, Reach] => [r.user_id, { last: r.last_day, due: r.due_on, plannedTo: r.planned_to }])),
  });
}
/** Sets the day someone's next plan is due, or takes it away with null. */
export function useSetDue(ws: string) {
  const client = useQueryClient();
  return useMutation({
    networkMode: 'always',
    mutationFn: async ({ userId, due, last }: { userId: string; due: string | null; /** How far the plan goes now. */ last: string | null }) => {
      const { error } = await supabase.from('coach_notes').upsert({ workspace_id: ws, user_id: userId, due_on: due, planned_to: due && last }, { onConflict: 'workspace_id,user_id' });
      if (error) throw error;
    },
    onSettled: () => client.invalidateQueries({ queryKey: ['reach', ws] }),
  });
}
