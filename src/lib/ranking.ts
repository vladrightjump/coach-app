import { useQuery } from '@tanstack/react-query';
import { must } from './data.ts';
import { canRank, mainOf, toLog, wasStopped, type Kind, type Logged, type Ranked, type Value } from './scores.ts';
import { useCheer } from './social.ts';
import { supabase } from './supabase.ts';
import { useLog } from './training.ts';
import { hasVersions, logged, MAIN, offered, type DoneVersion } from './versions.ts';
import type { Part, Score } from './workout.ts';

/** Someone's place among those who did the same version. */
export type RankedVersion = Ranked & Required<DoneVersion>;
/** Everyone's results in a shared section, for every score that can be ranked. Places are counted within each version. */
export function useRanking(part: Pick<Part, 'id' | 'score'> | undefined) {
  const key = ['group', part?.id, 'ranking', part?.score];
  const query = useQuery({
    queryKey: key,
    enabled: Boolean(part && canRank(part.score)),
    staleTime: 10_000,
    queryFn: async () => (must(await supabase.rpc('ranking', { part: part!.id })) as RankedVersion[]).map((r) => named(part!.score, r)),
  });
  return { ...query, cheer: useCheer<RankedVersion>(key, part?.id) };
}
/** The database leaves out what is counted, because it is the same for everyone. */
const named = (score: Score, r: RankedVersion): RankedVersion => ({ ...r, score, before: r.before && { ...r.before, score } });

/** Saves how a whole section went, on the phone first. It also marks the section as done. `version` is the id of the one they did, and `before` what they saved earlier. */
export function useSaveScore(me: string) {
  const log = useLog(me);
  return (part: Pick<Part, 'id' | 'workspace_id' | 'day' | 'score' | 'better' | 'also' | 'items' | 'versions'>, answers: Partial<Record<Kind, Value>> = {}, stopped = false, version = MAIN, before?: DoneVersion | null) =>
    log({ table: 'part_logs', kind: 'save', row: { workspace_id: part.workspace_id, part_id: part.id, user_id: me, day: part.day, ...toLog(part, answers, stopped), ...logged(part, version, before), done_at: new Date().toISOString() } });
}

/** What someone logged the last time for the same workout: by its benchmark, or else by its name, and in the same version. Null when it is the first time. */
export function useLastScore(me: string, part: Pick<Part, 'id' | 'workspace_id' | 'day' | 'name' | 'score' | 'benchmark' | 'items' | 'versions'>, version = MAIN) {
  return useQuery({
    queryKey: ['last-time', me, part.id, part.score, part.benchmark ?? null, version],
    enabled: canRank(part.score),
    queryFn: async () => {
      const find = async (column: 'benchmark' | 'name', value: string) => {
        const found = must(
          await supabase.from('part_logs').select('seconds, rounds, reps, score, value, words, capped, more, version, version_name, day, workout_parts!inner(name, benchmark)').eq('workspace_id', part.workspace_id).eq('user_id', me).lt('day', part.day).eq(`workout_parts.${column}`, value).order('day', { ascending: false }).limit(20),
        ) as unknown as (Logged & DoneVersion & { day: string; workout_parts: Pick<Part, 'benchmark'> })[];
        // Two benchmarks can have the same name.
        return found.find((l) => offered(part, l) === version && (wasStopped(l) ? 'time' : mainOf(l)?.kind) === part.score && (column === 'benchmark' || !part.benchmark || !l.workout_parts.benchmark)) ?? null;
      };
      return (part.benchmark && (await find('benchmark', part.benchmark))) || find('name', part.name);
    },
  });
}

/** The version someone finished the last time under the same name, for `versionFor`. Null when it is the first time. */
export function useLastVersion(me: string, part: Pick<Part, 'id' | 'workspace_id' | 'day' | 'name' | 'versions'>) {
  return useQuery({
    queryKey: ['last-version', me, part.id],
    enabled: hasVersions(part),
    queryFn: async () =>
      (must(await supabase.from('part_logs').select('version, version_name, day, workout_parts!inner(name)').eq('workspace_id', part.workspace_id).eq('user_id', me).lt('day', part.day).eq('workout_parts.name', part.name).order('day', { ascending: false }).limit(1)) as unknown as Required<DoneVersion>[])[0] ?? null,
  });
}
