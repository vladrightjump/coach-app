import { useState } from 'react';
import { canRank, hasAnswer, loggedText } from '../lib/scores.ts';
import { useLog } from '../lib/training.ts';
import type { Unit } from '../lib/units.ts';
import { titleOf, type Part, type PartLog } from '../lib/workout.ts';
import { Sheet, SheetHead, useClose } from '../ui/Sheet.tsx';
import { useToast } from '../ui/Toast.tsx';

type Props = { part: Part; log: PartLog; unit: Unit; /** They logged sets or tests in it. Those stay. */ sets: boolean; className?: string; /** Takes back that it is done. */ onUndo: () => void };

/** Takes back that a section is done. A result of the whole section goes with it, and so do the cheers for it, so that is asked first. */
export function NotDone({ part, log, unit, sets, className = 'see small', onUndo }: Props) {
  const [asking, setAsking] = useState(false);
  const save = useLog(log.user_id);
  const toast = useToast();
  const title = titleOf(part);
  function tap() {
    if (hasAnswer(log)) return setAsking(true);
    onUndo();
    toast({ text: `${title} isn't done any more.${sets ? ' What you logged stays.' : ''}`, undo: () => save({ table: 'part_logs', kind: 'save', row: { ...log } }) });
  }
  return (
    <>
      <button type="button" className={className} onClick={tap}>Not done yet</button>
      {asking && (
        <Sheet label="Take back your result?" className={`card ${part.kind}`} onClose={() => setAsking(false)}>
          <SheetHead title="Take back your result?" />
          <Ask words={`${loggedText(log, unit) || 'What you filled in'} goes away${part.user_id === null && canRank(part.score) ? ' with the cheers for it' : ''}, and ${title} isn't done any more.${sets ? ' Your sets stay.' : ''}`} onUndo={onUndo} />
        </Sheet>
      )}
    </>
  );
}
function Ask({ words, onUndo }: { words: string; onUndo: () => void }) {
  const close = useClose();
  return (
    <div className="stack">
      <p>{words}</p>
      <button type="button" className="btn wide tall" onClick={close}>Keep my result</button>
      <button type="button" className="btn quiet wide" onClick={() => { close(); onUndo(); }}>Take it back</button>
    </div>
  );
}
