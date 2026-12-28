import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useSyncExternalStore } from 'react';
import { must } from './data.ts';
import { apply, notify, outboxFor, type Row } from './outbox.ts';
import { supabase } from './supabase.ts';
import type { Me, Settings } from './types.ts';

export type Message = { id: string; workspace_id: string; client_id: string; sender_id: string; body: string; created_at: string };
export type Read = { client_id: string; read_at: string };

/** The latest messages this person may read: their own talk, or every talk for a coach. Oldest first. */
export function useMessages(me: Me, often = false) {
  const box = outboxFor(me.userId);
  const waiting = useSyncExternalStore(box.watch, box.waiting);
  const query = useQuery({
    queryKey: ['rows', 'messages', me.workspaceId],
    staleTime: 10_000,
    refetchInterval: often ? 8_000 : 60_000,
    queryFn: async () =>
      (must(await supabase.from('messages').select('id, workspace_id, client_id, sender_id, body, created_at').eq('workspace_id', me.workspaceId).order('created_at', { ascending: false }).limit(1000)) as Message[]).reverse(),
  });
  const { data } = query;
  const all = useMemo(() => {
    if (!data) return undefined;
    const known = new Set(data.map((m) => m.id));
    // A message that arrived but whose answer got lost is in both.
    return apply('messages', data as unknown as Row[], waiting.filter((o) => !known.has(String(o.row.id))), (r) => r.workspace_id === me.workspaceId) as unknown as Message[];
  }, [data, waiting, me.workspaceId]);
  return { ...query, data: all };
}

export function useSendMessage(me: Me) {
  const client = useQueryClient();
  const { mark } = useReads(me);
  return (clientId: string, body: string) => {
    // Whoever answers has read what came before.
    const read = client.getQueryData<Message[]>(['rows', 'messages', me.workspaceId])?.findLast((m) => m.client_id === clientId && m.sender_id !== me.userId);
    if (read) mark({ clientId, at: read.created_at });
    const row = { id: crypto.randomUUID(), workspace_id: me.workspaceId, client_id: clientId, sender_id: me.userId, body: body.trim(), created_at: new Date().toISOString() };
    void client.cancelQueries({ queryKey: ['rows', 'messages'] });
    client.setQueryData<Message[]>(['rows', 'messages', me.workspaceId], (old) => old && [...old, row]);
    outboxFor(me.userId).add({ table: 'messages', kind: 'save', row });
  };
}

export function useReads(me: Me) {
  const client = useQueryClient();
  const key = ['reads', me.workspaceId, me.userId];
  const query = useQuery({
    queryKey: key,
    staleTime: 60_000,
    queryFn: async () => must(await supabase.from('message_reads').select('client_id, read_at').eq('workspace_id', me.workspaceId)) as Read[],
  });
  const mark = useMutation({
    mutationFn: async ({ clientId, at }: { clientId: string; at: string }) => {
      const { error } = await supabase.from('message_reads').upsert({ workspace_id: me.workspaceId, client_id: clientId, user_id: me.userId, read_at: at }, { onConflict: 'workspace_id,client_id,user_id' });
      if (error) throw error;
    },
    onMutate: ({ clientId, at }) => client.setQueryData<Read[]>(key, (old) => [...(old ?? []).filter((r) => r.client_id !== clientId), { client_id: clientId, read_at: at }]),
  });
  return { reads: query.data, mark: mark.mutate };
}

const time = (at: string) => Date.parse(at);
/** The conversations with something new in them. Coaches share them, so another coach's words are not news. */
export function unread(messages: Message[] = [], reads: Read[] | undefined, me: Pick<Me, 'userId' | 'role'>): Set<string> {
  const seen = new Map((reads ?? []).map((r) => [r.client_id, time(r.read_at)]));
  if (!reads) return new Set();
  return new Set(messages.filter((m) => (me.role === 'coach' ? m.sender_id === m.client_id && m.client_id !== me.userId : m.sender_id !== me.userId) && time(m.created_at) > (seen.get(m.client_id) ?? 0)).map((m) => m.client_id));
}

