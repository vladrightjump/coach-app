import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useSyncExternalStore } from 'react';
import { everyRow } from './data.ts';
import { apply, outboxFor, type Op, type Row } from './outbox.ts';
import { bestFrom, needsRecords, ONE_REP, saidBests, toldTo, withTests, type Rec } from './records.ts';
import { supabase } from './supabase.ts';
import { useLog } from './training.ts';
import type { Unit } from './units.ts';
import { newId, type Best, type Part, type SetLog } from './workout.ts';

/** The records of one person, or of everyone for a coach. Includes what this phone hasn't sent yet. Adding and deleting also work without a signal. */
export function useRecords(me: string, ws: string, user: string | null, enabled = true) {
  const client = useQueryClient();
  const log = useLog(me);
  const box = outboxFor(me);
  const waiting = useSyncExternalStore(box.watch, box.waiting);
  const query = useQuery({
    queryKey: ['rows', 'records', ws, user, null, null],
    enabled,
    staleTime: 30_000,
    queryFn: () =>
      everyRow<Rec>((a, b) => {
        const all = supabase.from('records').select('id, workspace_id, user_id, exercise_id, key, value, day, part_id, item_id, set_no, set_best, created_at').eq('workspace_id', ws);
        return (user ? all.eq('user_id', user) : all).order('created_at').order('id').range(a, b);
      }),
  });
  const { data } = query;
  const records = useMemo(() => {
    const fits = (r: Row) => r.workspace_id === ws && (!user || r.user_id === user);
    return data && withTests(apply('records', data as unknown as Row[], waiting, fits) as unknown as Rec[], waiting, fits);
  }, [data, waiting, ws, user]);
  /** Percentages in the plan follow at once. The database does the same when it gets the record. */
  const follow = ({ user_id, exercise_id }: Pick<Rec, 'user_id' | 'exercise_id'>, next: Rec[]) => {
    const kg = bestFrom([...next, ...saidBests(box.waiting())].filter((r) => r.user_id === user_id && r.exercise_id === exercise_id));
    void client.cancelQueries({ queryKey: ['rows', 'best_lifts', ws] });
    for (const [at, old] of client.getQueriesData<Best[]>({ queryKey: ['rows', 'best_lifts', ws] })) {
      if (!old || (at[3] && at[3] !== user_id)) continue;
      const rest = old.filter((b) => b.user_id !== user_id || b.exercise_id !== exercise_id);
      client.setQueryData<Best[]>(at, kg === null ? rest : [...rest, { workspace_id: ws, user_id, exercise_id, kg, updated_at: new Date().toISOString() }]);
    }
    return kg;
  };
  const add = (r: Pick<Rec, 'user_id' | 'exercise_id' | 'key' | 'value' | 'day'>) => {
    const row: Rec = { ...r, id: newId(), workspace_id: ws, part_id: null, item_id: null, set_no: null, set_best: false, created_at: new Date().toISOString() };
    log({ table: 'records', kind: 'save', row });
    if (row.key === ONE_REP) follow(row, [...(records ?? []), row]);
  };
  const remove = (r: Rec) => {
    log({ table: 'records', kind: 'remove', row: { ...r } });
    if (r.key === ONE_REP) follow(r, (records ?? []).filter((x) => x.id !== r.id));
  };
  /** Call it after a 1 rep max test was logged or removed. Returns the best it leaves. `best` stands in for a history that didn't load. */
  const tested = (op: Op, best: number | undefined) => {
    const s = op.row as SetLog;
    const said: Rec[] = best ? [{ ...s, id: '', key: ONE_REP, value: best, part_id: null, item_id: null, set_no: null, set_best: true, created_at: new Date(0).toISOString() }] : [];
    return follow(s, withTests(records ?? said, [op], () => true));
  };
  return { ...query, data: records, add, remove, tested };
}

/** Tells sections as one person reads them, with parts of a record as their own weight, reps, time and pace. Without a person it says what they are a part of. Records are read only when a section counts from one. */
export function useTold(me: string, ws: string, user: string | null, parts: Pick<Part, 'items' | 'versions'>[], unit: Unit) {
  const { data } = useRecords(me, ws, user, user !== null && parts.some(needsRecords));
  return { records: data, tell: <T extends Pick<Part, 'items' | 'versions'>>(part: T): T => toldTo(part, (user && data) || [], unit) };
}
