import { addDays, daysBetween } from './days.ts';
import { freshVersions } from './versions.ts';
import { newId, type Part, type PartDraft } from './workout.ts';

/** A section without a place or people: how many days after the first it comes, and what is in it. Templates are lists of these. */
export type Loose = Omit<PartDraft, 'user_id' | 'team_id' | 'also_teams' | 'day' | 'position' | 'own_day'> & { offset: number; /** The teams it was in, only while it is copied. A template never has them. */ shared?: Pick<Part, 'team_id' | 'also_teams'> };
/** Who a section is for: one person, a team, or everyone when both are null. */
export type Target = Pick<Part, 'user_id' | 'team_id'>;

/** Takes sections out of their days. They keep their order and the days between them, and with `teams` also the other teams they are for. */
export const loosen = (parts: PartDraft[], first: string, teams = false): Loose[] =>
  parts
    .toSorted((a, b) => a.day.localeCompare(b.day) || a.position - b.position)
    .map(({ kind, name, note, tips, media, minutes, effort, score, better, also, benchmark, format, items, versions, day, team_id, also_teams }) => ({ offset: daysBetween(first, day), kind, name, note, tips: tips ?? '', media: media ?? [], minutes, effort: effort ?? null, score, better: better ?? null, also: also ?? [], benchmark: benchmark ?? null, format, items, versions: versions ?? [], ...(teams && also_teams?.length ? { shared: { team_id, also_teams } } : {}) }));

type Room = {
  /** The place after the last section of a day. */
  next: (day: string) => number;
  /** True on days that are different for this person, where shared sections don't show. */
  own: (person: string, day: string) => boolean;
  /** True for someone who gets the same sections with everyone or with a team. */
  shares?: (person: string) => boolean;
};
/** Puts sections into the plan of everyone chosen, from a first day on. Each copy and each exercise in it is new, so results never mix. Someone who shares them already gets a copy only where shared sections don't show. The other teams stay only in a copy for the team it was written for, or two of them would bring it twice. */
export function spread(sections: Loose[], targets: Target[], first: string, { next, own, shares }: Room): { id: string; draft: PartDraft }[] {
  return targets.flatMap(({ user_id, team_id }) => {
    const used = new Map<string, number>();
    return sections.flatMap(({ offset, items, versions, shared, ...rest }) => {
      const day = addDays(first, offset);
      if (user_id && shares?.(user_id) && !own(user_id, day)) return [];
      const position = used.get(day) ?? next(day);
      used.set(day, position + 1);
      return { id: newId(), draft: { ...rest, user_id, team_id, ...(shared && shared.team_id === team_id ? { also_teams: shared.also_teams } : {}), day, position, own_day: user_id !== null && own(user_id, day), items: items.map((i) => ({ ...i, id: newId() })), versions: freshVersions(versions) } };
    });
  });
}
