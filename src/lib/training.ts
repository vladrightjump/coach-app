import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useSyncExternalStore } from 'react';
import { everyRow, must, useLibrary } from './data.ts';
import { apply, isSameRow, outboxFor, type Op, type Row, type Table } from './outbox.ts';
import { supabase } from './supabase.ts';
import { spread, type Loose, type Target } from './spread.ts';
import { inOrder, ownDay, sameWork, workName, type Best, type Feedback, type Part, type PartDraft, type PartLog, type SetLog, withoutOldPlan } from './workout.ts';
import { addDays, today } from './days.ts';
import { hasVersions, type DoneVersion } from './versions.ts';

const PART = 'id, workspace_id, user_id, team_id, also_teams, day, position, kind, name, note, tips, media, minutes, effort, score, better, also, benchmark, format, items, versions, own_day, visible_from, start_id';

const hidePart = async (id: string, archived: boolean) =>
  void must(await supabase.from('workout_parts').update({ archived_at: archived ? new Date().toISOString() : null }).eq('id', id).select('id').single());

export const draftOf = ({ id: _id, workspace_id: _ws, visible_from: _at, start_id: _start, ...draft }: Part): PartDraft => draft;

const read = (part: Part): Part => ({ ...part, items: part.items.map(withoutOldPlan), versions: part.versions?.map((v) => (v.items ? { ...v, items: v.items.map(withoutOldPlan) } : v)) });
/** Everything planned between two days that the signed-in person may see. */
export function useParts(ws: string, from: string, to: string) {
  return useQuery({
    queryKey: ['parts', ws, from, to],
    staleTime: 30_000,
    queryFn: async () =>
      inOrder(
        (await everyRow<Part>((a, b) =>
          supabase.from('workout_parts').select(PART).eq('workspace_id', ws).is('archived_at', null).gte('day', from).lte('day', to).order('day').order('position').order('id').range(a, b),
        )).map(read),
      ),
  });
}

/** One part by its id, for a day that isn't loaded. Null when it's gone or not for this person. */
export function usePart(id: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ['parts', 'one', id],
    enabled: enabled && Boolean(id),
    queryFn: async () => (must(await supabase.from('workout_parts').select(PART).eq('id', id!).is('archived_at', null)) as Part[]).map(read)[0] ?? null,
  });
}

/** The sections that comments are about, by their id. A deleted one is left out, and its comments stay without it. */
export function usePartsOf(ids: (string | null)[]) {
  const wanted = [...new Set(ids.filter((i) => i !== null))].sort();
  return useQuery({
    queryKey: ['parts', 'of', wanted],
    enabled: wanted.length > 0,
    staleTime: 60_000,
    placeholderData: keepPreviousData, // The list grows with each new comment.
    queryFn: async () => {
      // A long talk has more ids than fit in one address.
      const pages = Array.from({ length: Math.ceil(wanted.length / 100) }, (_, i) => wanted.slice(i * 100, i * 100 + 100));
      const found = await Promise.all(pages.map(async (some) => must(await supabase.from('workout_parts').select(PART).in('id', some).is('archived_at', null)) as Part[]));
      return new Map(found.flat().map((p) => [p.id, read(p)]));
    },
  });
}

