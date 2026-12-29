import { newId, type Item, type Part, type PartLog, type SetLog, type StoredVersion } from './workout.ts';

/** The id of the version whose exercises are in the section itself, the one older copies of the app show. */
export const MAIN = 'main';
/** With the main one. */
export const MOST_VERSIONS = 3;
export type Version = { id: string; name: string; /** One line on who it is for. */ about: string; items: Item[] };
/** Which version someone did, as it is in their log. The name stays when the coach takes the version away. */
export type DoneVersion = Partial<Pick<PartLog, 'version' | 'version_name'>>;

type Has = Pick<Part, 'items' | 'versions'>;
/** Every version with its exercises, the main one first. One when the section has no others. */
export const versionsOf = ({ items, versions }: Has): Version[] =>
  versions?.length ? versions.map((v) => ({ ...v, items: v.items ?? items })) : [{ id: MAIN, name: 'As written', about: '', items }];
/** What a search finds in a section: its exercises and the names of its versions, in all of them. */
export const insideOf = (part: Has) => versionsOf(part).flatMap((v) => [...(hasVersions(part) ? [v.name] : []), ...v.items.map((i) => i.name)]);
export const hasVersions = ({ versions }: Pick<Part, 'versions'>) => Boolean(versions?.length);
/** The section with the exercises of one version, for everything that reads `items`. The main one when that version is gone. */
export function inVersion<T extends Has>(part: T, id: string): T {
  const items = part.versions?.find((v) => v.id === id)?.items;
  return items ? { ...part, items } : part;
}

const plain = (name: string | null | undefined) => (name ?? '').trim().toLowerCase();
/** The version to offer: the one they did last under the same name. A copied section keeps the ids, and one written again is found by the name of the version. */
export function offered(part: Has, last: DoneVersion | null | undefined): string {
  if (!last || !hasVersions(part)) return MAIN;
  const all = versionsOf(part);
  const named = plain(last.version_name) ? all.find((v) => plain(v.name) === plain(last.version_name)) : undefined;
  return (named ?? all.find((v) => v.id === last.version))?.id ?? MAIN;
}
type Sets = Pick<SetLog, 'part_id' | 'item_id'>[];
/** The version someone's sets belong to, or null before the first one. */
export function startedIn(part: Has & Pick<Part, 'id'>, sets: Sets): string | null {
  const done = new Set(sets.filter((s) => s.part_id === part.id).map((s) => s.item_id));
  return versionsOf(part).find((v) => v.items.some((i) => done.has(i.id)))?.id ?? null;
}
/** The version someone sees: the one they finished, or else started, or else the offered one. Give it only what this person logged. */
export const versionFor = (part: Has & Pick<Part, 'id'>, { log, sets = [], last }: { log?: DoneVersion | null; sets?: Sets; last?: DoneVersion | null }): string =>
  log ? (log.version ?? MAIN) : (startedIn(part, sets) ?? offered(part, last));
/** What the version someone did is called. Nothing when the section only ever had one. */
export const versionName = (part: Has, { version = MAIN, version_name }: DoneVersion): string =>
  part.versions?.find((v) => v.id === version)?.name || version_name || '';
/** The coach took away the version someone did. */
export const isGone = (part: Has, log: DoneVersion | null | undefined) => Boolean(log?.version) && !versionsOf(part).some((v) => v.id === log!.version);
/** The name of the version someone did or started, or nothing when there is only one or they didn't begin. */
export function didVersion(part: Has & Pick<Part, 'id'>, { log, sets }: { log?: DoneVersion | null; sets: Sets }): string {
  const started = log ? null : startedIn(part, sets);
  return log ? versionName(part, log) : started ? versionName(part, { version: started }) : '';
}
/** What goes in the log with a result. `before` is what they saved earlier, for the name of a version that is gone. */
export const logged = (part: Has, id: string, before?: DoneVersion | null): Required<DoneVersion> => ({ version: id, version_name: versionName(part, before?.version === id ? before : { version: id }) || null });

const fresh = (items: Item[]) => items.map((i) => ({ ...i, id: newId() }));
/** One more version, starting as a copy of the main one. The same section when it has three. */
export function addVersion<T extends Has>(part: T): T {
  const all: StoredVersion[] = part.versions?.length ? part.versions : [{ id: MAIN, name: 'As written', about: '' }];
  if (all.length >= MOST_VERSIONS) return part;
  const name = all.some((v) => plain(v.name) === 'easier') ? 'Harder' : 'Easier';
  return { ...part, versions: [...all, { id: newId(), name, about: '', items: fresh(part.items) }] };
}
export function changeVersion<T extends Has>(part: T, id: string, { items, ...words }: Partial<Omit<Version, 'id'>>): T {
  const versions = part.versions?.map((v) => (v.id === id ? { ...v, ...words, ...(items && id !== MAIN ? { items } : {}) } : v));
  return { ...part, versions, ...(items && id === MAIN ? { items } : {}) };
}
/** The same change in the exercises of every version, such as when the section runs another way. */
export function inEach<T extends Has>(part: T, change: (one: T) => T): T {
  const next = change(part);
  return hasVersions(part) ? { ...next, versions: part.versions!.map((v) => (v.items ? { ...v, items: change({ ...part, items: v.items }).items } : v)) } : next;
}
/** Takes away one of the others. The main one stays. */
export function removeVersion<T extends Has>(part: T, id: string): T {
  const rest = part.versions?.filter((v) => v.id === MAIN || v.id !== id) ?? [];
  return { ...part, versions: rest.length > 1 ? rest : [] };
}
/** The versions of a copy: the same ones, with new exercises, so results never mix. */
export const freshVersions = (versions: StoredVersion[] | undefined) => (versions ?? []).map((v) => (v.items ? { ...v, items: fresh(v.items) } : v));
