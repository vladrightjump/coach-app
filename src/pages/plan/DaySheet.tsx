import { useState } from 'react';
import { explain } from '../../lib/errors.ts';
import { weekLine } from '../../lib/programs.ts';
import { Icon } from '../../ui/Icon.tsx';
import { Sheet, SheetHead, useClose } from '../../ui/Sheet.tsx';

type Props = { title: string; button: string; /** Of the program, in days. */ length: number; /** The day that is chosen at the start, from 1. */ start: number; onPick: (day: number) => Promise<void>; onClose: () => void };
/** Asks for a day of a program by its number. */
export function DaySheet({ title, onClose, ...props }: Props) {
  return <Sheet label={title} onClose={onClose}><SheetHead title={title} /><Form {...props} /></Sheet>;
}
function Form({ button, length, start, onPick }: Omit<Props, 'title' | 'onClose'>) {
  const close = useClose();
  const [day, setDay] = useState(start);
  const [state, setState] = useState<{ busy: boolean; error: string }>({ busy: false, error: '' });
  const pick = () => {
    setState({ busy: true, error: '' });
    onPick(day).then(close, (e: unknown) => setState({ busy: false, error: explain(e) }));
  };
  return (
    <div className="stack">
      <DayNumbers day={day} length={length} onPick={setDay} />
      {state.error && <p className="alert detail" role="alert">{state.error}</p>}
      <button type="button" className="btn wide tall" disabled={state.busy} onClick={pick}>{state.busy ? 'Saving' : button}</button>
    </div>
  );
}

const firstOf = (day: number) => Math.floor((day - 1) / 7) * 7 + 1;
/** The numbers of the days in the week of a program that a day is in. */
export const weekAround = (day: number, length: number) => Array.from({ length: 7 }, (_, i) => firstOf(day) + i).filter((n) => n <= length);

export function ProgramWeek({ day, length, onPick }: { day: number; length: number; onPick: (day: number) => void }) {
  const first = firstOf(day);
  return (
    <span className="tools program-week">
      <button type="button" className="ic" aria-label="Week before" disabled={first === 1} onClick={() => onPick(first - 7)}><Icon name="left" /></button>
      <b aria-live="polite">{weekLine(day, length)}</b>
      <button type="button" className="ic" aria-label="Week after" disabled={first + 7 > length} onClick={() => onPick(first + 7)}><Icon name="right" /></button>
    </span>
  );
}
function DayNumbers({ day, length, onPick }: { day: number; length: number; onPick: (day: number) => void }) {
  return (
    <>
      <ProgramWeek day={day} length={length} onPick={onPick} />
      <div className="pickday" role="group" aria-label="Day">
        {weekAround(day, length).map((n) => <button key={n} type="button" aria-pressed={n === day} aria-label={`Day ${n}`} onClick={() => onPick(n)}><small>Day</small><b>{n}</b></button>)}
      </div>
    </>
  );
}
