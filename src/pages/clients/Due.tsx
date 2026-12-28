import { useState } from 'react';
import { dayMonth, today, weekday, weekName } from '../../lib/days.ts';
import { explain } from '../../lib/errors.ts';
import { dueDay, runwayOf, type Reach } from '../../lib/needs.ts';
import { useSetDue } from '../../lib/reach.ts';
import { Icon } from '../../ui/Icon.tsx';
import { Sheet, SheetHead, useClose } from '../../ui/Sheet.tsx';
import { useToast } from '../../ui/Toast.tsx';
import { WeekArrows, WeekStrip } from '../../ui/Week.tsx';
import { useMember } from '../Shell.tsx';

type Props = { userId: string; name: string; reach: Reach };

/** When the next plan is due, with a way to change it. */
export function DueLine(props: Props) {
  const [open, setOpen] = useState(false);
  const due = dueDay(props.reach);
  return (
    <div className="between due-line">
      <span className="detail"><Icon name="clock" size={20} />{due ? `Next plan ${runwayOf(props.reach).words.replace(/^./, (c) => c.toLowerCase())}` : 'No due day for the next plan'}</span>
      <button type="button" onClick={() => setOpen(true)}>{due ? 'Change' : 'Set'}<span className="hide"> the due day</span></button>
      {open && <DueSheet {...props} onClose={() => setOpen(false)} />}
    </div>
  );
}

export function DueSheet({ onClose, ...props }: Props & { onClose: () => void }) {
  return <Sheet label="Next plan due" onClose={onClose}><SheetHead title="Next plan due" /><Form {...props} /></Sheet>;
}

function Form({ userId, name, reach }: Props) {
  const me = useMember();
  const close = useClose();
  const toast = useToast();
  const setDue = useSetDue(me.workspaceId);
  const due = dueDay(reach);
  const [day, setDay] = useState(due ?? (reach.last && reach.last > today() ? reach.last : today()));
  const past = day < today();
  // The new day can take them out of the list, and this sheet with them, before the answer is here.
  const save = (next: string | null) => void setDue.mutateAsync({ userId, due: next, last: reach.last }).then(() => {
    toast({ text: next ? `${name}'s next plan is due on ${weekday(next)} ${dayMonth(next)}` : `${name} has no due day now` });
    close();
  }, () => undefined);
  return (
    <div className="stack">
      <p className="muted">The color next to {name} follows this day until you make their plan longer. Only coaches see it.</p>
      <div className="between"><b>{weekName(day)}</b><WeekArrows day={day} onPick={setDay} /></div>
      <WeekStrip day={day} kinds={() => []} onPick={setDay} />
      <p className="muted detail" aria-live="polite">{weekday(day)} {dayMonth(day)}{past ? ' is in the past. Pick today or later.' : ''}</p>
      {setDue.isError && <p className="alert detail" role="alert">{explain(setDue.error)}</p>}
      <button type="button" className="btn wide tall" disabled={past || setDue.isPending} onClick={() => save(day)}>{setDue.isPending ? 'Saving' : 'Save the due day'}</button>
      {due && <button type="button" className="btn quiet wide" disabled={setDue.isPending} onClick={() => save(null)}>Take the due day away</button>}
    </div>
  );
}
