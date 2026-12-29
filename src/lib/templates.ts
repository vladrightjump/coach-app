import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { must } from './data.ts';
import type { Loose } from './spread.ts';
import { plain } from './rich.ts';
import { supabase } from './supabase.ts';
import type { Exercise, SectionKind } from './types.ts';
import { insideOf, versionsOf } from './versions.ts';
import { many, titleOf } from './workout.ts';

export type TemplateKind = 'section' | 'day' | 'week';
export type Template = { id: string; kind: TemplateKind; name: string; /** In days. */ length: number; parts: Loose[]; tags: string[] };
export const KIND_NAMES: Record<TemplateKind, string> = { section: 'Sections', day: 'Days', week: 'Weeks' };

/** What a few sections are together: one section, a day, or a week. */
export const kindOf = (parts: Loose[]): TemplateKind => (parts.length === 1 ? 'section' : parts.every((p) => p.offset === parts[0]!.offset) ? 'day' : 'week');
export const lengthOf = (kind: TemplateKind, parts: Loose[]) => Math.max(kind === 'week' ? 7 : 1, ...parts.map((p) => p.offset + 1));

type Content = Pick<Template, 'kind' | 'parts'>;
/** How much it is: "Day, 3 sections, 65 min". */
export function sizeOf({ kind, parts }: Content): string {
  const minutes = parts.reduce((n, p) => n + (p.minutes ?? 0), 0);
  const much = { section: '', day: many(parts.length, 'section'), week: many(new Set(parts.map((p) => p.offset)).size, 'day') }[kind];
  return [{ section: 'Section', day: 'Day', week: 'Week' }[kind], much, minutes && `${minutes} min`].filter(Boolean).join(', ');
}
/** What is in it, for a list. A single section names its exercises, the rest is told by its size. */
export function aboutOf({ kind, parts }: Content): string {
  const inside = kind === 'section' && (parts[0]!.items.map((i) => i.name).join(', ') || plain(parts[0]!.note).split('\n')[0]);
  return inside ? `Section, ${inside}` : sizeOf({ kind, parts });
}
/** Exercises that were deleted from the library since. They still work, but the coach should know. */
export function goneFrom({ parts }: Pick<Template, 'parts'>, library: Pick<Exercise, 'id'>[]): string[] {
  const known = new Set(library.map((e) => e.id));
  return [...new Map(parts.flatMap(versionsOf).flatMap((v) => v.items).filter((i) => !known.has(i.exercise_id)).map((i) => [i.exercise_id, i.name])).values()];
}
/** Every word has to be in the name or in what is inside. */
export function findTemplates(all: Template[], text: string): Template[] {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  return all.filter((t) => {
    const all = `${t.name} ${t.tags.join(' ')} ${t.parts.flatMap((p) => [titleOf(p), ...insideOf(p)]).join(' ')}`.toLowerCase();
    return words.every((w) => all.includes(w));
  });
}

export type Narrow = { text: string; kind: TemplateKind | null; /** The kind of training of a single section. Days and weeks have several. */ training: SectionKind | null; tag: string | null };
export const ANY: Narrow = { text: '', kind: null, training: null, tag: null };
/** Only templates where all of it is true. */
export const narrow = (all: Template[], { text, kind, training, tag }: Narrow): Template[] =>
  findTemplates(all, text).filter((t) => (!kind || t.kind === kind) && (!training || (t.kind === 'section' && t.parts[0]!.kind === training)) && (!tag || t.tags.includes(tag)));

/** As many as the database keeps. */
export const MOST_TAGS = 10;
/** CrossFit comes right after HYROX, as in the other lists. */
const orderOf = (tag: string) => (tag === 'CrossFit' ? 'HYROX CrossFit' : tag);
export const tagsIn = (all: Pick<Template, 'tags'>[]): string[] => [...new Set(all.flatMap((t) => t.tags))].sort((a, b) => orderOf(a).localeCompare(orderOf(b)));
/** Reads tags between commas. One that is in use keeps its spelling, so "hyrox" and "HYROX" are the same. */
export function tagsFrom(text: string, known: string[]): string[] {
  const spelled = new Map(known.map((t) => [t.toLowerCase(), t]));
  const said = text.split(',').map((t) => t.trim()).filter(Boolean);
  return [...new Map(said.map((t) => [t.toLowerCase(), spelled.get(t.toLowerCase()) ?? t] as const).toReversed()).values()].toReversed();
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
  /** The sections stay as they are, and so do plans made from them. */
  const rename = useMutation({
    mutationFn: async ({ id, name, tags }: Pick<Template, 'id' | 'name' | 'tags'>) => void must(await supabase.from('templates').update({ name, tags }).eq('id', id).select('id').single()),
    onSettled: refresh,
  });
  return { save, rename, hide };
}
