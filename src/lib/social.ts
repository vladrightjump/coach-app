import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { must } from './data.ts';
import { apply, notify, outboxFor, type Row } from './outbox.ts';
import { supabase } from './supabase.ts';
import type { Me, Settings } from './types.ts';

export type Message = { id: string; workspace_id: string; client_id: string; sender_id: string; body: string; created_at: string; /** The section it is about, when it is a comment on a result. Null for the rest, and once that section is gone for good. */ part_id: string | null; /** The same words went to several people. Only coaches read this. */ to_many?: boolean };
export type Read = { client_id: string; read_at: string };

/** How many of the latest messages are read for all talks together. */
const LATEST = 1000;
/** The latest rows of all talks, oldest first, with what this phone hasn't sent yet. */
export function useTalk<T extends { id: string }>(me: Me, table: 'messages' | 'team_messages', columns: string, often: boolean, enabled = true) {
  const box = outboxFor(me.userId);
  const waiting = useSyncExternalStore(box.watch, box.waiting);
  const query = useQuery({
    queryKey: ['rows', table, me.workspaceId],
    enabled,
    staleTime: 10_000,
    refetchInterval: often ? 8_000 : 60_000,
    queryFn: async () =>
      (must(await supabase.from(table).select(columns).eq('workspace_id', me.workspaceId).order('created_at', { ascending: false }).limit(LATEST)) as unknown as T[]).reverse(),
  });
  const { data } = query;
  const all = useMemo(() => {
    if (!data) return undefined;
    const known = new Set(data.map((m) => m.id));
    // A message that arrived but whose answer got lost is in both.
    return apply(table, data as unknown as Row[], waiting.filter((o) => !known.has(String(o.row.id))), (r) => r.workspace_id === me.workspaceId) as unknown as T[];
  }, [data, waiting, table, me.workspaceId]);
  return { ...query, data: all, /** Older ones are not in it. */ full: (data?.length ?? 0) >= LATEST };
}
type Shown = { id: string; created_at: string };
/** What makes one talk: the client, the section of a comment, or the team. */
type Of = Record<string, string>;
export const within = <T,>(all: T[] | undefined, of: Of): T[] => (all ?? []).filter((m) => Object.entries(of).every(([k, v]) => (m as Record<string, unknown>)[k] === v));
/** As many as one page of a talk has. */
const PAGE = 100;
/** One talk, oldest first: its pages, each with the newest first, and what the list of all talks has since then. */
export function together<T extends Shown>(latest: T[], pages: T[][] | undefined): T[] {
  const found = [...new Map((pages ?? []).flat().map((m) => [m.id, m])).values()].reverse();
  if (!found[0]) return latest;
  // The list of all talks can go back further. Those wait for their page, or asking for older ones would change nothing.
  const near = latest.filter((m) => time(m.created_at) >= time(found[0]!.created_at));
  const known = new Set(near.map((m) => m.id));
  const rest = found.filter((m) => !known.has(m.id));
  const isOlder = (m: T) => !near[0] || time(m.created_at) <= time(near[0].created_at);
  return [...rest.filter(isOlder), ...near, ...rest.filter((m) => !isOlder(m))];
}
/** One talk out of the latest messages. When there are more than those, the talk is also read by itself, a page at a time. */
export function useOneTalk<T extends Shown>(me: Me, table: 'messages' | 'team_messages', columns: string, latest: { data: T[] | undefined; full: boolean }, of: Of, often: boolean, enabled = true) {
  const box = outboxFor(me.userId);
  const waiting = useSyncExternalStore(box.watch, box.waiting);
  const apart = enabled && latest.full;
  const query = useInfiniteQuery({
    queryKey: ['rows', table, me.workspaceId, of],
    enabled: apart,
    staleTime: 10_000,
    refetchInterval: often ? 8_000 : 60_000,
    initialPageParam: 0,
    queryFn: async ({ pageParam: from }) => must(await supabase.from(table).select(columns).eq('workspace_id', me.workspaceId).match(of).order('created_at', { ascending: false }).order('id').range(from, from + PAGE - 1).retry(false)) as unknown as T[],
    getNextPageParam: (last, all) => (last.length < PAGE ? undefined : all.length * PAGE),
  });
  // One that was deleted here goes away before the server knows.
  const pages = apart ? query.data?.pages.map((p) => apply(table, p as unknown as Row[], waiting.filter((o) => o.kind === 'remove')) as unknown as T[]) : undefined;
  return {
    data: together(within(latest.data, of), pages),
    /** For `Older`, above the talk. */
    older: {
      isLoading: query.isLoading,
      failed: apart && (query.isFetchNextPageError || (!query.data && (query.isError || query.isPaused))),
      more: apart && query.hasNextPage,
      busy: query.isFetchingNextPage,
      show: () => void (query.data ? query.fetchNextPage() : query.refetch()),
    },
  };
}
export type OlderMessages = ReturnType<typeof useOneTalk>['older'];
/** The ids of what this phone hasn't sent yet. */
export function useUnsent(me: Me, table: 'messages' | 'team_messages'): Set<string> {
  const box = outboxFor(me.userId);
  return new Set(useSyncExternalStore(box.watch, box.waiting).filter((o) => o.table === table).map((o) => String(o.row.id)));
}
const messageOf = (me: Pick<Me, 'role'>) => `id, workspace_id, client_id, sender_id, body, created_at, part_id${me.role === 'coach' ? ', to_many' : ''}`;
/** The latest messages this person may read: their own talk, or every talk for a coach. */
export const useMessages = (me: Me, often = false) => useTalk<Message>(me, 'messages', messageOf(me), often);
/** The talk of one client, or with a section only what was said about their result in it. */
export function useMessagesOf(me: Me, clientId: string, { partId, often = false, enabled }: { partId?: string; often?: boolean; enabled?: boolean } = {}) {
  const latest = useMessages(me, often);
  return { latest, ...useOneTalk(me, 'messages', messageOf(me), latest, { client_id: clientId, ...(partId ? { part_id: partId } : {}) }, often, enabled) };
}

