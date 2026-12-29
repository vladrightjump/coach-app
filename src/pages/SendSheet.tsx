import { useRef, useState } from 'react';
import { addDays, dayMonth, today, weekday } from '../lib/days.ts';
import { useTeams } from '../lib/data.ts';
import { explain } from '../lib/errors.ts';
import { useLabels } from '../lib/labels.ts';
import { inWords } from '../lib/shared.ts';
import type { Loose, Target } from '../lib/spread.ts';
import { placeFor, usePartActions, type DaySave } from '../lib/training.ts';
import { Face } from '../ui/Face.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Sheet, SheetHead, useClose } from '../ui/Sheet.tsx';
import { Loading } from '../ui/State.tsx';
import { WeekArrows, WeekStrip } from '../ui/Week.tsx';
import { FEW, findChoices, keyOf, type Choice } from './plan/choices.ts';
import { ChoiceName, FindField, LabelChips, NoneFound } from './plan/People.tsx';
import { useMember } from './Shell.tsx';

type Props = {
  verb: 'Add' | 'Send' | 'Move';
  /** Such as "5 sections", or the name of a template. */
  what: string;
  /** Gaps between them stay the same. */
  sections: Loose[];
  /** The day it starts on, until the coach picks another. */
  first: string;
  /** Who is ticked at the start. */
  to: Target[];
  choices: Choice[];
  /** When nobody else can be picked, because the sections move instead of being copied. */
  move?: (first: string) => Promise<void>;
  onSent: (said: string, undo: DaySave) => void;
  onClose: () => void;
};

/** Asks for whom and from which day, then adds the sections to those plans. */
export function SendSheet(props: Props) {
  const title = `${props.verb} ${props.what}`;
  return <Sheet label={title} onClose={props.onClose}><SheetHead title={title} /><Form {...props} /></Sheet>;
}
function Form({ verb, sections, first: start, to, choices, move, onSent }: Props) {
  const me = useMember();
  const close = useClose();
  const { saveDay } = usePartActions(me.workspaceId);
  const [first, setFirst] = useState(start);
  const [targets, setTargets] = useState(to);
  const [text, setText] = useState('');
  const [state, setState] = useState<{ busy: boolean; error: string }>({ busy: false, error: '' });
  /** Kept when sending fails, so trying again never makes a second copy. */
  const made = useRef<{ key: string; save: DaySave } | null>(null);
  const on = (t: Target) => targets.some((x) => keyOf(x) === keyOf(t));
  const labels = useLabels(me.workspaceId);
  const teams = useTeams(me.workspaceId).data;
  // A list of people is long, so who is ticked from the start is on top. Later ticks move nothing.
  const [top] = useState(() => new Set(to.map(keyOf)));
  const found = findChoices(choices.toSorted((a, b) => Number(top.has(keyOf(b.target))) - Number(top.has(keyOf(a.target)))), text);
  const flip = (people: string[]) => setTargets((old) => {
    const rest = old.filter((t) => !people.includes(t.user_id ?? ''));
    return people.length === old.length - rest.length ? rest : [...rest, ...people.map((user_id) => ({ user_id, team_id: null }))];
  });
  const everyone = on({ user_id: null, team_id: null });
  const together = teams?.filter((t) => on({ user_id: null, team_id: t.id })) ?? [];
  /** Gets the sections with everyone or a team that is ticked too, so a copy of their own would be a second one. */
  const shares = (person: string) => everyone || together.some((t) => t.people.includes(person));
  const sent = choices.filter((c) => on(c.target) && !(c.target.user_id && shares(c.target.user_id)));
  const once = choices.filter((c) => c.target.user_id && on(c.target) && shares(c.target.user_id)).map((c) => (c.name === 'Me' ? 'you' : c.name));
  const last = addDays(first, Math.max(...sections.map((s) => s.offset)));
  const span = first === last ? `${weekday(first)} ${dayMonth(first)}` : `${weekday(first)} ${dayMonth(first)} to ${weekday(last)} ${dayMonth(last)}`;
  const button = move ? 'Move here' : sent.length > 1 ? `${verb} to ${sent.length} ${sent.every((c) => c.target.user_id) ? 'people' : 'plans'}` : verb === 'Send' ? 'Send' : 'Add to the plan';

  const past = first >= today() ? '' : last >= today() ? ', which starts in the past' : ', which is in the past';

  async function send() {
    setState({ busy: true, error: '' });
    try {
      if (move) await move(first);
      else {
        const key = JSON.stringify([first, targets.map(keyOf)]);
        if (made.current?.key !== key) made.current = { key, save: await placeFor(me.workspaceId, sections, targets, first, shares) };
        await saveDay.mutateAsync(made.current.save);
        const names = sent.map((c) => c.name);
        onSent(`${verb === 'Send' ? 'Sent to' : 'Added for'} ${names.length > 3 ? `${names.length} plans` : names.map((n) => (n === 'All clients' ? 'all clients' : n === 'Me' ? 'you' : n)).join(', ')}`, { hide: made.current.save.parts!.map((p) => p.id) });
      }
      close();
    } catch (e) {
      setState({ busy: false, error: e instanceof Said ? e.message : explain(e) });
    }
  }
  if (!move && labels.isLoading) return <Loading />;
  return (
    <div className="stack">
      {!move && (
        <>
          <LabelChips labels={labels.data ?? []} all={choices} on={(p) => on({ user_id: p, team_id: null })} onFlip={flip} />
          {choices.length > FEW && <FindField text={text} onText={setText} />}
          <div className="rows send-to" role="group" aria-label="For">
            {found.map((c) => (
              <button key={keyOf(c.target)} type="button" className="row" role="checkbox" aria-checked={on(c.target)} aria-label={c.name} onClick={() => setTargets((old) => (on(c.target) ? old.filter((t) => keyOf(t) !== keyOf(c.target)) : [...old, c.target]))}>
                <ChoiceName {...c} /><Face name={c.name} className="plain-face" /><span className="check"><Icon name="check" size={16} /></span>
              </button>
            ))}
            {!found.length && <NoneFound />}
          </div>
          {once.length > 0 && <p className="muted detail" role="status">{capital(once.length > 3 ? `${once.length} people` : inWords(once))} {once.length > 1 || once[0] === 'you' ? 'get' : 'gets'} it once, with {everyone ? 'all clients' : together.length > 1 ? 'the team' : together[0]!.name}.</p>}
        </>
      )}
      <div className="between"><b>{sections.length > 1 && first !== last ? 'First day' : 'Day'}</b><WeekArrows day={first} onPick={setFirst} /></div>
      <WeekStrip day={first} kinds={() => []} onPick={setFirst} />
      <p className="muted detail" aria-live="polite">{span}{past}</p>
      {state.error && <p className="alert detail" role="alert">{state.error}</p>}
      <button type="button" className="btn wide tall pinned" disabled={state.busy || (!move && !targets.length)} onClick={() => void send()}>{state.busy ? 'Saving' : button}</button>
    </div>
  );
}
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** An error that already says what to do. */
export class Said extends Error {}
