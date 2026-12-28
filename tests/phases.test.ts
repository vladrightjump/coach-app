import { expect, it } from 'vitest';
import { focusLine, focusOn, lastDayOf, overlaps, phaseLine, phaseOn, toGo, weekIn, type Phase } from '../src/lib/phases.ts';

const phase = (more: Partial<Phase> = {}): Phase => ({ id: 'x', user_id: null, team_id: 'a', name: 'Build', first_day: '2027-01-04', last_day: '2027-01-31', focus: { 1: ['strength'], 3: ['run', 'core'] }, ...more });
const teams = [{ id: 'a', people: ['dan', 'eva'] }];

it('four weeks from a Monday end on a Sunday', () => {
  expect([lastDayOf('2027-01-04', 4), lastDayOf('2027-01-06', 1)]).toEqual(['2027-01-31', '2027-01-12']);
});
it('says which week it is', () => {
  expect(['2027-01-04', '2027-01-10', '2027-01-11', '2027-01-31'].map((d) => phaseLine(phase(), d))).toEqual(['Build, week 1 of 4', 'Build, week 1 of 4', 'Build, week 2 of 4', 'Build, week 4 of 4']);
  // From a Wednesday, the weeks are still the ones of the calendar.
  expect(weekIn(phase({ first_day: '2027-01-06' }), '2027-01-11')).toEqual({ week: 2, of: 4 });
  expect(phaseLine(phase({ last_day: '2027-01-10' }), '2027-01-05')).toBe('Build');
});
it("shows a person's own phase in place of their team's", () => {
  const [own, team] = [phase({ id: 'own', user_id: 'dan', team_id: null, last_day: '2027-01-17' }), phase({ id: 'team' })];
  const on = (user_id: string | null, team_id: string | null, day = '2027-01-05') => phaseOn([team, own], { user_id, team_id }, day, teams)?.id ?? null;
  expect([on('dan', null), on('eva', null), on('out', null), on(null, 'a'), on(null, 'b'), on(null, null)]).toEqual(['own', 'team', null, 'team', null, null]);
  expect([on('dan', null, '2027-01-18'), on('dan', null, '2027-02-01')]).toEqual(['team', null]);
});
it('counts to the goal day', () => {
  const to = (day: string | null, goal?: string) => toGo(day, '2027-01-04', goal);
  expect([to('2027-03-29'), to('2027-03-08', 'HYROX Bucharest'), to('2027-01-04'), to('2027-01-05'), to('2027-01-16'), to('2027-01-03'), to(null)]).toEqual(['12 weeks to go', '9 weeks to HYROX Bucharest', 'Today', '1 day to go', '12 days to go', '', '']);
});
it('knows the focus of a day', () => {
  expect([focusOn(phase(), '2027-01-06'), focusOn(phase(), '2027-01-07'), focusOn(phase(), '2027-02-03'), focusOn(null, '2027-01-06')]).toEqual([['run', 'core'], [], [], []]);
  expect([focusLine(phase(), '2027-01-04'), focusLine(phase(), '2027-01-06'), focusLine(phase(), '2027-01-07')]).toEqual(['Strength', 'Run, core', '']);
});
it('finds a phase in the way before it is saved', () => {
  const all = [phase()];
  const next = phase({ id: 'y', first_day: '2027-01-31', last_day: '2027-02-10' });
  expect(overlaps(all, next)?.id).toBe('x');
  expect([overlaps(all, { ...next, first_day: '2027-02-01' }), overlaps(all, { ...next, team_id: 'b' }), overlaps(all, phase())]).toEqual([null, null, null]);
});
