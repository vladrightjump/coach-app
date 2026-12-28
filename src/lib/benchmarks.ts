import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { everyRow, must } from './data.ts';
import { withFormat } from './format.ts';
import { fill, READY, TESTS } from './ready.ts';
import { bestLogged, canRank, type Before, type Better, type Kind } from './scores.ts';
import { loosen, type Loose } from './spread.ts';
import { supabase } from './supabase.ts';
import type { Exercise } from './types.ts';
import type { PartDraft } from './workout.ts';

/** A scored section people do again to compare. `id` is what its sections carry: the id of a template, or the name of a ready-made one. */
export type Benchmark = { id: string; name: string; tags: string[]; own: boolean; part: Loose };
/** The section to put into a plan, with `spread`. It keeps the benchmark also when it gets another name. */
export const sectionOf = ({ id, part }: Pick<Benchmark, 'id' | 'part'>): Loose => ({ ...part, offset: 0, benchmark: id });

const empty: PartDraft = { user_id: null, team_id: null, day: '2000-01-03', position: 1, kind: 'engine', name: '', note: '', minutes: null, effort: null, score: 'done', better: null, also: [], benchmark: null, format: null, items: [], own_day: false };
/** The ready-made workouts that have a result to compare, with the exercises of this library. */
export const readyBenchmarks = (library: Pick<Exercise, 'id' | 'name' | 'synonyms'>[]): Benchmark[] =>
  [...READY.map((g) => ({ ...g, kind: 'engine' as const })), { name: 'HYROX', all: TESTS, kind: 'test' as const }].flatMap(({ name: tag, all, kind }) =>
    all.flatMap((r) => {
      const part = withFormat({ ...empty, kind, name: r.name, benchmark: r.name, ...fill(r, library) }, r.format);
      return canRank(part.score) ? [{ id: r.name, name: r.name, tags: [tag], own: false, part: loosen([part], part.day)[0]! }] : [];
    }));

/** The own benchmarks of the coach. */
export function useBenchmarks(ws: string, enabled = true) {
  return useQuery({
    queryKey: ['templates', ws, 'benchmarks'],
    enabled,
    staleTime: 30_000,
    queryFn: async () =>
      (must(await supabase.from('templates').select('id, name, parts, tags').eq('workspace_id', ws).is('archived_at', null).eq('kind', 'benchmark').order('name')) as { id: string; name: string; parts: Loose[]; tags: string[] }[])
        .map(({ parts, ...b }): Benchmark => ({ ...b, own: true, part: parts[0]! })),
  });
}
/** Saves a scored section as a benchmark. `useTemplateActions` renames and deletes one. */
export function useSaveBenchmark(ws: string) {
  const client = useQueryClient();
  return useMutation({
    networkMode: 'always',
    mutationFn: async ({ id, name, tags, part, from }: { id: string; name: string; tags: string[]; part: PartDraft; /** The saved section it is made from. What people did in it counts from then on. */ from: string | null }) => {
      const parts = [{ ...loosen([part], part.day)[0]!, benchmark: id }];
      // With the id from the page, trying again after the second step failed changes nothing in the first.
      const { error } = await supabase.from('templates').insert({ id, workspace_id: ws, kind: 'benchmark', name, length: 1, parts, tags });
      if (error && error.code !== '23505') throw error;
      if (from) must(await supabase.from('workout_parts').update({ benchmark: id }).eq('id', from).select('id').single());
    },
    onSettled: () => Promise.all([['templates', ws], ['parts', ws], ['rows', 'benchmarks', ws]].map((queryKey) => client.invalidateQueries({ queryKey }))),
  });
}

/** One result of a benchmark, or of a test that is one workout. */
export type BenchmarkResult = Before & { user_id: string; /** Null for a test that isn't a benchmark. */ benchmark: string | null; name: string; score: Kind; better: Better | null; day: string; part_id: string };
/** The results of one person, or of everyone for a coach, the oldest first. */
export function useBenchmarkResults(ws: string, person: string | null) {
  return useQuery({
    queryKey: ['rows', 'benchmarks', ws, person],
    staleTime: 30_000,
    queryFn: () => everyRow<BenchmarkResult>((a, b) => supabase.rpc('benchmark_results', { ws, person }).order('day').order('part_id').order('user_id').range(a, b)),
  });
}
export type Doer = { userId: string; /** From the first to the latest. */ all: BenchmarkResult[]; now: BenchmarkResult; before: BenchmarkResult | null; best: BenchmarkResult };
export type BenchmarkLine = { id: string; benchmark: string | null; /** What it was called the last time. */ name: string; score: Kind; better: Better | null; /** Whoever did it last comes first. */ people: Doer[] };
/** Every benchmark with who did it, the latest first. Results from before it got another score are left out, because they can't be compared. */
export function benchmarkLines(results: BenchmarkResult[]): BenchmarkLine[] {
  const all = results.toSorted((a, b) => a.day.localeCompare(b.day));
  const latest = <T extends { now: BenchmarkResult }>(a: T, b: T) => b.now.day.localeCompare(a.now.day);
  const lines = [...groupBy(all, (r) => r.benchmark ?? `name:${r.name.trim().toLowerCase()}`)].map(([id, every]) => {
    const now = every.at(-1)!;
    const people = [...groupBy(every.filter((r) => r.score === now.score), (r) => r.user_id)]
      .map(([userId, own]): Doer => ({ userId, all: own, now: own.at(-1)!, before: own.at(-2) ?? null, best: bestLogged(now.score, now.better, own)! })).sort(latest);
    return { now, line: { id, benchmark: now.benchmark, name: now.name.trim(), score: now.score, better: now.better, people } };
  });
  return lines.sort(latest).map(({ line }) => line);
}
function groupBy<T>(all: T[], key: (one: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const one of all) groups.set(key(one), [...(groups.get(key(one)) ?? []), one]);
  return groups;
}
