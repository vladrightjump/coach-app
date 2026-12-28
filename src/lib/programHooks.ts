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
/** The plans that wait for people who were invited, with their days, because one without any isn't ready. */
export function useWaitingPlans(ws: string, invites: { program_id: string | null }[]) {
  const ids = [...new Set(invites.flatMap((i) => i.program_id ?? []))].toSorted();
  return useQuery({
    queryKey: ['templates', ws, 'waiting', ids],
    enabled: ids.length > 0,
    queryFn: async () => must(await supabase.from('templates').select(`${PROGRAM}, parts`).eq('workspace_id', ws).in('id', ids)) as FullProgram[],
  });
}
export function useProgramActions(ws: string) {
  const client = useQueryClient();
  const refresh = () => Promise.all(['templates', 'starts'].map((key) => client.invalidateQueries({ queryKey: [key, ws] })));
  // Reading again without a connection takes long, and the words about what failed don't wait for it.
  const settle = (_: unknown, error: unknown) => (error ? void refresh() : refresh());
  /** Makes a program. The id comes from the page, so trying again never makes a second one. */
  const make = useMutation({
    networkMode: 'always',
    mutationFn: async (program: Omit<FullProgram, 'archived_at'>) => {
      const { error } = await supabase.from('templates').insert({ ...program, workspace_id: ws, kind: 'program' });
      if (error && error.code !== '23505') throw error;
    },
    onSettled: settle,
  });
  const key = (id: string) => ['templates', ws, 'program', id];
  /** People who already started keep what they have. Shows before the server has answered, so the next change starts from it. */
  const change = useMutation({
    mutationKey: ['change-program', ws],
    networkMode: 'always',
    scope: { id: 'program' }, // The last change is saved last.
    onMutate: ({ id, ...patch }) => {
      void client.cancelQueries({ queryKey: key(id) });
      const old = client.getQueryData<FullProgram>(key(id));
      client.setQueryData<FullProgram | null>(key(id), (now) => now && { ...now, ...patch });
      return old;
    },
    onError: (_, { id }, old) => client.setQueryData(key(id), old),
    mutationFn: async ({ id, ...patch }: Pick<Program, 'id'> & Partial<Omit<FullProgram, 'id' | 'personal' | 'archived_at'>>) => void must(await supabase.from('templates').update(patch).eq('id', id).select('id').single()),
    // An answer in the middle of quick changes would undo the later ones on the screen.
    onSettled: (_, error) => (client.isMutating({ mutationKey: ['change-program', ws] }) === 1 ? settle(_, error) : undefined),
  });
  const archive = useMutation({
    networkMode: 'always',
    mutationFn: async ({ id, archived }: { id: string; archived: boolean }) => void must(await supabase.from('templates').update({ archived_at: archived ? new Date().toISOString() : null }).eq('id', id).select('id').single()),
    onSettled: settle,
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
  const settle = (_: unknown, error: unknown) => (error ? void refresh() : refresh());
  /** They pick the first day, or it starts for all of them on this one. Twice does no harm. Returns the start of each person. */
  const give = useMutation({
    networkMode: 'always',
    mutationFn: async ({ program, people, first = null }: { program: string; people: string[]; first?: string | null }) => {
      const { data, error } = await supabase.rpc('give_program', { ws, program, people, first });
      if (error) throw said(error);
      return data as { person: string; start: string }[];
    },
    onSettled: settle,
  });
  /** For the person or a coach. Returns the first day, which is another one when it was already started. */
  const start = useMutation({
    networkMode: 'always',
    mutationFn: async ({ id, first }: { id: string; first: string }) => {
      const { data, error } = await supabase.rpc('start_program', { start: id, first });
      if (error) throw said(error);
      return data as string;
    },
    onSettled: settle,
  });
  /** Takes away what isn't done from a day on. The days before stay. */
  const stop = useMutation({
    networkMode: 'always',
    mutationFn: async ({ id, from }: { id: string; from: string }) => {
      const { error } = await supabase.rpc('stop_program', { start: id, from_day: from });
      if (error) throw said(error);
    },
    onSettled: settle,
  });
  /** Only before it starts. Fails when it just did. */
  const takeBack = useMutation({
    networkMode: 'always',
    mutationFn: async (id: string) => {
      const gone = must(await supabase.from('program_starts').delete().eq('id', id).select('id')) as unknown[];
      if (!gone.length) throw Object.assign(new Error('program_started'), { code: 'program_started' });
    },
    onSettled: settle,
  });
  return { give, start, stop, takeBack };
}
