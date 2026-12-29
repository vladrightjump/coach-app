import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { today } from '../../lib/days.ts';
import { explain } from '../../lib/errors.ts';
import { useStartActions, useStarts } from '../../lib/programHooks.ts';
import { dayLine, dayOf, stateOf, type Start } from '../../lib/programs.ts';
import { Sheet, SheetHead, useClose } from '../../ui/Sheet.tsx';
import { Failed } from '../../ui/State.tsx';
import { useToast } from '../../ui/Toast.tsx';
import '../programs.css';
import { useMember } from '../Shell.tsx';

type Person = { user_id: string; name: string };
/** The programs someone has, with a way to stop one or to take back one that hasn't started. */
export function PersonPrograms({ person }: { person: Person }) {
  const { workspaceId } = useMember();
  const starts = useStarts(workspaceId, person.user_id);
  const [asking, setAsking] = useState<Start | null>(null);
  if (starts.isError && !starts.data) return <Failed retry={() => void starts.refetch()} />;
  const all = starts.data ?? [];
  const now = all.filter((s) => ['given', 'ahead', 'running'].includes(stateOf(s)));
  const over = all.filter((s) => !now.includes(s));
  if (!all.length) return null;
  return (
    <div className="has-programs" role="group" aria-label="Programs">
      {now.map((s) => {
        const n = dayOf(s);
        return (
          <section key={s.id} className="has-program" aria-label={s.name}>
            <div className="between"><Link to="/programs/$id" params={{ id: s.program_id }}>{s.name}</Link><span className="muted detail">{dayLine(s)}</span></div>
            {n && <span className="how-far" aria-hidden="true"><i style={{ width: `${(n / s.length) * 100}%` }} /></span>}
            <button type="button" className="see" onClick={() => setAsking(s)}>{stateOf(s) === 'given' ? 'Take it back' : 'Stop the program'}</button>
          </section>
        );
      })}
      {over.map((s) => <p key={s.id} className="muted detail">{s.name}. {dayLine(s)}</p>)}
      {asking && <EndSheet start={asking} person={person} onClose={() => setAsking(null)} />}
    </div>
  );
}

/** Asks before days go away, because that can't be undone. */
function EndSheet({ start, person, onClose }: { start: Start; person: Person; onClose: () => void }) {
  const title = `${stateOf(start) === 'given' ? 'Take back' : 'Stop'} ${start.name}?`;
  return <Sheet label={title} onClose={onClose}><SheetHead title={title} /><End start={start} person={person} /></Sheet>;
}
function End({ start, person }: { start: Start; person: Person }) {
  const me = useMember();
  const close = useClose();
  const toast = useToast();
  const { stop, takeBack } = useStartActions(me.workspaceId);
  const own = person.user_id === me.userId;
  const name = own ? 'you' : person.name;
  // The block changes with the answer, so this can be gone before it is here.
  const [asked] = useState(() => ({ given: stateOf(start) === 'given', day: dayOf(start) }));
  const then = (said: string) => () => { toast({ text: said }); close(); };
  const act = () => (asked.given
    ? takeBack.mutateAsync(start.id).then(then(`${start.name} is taken back`), () => undefined)
    : stop.mutateAsync({ id: start.id, from: today() }).then(then(`${start.name} is stopped`), () => undefined));
  const { isError, error, isPending } = asked.given ? takeBack : stop;
  return (
    <div className="stack">
      <p>{asked.given ? `${own ? "You haven't" : `${name} hasn't`} started it yet. It goes away from ${own ? 'your' : 'their'} first screen, and nothing else changes.`
        : asked.day ? `Day ${asked.day} and the days after it go away, except what ${own ? 'you' : name} already did. The days before stay, with their results. You can't undo this.`
        : `It hasn't started yet, so all of its days go away. You can't undo this.`}</p>
      {isError && <p className="alert detail" role="alert">{explain(error)}</p>}
      <button type="button" className="btn wide tall danger" disabled={isPending} onClick={() => void act()}>{asked.given ? 'Take it back' : 'Stop the program'}</button>
      <button type="button" className="btn quiet wide" onClick={close}>Keep it</button>
    </div>
  );
}
