import { usePhone } from '../../lib/device.ts';
import { toKg, toUnit, UNIT_NAMES } from '../../lib/units.ts';
import { MOST_LOAD, type Load, type SetBy } from '../../lib/workout.ts';
import { Pick } from '../../ui/Pick.tsx';
import { useMember } from '../Shell.tsx';
import { Box, number } from './Box.tsx';

export type By = SetBy | 'none';
const NAMES: Record<By, string> = { pct: '% of best', kg: 'Kilograms', rpe: 'RPE', rir: 'RIR', body: '% of body weight', record: '% of another record', none: 'No weight' };
const HINTS: Record<By, string> = { pct: 'Each person gets their own weight', kg: 'The same for everyone', rpe: 'How hard it feels, 10 is the most', rir: 'Reps left at the end of the set', body: 'Each person gets their own weight', record: 'Each person gets their own', none: 'Only the reps count' };
/** The ways to say how heavy or how fast that fit an exercise. Without a weight only the pace is left. How hard it feels and a part of a record are about a set, so rounds and tests don't have them. */
export const waysOf = (loads: Load[], sets: boolean): By[] =>
  loads.length ? [...(loads.includes('pct') ? (['pct'] as const) : []), ...(sets ? (['record'] as const) : []), 'kg', ...(sets ? (['rpe', 'rir', 'body'] as const) : []), 'none'] : ['record', 'none'];
/** An exercise without weights has a pace, once it has a distance. */
export const wayName = (loads: Load[]) => (loads.length ? 'Weight' : 'Pace');

type LoadBoxProps = {
  /** Above the box. Empty when a row above already says it. */
  label: string;
  /** What a screen reader calls it, such as "Weight of set 2". */
  name: string;
  /** What its menu is about, such as "Weight of Back Squat". In a row of sets, which has less room, it is the same as the name. */
  menu?: string;
  by: By;
  load: number | null;
  ways: By[];
  /** What a part of a record counts from, in a few words. */
  of?: string;
  onChange: (by: By, load: number | null) => void;
  /** Asks which record it is a part of, also when it has one already. */
  onRecord: () => void;
};
/** How heavy: a number, and what it is a number of. */
export function LoadBox({ label, name, menu = name, by, load, ways, of, onChange, onRecord }: LoadBoxProps) {
  const mine = useMember().settings.unit;
  const max = by === 'none' ? 0 : by === 'kg' ? toUnit(MOST_LOAD.kg, mine) : MOST_LOAD[by];
  const tight = usePhone() && menu === name;
  const paced = !ways.includes('kg');
  const none = paced ? 'No pace' : 'No weight';
  const short: Record<By, string> = { pct: tight ? '%' : '% of best', kg: mine, rpe: 'RPE', rir: 'RIR', body: tight ? '% body' : '% of body', record: tight ? '% rec.' : of ? `% of ${of}` : '% of record', none };
  return (
    <div className="amount load-box">
      {by === 'none' ? <small aria-hidden="true">{label}</small> : <Box key={by} label={label} name={name} value={by === 'kg' && load !== null ? toUnit(load, mine) : load}
        read={(t) => (by === 'rir' && t.trim() === '0' ? 0 : number(t, max))} onValue={(v) => onChange(by, v !== null && by === 'kg' ? toKg(v, mine) : v)} />}
      <Pick label={`${menu} in`} value={by} options={ways.includes(by) ? ways : [by, ...ways]} names={{ ...NAMES, none, kg: UNIT_NAMES[mine].replace(/^./, (c) => c.toUpperCase()) }} hints={{ ...HINTS, none: paced ? 'Only how far or how long' : HINTS.none }} shown={short[by]} onPick={(next) => { if (next === 'record') onRecord(); else if (next !== by) onChange(next, null); }} />
    </div>
  );
}
