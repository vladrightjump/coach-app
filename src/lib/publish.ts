import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { must } from './data.ts';
import { dayMonth, daysBetween, iso, monday } from './days.ts';
import { zone } from './social.ts';
import type { Target } from './spread.ts';
import { supabase } from './supabase.ts';
import type { Me } from './types.ts';
import { whenWords, type Rule } from './when.ts';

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

/** When more shows up, and if some of it is already visible. */
export type Next = { at: string; some: boolean };
/** How long until the plan is read again, when something shows up at this moment. A phone with a fast clock asks too early, and then again in a while. */
export const waitFor = (at: string, now = Date.now()) => (Date.parse(at) > now ? Date.parse(at) - now + 1000 : 15_000);
/** The longest a browser can wait. */
const LONGEST = 2 ** 31 - 1;
/** When something hidden between two days shows up for the signed-in person. Null when nothing is written yet. An open app reads the plan again at that moment. */
export function useNextPlan(ws: string, first: string, last: string, enabled: boolean) {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ['parts', ws, 'next', first, last],
    enabled,
    staleTime: 30_000,
    queryFn: async (): Promise<Next | null> => {
      const at = must(await supabase.rpc('next_plan', { ws, first, last })) as string | null;
      if (!at) return null;
      const seen = must(await supabase.from('workout_parts').select('id').eq('workspace_id', ws).is('archived_at', null).gte('day', first).lte('day', last).limit(1)) as unknown[];
      return { at, some: seen.length > 0 };
    },
  });
  const at = query.data?.at;
  useEffect(() => {
    const wait = at ? waitFor(at) : LONGEST;
    if (wait >= LONGEST) return;
    const timer = setTimeout(() => void client.invalidateQueries({ queryKey: ['parts', ws] }), wait);
    return () => clearTimeout(timer);
    // Also after an answer that says the same as the one before.
  }, [at, query.dataUpdatedAt, ws, client]);
  return query;
}
/** "Next week shows up on Sunday at 18:00", for the week of a day. */
export function showsUp(day: string, { at, some }: Next, now = new Date()): string {
  const away = daysBetween(monday(iso(now)), monday(day));
  const week = away === 0 ? 'this week' : away === 7 ? 'next week' : `the week of ${dayMonth(monday(day))}`;
  return `${some ? `More of ${week}` : week.charAt(0).toUpperCase() + week.slice(1)} shows up ${whenWords(at, now)}`;
}
