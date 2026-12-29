import { expect, it } from 'vitest';
import { addMonths, daysBetween, monthOf } from '../src/lib/days.ts';
import { changeOf, loadOf, loadsOn, totalOf } from '../src/lib/load.ts';

const part = (effort: number | null, minutes: number | null, day = '2026-12-28') => ({ effort, minutes, day, format: null, score: 'done' as const });

it('multiplies effort by minutes', () => {
  expect(loadOf(part(8, 20))).toBe(160);
  expect(loadOf(part(8, null))).toBeNull();
  expect(loadOf(part(null, 20))).toBeNull();
});
it('uses the length of the format when a section has no minutes', () => {
  expect(loadOf({ ...part(7, null), format: { type: 'emom', every: 1, minutes: 12 } })).toBe(84);
});
it('adds up days and the week, and leaves days without a load empty', () => {
  const loads = loadsOn([part(8, 20), part(2, 10), part(5, null, '2026-12-29')], ['2026-12-28', '2026-12-29', '2026-12-30']);
  expect(loads).toEqual([180, null, null]);
  expect(totalOf(loads)).toBe(180);
  expect(totalOf([null, null])).toBeNull();
});
it('compares with the week before', () => {
  expect(changeOf(112, 100)).toBe('12% more than the week before');
  expect(changeOf(80, 100)).toBe('20% less than the week before');
  expect(changeOf(100, 100)).toBe('the same as the week before');
  expect(changeOf(100, null)).toBe('');
});
it('lays a month out in whole weeks', () => {
  const february = monthOf('2027-02-10');
  expect(february).toHaveLength(4);
  expect([february[0]![0], february[3]![6]]).toEqual(['2027-02-01', '2027-02-28']);
  expect(monthOf('2026-12-28').at(-1)!.at(-1)).toBe('2027-01-03');
});
it('stays inside a shorter month and counts days over the change of the clocks', () => {
  expect(addMonths('2027-01-31', 1).slice(0, 7)).toBe('2027-02');
  expect(addMonths('2026-12-28', 1).slice(0, 7)).toBe('2027-01');
  expect(daysBetween('2027-03-27', '2027-03-29')).toBe(2);
});
