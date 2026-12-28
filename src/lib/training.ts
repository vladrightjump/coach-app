import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useSyncExternalStore } from 'react';
import { everyRow, must } from './data.ts';
import { apply, outboxFor, type Op, type Row, type Table } from './outbox.ts';
import { supabase } from './supabase.ts';
import { inOrder, newId, type Best, type Feedback, type Part, type PartDraft, type PartLog, type SetLog } from './workout.ts';
import { addDays } from './days.ts';

const PART = 'id, workspace_id, user_id, team_id, day, position, kind, name, note, minutes, score, items';

/** Everything planned between two days that the signed-in person may see. */
export function useParts(ws: string, from: string, to: string) {
  return useQuery({
    queryKey: ['parts', ws, from, to],
    staleTime: 30_000,
    queryFn: async () =>
      inOrder(
        await everyRow<Part>((a, b) =>
          supabase.from('workout_parts').select(PART).eq('workspace_id', ws).is('archived_at', null).gte('day', from).lte('day', to).order('day').order('position').order('id').range(a, b),
        ),
      ),
  });
}

export function usePartActions(ws: string) {
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: ['parts', ws] });
  /** Shows a change to a part before the server has answered. */
  const show = (id: string, patch: Partial<Part>) =>
    client.setQueriesData<Part[]>({ queryKey: ['parts', ws] }, (old) => old && inOrder(old.map((p) => (p.id === id ? { ...p, ...patch } : p))));
  const save = useMutation({
    mutationFn: async ({ id, draft }: { id: string | null; draft: PartDraft }) => {
      const { user_id, team_id, ...rest } = draft;
      if (id) must(await supabase.from('workout_parts').update(rest).eq('id', id).select('id').single());
      else must(await supabase.from('workout_parts').insert({ ...rest, user_id, team_id, workspace_id: ws }).select('id').single());
    },
    onSettled: refresh,
  });
  const change = useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: Partial<Pick<Part, 'day' | 'position'>> }) => {
      must(await supabase.from('workout_parts').update(patch).eq('id', id).select('id').single());
    },
    onMutate: ({ id, patch }) => show(id, patch),
    onSettled: refresh,
  });
  const archive = useMutation({
    mutationFn: async ({ id, archived }: { id: string; archived: boolean }) => {
      must(await supabase.from('workout_parts').update({ archived_at: archived ? new Date().toISOString() : null }).eq('id', id).select('id').single());
    },
    onSettled: refresh,
  });
  const copyWeek = useMutation({
    mutationFn: async ({ parts, days }: { parts: Part[]; days: number }) => {
      const rows = parts.map(({ user_id, team_id, day, position, kind, name, note, minutes, score, items }) => ({
        workspace_id: ws, user_id, team_id, day: addDays(day, days), position, kind, name, note, minutes, score,
        items: items.map((i) => ({ ...i, id: newId() })),
      }));
      must(await supabase.from('workout_parts').insert(rows).select('id'));
    },
    onSettled: refresh,
  });
  return { save, change, archive, copyWeek };
}

type Rows = { set_logs: SetLog; part_logs: PartLog; feedback: Feedback; best_lifts: Best };
type Range = { user: string | null; from?: string; to?: string };

const fits = (ws: string, { user, from, to }: Range) => (row: Row) =>
  row.workspace_id === ws && (!user || row.user_id === user) && (!from || String(row.day) >= from) && (!to || String(row.day) <= to);

/** Results of one person, or of everyone for a coach. Includes what this phone hasn't sent yet. */
export function useRows<T extends Table>(table: T, me: string, ws: string, range: Range) {
  const { user, from, to } = range;
  const box = outboxFor(me);
  const waiting = useSyncExternalStore(box.watch, box.waiting);
  const query = useQuery({
    queryKey: ['rows', table, ws, user, from ?? null, to ?? null],
    staleTime: 30_000,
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

export function useLog(me: string) {
  const client = useQueryClient();
  return (op: Op) => {
    // Lists that are open keep the change after it is sent and until they are read again.
    void client.cancelQueries({ queryKey: ['rows', op.table] });
    for (const [key, old] of client.getQueriesData<Row[]>({ queryKey: ['rows', op.table] })) {
      const [, , ws, user, from, to] = key as [string, string, string, string | null, string | null, string | null];
      if (old) client.setQueryData(key, apply(op.table, old, [op], fits(ws, { user, from: from ?? undefined, to: to ?? undefined })));
    }
    outboxFor(me).add(op);
  };
}

export function useWaiting(me: string) {
  const box = outboxFor(me);
  return useSyncExternalStore(box.watch, box.waiting).length;
}

export const bestOf = (bests: Best[] | undefined, user: string) => new Map((bests ?? []).filter((b) => b.user_id === user).map((b) => [b.exercise_id, b.kg]));
