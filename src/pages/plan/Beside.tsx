import type { Person, Team } from '../../lib/data.ts';
import { monday, today, weekName } from '../../lib/days.ts';
import { SidePanel } from '../../ui/SidePanel.tsx';
import { focusSoon } from '../Selection.tsx';
import { NotesPanel, ProfilePanel } from '../ProfilePanel.tsx';
import { useMember } from '../Shell.tsx';
import { GroupResults, PersonResults } from './WeekResults.tsx';

export type Tab = 'results' | 'profile' | 'notes';
const TABS: { value: Tab; name: string }[] = [{ value: 'results', name: 'Results' }, { value: 'profile', name: 'Profile' }, { value: 'notes', name: 'Notes' }];
export const isTab = (s: unknown): s is Tab => TABS.some((t) => t.value === s);
type Props = { /** A day of the shown week. */ day: string; month: boolean; person: Person | null; team: Team | null; /** Kept in the address, so it is still there after a look at a day. */ tab: Tab; onTab: (tab: Tab) => void; onClose: () => void };

/** What a coach looks up while writing: how the week goes, and for one person also who they are. */
export function Beside({ day, month, person, team, tab: picked, onTab, onClose }: Props) {
  const me = useMember();
  // A coach has no profile here, only their own training.
  const tabs = person?.role === 'client';
  const tab = tabs ? picked : 'results';
  // Next week has no results yet. It is written with this one in view.
  const week = monday(day) > monday(today()) ? today() : day;
  const other = month || monday(week) !== monday(day);
  const about = person && { me: me.userId, ws: me.workspaceId, person: person.user_id };
  return (
    <SidePanel title={person ? (person.user_id === me.userId ? 'Me' : person.name) : (team?.name ?? 'All clients')} tabs={tabs ? { options: TABS, value: tab, onChange: onTab } : undefined}
      // Back from a day it opened by itself, so nothing else knows which button had the focus.
      onClose={() => { onClose(); focusSoon('.see-beside'); }}>
      {tab === 'results' && (
        <>
          {other && <p className="muted detail">{monday(week) === monday(today()) ? 'This week, ' : ''}{weekName(week)}</p>}
          {person ? <PersonResults key={person.user_id} person={person} day={week} latest /> : <GroupResults key={team?.id} team={team} day={week} />}
        </>
      )}
      {tab === 'profile' && about && <ProfilePanel key={about.person} {...about} />}
      {tab === 'notes' && about && <NotesPanel key={about.person} {...about} />}
    </SidePanel>
  );
}
