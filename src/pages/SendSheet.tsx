import { useRef, useState } from 'react';
import { addDays, dayMonth, today, weekday, weekName } from '../lib/days.ts';
import { explain } from '../lib/errors.ts';
import type { Loose, Target } from '../lib/spread.ts';
import { placeFor, usePartActions, type DaySave } from '../lib/training.ts';
import { Face } from '../ui/Face.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Sheet, SheetHead, useClose } from '../ui/Sheet.tsx';
import { WeekArrows, WeekStrip } from '../ui/Week.tsx';
import { FEW, findChoices, keyOf, type Choice } from './plan/choices.ts';
import { ChoiceName, FindField, NoneFound } from './plan/People.tsx';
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
  const found = findChoices(choices, text);
  const last = addDays(first, Math.max(...sections.map((s) => s.offset)));
  const span = first === last ? `On ${weekday(first)} ${dayMonth(first)}` : `From ${weekday(first)} ${dayMonth(first)} to ${weekday(last)} ${dayMonth(last)}`;
  const button = move ? 'Move here' : targets.length > 1 ? `${verb} to ${targets.length} ${targets.every((t) => t.user_id) ? 'people' : 'plans'}` : verb === 'Send' ? 'Send' : 'Add to the plan';

  async function send() {
    setState({ busy: true, error: '' });
    try {
      if (move) await move(first);
      else {
        const key = JSON.stringify([first, targets.map(keyOf)]);
        if (made.current?.key !== key) made.current = { key, save: await placeFor(me.workspaceId, sections, targets, first) };
        await saveDay.mutateAsync(made.current.save);
        const names = choices.filter((c) => on(c.target)).map((c) => c.name);
        onSent(`${verb === 'Send' ? 'Sent to' : 'Added for'} ${names.length > 3 ? `${names.length} plans` : names.map((n) => (n === 'Everyone' ? 'everyone' : n === 'Me' ? 'you' : n)).join(', ')}`, { hide: made.current.save.parts!.map((p) => p.id) });
      }
      close();
    } catch (e) {
      setState({ busy: false, error: e instanceof Said ? e.message : explain(e) });
    }
  }
  return (
    <div className="stack">
      {!move && (
        <>
          {choices.length > FEW && <FindField text={text} onText={setText} />}
          <div className="rows send-to" role="group" aria-label="For">
            {found.map((c) => (
              <button key={keyOf(c.target)} type="button" className="row" role="checkbox" aria-checked={on(c.target)} aria-label={c.name} onClick={() => setTargets((old) => (on(c.target) ? old.filter((t) => keyOf(t) !== keyOf(c.target)) : [...old, c.target]))}>
                <ChoiceName {...c} /><Face name={c.name} className="plain-face" /><span className="check"><Icon name="check" size={16} /></span>
              </button>
            ))}
            {!found.length && <NoneFound />}
          </div>
        </>
      )}
      <div className="between"><b>{sections.length > 1 && first !== last ? 'First day' : 'Day'}</b><WeekArrows day={first} onPick={setFirst} /></div>
      <WeekStrip day={first} kinds={() => []} onPick={setFirst} />
      <p className="muted detail" aria-live="polite">{weekName(first)}. {span}{first < today() ? ', which is in the past' : ''}</p>
      {state.error && <p className="alert detail" role="alert">{state.error}</p>}
      <button type="button" className="btn wide tall" disabled={state.busy || (!move && !targets.length)} onClick={() => void send()}>{state.busy ? 'Saving' : button}</button>
    </div>
  );
}
/** An error that already says what to do. */
export class Said extends Error {}
