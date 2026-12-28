import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { must } from './data.ts';
import type { Loose } from './spread.ts';
import { supabase } from './supabase.ts';
import type { Exercise } from './types.ts';
import { titleOf } from './workout.ts';

export type TemplateKind = 'section' | 'day' | 'week';
export type Template = { id: string; kind: TemplateKind; name: string; /** In days. */ length: number; parts: Loose[]; tags: string[] };
export const KIND_NAMES: Record<TemplateKind, string> = { section: 'Sections', day: 'Days', week: 'Weeks' };

/** What a few sections are together: one section, a day, or a week. */
export const kindOf = (parts: Loose[]): TemplateKind => (parts.length === 1 ? 'section' : parts.every((p) => p.offset === parts[0]!.offset) ? 'day' : 'week');
export const lengthOf = (kind: TemplateKind, parts: Loose[]) => Math.max(kind === 'week' ? 7 : 1, ...parts.map((p) => p.offset + 1));

/** What is in it: the exercises of a section, the sections of a day, or how much a week has. */
export function aboutOf({ kind, parts }: Pick<Template, 'kind' | 'parts'>): string {
  if (kind === 'section') return parts[0]!.items.map((i) => i.name).join(', ') || parts[0]!.note.split('\n')[0]!;
  if (kind === 'day') return parts.map((p) => titleOf(p)).join(', ');
  const days = new Set(parts.map((p) => p.offset)).size;
  return `${parts.length} ${parts.length === 1 ? 'section' : 'sections'} on ${days} ${days === 1 ? 'day' : 'days'}`;
}
/** Exercises that were deleted from the library since. They still work, but the coach should know. */
export function goneFrom({ parts }: Pick<Template, 'parts'>, library: Pick<Exercise, 'id'>[]): string[] {
  const known = new Set(library.map((e) => e.id));
  return [...new Map(parts.flatMap((p) => p.items).filter((i) => !known.has(i.exercise_id)).map((i) => [i.exercise_id, i.name])).values()];
}
/** Every word has to be in the name or in what is inside. */
export function findTemplates(all: Template[], text: string): Template[] {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  return all.filter((t) => {
    const all = `${t.name} ${t.tags.join(' ')} ${t.parts.flatMap((p) => [titleOf(p), ...p.items.map((i) => i.name)]).join(' ')}`.toLowerCase();
    return words.every((w) => all.includes(w));
  });
}

const keyOf = (ws: string) => ['templates', ws];
export function useTemplates(ws: string, enabled = true) {
  return useQuery({
    queryKey: keyOf(ws),
    enabled,
    staleTime: 30_000,
    queryFn: async () => must(await supabase.from('templates').select('id, kind, name, length, parts, tags').eq('workspace_id', ws).is('archived_at', null).in('kind', ['section', 'day', 'week']).order('name')) as Template[],
  });
}
export function useTemplateActions(ws: string) {
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: keyOf(ws) });
  /** Under a name that is taken, it takes the place of the old one. Plans made from that stay as they are. */
  const save = useMutation({
    mutationFn: async ({ replace, ...row }: Omit<Template, 'length'> & { replace: boolean }) => {
      const { id, kind, name, parts, tags } = row;
      const length = lengthOf(kind, parts);
      if (replace) must(await supabase.from('templates').update({ parts, length, tags }).eq('id', id).select('id').single());
      else must(await supabase.from('templates').insert({ id, workspace_id: ws, kind, name, length, parts, tags }).select('id').single());
    },
    onSettled: refresh,
  });
  const hide = useMutation({
    mutationFn: async ({ id, hidden }: { id: string; hidden: boolean }) => void must(await supabase.from('templates').update({ archived_at: hidden ? new Date().toISOString() : null }).eq('id', id).select('id').single()),
    onSettled: refresh,
  });
  return { save, hide };
}
