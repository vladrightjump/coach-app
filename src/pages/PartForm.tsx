import { useState } from 'react';
import { useLibrary } from '../lib/data.ts';
import { addDays, dayNumber, shortWeekday, weekday } from '../lib/days.ts';
import { explain } from '../lib/errors.ts';
import { usePartActions } from '../lib/training.ts';
import { KINDS, type Kind } from '../lib/types.ts';
import { itemFrom, newId, type Item, type Part, type PartDraft } from '../lib/workout.ts';
import { ExerciseSearch } from '../ui/ExerciseSearch.tsx';
import { Icon } from '../ui/Icon.tsx';
import { KindPicker } from '../ui/KindPicker.tsx';
import { Stepper } from '../ui/Roll.tsx';
import { Sheet, SheetHead, useClose } from '../ui/Sheet.tsx';
import { useToast } from '../ui/Toast.tsx';

type Props = {
  ws: string;
  part: Part | null;
  day: string;
  days: string[];
  /** Who a new part is for. A saved part keeps its own. */
  target: Pick<Part, 'user_id' | 'team_id'>;
  audience: string;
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

const MINUTES: Record<Kind, number> = { warm_up: 10, strength: 20, engine: 20, easy: 30 };
const number = (text: string, max: number): number | null => {
  const n = Number(text.replace(',', '.'));
  return text.trim() && Number.isFinite(n) && n > 0 ? Math.min(max, n) : null;
};

function Fields({ ws, part, day: startDay, days, target, audience, siblings, nextPosition }: Props) {
  const { data: library = [], isPending } = useLibrary(ws);
  const { save, change, archive } = usePartActions(ws);
  const close = useClose();
  const toast = useToast();
  const [kind, setKind] = useState<Kind>(part?.kind ?? 'strength');
  const [name, setName] = useState(part?.name ?? '');
  const [items, setItems] = useState<Item[]>(part?.items ?? []);
  const [note, setNote] = useState(part?.note ?? '');
  const [minutes, setMinutes] = useState(part ? part.minutes : MINUTES.strength);
  const [timed, setTimed] = useState(part?.score === 'time');
  const [day, setDay] = useState(startDay);
  const byId = new Map(library.map((e) => [e.id, e]));
  const autoName = kind === 'strength' && items[0] ? items[0].name : KINDS.find((k) => k.id === kind)!.name;
  const failed = (e: unknown) => toast({ text: explain(e) });

  const patch = (id: string, p: Partial<Item>) => setItems((all) => all.map((i) => (i.id === id ? { ...i, ...p } : i)));
  const lift = (at: number) => setItems((all) => all.with(at - 1, all[at]!).with(at, all[at - 1]!));
  const draft = (): PartDraft => ({
    user_id: target.user_id,
    team_id: target.team_id,
    day,
    position: part && day === part.day ? part.position : nextPosition(day),
    kind,
    name: name.trim() || autoName,
    note: note.trim(),
    minutes,
    score: timed ? 'time' : 'done',
    items,
  });
  function remove() {
    if (!part) return;
    archive.mutate({ id: part.id, archived: true }, {
      onSuccess: () => {
        toast({ text: `${part.name} deleted`, undo: () => archive.mutate({ id: part.id, archived: false }, { onError: failed }) });
        close();
      },
      onError: failed,
    });
  }
  function copy() {
    const next = addDays(day, 1);
    save.mutate({ id: null, draft: { ...draft(), day: next, position: nextPosition(next), items: items.map((i) => ({ ...i, id: newId() })) } }, {
      onSuccess: () => { toast({ text: `Copied to ${weekday(next)}` }); close(); },
    });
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
        {part && <button type="button" className="ic" aria-label="Copy to the next day" title="Copy to the next day" disabled={save.isPending} onClick={copy}><Icon name="copy" /></button>}
        {part && <button type="button" className="ic" aria-label="Delete" title="Delete" disabled={archive.isPending} onClick={remove}><Icon name="trash" /></button>}
      </SheetHead>
      <form onSubmit={(e) => { e.preventDefault(); save.mutate({ id: part?.id ?? null, draft: draft() }, { onSuccess: close }); }}>
        {part && <p className="muted detail">For {audience}</p>}
        <KindPicker start={kind} onChange={(k) => { setKind(k); if (!part && minutes === MINUTES[kind]) setMinutes(MINUTES[k]); if (!part) setTimed(false); }} />
        <ExerciseSearch library={library} label="Add an exercise" hint={isPending ? 'Loading your exercises' : 'You can type sets, reps and load in the same line'} create={{ ws, kind }}
          onPick={(e, line) => setItems((all) => (all.length < 30 ? [...all, itemFrom(e, line)] : all))} />
        {items.length > 0 && (
          <ul className="items">
            {items.map((i, n) => {
              const weighted = i.kg !== null || i.pct !== null || (byId.get(i.exercise_id)?.measure ?? 'weight_reps') === 'weight_reps';
              return (
                <li key={i.id}>
                  <div className="item-top">
                    <b>{i.name}</b>
                    {n > 0 && <button type="button" className="ic" aria-label={`Move ${i.name} up`} onClick={() => lift(n)}><Icon name="up" size={20} /></button>}
                    <button type="button" className="ic" aria-label={`Remove ${i.name}`} onClick={() => setItems((all) => all.filter((x) => x.id !== i.id))}><Icon name="x" size={20} /></button>
                  </div>
                  <div className="boxes">
                    <Box label="Sets" value={i.sets} onValue={(t) => patch(i.id, { sets: number(t, 50) && Math.max(1, Math.round(number(t, 50)!)) })} />
                    <Box label="Reps" text value={i.reps} onValue={(t) => patch(i.id, { reps: t.slice(0, 40) })} />
                    {weighted && <Load item={i} onChange={(p) => patch(i.id, p)} />}
                    {i.sets && i.sets > 1 && <Box label="Rest, s" value={i.rest} onValue={(t) => patch(i.id, { rest: number(t, 1800) && Math.round(number(t, 1800)!) })} />}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <label className="field">Notes<textarea className="in" value={note} onChange={(e) => setNote(e.target.value)} maxLength={4000} placeholder={'3 rounds\n1 min rest between them'} style={{ minHeight: 96 }} /></label>
        <label className="field">Name<input className="in" value={name} onChange={(e) => setName(e.target.value)} placeholder={autoName} maxLength={80} autoComplete="off" /></label>
        <div className="between"><b>Minutes</b><Stepper label="minutes" value={minutes ?? 0} onChange={(v) => setMinutes(Math.round(v) || null)} step={5} min={0} max={600} /></div>
        <label className="between toggle"><b>They log their time</b><input type="checkbox" role="switch" checked={timed} onChange={(e) => setTimed(e.target.checked)} /></label>
        <fieldset className="pickday"><legend>Day</legend>
          {days.map((d) => <button key={d} type="button" aria-pressed={d === day} aria-label={weekday(d)} onClick={() => setDay(d)}><small>{shortWeekday(d)}</small><b>{dayNumber(d)}</b></button>)}
        </fieldset>
        {save.isError && <p className="alert detail" role="alert">{explain(save.error)}</p>}
        <button className="btn wide tall pinned" disabled={save.isPending || (!items.length && !note.trim() && !name.trim())}>{save.isPending ? 'Saving' : 'Save'}</button>
      </form>
    </>
  );
}

function Box({ label, value, onValue, text = false }: { label: string; value: string | number | null; onValue: (text: string) => void; text?: boolean }) {
  // Keeps what is typed, such as "62," on the way to 62,5.
  const [typed, setTyped] = useState(value === null ? '' : String(value));
  return (
    <label><small>{label}</small><input type="text" inputMode={text ? 'text' : 'decimal'} autoCapitalize="none" autoComplete="off" value={typed} onFocus={(e) => e.target.select()} onChange={(e) => { setTyped(e.target.value); onValue(e.target.value); }} /></label>
  );
}

function Load({ item, onChange }: { item: Item; onChange: (p: Partial<Item>) => void }) {
  const [unit, setUnit] = useState<'pct' | 'kg'>(item.kg !== null ? 'kg' : 'pct');
  const max = { pct: 150, kg: 1000 };
  return (
    <div className="load">
      <Box key={unit} label="Load" value={item[unit]} onValue={(t) => onChange({ pct: null, kg: null, [unit]: number(t, max[unit]) })} />
      <button type="button" aria-label={unit === 'pct' ? 'Percent of their best. Change to kilograms' : 'Kilograms. Change to percent of their best'}
        onClick={() => { onChange({ pct: null, kg: null }); setUnit(unit === 'pct' ? 'kg' : 'pct'); }}>
        {unit === 'pct' ? '%' : 'kg'}
      </button>
    </div>
  );
}
