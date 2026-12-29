import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { useTeamActions, type Person, type Team } from '../lib/data.ts';
import { explain } from '../lib/errors.ts';
import { Icon } from '../ui/Icon.tsx';
import { Toggle } from '../ui/Segment.tsx';
import { Sheet, SheetHead, startsHere, useClose } from '../ui/Sheet.tsx';
import { useToast } from '../ui/Toast.tsx';

type Props = { ws: string; team: Team | null; members: Person[]; me: string; onClose: () => void };

export function TeamSheet(props: Props) {
  return <Sheet label={props.team?.name ?? 'New team'} onClose={props.onClose} guard><Content {...props} /></Sheet>;
}

function Content({ ws, team, members, me }: Props) {
  const [name, setName] = useState(team?.name ?? '');
  const [people, setPeople] = useState(team?.people ?? []);
  const [chat, setChat] = useState(team?.chat ?? false);
  const { save, archive, setChat: switchChat } = useTeamActions(ws);
  const close = useClose();
  const toast = useToast();
  const failed = (e: unknown) => toast({ text: explain(e) });
  function remove() {
    if (!team) return;
    archive.mutate({ id: team.id, archived: true }, {
      onSuccess: () => {
        toast({ text: `${team.name} deleted`, undo: () => void archive.mutateAsync({ id: team.id, archived: false }).catch(failed) });
        close();
      },
      onError: failed,
    });
  }
  function store() {
    save.mutate({ team, name: name.trim(), people }, {
      onSuccess: (id) => {
        // The team is saved, so the sheet closes. Trying the whole again would make a second team.
        if (chat !== (team?.chat ?? false)) void switchChat.mutateAsync({ id, on: chat }).catch(() => toast({ text: `The team is saved, but its chat is still ${chat ? 'off' : 'on'}. Open the team and try again.` }));
        close();
      },
    });
  }
  return (
    <>
      <SheetHead title={team?.name ?? 'New team'} />
      <form onSubmit={(e) => { e.preventDefault(); store(); }}>
        <label className="field">Name<input ref={team ? undefined : startsHere} className="in" value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} pattern=".*\S.*" autoComplete="off" autoCapitalize="words" placeholder="Morning group" /></label>
        <div className="chat-switch"><Toggle label="Team chat" detail={team?.chat && !chat ? 'Nobody can write any more. What was said stays to read.' : 'Everyone in the team and all coaches can read it. Someone new sees what is written after they join.'} checked={chat} onChange={setChat} /></div>
        <fieldset className="plain members"><legend>Who is in it</legend>
          {members.map((m) => (
            <label key={m.user_id} className="between toggle">
              <span>{m.user_id === me ? `${m.name} (you)` : m.name}</span>
              <input type="checkbox" role="switch" checked={people.includes(m.user_id)} onChange={(e) => setPeople(e.target.checked ? [...people, m.user_id] : people.filter((p) => p !== m.user_id))} />
            </label>
          ))}
        </fieldset>
        {team && <button type="button" className="btn quiet wide alert" disabled={archive.isPending} onClick={remove}><Icon name="trash" size={18} />Delete the team</button>}
        {save.isError && <p className="alert detail" role="alert">{explain(save.error)}</p>}
        <div className="pinned stack">
          <button className="btn wide tall" disabled={save.isPending}>{save.isPending ? 'Saving' : 'Save the team'}</button>
          {team && <Link to="/plan" search={{ who: team.id }} className="btn quiet wide">Write their week</Link>}
        </div>
      </form>
    </>
  );
}
