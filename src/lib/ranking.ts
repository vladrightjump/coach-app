import { useQuery } from '@tanstack/react-query';
import { must } from './data.ts';
import { canRank, mainOf, toLog, wasStopped, type Kind, type Ranked, type Value } from './scores.ts';
import { useCheer } from './social.ts';
import { supabase } from './supabase.ts';
import { doneBefore, useLog } from './training.ts';
import { logged, MAIN, offered, type DoneVersion } from './versions.ts';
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

/** What someone logged the last time for the same workout, in the same version. Null when it is the first time. */
export function useLastScore(me: string, part: Pick<Part, 'id' | 'workspace_id' | 'day' | 'kind' | 'name' | 'score' | 'benchmark' | 'items' | 'versions'>, version = MAIN) {
  return useQuery({
    queryKey: ['last-time', me, part.id, part.score, part.benchmark ?? null, version],
    enabled: canRank(part.score),
    queryFn: () => doneBefore(me, part, part.day, (l) => offered(part, l) === version && (wasStopped(l) ? 'time' : mainOf(l)?.kind) === part.score),
  });
}
