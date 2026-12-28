import { useEffect, useRef, useState } from 'react';
import { calm } from '../../lib/device.ts';
import { Face } from '../../ui/Face.tsx';
import { Icon } from '../../ui/Icon.tsx';
import { Sheet, SheetHead, useClose } from '../../ui/Sheet.tsx';
import { FEW, findChoices, keyOf, shownOf, type Choice } from './choices.ts';

type Props = { /** What a screen reader calls the row. */ label?: string; all: Choice[]; /** The key of who is chosen. */ chosen: string; onPick: (choice: Choice) => void };

/** Whose plan it is. One row with the first few, and a list with a search for the others. */
export function People({ label = 'Show the plan for', all, chosen, onPick }: Props) {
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
          <button key={keyOf(c.target)} type="button" className="chip" aria-pressed={keyOf(c.target) === chosen} onClick={() => onPick(c)}>{c.people !== undefined && <Icon name="people" size={18} />}<span>{c.name}</span></button>
        ))}
        {all.length > FEW && <button type="button" className="chip" aria-haspopup="dialog" onClick={() => setFinding(true)}>Find</button>}
      </div>
      {finding && <Sheet label="Find a plan" className="full" onClose={() => setFinding(false)}><SheetHead title="Find a plan" /><FindList all={all} chosen={chosen} onPick={onPick} /></Sheet>}
    </>
  );
}

function FindList({ all, chosen, onPick }: Omit<Props, 'label'>) {
  const close = useClose();
  const [text, setText] = useState('');
  const found = findChoices(all, text);
  return (
    <div className="stack">
      <FindField text={text} onText={setText} autoFocus />
      <div className="rows">
        {found.map((c) => (
          <button key={keyOf(c.target)} type="button" className="row" aria-current={keyOf(c.target) === chosen} onClick={() => { onPick(c); close(); }}><Face name={c.name} className="plain-face" /><ChoiceName {...c} /></button>
        ))}
      </div>
      {!found.length && <NoneFound />}
    </div>
  );
}

export const ChoiceName = ({ name, people }: Choice) => <span><b>{name}</b>{people !== undefined && <span className="muted detail">Team, {people} {people === 1 ? 'person' : 'people'}</span>}</span>;
export const NoneFound = () => <p className="muted" role="status">Nobody here has that name.</p>;
export const FindField = ({ text, onText, autoFocus = false }: { text: string; onText: (text: string) => void; autoFocus?: boolean }) => (
  // A dialog looks for the attribute when it opens.
  <input ref={(el) => { if (autoFocus) el?.setAttribute('autofocus', ''); }} type="search" className="in" aria-label="Find a person or a team" placeholder="Name" value={text} onChange={(e) => onText(e.target.value)} autoComplete="off" autoCorrect="off" spellCheck={false} />
);