export function usePartActions(ws: string) {
  const client = useQueryClient();
  const refresh = () => Promise.all([client.invalidateQueries({ queryKey: ['parts', ws] }), client.invalidateQueries({ queryKey: ['reach', ws] })]);
  /** Shows a change to a part before the server has answered. */
  const show = (id: string, patch: Partial<Part>) =>
    client.setQueriesData<Part[]>({ queryKey: ['parts', ws] }, (old) => old && inOrder(old.map((p) => (p.id === id ? { ...p, ...patch } : p))));
  const change = useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: Partial<Pick<Part, 'day' | 'position'>> }) => {
      must(await supabase.from('workout_parts').update(patch).eq('id', id).select('id').single());
    },
    onMutate: ({ id, patch }) => show(id, patch),
    onSettled: refresh,
  });
  const archive = useMutation({
    mutationFn: ({ id, archived }: { id: string; archived: boolean }) => hidePart(id, archived),
    onSettled: refresh,
  });
  /** All of it is saved, or nothing. The ids come from here, so trying again never makes a second copy. */
  const saveDay = useMutation({
    networkMode: 'always', // Without a connection it says so at once, instead of saving much later.
    mutationFn: async ({ parts = [], hide = [], show = [], own = null }: DaySave) => {
      const { error } = await supabase.rpc('save_day', {
        ws, hide, show, parts: parts.map(({ id, draft }) => ({ ...draft, id })), person: own?.person ?? null, on_day: own?.day ?? null, own: own?.to ?? null,
      });
      if (error) throw Object.assign(new Error(error.message), { code: error.message === 'already_logged' ? (error.details === 'moved' ? 'logged_moves' : 'already_logged') : error.code });
    },
    onSettled: () => Promise.all([refresh(), client.invalidateQueries({ queryKey: ['own-days', ws] })]),
  });
  return { change, archive, saveDay };
}

/** The place after the last section of each day, also for days that aren't on the screen.
 * Someone waits for this, so without a connection it fails at once. Supabase would try again for 7 seconds without a word. */
export async function nextPlaces(ws: string, from: string, to: string): Promise<(day: string) => number> {
  const taken = await everyRow<{ day: string; position: number }>((a, b) => supabase.from('workout_parts').select('day, position').eq('workspace_id', ws).is('archived_at', null).gte('day', from).lte('day', to).order('id').range(a, b).retry(false));
  const top = new Map<string, number>();
  for (const { day, position } of taken) top.set(day, Math.max(top.get(day) ?? 0, position));
  return (d) => (top.get(d) ?? 0) + 1;
}
/** What has to be saved to give sections to people. The same answer can be sent twice without a second copy. */
export async function placeFor(ws: string, sections: Loose[], targets: Target[], first: string, shares?: (person: string) => boolean): Promise<DaySave> {
  const last = addDays(first, Math.max(...sections.map((s) => s.offset)));
  const [next, own] = await Promise.all([nextPlaces(ws, first, last), readOwnDays(ws, first, last)]);
  return { parts: spread(sections, targets, first, { next, own: (person, d) => own.has(ownDay(person, d)), shares }) };
}
/** Which of these sections someone already logged something in. */
export async function loggedOf(ids: string[]): Promise<Set<string>> {
  const found = await Promise.all((['part_logs', 'set_logs'] as const).map((t) => everyRow<{ part_id: string }>((a, b) => supabase.from(t).select('part_id').in('part_id', ids).order('part_id').order('user_id').range(a, b).retry(false))));
  return new Set(found.flat().map((l) => l.part_id));
}
export type DaySave = {
  parts?: { id: string; draft: PartDraft }[];
  hide?: string[];
  show?: string[];
  /** Starts or ends a day that is different for one person. */
  own?: { person: string; day: string; to: 'on' | 'off' } | null;
};

const readOwnDays = async (ws: string, from: string, to: string) => new Set((await everyRow<{ user_id: string; day: string }>((a, b) => supabase.from('own_days').select('user_id, day').eq('workspace_id', ws).gte('day', from).lte('day', to).order('user_id').order('day').range(a, b).retry(false))).map((d) => ownDay(d.user_id, d.day)));
/** Days that one person does differently, as "person|day". Clients get only their own. */
export function useOwnDays(ws: string, from: string, to: string) {
  return useQuery({
    queryKey: ['own-days', ws, from, to],
    staleTime: 30_000,
    queryFn: () => readOwnDays(ws, from, to),
  });
}

export type Rows = { set_logs: SetLog; part_logs: PartLog; feedback: Feedback; best_lifts: Best };
type Range = { user: string | null; from?: string; to?: string };

const fits = (ws: string, { user, from, to }: Range) => (row: Row) =>
  row.workspace_id === ws && (!user || row.user_id === user) && (!from || String(row.day) >= from) && (!to || String(row.day) <= to);

