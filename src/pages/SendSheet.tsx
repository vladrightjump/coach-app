import { useRef, useState } from 'react';
import type { Person, Team } from '../lib/data.ts';
import { addDays, dayMonth, today, weekday, weekName } from '../lib/days.ts';
import { explain } from '../lib/errors.ts';
import type { Loose, Target } from '../lib/spread.ts';
import { placeFor, usePartActions, type DaySave } from '../lib/training.ts';
import { Icon } from '../ui/Icon.tsx';
import { Sheet, SheetHead, useClose } from '../ui/Sheet.tsx';
import { WeekArrows, WeekStrip } from '../ui/Week.tsx';
import { useMember } from './Shell.tsx';

type Props = {
  title: string;
  /** Gaps between them stay the same. */
  sections: Loose[];
  /** The day it starts on, until the coach picks another. */
  first: string;
  to: Target;
  members: Person[];
  teams: Team[];
  /** When nobody else can be picked, because the sections move instead of being copied. */
  move?: (first: string) => Promise<void>;
  onSent: (said: string, undo: DaySave) => void;
  onClose: () => void;
};
const keyOf = (t: Target) => t.user_id ?? t.team_id ?? 'all';

/** Asks for whom and from which day, then adds the sections to those plans. */
export function SendSheet(props: Props) {
  return <Sheet label={props.title} onClose={props.onClose}><SheetHead title={props.title} /><Form {...props} /></Sheet>;
}
function Form({ sections, first: start, to, members, teams, move, onSent }: Props) {
  const me = useMember();
  const close = useClose();
  const { saveDay } = usePartActions(me.workspaceId);
  const [first, setFirst] = useState(start);
  const [targets, setTargets] = useState([to]);
  const [state, setState] = useState<{ busy: boolean; error: string }>({ busy: false, error: '' });
  /** Kept when sending fails, so trying again never makes a second copy. */
  const made = useRef<{ key: string; save: DaySave } | null>(null);
  const all: { target: Target; name: string; team?: boolean }[] = [
    { target: { user_id: null, team_id: null }, name: 'Everyone' },
    ...teams.map((t) => ({ target: { user_id: null, team_id: t.id }, name: t.name, team: true })),
    ...members.map((m) => ({ target: { user_id: m.user_id, team_id: null }, name: m.user_id === me.userId ? 'Me' : m.name })),
  ];
  const on = (t: Target) => targets.some((x) => keyOf(x) === keyOf(t));
  const last = addDays(first, Math.max(...sections.map((s) => s.offset)));
  const span = first === last ? `On ${weekday(first)} ${dayMonth(first)}` : `From ${weekday(first)} ${dayMonth(first)} to ${weekday(last)} ${dayMonth(last)}`;

  async function send() {
    setState({ busy: true, error: '' });
    try {
      if (move) await move(first);
      else {
        const key = JSON.stringify([first, targets.map(keyOf)]);
        if (made.current?.key !== key) made.current = { key, save: await placeFor(me.workspaceId, sections, targets, first) };
        await saveDay.mutateAsync(made.current.save);
        const names = all.filter((a) => on(a.target)).map((a) => a.name);
        onSent(`Added for ${names.length > 3 ? `${names.length} plans` : names.map((n) => (n === 'Everyone' ? 'everyone' : n === 'Me' ? 'you' : n)).join(', ')}`, { hide: made.current.save.parts!.map((p) => p.id) });
      }
      close();
    } catch (e) {
      setState({ busy: false, error: e instanceof Said ? e.message : explain(e) });
    }
  }
  return (
    <div className="stack">
      {!move && (
        <div className="chips" role="group" aria-label="For">
          {all.map(({ target, name, team }) => (
            <button key={keyOf(target)} type="button" className="chip" aria-pressed={on(target)} onClick={() => setTargets((old) => (on(target) ? old.filter((t) => keyOf(t) !== keyOf(target)) : [...old, target]))}>{team && <Icon name="people" size={18} />}{name}</button>
          ))}
        </div>
      )}
      <div className="between"><b>{sections.length > 1 && first !== last ? 'First day' : 'Day'}</b><WeekArrows day={first} onPick={setFirst} /></div>
      <WeekStrip day={first} kinds={() => []} onPick={setFirst} />
      <p className="muted detail" aria-live="polite">{weekName(first)}. {span}{first < today() ? ', which is in the past' : ''}</p>
      {state.error && <p className="alert detail" role="alert">{state.error}</p>}
      <button type="button" className="btn wide tall" disabled={state.busy || !targets.length} onClick={() => void send()}>{state.busy ? 'Saving' : move ? 'Move here' : targets.length > 1 ? `Add to ${targets.length} plans` : 'Add to the plan'}</button>
    </div>
  );
}
/** An error that already says what to do. */
export class Said extends Error {}
