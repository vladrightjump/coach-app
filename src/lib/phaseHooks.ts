import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { must, said } from './data.ts';
import type { Phase } from './phases.ts';
import { supabase } from './supabase.ts';
import type { Me } from './types.ts';

/** Every phase of the group for a coach, or the ones for this person and their teams, without the load to aim for. */
export function usePhases(me: Pick<Me, 'workspaceId' | 'role'>) {
  const ws = me.workspaceId;
  return useQuery({
    queryKey: ['phases', ws, me.role],
    staleTime: 60_000,
    queryFn: async () =>
      must(me.role === 'coach'
        ? await supabase.from('phases').select('id, user_id, team_id, name, first_day, last_day, weekly_load, focus').eq('workspace_id', ws).order('first_day').order('id')
        : await supabase.rpc('own_phases', { ws })) as Phase[],
  });
}
export function usePhaseActions(ws: string) {
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: ['phases', ws] });
  /** Adds or changes one. The id comes from the page. Two on the same days are refused with `phase_overlaps`. */
  const save = useMutation({
    networkMode: 'always',
    mutationFn: async (phase: Phase) => {
      const { error } = await supabase.from('phases').upsert({ workspace_id: ws, ...phase }, { onConflict: 'id' });
      if (error) throw said(error);
    },
    onSettled: refresh,
  });
  /** No section changes. */
  const remove = useMutation({
    networkMode: 'always',
    mutationFn: async (id: string) => void must(await supabase.from('phases').delete().eq('id', id).select('id').single()),
    onSettled: refresh,
  });
  return { save, remove };
}