/** Results of one person, or of everyone for a coach. Includes what this phone hasn't sent yet. */
export function useRows<T extends keyof Rows>(table: T, me: string, ws: string, range: Range, enabled = true) {
  const { user, from, to } = range;
  const box = outboxFor(me);
  const waiting = useSyncExternalStore(box.watch, box.waiting);
  const query = useQuery({
    queryKey: ['rows', table, ws, user, from ?? null, to ?? null],
    enabled,
    // Nobody else logs for this person, so their earlier days change only from here, and then they are read again.
    staleTime: user === me && to && to < today() ? 10 * 60_000 : 30_000,
    queryFn: () =>
      everyRow<Rows[T]>((a, b) => {
        let q = supabase.from(table).select('*').eq('workspace_id', ws);
        if (user) q = q.eq('user_id', user);
        if (from) q = q.gte('day', from);
        if (to) q = q.lte('day', to);
        for (const k of table === 'set_logs' ? ['part_id', 'user_id', 'item_id', 'set_no'] : table === 'part_logs' ? ['part_id', 'user_id'] : table === 'feedback' ? ['user_id', 'day'] : ['user_id', 'exercise_id']) q = q.order(k);
        return q.range(a, b);
      }),
  });
  const { data } = query;
  const rows = useMemo(
    () => data && (apply(table, data as unknown as Row[], waiting, fits(ws, { user, from, to })) as unknown as Rows[T][]),
    [data, waiting, table, ws, user, from, to],
  );
  return { ...query, data: rows };
}

/** What people logged between two days, ready for `lib/done.ts` and `lib/result.ts`. A whole group logs many sets, so they are read only when each person is shown. */
export function useWent(me: string, ws: string, range: Range, { enabled = true, sets: withSets = true } = {}) {
  const logs = useRows('part_logs', me, ws, range, enabled);
  const sets = useRows('set_logs', me, ws, range, enabled && withSets);
  const library = useLibrary(ws, enabled && withSets);
  const exercises = useMemo(() => new Map((library.data ?? []).map((e) => [e.id, e])), [library.data]);
  const asked = withSets ? [logs, sets, library] : [logs];
  const rows = useMemo(() => (logs.data && (!withSets || (sets.data && library.data)) ? { logs: logs.data, sets: sets.data ?? [] } : undefined), [logs.data, sets.data, library.data, withSets]);
  return { rows, exercises, isError: asked.some((q) => q.isError && !q.data), refetch: () => asked.forEach((q) => void q.refetch()) };
}

/** When something was logged. The database keeps the latest. */
const TIME: Partial<Record<Table, string>> = { part_logs: 'done_at', set_logs: 'done_at', feedback: 'sent_at', best_lifts: 'updated_at' };
/** A change is later than what it changes, also on a phone with a slow clock. `seen` is what this phone shows now. */
export function laterThan(op: Op, seen: Row[]): Op {
  const at = TIME[op.table];
  if (!at || op.kind !== 'save') return op;
  const before = seen.filter((r) => isSameRow(op.table, r, op.row)).map((r) => Date.parse(String(r[at])) || 0);
  return { ...op, row: { ...op.row, [at]: new Date(Math.max(Date.parse(String(op.row[at])), ...before.map((t) => t + 1))).toISOString() } };
}

export function useLog(me: string) {
  const client = useQueryClient();
  return (sent: Op) => {
    const lists = client.getQueriesData<Row[]>({ queryKey: ['rows', sent.table] });
    const op = laterThan(sent, lists.flatMap(([, rows]) => (Array.isArray(rows) ? rows : [])));
    // Lists that are open keep the change after it is sent and until they are read again.
    void client.cancelQueries({ queryKey: ['rows', op.table] });
    for (const [key, old] of lists) {
      const [, , ws, user, from, to] = key as [string, string, string, string | null, string | null, string | null];
      if (old) client.setQueryData(key, apply(op.table, old, [op], fits(ws, { user, from: from ?? undefined, to: to ?? undefined })));
    }
    outboxFor(me).add(op);
  };
}

