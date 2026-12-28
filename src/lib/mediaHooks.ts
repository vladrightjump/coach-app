import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { must } from './data.ts';
import { nameFrom, prepare, type Media, type Prepared } from './media.ts';
import { useSendMessage } from './social.ts';
import { supabase } from './supabase.ts';
import type { Me } from './types.ts';
import { uploadsFor, type Upload } from './uploads.ts';

const COLUMNS = 'id, message_id, kind, name, url, path, type, size, seconds, arrived, made_by, created_at';
// A link has no file to wait for.
const read = (rows: unknown) => (rows as Media[]).map((m) => ({ ...m, arrived: m.arrived || m.kind === 'link' }));
const byId = (all: Media[]) => new Map(all.map((m) => [m.id, m]));
const pagesOf = (ids: string[]) => Array.from({ length: Math.ceil(ids.length / 100) }, (_, i) => ids.slice(i * 100, i * 100 + 100));

/** The library of the coaches, the newest first. */
export function useMediaLibrary(ws: string, enabled = true) {
  return useQuery({
    queryKey: ['media', ws, 'library'],
    enabled,
    staleTime: 30_000,
    queryFn: async () => read(must(await supabase.from('media').select(COLUMNS).eq('workspace_id', ws).is('message_id', null).order('created_at', { ascending: false }).limit(1000))),
  });
}
/** What sections show, by its id. Give it the `media` of all of them together, and read one section with `mediaIn`. */
export function useMediaOf(ws: string, ids: string[]) {
  const wanted = [...new Set(ids)].sort();
  return useQuery({
    queryKey: ['media', ws, 'of', wanted],
    enabled: wanted.length > 0,
    staleTime: 5 * 60_000,
    placeholderData: keepPreviousData,
    queryFn: async () => byId((await Promise.all(pagesOf(wanted).map(async (some) => read(must(await supabase.from('media').select(COLUMNS).in('id', some)))))).flat()),
  });
}
/** The latest pictures and videos sent with messages and comments, by the id of the message. Those on their way have `arrived` false. */
export function useMessageMedia(me: Me, often = false, enabled = true) {
  return useQuery({
    queryKey: ['media', me.workspaceId, 'messages'],
    enabled,
    staleTime: 10_000,
    refetchInterval: often ? 8_000 : 60_000,
    queryFn: async () => {
      const all = read(must(await supabase.from('media').select(COLUMNS).eq('workspace_id', me.workspaceId).not('message_id', 'is', null).order('created_at', { ascending: false }).limit(1000))).reverse();
      const by = new Map<string, Media[]>();
      for (const m of all) by.set(m.message_id!, [...(by.get(m.message_id!) ?? []), m]);
      return by;
    },
  });
}

const HOUR = 60 * 60_000;
const signed = new Map<string, { url: string; until: number }>();
/** Addresses for files, by the id of the item. They work for an hour and are asked for again before that.
 * One that was asked for already stays the same, so nothing loads twice when a list grows. */
export function useAddresses(all: Pick<Media, 'id' | 'path' | 'arrived'>[]) {
  const wanted = all.filter((m) => m.path && m.arrived).sort((a, b) => a.id.localeCompare(b.id));
  return useQuery({
    queryKey: ['addresses', wanted.map((m) => m.id)],
    enabled: wanted.length > 0,
    staleTime: HOUR / 4,
    refetchInterval: HOUR / 4,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const old = wanted.map((m) => m.path!).filter((p) => (signed.get(p)?.until ?? 0) < Date.now() + HOUR / 2);
      if (old.length) {
        for (const one of must(await supabase.storage.from('media').createSignedUrls(old, HOUR / 1000))) if (one.path && one.signedUrl) signed.set(one.path, { url: one.signedUrl, until: Date.now() + HOUR });
      }
      return new Map(wanted.flatMap((m) => { const has = signed.get(m.path!); return has ? [[m.id, has.url] as const] : []; }));
    },
  });
}

