import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import type { Person, Team } from '../lib/data.ts';
import { addDays, daysBetween, weekday } from '../lib/days.ts';
import { explain } from '../lib/errors.ts';
import { loosen, type Target } from '../lib/spread.ts';
import { draftOf, loggedOf, usePartActions, type DaySave } from '../lib/training.ts';
import { titleOf, type Part } from '../lib/workout.ts';
import { Icon } from '../ui/Icon.tsx';
import { useToast } from '../ui/Toast.tsx';
import { Said, SendSheet } from './SendSheet.tsx';
import { SaveTemplate } from './TemplatesSheet.tsx';
import { useMember } from './Shell.tsx';

/** How long a finger holds a section to tick it. */
const HOLD = 450;

/** Sections that are ticked. Nothing is ticked when `on` is null. */
export function useTicks() {
  const [on, setOn] = useState<Set<string> | null>(null);
  const flip = (ids: string[]) => setOn((old) => {
    const next = new Set(old);
    const all = ids.every((id) => next.has(id));
    for (const id of ids) if (all) next.delete(id); else next.add(id);
    return next;
  });
  const timer = useRef(0);
  const held = useRef(false);
  useEffect(() => () => clearTimeout(timer.current), []);
  /** While ticking, a tap on a card ticks it instead of opening it. On a phone, holding a card starts it. */
  const card = (id: string, phone: boolean) => ({
    onClickCapture: (e: MouseEvent) => {
      if (!on && !held.current) return;
      e.preventDefault();
      e.stopPropagation();
      if (!held.current) flip([id]);
      held.current = false;
    },
    ...(phone && {
      onPointerDown: (e: PointerEvent) => {
        held.current = false;
        if (on || e.pointerType === 'mouse') return;
        clearTimeout(timer.current);
        timer.current = window.setTimeout(() => { held.current = true; flip([id]); }, HOLD);
      },
      onPointerMove: () => clearTimeout(timer.current),
      onPointerUp: () => clearTimeout(timer.current),
      onPointerCancel: () => clearTimeout(timer.current),
      onContextMenu: (e: MouseEvent) => e.preventDefault(),
    }),
  });
  return { on, flip, card, start: () => setOn(new Set()), stop: () => setOn(null) };
}
export type Ticks = ReturnType<typeof useTicks>;

type Props = { chosen: Part[]; to: Target; members: Person[]; teams: Team[]; nextPosition: (day: string) => number; onStop: () => void };
/** What can be done with the ticked sections. */
export function SelectionBar({ chosen, to, members, teams, nextPosition, onStop }: Props) {
  const me = useMember();
  const toast = useToast();
  const { saveDay } = usePartActions(me.workspaceId);
  const [open, setOpen] = useState<'copy' | 'move' | 'keep' | null>(null);
  const first = chosen.map((p) => p.day).toSorted()[0];
  const count = chosen.length === 1 ? '1 section' : `${chosen.length} sections`;
  /** While someone's plan is open, the shared sections in it belong to everyone. */
  const theirs = chosen.every((p) => p.user_id === to.user_id && p.team_id === to.team_id);
  const failed = (e: unknown) => toast({ text: explain(e) });
  const undo = (back: DaySave) => () => void saveDay.mutateAsync(back).catch(failed);

  function remove() {
    const ids = chosen.map((p) => p.id);
    saveDay.mutate({ hide: ids }, { onError: failed, onSuccess: () => { toast({ text: `${count} deleted`, undo: undo({ show: ids }) }); onStop(); } });
  }
  async function move(day: string) {
    const by = daysBetween(first!, day);
    if (!by) return onStop();
    const fixed = chosen.filter((p) => p.own_day);
    if (fixed.length) throw new Said(`${fixed.map(titleOf).join(', ')} can't move, because that day is different for one person.`);
    const logged = await loggedOf(chosen.map((p) => p.id));
    const stuck = chosen.filter((p) => logged.has(p.id));
    if (stuck.length) throw new Said(`Someone already logged ${stuck.map((p) => `${titleOf(p)} on ${weekday(p.day)}`).join(' and ')}, so nothing moved. Untick it, or copy instead.`);
    const used = new Map<string, number>();
    const parts = chosen.toSorted((a, b) => a.day.localeCompare(b.day) || a.position - b.position).map((p) => {
      const to = addDays(p.day, by);
      const position = used.get(to) ?? nextPosition(to);
      used.set(to, position + 1);
      return { id: p.id, draft: { ...draftOf(p), day: to, position } };
    });
    await saveDay.mutateAsync({ parts });
    toast({ text: `${count} moved`, undo: undo({ parts: chosen.map((p) => ({ id: p.id, draft: draftOf(p) })) }) });
    onStop();
  }
  return (
    <>
      <div className="ticked" role="region" aria-label="Ticked sections">
        <b aria-live="polite">{chosen.length ? count : 'Tick sections or days'}</b>
        <div>
          <button type="button" className="btn" disabled={!chosen.length} onClick={() => setOpen('copy')}><Icon name="copy" size={20} />Copy to</button>
          <button type="button" className="btn quiet" disabled={!chosen.length || !theirs} onClick={() => setOpen('move')}>Move</button>
          <button type="button" className="btn quiet" disabled={!chosen.length} onClick={() => setOpen('keep')}>Save as template</button>
          <button type="button" className="btn quiet alert" disabled={!chosen.length || !theirs || saveDay.isPending} onClick={remove}>Delete</button>
          <button type="button" className="ic" aria-label="Stop ticking" onClick={onStop}><Icon name="x" /></button>
        </div>
        {!theirs && chosen.length > 0 && <p className="muted detail">Shared sections can be copied here. Move or delete them in the plan they belong to.</p>}
      </div>
      {open === 'keep' && first && <SaveTemplate parts={loosen(chosen, first)} name={chosen.length === 1 ? titleOf(chosen[0]!) : ''} onClose={() => setOpen(null)} />}
      {(open === 'copy' || open === 'move') && first && (
        <SendSheet title={open === 'copy' ? `Copy ${count}` : `Move ${count}`} sections={loosen(chosen, first)} first={first} to={to} members={members} teams={teams} move={open === 'move' ? move : undefined}
          onSent={(said, back) => { toast({ text: said, undo: undo(back) }); onStop(); }} onClose={() => setOpen(null)} />
      )}
    </>
  );
}