/** What makes a workout the same one as before. */
type Again = Pick<Part, 'workspace_id' | 'kind' | 'name' | 'items' | 'score' | 'benchmark'>;
type Earlier = PartLog & { workout_parts: Pick<Part, 'kind' | 'name' | 'score' | 'benchmark'> };
/** The latest result from before a day in the same workout: by its benchmark first, and else by the name the coach gave. Null when there is none. */
export async function doneBefore(me: string, part: Again, day: string, fits: (log: PartLog) => boolean = () => true): Promise<PartLog | null> {
  const find = async (column: 'name' | 'benchmark', value: string) => {
    const all = supabase.from('part_logs').select('*, workout_parts!inner(kind, name, score, benchmark)').eq('workspace_id', part.workspace_id).eq('user_id', me).lt('day', day);
    const of = `workout_parts.${column}`;
    const found = must(await (column === 'benchmark' ? all.eq(of, value) : all.ilike(of, value.replace(/[\\%_]/g, '\\$&'))).order('day', { ascending: false }).limit(20)) as unknown as Earlier[];
    return found.find((l) => sameWork(part, { ...l.workout_parts, items: [] }) && fits(l)) ?? null;
  };
  const name = workName(part);
  return (part.benchmark && (await find('benchmark', part.benchmark))) || (name ? find('name', name) : null);
}
/** The version someone did the last time in the same workout, for `versionFor`. `parts` and `logs` are those from a day on, so what this phone hasn't sent yet counts too. */
export function useLastVersions(me: string, ws: string, from: string, parts: Part[], logs: PartLog[] = []): (part: Part) => DoneVersion | null {
  const keyOf = (p: Part) => (p.benchmark || workName(p) ? JSON.stringify([p.benchmark ?? null, workName(p)]) : '');
  const works = new Map(parts.filter((p) => hasVersions(p) && keyOf(p)).map((p) => [keyOf(p), p]));
  const keys = [...works.keys()].sort();
  const { data } = useQuery({
    queryKey: ['last-versions', me, ws, from, keys],
    enabled: keys.length > 0,
    queryFn: async () => new Map(await Promise.all(keys.map(async (key) => [key, await doneBefore(me, works.get(key)!, from)] as const))),
  });
  return (part) => {
    const near = logs.filter((l) => l.user_id === me && l.day < part.day && parts.some((p) => p.id === l.part_id && sameWork(p, part))).toSorted((a, b) => b.day.localeCompare(a.day))[0];
    return near ?? data?.get(keyOf(part)) ?? null;
  };
}

/** Whether something they logged can't reach the server for now. */
export function useHeld(me: string) {
  const box = outboxFor(me);
  return useSyncExternalStore(box.watch, box.held);
}

export const bestOf = (bests: Best[] | undefined, user: string) => new Map((bests ?? []).filter((b) => b.user_id === user).map((b) => [b.exercise_id, b.kg]));

/** The exercises with a best, or in the days of the plan that are loaded. */
export function useUsed(me: string, ws: string): Set<string> {
  const client = useQueryClient();
  const bests = useRows('best_lifts', me, ws, { user: null }).data;
  return useMemo(() => {
    const days = client.getQueriesData<Part[]>({ queryKey: ['parts', ws], predicate: (q) => Array.isArray(q.state.data) }).flatMap(([, parts]) => parts ?? []);
    return new Set([...(bests ?? []).map((b) => b.exercise_id), ...days.flatMap((p) => p.items.map((i) => i.exercise_id))]);
  }, [client, bests, ws]);
}

/** False while nothing was ever planned for this person, or for anyone when it is null. */
export function useHasPlan(ws: string, person: string | null, enabled: boolean) {
  return useQuery({
    queryKey: ['parts', ws, 'any', person],
    enabled,
    staleTime: 30_000,
    queryFn: async () => {
      const all = supabase.from('workout_parts').select('id').eq('workspace_id', ws).is('archived_at', null);
      // The database checks each row it looks at, so those of other people are left out before that.
      return (must(await (person ? all.or(`user_id.is.null,user_id.eq.${person}`) : all).limit(1)) as unknown[]).length > 0;
    },
  });
}
