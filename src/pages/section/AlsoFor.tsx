import type { Team } from '../../lib/data.ts';
import { many, type PartDraft } from '../../lib/workout.ts';
import { PageDone } from '../../ui/PagedSheet.tsx';
import { Toggle } from '../../ui/Segment.tsx';
import type { Change } from './Settings.tsx';

/** The other teams that get the same section, so it is written and ranked once. */
export function AlsoForPage({ value, teams, onChange }: { value: PartDraft; teams: Team[]; onChange: Change }) {
  const on = (id: string) => value.also_teams?.includes(id) ?? false;
  return (
    <div className="stack">
      <p className="muted detail">Everyone in these teams gets this section and one ranking. A change here is for all of them.</p>
      <div className="members">
        {teams.toSorted((a, b) => Number(b.id === value.team_id) - Number(a.id === value.team_id)).map((t) => {
          const home = t.id === value.team_id;
          return <Toggle key={t.id} label={t.name} detail={home ? 'Written here' : many(t.people.length, 'person').replace('persons', 'people')} checked={home || on(t.id)} disabled={home} onChange={(to) => onChange((old) => ({ ...old, also_teams: [...(old.also_teams ?? []).filter((id) => id !== t.id), ...(to ? [t.id] : [])] }))} />;
        })}
      </div>
      <PageDone />
    </div>
  );
}
