import { useEffect, useRef, useState } from 'react';
import type { Team } from '../../lib/data.ts';
import { calm } from '../../lib/device.ts';
import { GROUPS, kept, type Group } from '../../lib/groups.ts';
import { Face } from '../../ui/Face.tsx';
import { Icon } from '../../ui/Icon.tsx';
import { SearchField } from '../../ui/SearchField.tsx';
import { Segment } from '../../ui/Segment.tsx';
import { Sheet, SheetHead, useClose } from '../../ui/Sheet.tsx';
import type { Label } from '../../lib/labels.ts';
import { NoneFits } from '../../ui/State.tsx';
import { choicesIn, FEW, findChoices, groupOf, keyOf, shownOf, type Choice } from './choices.ts';

type Props = { /** What a screen reader calls the row. */ label?: string; all: Choice[]; /** The key of who is chosen. */ chosen: string; onPick: (choice: Choice) => void; /** Whose names go in the list of a search, when the row has only some of them. */ whole?: Choice[] };

/** Whose plan it is. One row with the first few, and a list with a search for the others. */
export function People({ label = 'Show the plan for', all, chosen, onPick, whole = all }: Props) {
  const row = useRef<HTMLDivElement>(null);
  const [finding, setFinding] = useState(false);
  // On a phone the row is wider than the screen.
  useEffect(() => {
    const el = row.current;
    const chip = el?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (el && chip) el.scrollTo({ left: chip.offsetLeft - (el.clientWidth - chip.offsetWidth) / 2, behavior: calm() ? 'auto' : 'smooth' });
  }, [chosen, all.length]);
  return (
    <>
      <div className="chips who" role="group" aria-label={label} ref={row}>
        {shownOf(all, chosen).map((c) => (
          <button key={keyOf(c.target)} type="button" className="chip" data-inside={c.inside} aria-pressed={keyOf(c.target) === chosen} onClick={() => onPick(c)}>{c.people !== undefined && <Icon name="people" size={18} />}<span>{c.name}</span></button>
        ))}
        {all.length > FEW && <button type="button" className="chip" aria-haspopup="dialog" onClick={() => setFinding(true)}>Find</button>}
      </div>
      {finding && <Sheet label="Find a plan" className="full" onClose={() => setFinding(false)}><SheetHead title="Find a plan" /><FindList all={whole} chosen={chosen} onPick={onPick} /></Sheet>}
    </>
  );
}

type Grouped = { all: Choice[]; who: string | null; team: string | null; me: string; teams: Team[]; onPick: (choice: Choice) => void };

/** The same row, split into 1:1 clients, teams and all. Someone in a team is under that team only. */
export function GroupedPeople({ all, who, team, me, teams, onPick }: Grouped) {
  const [everybody, setEverybody] = useState(kept.plan === 'all');
  const [opened, setOpened] = useState<string | null>(null);
  const chosen = who ?? team ?? 'all';
  if (!teams.length) return <People all={all} chosen={chosen} onPick={onPick} />;
  const group = everybody ? 'all' : groupOf(who, me, teams);
  // Someone can be in two teams. The one that was open stays open.
  const open = team ?? (who ? (teams.find((t) => t.id === opened && t.people.includes(who)) ?? teams.find((t) => t.people.includes(who)))?.id ?? null : null);
  const pick = (c: Choice) => { setOpened(c.target.team_id ?? open); onPick(c); };
  const show = (next: Group) => {
    kept.plan = next;
    setEverybody(next === 'all');
    if (next === 'all' || groupOf(who, me, teams) === next) return;
    // The plan on the screen always belongs to someone in the row.
    const some = choicesIn(next, all, me, teams, null, chosen);
    pick(some.find((c) => c.target.user_id !== me) ?? some[0]!);
  };
  return (
    <div className="who-groups">
      <Segment label="Which plans" options={GROUPS} value={group} onChange={show} />
      <People all={choicesIn(group, all, me, teams, open, chosen)} whole={all} chosen={chosen} onPick={pick} />
    </div>
  );
}

function FindList({ all, chosen, onPick }: Pick<Props, 'all' | 'chosen' | 'onPick'>) {
  const close = useClose();
  const [text, setText] = useState('');
  const found = findChoices(all, text);
  return (
    <div className="stack">
      <FindField text={text} onText={setText} autoFocus />
      <div className="rows">
        {found.map((c) => (
          <button key={keyOf(c.target)} type="button" className="row" aria-current={keyOf(c.target) === chosen} onClick={() => { onPick(c); close(); }}><ChoiceFace {...c} /><ChoiceName {...c} /></button>
        ))}
      </div>
      {!found.length && <NoneFits what="plan" onAll={() => setText('')} />}
    </div>
  );
}

export const ChoiceName = ({ name, people }: Choice) => <span><b>{name}</b>{people !== undefined && <span className="muted detail">Team, {people} {people === 1 ? 'person' : 'people'}</span>}</span>;
/** Ticks everyone with a label at once, or nobody of them when all are ticked. */
export function LabelChips({ labels, all, on, onFlip }: { labels: Label[]; all: Choice[]; on: (person: string) => boolean; onFlip: (people: string[]) => void }) {
  const groups = labels.map((l) => ({ ...l, people: l.people.filter((p) => all.some((c) => c.target.user_id === p)) })).filter((l) => l.people.length);
  return groups.length > 0 && (
    <div className="chips give-labels" role="group" aria-label="Labels">
      {groups.map((l) => <button key={l.id} type="button" className="chip" aria-pressed={l.people.every(on)} onClick={() => onFlip(l.people)}><span>{l.name}, {l.people.length}</span></button>)}
    </div>
  );
}
/** The letter and color someone has everywhere. "Me" and "All clients" aren't names. */
export const ChoiceFace = ({ name, person = name, target }: Choice) => <Face name={person} className={target.user_id || target.team_id ? undefined : 'plain-face'} />;
export const FindField = ({ text, onText, autoFocus = false }: { text: string; onText: (text: string) => void; autoFocus?: boolean }) => (
  <SearchField label="Find a person or a team" hint="Name" value={text} onChange={onText} autoFocus={autoFocus} />
);