export type Place = { user_id: string; name: string; level: number; seconds: number; better_by: number | null; cheers: number; cheered: boolean };
export function useGroup(part: string | undefined) {
  const client = useQueryClient();
  const key = ['group', part];
  const query = useQuery({
    queryKey: key,
    enabled: Boolean(part),
    staleTime: 10_000,
    queryFn: async () => must(await supabase.rpc('group_results', { part })) as Place[],
  });
  const cheer = useMutation({
    scope: { id: 'cheer' }, // Quick taps arrive in the order they were made.
    mutationFn: async ({ person, on }: { person: string; on: boolean }) => {
      const { error } = await supabase.rpc('cheer', { part, person, on });
      if (error) throw error;
      if (on && part) notify({ kind: 'cheer', part, person });
    },
    onMutate: ({ person, on }) => client.setQueryData<Place[]>(key, (old) => old?.map((p) => (p.user_id === person ? { ...p, cheered: on, cheers: p.cheers + (on ? 1 : -1) } : p))),
    onSettled: () => client.invalidateQueries({ queryKey: key }),
  });
  return { ...query, cheer };
}

export const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
export function useSettings(me: Me) {
  const client = useQueryClient();
  const key = ['me', me.userId];
  return useMutation({
    mutationFn: async (patch: Partial<Settings>) => {
      const { error } = await supabase.from('settings').upsert({ workspace_id: me.workspaceId, user_id: me.userId, time_zone: zone(), ...patch }, { onConflict: 'workspace_id,user_id' });
      if (error) throw error;
    },
    onMutate: (patch) => client.setQueryData<Me>(key, (old) => old && { ...old, settings: { ...old.settings, ...patch } }),
    onError: () => client.invalidateQueries({ queryKey: key }),
    onSuccess: (_, patch) => { if ('hidden' in patch) void client.invalidateQueries({ queryKey: ['group'] }); },
  });
}

export type Intake = { goal: string; days: number[]; hurts: string };
export function useAnswer(me: Me) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (answers: Intake) => {
      const { error } = await supabase.from('intake').upsert({ workspace_id: me.workspaceId, user_id: me.userId, ...answers }, { onConflict: 'workspace_id,user_id' });
      if (error) throw error;
    },
    onSuccess: () => client.setQueryData<Me>(['me', me.userId], (old) => old && { ...old, asked: true }),
  });
}
export function useIntake(ws: string, userId: string) {
  return useQuery({
    queryKey: ['intake', ws, userId],
    queryFn: async () => (must(await supabase.from('intake').select('goal, days, hurts').eq('workspace_id', ws).eq('user_id', userId)) as Intake[])[0] ?? null,
  });
}
/** What someone weighs, for plans that ask for a part of it. Only they and their coaches can read it. */
export function useBody(ws: string, userId: string | null) {
  const box = outboxFor(userId ?? '');
  const waiting = useSyncExternalStore(box.watch, box.waiting).find((o) => o.table === 'intake' && o.row.workspace_id === ws)?.row.body_kg as number | undefined;
  const query = useQuery({
    queryKey: ['body', ws, userId],
    enabled: userId !== null,
    staleTime: 5 * 60_000,
    queryFn: async () => (must(await supabase.from('intake').select('body_kg').eq('workspace_id', ws).eq('user_id', userId!)) as { body_kg: number | null }[])[0]?.body_kg ?? null,
  });
  return { ...query, data: waiting ?? query.data };
}
/** Asked for in the middle of a workout, so it is kept like the sets when there is no signal. */
export const saveBody = (me: Me, kg: number) => outboxFor(me.userId).add({ table: 'intake', kind: 'save', row: { workspace_id: me.workspaceId, user_id: me.userId, body_kg: kg } });

/** What a coach writes down for themselves. */
export function useCoachNote(ws: string, userId: string, onDone: (error: unknown) => void) {
  const client = useQueryClient();
  const key = ['coach-note', ws, userId];
  const query = useQuery({
    queryKey: key,
    queryFn: async () => (must(await supabase.from('coach_notes').select('note').eq('workspace_id', ws).eq('user_id', userId)) as { note: string }[])[0]?.note ?? '',
  });
  const save = useMutation({
    mutationFn: async (note: string) => {
      const { error } = await supabase.from('coach_notes').upsert({ workspace_id: ws, user_id: userId, note, updated_at: new Date().toISOString() }, { onConflict: 'workspace_id,user_id' });
      if (error) throw error;
      client.setQueryData(key, note);
    },
    // Here and not at the call, because the page is often closed by then.
    onSuccess: () => onDone(null),
    onError: onDone,
  });
  return { ...query, save };
}
