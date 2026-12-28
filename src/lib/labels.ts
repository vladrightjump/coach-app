import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { must } from './data.ts';
import { supabase } from './supabase.ts';

export type Label = { id: string; name: string; people: string[] };

/** The people who have at least one of these labels, each once. */
export const peopleWith = (labels: Label[], ids: string[]) => [...new Set(labels.filter((l) => ids.includes(l.id)).flatMap((l) => l.people))];
export const labelsOf = (labels: Label[] | undefined, userId: string) => (labels ?? []).filter((l) => l.people.includes(userId));

/** Labels with who has them. Only coaches get them. */
export function useLabels(ws: string) {
  return useQuery({
    queryKey: ['labels', ws],
    staleTime: 60_000,
    queryFn: async (): Promise<Label[]> => {
      const [labels, links] = await Promise.all([
        supabase.from('labels').select('id, name').eq('workspace_id', ws).order('name'),
        supabase.from('label_people').select('label_id, user_id').eq('workspace_id', ws),
      ]);
      const all = must(links) as { label_id: string; user_id: string }[];
      return (must(labels) as Omit<Label, 'people'>[]).map((l) => ({ ...l, people: all.filter((p) => p.label_id === l.id).map((p) => p.user_id) }));
    },
  });
}

export function useLabelActions(ws: string) {
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: ['labels', ws] });
  /** Makes a label and gives it to people, or renames one. */
  const save = useMutation({
    networkMode: 'always',
    mutationFn: async ({ id, name, people = [] }: { id: string | null; name: string; people?: string[] }) => {
      const label = id ?? crypto.randomUUID();
      const { error } = id ? await supabase.from('labels').update({ name: name.trim() }).eq('id', id) : await supabase.from('labels').insert({ id: label, workspace_id: ws, name: name.trim() });
      if (error) throw Object.assign(new Error(error.message), { code: error.code === '23505' ? 'label_exists' : error.code });
      if (!id && people.length) must(await supabase.from('label_people').insert(people.map((user_id) => ({ workspace_id: ws, label_id: label, user_id }))).select('user_id'));
      return label;
    },
    onSettled: refresh,
  });
  /** Puts a label on people, or takes it off them. */
  const give = useMutation({
    networkMode: 'always',
    mutationFn: async ({ label, people, on }: { label: Label; people: string[]; on: boolean }) => {
      const some = people.filter((p) => label.people.includes(p) !== on);
      if (!some.length) return;
      if (on) must(await supabase.from('label_people').insert(some.map((user_id) => ({ workspace_id: ws, label_id: label.id, user_id }))).select('user_id'));
      else must(await supabase.from('label_people').delete().eq('label_id', label.id).in('user_id', some).select('user_id'));
    },
    onSettled: refresh,
  });
  /** Takes it off everyone too. Plans stay as they are. */
  const remove = useMutation({
    networkMode: 'always',
    mutationFn: async (id: string) => void must(await supabase.from('labels').delete().eq('id', id).select('id').single()),
    onSettled: refresh,
  });
  return { save, give, remove };
}
