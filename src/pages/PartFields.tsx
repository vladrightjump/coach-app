import { useState } from 'react';
import { useLibrary } from '../lib/data.ts';
import { KINDS, type Kind } from '../lib/types.ts';
import { toKg, toUnit, UNIT_NAMES } from '../lib/units.ts';
import { itemFrom, type Item, type PartDraft } from '../lib/workout.ts';
import { ExerciseSearch } from '../ui/ExerciseSearch.tsx';
import { Icon } from '../ui/Icon.tsx';
import { KindPicker } from '../ui/KindPicker.tsx';
import { Stepper } from '../ui/Roll.tsx';
import { Toggle } from '../ui/Segment.tsx';
import { useMember } from './Shell.tsx';

export const MINUTES: Record<Kind, number> = { warm_up: 10, strength: 20, engine: 20, easy: 30 };
const number = (text: string, max: number): number | null => {
  const n = Number(text.replace(',', '.'));
  return text.trim() && Number.isFinite(n) && n > 0 ? Math.min(max, n) : null;
};
const whole = (max: number) => (text: string) => {
  const n = number(text, max);
  return n && Math.max(1, Math.round(n));
};
/** What a part is called until the coach names it. */
export const autoName = (d: Pick<PartDraft, 'kind' | 'items'>) => (d.kind === 'strength' && d.items[0] ? d.items[0].name : KINDS.find((k) => k.id === d.kind)!.name);
export const isEmpty = (d: PartDraft) => !d.items.length && !d.note.trim() && !d.name.trim();
export const finished = (d: PartDraft): PartDraft => ({ ...d, name: d.name.trim() || autoName(d), note: d.note.trim() });

type Change = (change: (old: PartDraft) => PartDraft) => void;
/** Everything a coach fills in for one part. Used for a single part and for a whole day. */
export function PartFields({ value, fresh, onChange }: { value: PartDraft; fresh: boolean; onChange: Change }) {
  const me = useMember();
  const { data: library = [], isPending } = useLibrary(me.workspaceId);
  const byId = new Map(library.map((e) => [e.id, e]));
  const set = (patch: Partial<PartDraft>) => onChange((old) => ({ ...old, ...patch }));
  const items = (change: (all: Item[]) => Item[]) => onChange((old) => ({ ...old, items: change(old.items) }));
  const patch = (id: string, p: Partial<Item>) => items((all) => all.map((i) => (i.id === id ? { ...i, ...p } : i)));
  return (
    <>
      <KindPicker start={value.kind} onChange={(kind) => onChange((old) => ({ ...old, kind, ...(fresh ? { minutes: old.minutes === MINUTES[old.kind] ? MINUTES[kind] : old.minutes } : {}) }))} />
      <ExerciseSearch unit={me.settings.unit} library={library} label="Add an exercise" hint={isPending ? 'Loading your exercises' : 'You can type sets, reps and load in the same line'} create={{ ws: me.workspaceId, kind: value.kind }}
        onPick={(e, line) => items((all) => (all.length < 30 ? [...all, itemFrom(e, line)] : all))} />
      {value.items.length > 0 && (
        <ul className="items">
          {value.items.map((i, n) => {
            const weighted = i.kg !== null || i.pct !== null || (byId.get(i.exercise_id)?.measure ?? 'weight_reps') === 'weight_reps';
            return (
              <li key={i.id}>
                <div className="item-top">
                  <b>{i.name}</b>
                  {n > 0 && <button type="button" className="ic" aria-label={`Move ${i.name} up`} onClick={() => items((all) => all.with(n - 1, all[n]!).with(n, all[n - 1]!))}><Icon name="up" size={20} /></button>}
                  <button type="button" className="ic" aria-label={`Remove ${i.name}`} onClick={() => items((all) => all.filter((x) => x.id !== i.id))}><Icon name="x" size={20} /></button>
                </div>
                <div className="boxes">
                  <Box label="Sets" value={i.sets} read={whole(50)} onValue={(sets) => patch(i.id, { sets })} />
                  <Box label="Reps" text value={i.reps} read={(t) => t.slice(0, 40)} onValue={(reps) => patch(i.id, { reps })} />
                  {weighted && <Load item={i} onChange={(p) => patch(i.id, p)} />}
                  {i.sets && i.sets > 1 && <Box label="Rest, s" value={i.rest} read={whole(1800)} onValue={(rest) => patch(i.id, { rest })} />}
                </div>
                {i.pct !== null && (
                  <label className="of-best">
                    <span className="between detail"><span className="muted">Of their best</span><b>{i.pct}%</b></span>
                    <span className="track"><span style={{ width: `${Math.min(100, (i.pct / 110) * 100)}%` }} /><input type="range" aria-label={`${i.name}, percent of their best`} min={30} max={110} step={2.5} value={i.pct} onChange={(e) => patch(i.id, { pct: e.target.valueAsNumber })} /></span>
                  </label>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <label className="field">Notes<textarea className="in" value={value.note} onChange={(e) => set({ note: e.target.value })} maxLength={4000} placeholder={'3 rounds\n1 min rest between them'} style={{ minHeight: 96 }} /></label>
      <label className="field">Name<input className="in" value={value.name} onChange={(e) => set({ name: e.target.value })} placeholder={autoName(value)} maxLength={80} autoComplete="off" /></label>
      <div className="between"><b>Minutes</b><Stepper label="minutes" value={value.minutes ?? 0} onChange={(v) => set({ minutes: Math.round(v) || null })} step={5} min={0} max={600} /></div>
      <Toggle label="They log their time" checked={value.score === 'time'} onChange={(on) => set({ score: on ? 'time' : 'done' })} />
    </>
  );
}

type BoxProps<T> = { label: string; value: T; read: (text: string) => T; onValue: (value: T) => void; text?: boolean };
function Box<T extends string | number | null>({ label, value, read, onValue, text = false }: BoxProps<T>) {
  const [typed, setTyped] = useState('');
  // Keeps what is typed, such as "62," on the way to 62,5, until the value changes in another way.
  const shown = read(typed) === value ? typed : String(value ?? '');
  return (
    <label><small>{label}</small><input type="text" inputMode={text ? 'text' : 'decimal'} autoCapitalize="none" autoComplete="off" value={shown} onFocus={(e) => e.target.select()} onChange={(e) => { setTyped(e.target.value); onValue(read(e.target.value)); }} /></label>
  );
}

function Load({ item, onChange }: { item: Item; onChange: (p: Partial<Item>) => void }) {
  const mine = useMember().settings.unit;
  const [by, setBy] = useState<'pct' | 'kg'>(item.kg !== null ? 'kg' : 'pct');
  return (
    <div className="load">
      {by === 'pct'
        ? <Box key="pct" label="Load" value={item.pct} read={(t) => number(t, 150)} onValue={(pct) => onChange({ pct, kg: null })} />
        : <Box key="kg" label="Load" value={item.kg === null ? null : toUnit(item.kg, mine)} read={(t) => number(t, toUnit(1000, mine))} onValue={(v) => onChange({ pct: null, kg: v === null ? null : toKg(v, mine) })} />}
      <button type="button" aria-label={by === 'pct' ? `Percent of their best. Change to ${UNIT_NAMES[mine]}` : `${UNIT_NAMES[mine].replace(/^./, (c) => c.toUpperCase())}. Change to percent of their best`}
        onClick={() => { onChange({ pct: null, kg: null }); setBy(by === 'pct' ? 'kg' : 'pct'); }}>
        {by === 'pct' ? '%' : mine}
      </button>
    </div>
  );
}
