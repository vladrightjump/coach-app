import { useState } from 'react';
import { useTeamActions, useTeams, type Move, type Person } from '../../lib/data.ts';
import { explain } from '../../lib/errors.ts';
import { inWords } from '../../lib/shared.ts';
import { Icon } from '../../ui/Icon.tsx';
import { Sheet, SheetHead, useClose } from '../../ui/Sheet.tsx';
import { useToast } from '../../ui/Toast.tsx';
import { useMember } from '../Shell.tsx';

type Props = { people: Person[]; /** They are where the coach put them. */ onMoved?: () => void; onClose: () => void };

/** Where people train: 1:1, or in one or more teams. */
export function MoveSheet({ onClose, ...props }: Props) {
  const title = props.people.length === 1 ? `Where ${props.people[0]!.name} trains` : `Where these ${props.people.length} train`;
  return <Sheet label={title} onClose={onClose}><SheetHead title={title} /><Choose {...props} /></Sheet>;
}

function Choose({ people, onMoved }: Omit<Props, 'onClose'>) {
  const { workspaceId } = useMember();
  const teams = useTeams(workspaceId).data ?? [];
  const { move } = useTeamActions(workspaceId);
  const close = useClose();
  const toast = useToast();
  /** Only what was tapped. The others stay as they are, also when these people aren't all in the same teams. */
  const [tapped, setTapped] = useState<Record<string, boolean>>({});
  const ids = people.map((p) => p.user_id);
  const some = teams.map((t) => {
    const have = ids.filter((id) => t.people.includes(id));
    const on = tapped[t.id] ?? (have.length === ids.length ? true : have.length ? null : false);
    return { ...t, have, on };
  });
  const alone = some.every((t) => t.on === false);
  const moves: Move[] = some.flatMap(({ id, have, on }) => {
    const into = on ? ids.filter((x) => !have.includes(x)) : [];
    const out = on === false ? have : [];
    return into.length || out.length ? [{ team: id, into, out }] : [];
  });
  const leaves = some.filter((t) => t.on === false && t.have.length).map((t) => t.name);
  const joins = some.filter((t) => t.on && t.have.length < ids.length).map((t) => t.name);
  const who = people.length === 1 ? people[0]!.name : `${people.length} people`;
  const said = alone ? `${who} now ${people.length === 1 ? 'trains' : 'train'} 1:1` : `${who} moved to ${inWords(some.filter((t) => t.on).map((t) => t.name)) || 'other teams'}`;
  // They can leave the list on the page at once, and this sheet closes before that.
  const save = () => void move.mutateAsync(moves).then(() => {
    const back = moves.map(({ team, into, out }) => ({ team, into: out, out: into }));
    toast({ text: said, undo: () => void move.mutateAsync(back).catch((e) => toast({ text: explain(e) })) });
    onMoved?.();
    close();
  }, () => undefined);
  return (
    <div className="stack">
      <ul className="rows label-rows">
        <li><button type="button" className="row" role="checkbox" aria-checked={alone} onClick={() => setTapped(Object.fromEntries(teams.map((t) => [t.id, false])))}><span className="check"><Icon name="check" size={16} /></span><span><b>1:1</b><span className="muted detail">Alone with you, in no team</span></span></button></li>
        {some.map((t) => (
          <li key={t.id}>
            <button type="button" className="row" role="checkbox" aria-checked={t.on ?? 'mixed'} onClick={() => setTapped({ ...tapped, [t.id]: !t.on })}>
              <span className="check"><Icon name={t.on === null ? 'minus' : 'check'} size={16} /></span>
              <span><b>{t.name}</b><span className="muted detail">{t.on === null ? `${t.have.length} of these ${ids.length} ${t.have.length === 1 ? 'is' : 'are'} in it` : t.people.length ? `Team, ${t.people.length} ${t.people.length === 1 ? 'person' : 'people'}` : 'Team, nobody yet'}</span></span>
            </button>
          </li>
        ))}
      </ul>
      {(leaves.length > 0 || joins.length > 0) && (
        <p className="muted detail" role="status">
          {leaves.length > 0 && `They stop getting what you write for ${inWords(leaves)}. What they logged stays. `}
          {joins.length > 0 && `They get what you write for ${inWords(joins)}.`}
        </p>
      )}
      {move.isError && <p className="alert detail" role="alert">{explain(move.error)}</p>}
      <button type="button" className="btn wide tall" disabled={!moves.length || move.isPending} onClick={save}>{move.isPending ? 'Saving' : 'Save'}</button>
    </div>
  );
}
