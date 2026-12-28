import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { addDays, dayNumber, shortWeekday, weekday } from '../lib/days.ts';
import { explain } from '../lib/errors.ts';
import { draftOf, usePartActions, type DaySave } from '../lib/training.ts';
import { newId, type Part, type PartDraft } from '../lib/workout.ts';
import { Icon } from '../ui/Icon.tsx';
import { Sheet, SheetHead, useClose } from '../ui/Sheet.tsx';
import { useToast } from '../ui/Toast.tsx';
import { finished, isEmpty, MINUTES, PartFields } from './PartFields.tsx';

type Props = {
  ws: string;
  part: Part | null;
  day: string;
  days: string[];
  /** Who a new part is for. A saved part keeps its own. */
  target: Pick<Part, 'user_id' | 'team_id'>;
  audience: string;
  /** Set when a shared part is opened from one person's plan. */
  only: { id: string; name: string } | null;
  /** The parts of that day, to move this one up or down. */
  siblings: Part[];
  nextPosition: (day: string) => number;
  onClose: () => void;
};

export function PartForm(props: Props) {
  return (
    <Sheet label={props.part ? 'Edit part' : 'New part'} onClose={props.onClose} guard>
      <Fields {...props} />
    </Sheet>
  );
}

function Fields({ ws, part, day: startDay, days, target, audience, only, siblings, nextPosition }: Props) {
  const { change, archive, saveDay } = usePartActions(ws);
  const close = useClose();
  const toast = useToast();
  const [value, setValue] = useState<PartDraft>(() => (part ? draftOf(part) : { user_id: target.user_id, team_id: target.team_id, day: startDay, position: 0, kind: 'strength', name: '', note: '', minutes: MINUTES.strength, score: 'done', items: [], own_day: false }));
  /** The id of a new part, the same one for every try. */
  const [fresh] = useState(newId);
  const { day } = value;
  const failed = (e: unknown) => toast({ text: explain(e) });
  const draft = (): PartDraft => ({ ...finished(value), position: part && day === part.day ? part.position : nextPosition(day) });

  /** Saves, closes and offers a way back for a few seconds. */
  function save(id: string | null, next: PartDraft, text: string) {
    const back: DaySave = id && part ? { parts: [{ id, draft: draftOf(part) }] } : { hide: [fresh] };
    saveDay.mutate({ parts: [{ id: id ?? fresh, draft: next }] }, {
      onSuccess: () => {
        // The sheet is gone by then, so the promise carries the answer.
        toast({ text, undo: () => void saveDay.mutateAsync(back).catch(failed) });
        close();
      },
    });
  }
  function remove() {
    if (!part) return;
    archive.mutate({ id: part.id, archived: true }, {
      onSuccess: () => {
        toast({ text: `${part.name} deleted`, undo: () => void archive.mutateAsync({ id: part.id, archived: false }).catch(failed) });
        close();
      },
      onError: failed,
    });
  }
  function copy() {
    const next = addDays(day, 1);
    save(null, { ...draft(), day: next, position: nextPosition(next), own_day: false, items: value.items.map((i) => ({ ...i, id: newId() })) }, `Copied to ${weekday(next)}`);
  }
  const at = part ? siblings.findIndex((s) => s.id === part.id) : -1;
  /** Swaps places with the part above. Positions can be equal, so all of them are written again when needed. */
  function up() {
    const order = siblings.slice();
    [order[at - 1], order[at]] = [order[at]!, order[at - 1]!];
    order.forEach((s, i) => { if (s.position !== i + 1) change.mutate({ id: s.id, patch: { position: i + 1 } }, { onError: failed }); });
    close();
  }

  return (
    <>
      <SheetHead title={part ? 'Edit part' : `New for ${audience}`}>
        {part && at > 0 && <button type="button" className="ic" aria-label="Move up in the day" title="Move up in the day" onClick={up}><Icon name="up" /></button>}
        {part && <button type="button" className="ic" aria-label="Copy to the next day" title="Copy to the next day" disabled={saveDay.isPending} onClick={copy}><Icon name="copy" /></button>}
        {part && <button type="button" className="ic" aria-label="Delete" title="Delete" disabled={archive.isPending} onClick={remove}><Icon name="trash" /></button>}
      </SheetHead>
      <form onSubmit={(e) => { e.preventDefault(); save(part?.id ?? null, draft(), `${weekday(day)} is saved for ${audience}`); }}>
        {part && (
          <p className="muted detail">
            For {audience}. {only && <Link to="/day" search={{ day: part.day, who: only.id }} className="see small">Change it only for {only.name}</Link>}
          </p>
        )}
        <PartFields value={value} fresh={!part} onChange={setValue} />
        <fieldset className="pickday"><legend>Day</legend>
          {days.map((d) => <button key={d} type="button" aria-pressed={d === day} aria-label={weekday(d)} onClick={() => setValue((old) => ({ ...old, day: d }))}><small>{shortWeekday(d)}</small><b>{dayNumber(d)}</b></button>)}
        </fieldset>
        {saveDay.isError && <p className="alert detail" role="alert">{explain(saveDay.error)}</p>}
        <button className="btn wide tall pinned" disabled={saveDay.isPending || isEmpty(value)}>{saveDay.isPending ? 'Saving' : 'Save'}</button>
      </form>
    </>
  );
}
