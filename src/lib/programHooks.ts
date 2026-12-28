import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { must, said } from './data.ts';
import type { FullProgram, Program, Start } from './programs.ts';
import { supabase } from './supabase.ts';

const PROGRAM = 'id, name, level, length, days_a_week, minutes, tags, personal, archived_at';
/** Every program of the group without its days, also the archived ones. Those written for one invited person are left out. Only coaches get them. */
export function usePrograms(ws: string, enabled = true) {
  return useQuery({
    queryKey: ['templates', ws, 'programs'],
    enabled,
    staleTime: 30_000,
    queryFn: async () => must(await supabase.from('templates').select(PROGRAM).eq('workspace_id', ws).eq('kind', 'program').eq('personal', false).order('name')) as Program[],
  });
}
/** One program with its days, also one for an invited person. Null when there is none. */
export function useProgram(ws: string, id: string | undefined) {
  return useQuery({
    queryKey: ['templates', ws, 'program', id],
    enabled: Boolean(id),
    queryFn: async () => (must(await supabase.from('templates').select(`${PROGRAM}, parts`).eq('workspace_id', ws).eq('kind', 'program').eq('id', id!)) as FullProgram[])[0] ?? null,
  });
}
export function useProgramActions(ws: string) {
  const client = useQueryClient();
  const refresh = () => Promise.all(['templates', 'starts'].map((key) => client.invalidateQueries({ queryKey: [key, ws] })));
  /** Makes a program. The id comes from the page, so trying again never makes a second one. */
  const make = useMutation({
    networkMode: 'always',
    mutationFn: async (program: Omit<FullProgram, 'archived_at'>) => {
      const { error } = await supabase.from('templates').insert({ ...program, workspace_id: ws, kind: 'program' });
      if (error && error.code !== '23505') throw error;
    },
    onSettled: refresh,
  });
  /** People who already started keep what they have. */
  const change = useMutation({
    networkMode: 'always',
    scope: { id: 'program' }, // The last change is saved last.
    mutationFn: async ({ id, ...patch }: Pick<Program, 'id'> & Partial<Omit<FullProgram, 'id' | 'personal' | 'archived_at'>>) => void must(await supabase.from('templates').update(patch).eq('id', id).select('id').single()),
    onSettled: refresh,
  });
  const archive = useMutation({
    networkMode: 'always',
    mutationFn: async ({ id, archived }: { id: string; archived: boolean }) => void must(await supabase.from('templates').update({ archived_at: archived ? new Date().toISOString() : null }).eq('id', id).select('id').single()),
    onSettled: refresh,
  });
  return { make, change, archive };
}

/** The programs one person was given, or everyone's for a coach. The oldest first. */
export function useStarts(ws: string, person: string | null) {
  return useQuery({
    queryKey: ['starts', ws, person],
    staleTime: 30_000,
    queryFn: async () => must(await supabase.rpc('programs_of', { ws, person })) as Start[],
  });
}
export function useStartActions(ws: string) {
  const client = useQueryClient();
  const refresh = () => Promise.all(['starts', 'parts', 'reach'].map((key) => client.invalidateQueries({ queryKey: [key, ws] })));
  /** They pick the first day, or it starts for all of them on this one. Twice does no harm. Returns the start of each person. */
  const give = useMutation({
    networkMode: 'always',
    mutationFn: async ({ program, people, first = null }: { program: string; people: string[]; first?: string | null }) => {
      const { data, error } = await supabase.rpc('give_program', { ws, program, people, first });
      if (error) throw said(error);
      return data as { person: string; start: string }[];
    },
    onSettled: refresh,
  });
  /** For the person or a coach. Returns the first day, which is another one when it was already started. */
  const start = useMutation({
    networkMode: 'always',
    mutationFn: async ({ id, first }: { id: string; first: string }) => {
      const { data, error } = await supabase.rpc('start_program', { start: id, first });
      if (error) throw said(error);
      return data as string;
    },
    onSettled: refresh,
  });
  /** Takes away what isn't done from a day on. The days before stay. */
  const stop = useMutation({
    networkMode: 'always',
    mutationFn: async ({ id, from }: { id: string; from: string }) => {
      const { error } = await supabase.rpc('stop_program', { start: id, from_day: from });
      if (error) throw said(error);
    },
    onSettled: refresh,
  });
  /** Only before it starts. Fails when it just did. */
  const takeBack = useMutation({
    networkMode: 'always',
    mutationFn: async (id: string) => void must(await supabase.from('program_starts').delete().eq('id', id).select('id').single()),
    onSettled: refresh,
  });
  return { give, start, stop, takeBack };
}
