import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { must } from './data.ts';
import { zone } from './social.ts';
import type { Target } from './spread.ts';
import { supabase } from './supabase.ts';
import type { Me } from './types.ts';
import type { Rule } from './when.ts';

/** Every rule of the group. Only coaches get them. */
export function useRules(ws: string) {
  return useQuery({
    queryKey: ['rules', ws],
    staleTime: 60_000,
    queryFn: async () => must(await supabase.from('publish_rules').select('user_id, team_id, mode, days_ahead, weekday, hour').eq('workspace_id', ws)) as Rule[],
  });
}

export function useRuleActions(me: Me) {
  const client = useQueryClient();
  const refresh = () => Promise.all(['rules', 'parts'].map((key) => client.invalidateQueries({ queryKey: [key, me.workspaceId] })));
  /** Nobody waits for it, because without a connection reading takes a while to give up. */
  const onError = () => void refresh();
  const save = useMutation({
    networkMode: 'always',
    mutationFn: async (rule: Rule) => {
      // The hour means nothing without the clock of the coach.
      if (!me.settings.time_zone) {
        const { error } = await supabase.from('settings').upsert({ workspace_id: me.workspaceId, user_id: me.userId, time_zone: zone() }, { onConflict: 'workspace_id,user_id' });
        if (error) throw error;
      }
      const { error } = await supabase.from('publish_rules').upsert({ workspace_id: me.workspaceId, ...rule }, { onConflict: 'workspace_id,team_id,user_id' });
      if (error) throw error;
    },
    onSuccess: () => {
      if (!me.settings.time_zone) void client.invalidateQueries({ queryKey: ['me', me.userId] });
      return refresh();
    },
    onError,
  });
  /** Ends the rule of a person, a team or everyone. The wider one counts again. */
  const remove = useMutation({
    networkMode: 'always',
    mutationFn: async ({ user_id, team_id }: Target) => {
      const all = supabase.from('publish_rules').delete().eq('workspace_id', me.workspaceId);
      const { error } = await (user_id ? all.eq('user_id', user_id) : team_id ? all.eq('team_id', team_id) : all.is('user_id', null).is('team_id', null));
      if (error) throw error;
    },
    onSuccess: refresh,
    onError,
  });
  return { save, remove };
}

/** Shows sections before their time. */
export function useShowParts(ws: string) {
  const client = useQueryClient();
  return useMutation({
    networkMode: 'always',
    mutationFn: async (parts: string[]) => {
      const { error } = await supabase.rpc('show_parts', { ws, parts });
      if (error) throw error;
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ['parts', ws] }),
    onError: () => void client.invalidateQueries({ queryKey: ['parts', ws] }),
  });
}

/** When something hidden between two days shows up for the signed-in person. Null when nothing is written yet. */
export function useNextPlan(ws: string, first: string, last: string, enabled: boolean) {
  return useQuery({
    queryKey: ['parts', ws, 'next', first, last],
    enabled,
    staleTime: 30_000,
    queryFn: async () => (must(await supabase.rpc('next_plan', { ws, first, last })) as string | null) ?? null,
  });
}