const newMessage = (me: Me, clientId: string, body: string, partId: string | null): Message => ({ id: crypto.randomUUID(), workspace_id: me.workspaceId, client_id: clientId, sender_id: me.userId, body: body.trim(), created_at: new Date().toISOString(), part_id: partId });
/** Shows messages at once and sends them. Each has its id from here, so it can't arrive twice. */
function useShowAndSend(me: Me) {
  const client = useQueryClient();
  return (rows: Message[]) => {
    void client.cancelQueries({ queryKey: ['rows', 'messages'] });
    client.setQueryData<Message[]>(['rows', 'messages', me.workspaceId], (old) => old && [...old, ...rows]);
    for (const row of rows) outboxFor(me.userId).add({ table: 'messages', kind: 'save', row });
  };
}
/** Sends the same words to several people, each in their own talk. Nobody sees who else got them, and what they wrote before stays unread. */
export function useSendToMany(me: Me) {
  const send = useShowAndSend(me);
  return (people: string[], body: string) => {
    const to = [...new Set(people)];
    send(to.map((p) => ({ ...newMessage(me, p, body, null), ...(to.length > 1 ? { to_many: true } : {}) })));
  };
}

/** Sends a message, or a comment on a result when it gets a section, and returns its id. Without a signal it waits, and it can't arrive twice. */
export function useSendMessage(me: Me) {
  const client = useQueryClient();
  const { mark } = useReads(me);
  const send = useShowAndSend(me);
  return (clientId: string, body: string, partId: string | null = null): string => {
    // Whoever answers has read what came before. Beside a result they may not have seen the rest of the talk.
    const read = partId === null && client.getQueryData<Message[]>(['rows', 'messages', me.workspaceId])?.findLast((m) => m.client_id === clientId && m.sender_id !== me.userId);
    if (read) mark({ clientId, at: read.created_at });
    const row = newMessage(me, clientId, body, partId);
    send([row]);
    return row.id;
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
/** Coaches share the talks, so another coach's words are not news. */
const isNews = (m: Message, me: Pick<Me, 'userId' | 'role'>) => (me.role === 'coach' ? m.sender_id === m.client_id && m.client_id !== me.userId : m.sender_id !== me.userId);
/** How far a talk is read by someone who sees only the comments on one result. It stops before anything new that isn't there, so nothing is marked that nobody saw. Null when nothing changes. */
export function readBeside(messages: Message[], partId: string, clientId: string, reads: Read[] | undefined, me: Pick<Me, 'userId' | 'role'>): string | null {
  if (!reads) return null;
  const seen = reads.find((r) => r.client_id === clientId)?.read_at;
  const news = messages.filter((m) => m.client_id === clientId && isNews(m, me) && (!seen || time(m.created_at) > time(seen)));
  const other = news.findIndex((m) => m.part_id !== partId);
  return (other < 0 ? news : news.slice(0, other)).at(-1)?.created_at ?? null;
}
/** Marks a talk as read up to a moment, but only while someone looks at it, so a phone in a pocket doesn't read anything. */
export function useMarkRead(me: Me, clientId: string, at: string | null) {
  const { mark } = useReads(me);
  useEffect(() => (at ? whenSeen(() => mark({ clientId, at })) : undefined), [clientId, at, mark]);
}
/** Calls back now and each time the page is looked at again. Returns a function that stops it. */
export function whenSeen(see: () => void): () => void {
  const look = () => { if (document.visibilityState === 'visible') see(); };
  look();
  document.addEventListener('visibilitychange', look);
  return () => document.removeEventListener('visibilitychange', look);
}
/** The conversations with something new in them. */
export function unread(messages: Message[] = [], reads: Read[] | undefined, me: Pick<Me, 'userId' | 'role'>): Set<string> {
  const seen = new Map((reads ?? []).map((r) => [r.client_id, time(r.read_at)]));
  if (!reads) return new Set();
  return new Set(messages.filter((m) => isNews(m, me) && time(m.created_at) > (seen.get(m.client_id) ?? 0)).map((m) => m.client_id));
}

/** Cheers for one result. It shows at once in the list with this key. */
export function useCheer<T extends { user_id: string; cheers: number; cheered: boolean }>(key: unknown[], part: string | undefined) {
  const client = useQueryClient();
  return useMutation({
    scope: { id: 'cheer' }, // Quick taps arrive in the order they were made.
    mutationFn: async ({ person, on }: { person: string; on: boolean }) => {
      const { error } = await supabase.rpc('cheer', { part, person, on });
      if (error) throw error;
      if (on && part) notify({ kind: 'cheer', part, person });
    },
    onMutate: ({ person, on }) => client.setQueryData<T[]>(key, (old) => old?.map((p) => (p.user_id === person ? { ...p, cheered: on, cheers: p.cheers + (on ? 1 : -1) } : p))),
    onSettled: () => client.invalidateQueries({ queryKey: ['group', part] }),
  });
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

export type Gear = { place: string; things: string };
/** What someone told about themselves. Only they and their coaches can read it. */
export type Intake = {
  goal: string;
  goal_day: string | null;
  /** From Monday, 1, to Sunday, 7. The database takes them from the slots, so save only the slots. */
  days: number[];
  /** '1am' is Monday morning, '1pm' Monday afternoon, and '1' Monday at any time. */
  slots: string[];
  hurts: string;
  equipment: Gear[];
};
/** Saves some of the answers and leaves the rest as they are. */
export function useAnswer(me: Me) {
  const client = useQueryClient();
  return useMutation({
    networkMode: 'always', // Without a connection it says so at once, and what was typed stays.
    scope: { id: 'answers' }, // Quick taps arrive in the order they were made.
    mutationFn: async (answers: Partial<Intake>) => {
      const { error } = await supabase.from('intake').upsert({ workspace_id: me.workspaceId, user_id: me.userId, ...answers }, { onConflict: 'workspace_id,user_id' });
      if (error) throw error;
    },
    onSuccess: (_, answers) => {
      client.setQueryData<Me>(['me', me.userId], (old) => old && { ...old, asked: true });
      client.setQueryData<Intake | null>(['intake', me.workspaceId, me.userId], (old) => old && { ...old, ...answers });
      return client.invalidateQueries({ queryKey: ['intake', me.workspaceId, me.userId] });
    },
  });
}
export function useIntake(ws: string, userId: string) {
  return useQuery({
    queryKey: ['intake', ws, userId],
    queryFn: async () => (must(await supabase.from('intake').select('goal, goal_day, days, slots, hurts, equipment').eq('workspace_id', ws).eq('user_id', userId)) as Intake[])[0] ?? null,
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
export function useCoachNote(ws: string, userId: string) {
  const client = useQueryClient();
  const key = ['coach-note', ws, userId];
  const query = useQuery({
    queryKey: key,
    queryFn: async () => (must(await supabase.from('coach_notes').select('note').eq('workspace_id', ws).eq('user_id', userId)) as { note: string }[])[0]?.note ?? '',
  });
  const save = useMutation({
    networkMode: 'always', // Without a connection it says so at once.
    scope: { id: 'coach-note' }, // The last words typed are saved last.
    mutationFn: async (note: string) => {
      const { error } = await supabase.from('coach_notes').upsert({ workspace_id: ws, user_id: userId, note, updated_at: new Date().toISOString() }, { onConflict: 'workspace_id,user_id' });
      if (error) throw error;
      client.setQueryData(key, note);
    },
  });
  return { ...query, save };
}

/** Further notes about a person, each with a title. The first one, without a title, is `useCoachNote`. */
export type TitledNote = { id: string; title: string; note: string };
export function useTitledNotes(ws: string, userId: string) {
  const client = useQueryClient();
  const key = ['titled-notes', ws, userId];
  const query = useQuery({
    queryKey: key,
    queryFn: async () => must(await supabase.from('titled_notes').select('id, title, note').eq('workspace_id', ws).eq('user_id', userId).order('created_at').order('id')) as TitledNote[],
  });
  const refresh = () => client.invalidateQueries({ queryKey: key });
  /** Also adds one: the id comes from the page, so saving twice makes one note. */
  const save = useMutation({
    networkMode: 'always',
    scope: { id: 'titled-notes' }, // The last words typed are saved last.
    mutationFn: async ({ id, title, note }: TitledNote) => {
      const known = client.getQueryData<TitledNote[]>(key)?.some((n) => n.id === id);
      if (known) must(await supabase.from('titled_notes').update({ title, note }).eq('id', id).select('id').single());
      else must(await supabase.from('titled_notes').insert({ id, workspace_id: ws, user_id: userId, title, note }).select('id').single());
      client.setQueryData<TitledNote[]>(key, (old) => (known ? old?.map((n) => (n.id === id ? { id, title, note } : n)) : [...(old ?? []), { id, title, note }]));
    },
    onSettled: refresh,
  });
  const remove = useMutation({
    networkMode: 'always',
    mutationFn: async (id: string) => void must(await supabase.from('titled_notes').delete().eq('id', id).select('id').single()),
    onSettled: refresh,
  });
  return { ...query, save, remove };
}