/** What this phone is sending, and how to add to it. A file goes on after a lost signal and after the app was closed. */
export function useUploads(me: Me) {
  const client = useQueryClient();
  const box = uploadsFor(me.userId);
  const uploads = useSyncExternalStore(box.watch, box.all).filter((u) => u.workspace_id === me.workspaceId);
  /** Starts at once and returns the id. With a message it can only be one of this person. */
  const add = ({ kind, file, type, size, seconds }: Prepared, { name = '', messageId = null }: { name?: string; messageId?: string | null }): string => {
    const id = crypto.randomUUID();
    box.add({ id, user: me.userId, workspace_id: me.workspaceId, message_id: messageId, kind, name: name.trim(), type, size, seconds, file, state: 'waiting', sent: 0 });
    return id;
  };
  /** Puts a file in the library. It has its place there before the file is on its way, so a section can have it at once and be saved with it. Throws when the file doesn't fit. */
  const keep = async (file: File): Promise<string> => {
    const ready = await prepare(file);
    const [id, name] = [crypto.randomUUID(), nameFrom(file.name)];
    const { kind, type, size, seconds } = ready;
    const { error } = await supabase.from('media').insert({ id, workspace_id: me.workspaceId, message_id: null, kind, name, type, size, seconds, made_by: me.userId });
    if (error) throw error;
    box.add({ ...ready, id, user: me.userId, workspace_id: me.workspaceId, message_id: null, name, state: 'waiting', sent: 0 });
    void client.invalidateQueries({ queryKey: ['media', me.workspaceId] });
    return id;
  };
  /** Stops an upload for good. */
  const drop = async (id: string) => {
    await box.drop(id);
    await supabase.from('media').delete().eq('id', id);
    await client.invalidateQueries({ queryKey: ['media', me.workspaceId] });
  };
  return { uploads, add, keep, retry: (id: string) => box.retry(id), drop };
}
export const uploadsOf = (uploads: Upload[], messageId: string | null) => uploads.filter((u) => u.message_id === messageId);

/** Sends a message or a comment with a picture or video. The words go at once and the file follows. Throws, before anything is sent, when the file doesn't fit. */
export function useSendWithMedia(me: Me) {
  const send = useSendMessage(me);
  const { add } = useUploads(me);
  return useMutation({
    networkMode: 'always',
    mutationFn: async ({ clientId, body, partId = null, file }: { clientId: string; body: string; partId?: string | null; file: File }) => {
      const ready = await prepare(file);
      // Older copies of the app show only the words, so there always are some.
      const messageId = send(clientId, body.trim() || (ready.kind === 'video' ? 'Video' : 'Picture'), partId);
      add(ready, { messageId });
      return messageId;
    },
  });
}

/** Links, names and deleting. */
export function useMediaActions(me: Me) {
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: ['media', me.workspaceId] });
  /** Needs an address that starts with https. The id comes from the page, so trying again never makes a second one. */
  const addLink = useMutation({
    networkMode: 'always',
    mutationFn: async ({ id, name, url }: Pick<Media, 'id' | 'name'> & { url: string }) => {
      const { error } = await supabase.from('media').insert({ id, workspace_id: me.workspaceId, kind: 'link', name: name.trim(), url, made_by: me.userId });
      if (error && error.code !== '23505') throw error;
    },
    onSettled: refresh,
  });
  const rename = useMutation({
    networkMode: 'always',
    mutationFn: async ({ id, name }: Pick<Media, 'id' | 'name'>) => void must(await supabase.from('media').update({ name: name.trim() }).eq('id', id).select('id').single()),
    onSettled: refresh,
  });
  /** For good: it leaves every section, and its file goes within the hour. People can delete what they sent, and coaches everything. */
  const remove = useMutation({
    networkMode: 'always',
    mutationFn: async (id: string) => void must(await supabase.from('media').delete().eq('id', id).select('id').single()),
    onSettled: () => Promise.all([refresh(), client.invalidateQueries({ queryKey: ['parts', me.workspaceId] })]),
  });
  return { addLink, rename, remove };
}
/** Where something from the library is used. The kind is 'plan' for a section of the plan, with its day and who it is for, and else the one of the template. */
export type Use = { id: string; kind: 'plan' | 'section' | 'day' | 'week' | 'program' | 'benchmark'; name: string; day: string | null; user_id: string | null; team_id: string | null };
export function useMediaUses(id: string | undefined) {
  return useQuery({
    queryKey: ['media-uses', id],
    enabled: Boolean(id),
    queryFn: async () => must(await supabase.rpc('media_uses', { item: id })) as Use[],
  });
}
