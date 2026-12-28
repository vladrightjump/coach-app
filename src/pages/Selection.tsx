import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import { addDays, daysBetween, monday, today, weekday } from '../lib/days.ts';
import { explain } from '../lib/errors.ts';
import { numberOf } from '../lib/programs.ts';
import { loosen, type Target } from '../lib/spread.ts';
import { draftOf, loggedOf, nextPlaces, usePartActions, type DaySave } from '../lib/training.ts';
import { many, titleOf, type Part } from '../lib/workout.ts';
import { ActionBar } from '../ui/ActionBar.tsx';
import { useToast } from '../ui/Toast.tsx';
import { setCopied } from './plan/copied.ts';
import { DaySheet } from './plan/DaySheet.tsx';
import type { Choice } from './plan/choices.ts';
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

/** Gives the focus to what takes the place of a button that goes away, once it is drawn. */
export const focusSoon = (where: string) => requestAnimationFrame(() => document.querySelector<HTMLElement>(where)?.focus({ preventScroll: true }));
/** "5 sections, 2 days", or whole weeks in a month. */
export function countOf(chosen: Part[], month: boolean) {
  const sections = many(chosen.length, 'section');
  if (month) return `${many(new Set(chosen.map((p) => monday(p.day))).size, 'week')}, ${sections}`;
  const days = new Set(chosen.map((p) => p.day)).size;
  return days > 1 ? `${sections}, ${days} days` : sections;
}

/** Moves and deletes sections of a program, where they aren't in anyone's plan yet. `by` is in days. */
export type InProgram = { length: number; move: (ids: Set<string>, by: number) => void; remove: (ids: Set<string>) => void };
type Props = { chosen: Part[]; /** Whole weeks are ticked. They start on their Monday, also when it is empty. */ month: boolean; to: Target; choices: Choice[]; program?: InProgram; onStop: () => void };
/** What can be done with the ticked sections. */
export function SelectionBar({ chosen, month, to, choices, program, onStop }: Props) {
  const me = useMember();
  const toast = useToast();
  const { saveDay } = usePartActions(me.workspaceId);
  const [open, setOpen] = useState<'send' | 'move' | 'keep' | null>(null);
  const earliest = chosen.map((p) => p.day).toSorted()[0];
  const first = earliest && month ? monday(earliest) : earliest;
  const count = many(chosen.length, 'section');
  /** While someone's plan is open, the shared sections in it belong to everyone. */
  const theirs = chosen.every((p) => p.user_id === to.user_id && p.team_id === to.team_id);
  const none = !chosen.length;
  const failed = (e: unknown) => toast({ text: explain(e) });
  const undo = (back: DaySave) => () => void saveDay.mutateAsync(back).catch(failed);

  function copy() {
    setCopied({ ws: me.workspaceId, sections: loosen(chosen, first!, true) });
    onStop();
    focusSoon('.paste');
  }
  function remove() {
    const ids = chosen.map((p) => p.id);
    if (program) return program.remove(new Set(ids));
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
    const next = await nextPlaces(me.workspaceId, day, addDays(day, daysBetween(first!, chosen.map((p) => p.day).toSorted().at(-1)!)));
    const used = new Map<string, number>();
    const parts = chosen.toSorted((a, b) => a.day.localeCompare(b.day) || a.position - b.position).map((p) => {
      const to = addDays(p.day, by);
      const position = used.get(to) ?? next(to);
      used.set(to, position + 1);
      return { id: p.id, draft: { ...draftOf(p), day: to, position } };
    });
    await saveDay.mutateAsync({ parts });
    toast({ text: `${count} moved`, undo: undo({ parts: chosen.map((p) => ({ id: p.id, draft: draftOf(p) })) }) });
    onStop();
  }
  return (
    <>
      <ActionBar label="Ticked sections" count={none ? 'Tick sections or days' : countOf(chosen, month)} stop="Stop ticking" onStop={onStop}
        note={!theirs && !none ? 'Shared sections can be copied or sent. Move or delete them in the plan they belong to.' : undefined}
        actions={[
          { name: 'Copy', icon: 'copy', disabled: none, onPick: copy },
          { name: 'Move', icon: 'right', disabled: none || !theirs, onPick: () => setOpen('move') },
          { name: 'Send to', icon: 'send', disabled: none, onPick: () => setOpen('send') },
          { name: 'Save', full: 'Save as a template', icon: 'library', disabled: none, onPick: () => setOpen('keep') },
          { name: 'Delete', icon: 'trash', disabled: none || !theirs || saveDay.isPending, onPick: remove },
        ]} />
      {open === 'keep' && first && <SaveTemplate kind={month ? 'week' : undefined} parts={loosen(chosen, first)} name={chosen.length === 1 ? titleOf(chosen[0]!) : ''} onClose={() => setOpen(null)} />}
      {open === 'move' && first && program && <DaySheet title={`Move ${count}`} button="Move here" length={program.length} start={numberOf(first)} onPick={async (n) => program.move(new Set(chosen.map((p) => p.id)), n - numberOf(first))} onClose={() => setOpen(null)} />}
      {(open === 'send' || (open === 'move' && !program)) && first && (
        <SendSheet verb={open === 'send' ? 'Send' : 'Move'} what={count} sections={loosen(chosen, first)} first={program ? today() : first} to={[]} choices={choices} move={open === 'move' ? move : undefined}
          onSent={(said, back) => { toast({ text: said, undo: undo(back) }); onStop(); }} onClose={() => setOpen(null)} />
      )}
    </>
  );
}
