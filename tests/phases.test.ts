import { describe, expect, it } from 'vitest';
import { weekOf } from '../src/lib/days.ts';
import { aimOf, focusLine, focusOn, focusWords, goalIn, lastDayOf, lengthOf, nextFirst, overlaps, phaseLine, phaseOn, runsOf, runWords, sayPhase, toGo, weekIn, wordsOf, type Phase } from '../src/lib/phases.ts';

const phase = (more: Partial<Phase> = {}): Phase => ({ id: 'x', user_id: null, team_id: 'a', name: 'Build', first_day: '2027-01-04', last_day: '2027-01-31', focus: { 1: ['strength'], 3: ['run', 'core'] }, ...more });
const teams = [{ id: 'a', people: ['dan', 'eva'] }];

it('ends on the Sunday of its last week, so the weeks it counts are the ones that were asked for', () => {
  expect([lastDayOf('2027-01-04', 4), lastDayOf('2027-01-06', 1), lastDayOf('2027-01-06', 4)]).toEqual(['2027-01-31', '2027-01-10', '2027-01-31']);
  for (const first_day of ['2027-01-04', '2027-01-06', '2027-01-10']) expect(lengthOf(phase({ first_day, last_day: lastDayOf(first_day, 4) }))).toBe(4);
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

describe('a week with phases', () => {
  const days = weekOf('2027-01-27');
  // Build stops on Wednesday, and Taper goes on from Thursday.
  const [build, taper] = [phase({ last_day: '2027-01-27', weekly_load: 1500 }), phase({ id: 'y', name: 'Taper', first_day: '2027-01-28', last_day: '2027-02-07', weekly_load: 800 })];
  const on = (...all: Phase[]) => (day: string) => phaseOn(all, { user_id: null, team_id: 'a' }, day);
  it('has a line for each phase over the days it covers', () => {
    const runs = (...all: Phase[]) => runsOf(days, on(...all)).map((r) => [r.phase.name, r.at, r.days, runWords(r, days)]);
    expect(runs(build, taper)).toEqual([['Build', 0, 3, 'until Wednesday'], ['Taper', 3, 4, 'from Thursday']]);
    expect(runs(phase())).toEqual([['Build', 0, 7, '']]);
    expect(runs(phase({ first_day: '2027-01-26', last_day: '2027-01-28' }))).toEqual([['Build', 1, 3, 'Tuesday to Thursday']]);
    expect(runs(phase({ first_day: '2027-01-26', last_day: '2027-01-26' }))).toEqual([['Build', 1, 1, 'on Tuesday']]);
    expect(runs()).toEqual([]);
  });
  it('has the aim of the phase that most of its days are in', () => {
    expect([aimOf(days, on(build, taper)), aimOf(days, on(build)), aimOf(days, on(taper)), aimOf(days, on(phase())), aimOf(days, on())]).toEqual([800, null, 800, null, null]);
  });
  it('counts to the goal from the shown week', () => {
    const at = (goal_day: string | null, now = '2027-01-04') => goalIn(days, { goal: 'HYROX', goal_day }, now);
    expect([at('2027-03-29'), at('2027-03-29', '2027-01-27'), at('2027-01-30'), at('2027-01-30', '2027-01-30'), at('2027-01-20'), at(null)]).toEqual(['9 weeks to HYROX', '9 weeks to HYROX', 'HYROX on Saturday', 'Today', '', '']);
  });
});
it('says what the day of a client is for', () => {
  expect([focusWords(phase(), '2027-01-04', '2027-01-04'), focusWords(phase(), '2027-01-06', '2027-01-04'), focusWords(phase(), '2027-01-07', '2027-01-07')]).toEqual(['Today is strength', 'Wednesday is run, core', '']);
});
it('reads the words of a day', () => {
  expect([wordsOf(' run,  wall balls ,,'), wordsOf(''), wordsOf('a, b, c, d')]).toEqual([['run', 'wall balls'], [], ['a', 'b', 'c', 'd']]);
});
it('starts the next phase after the last one', () => {
  expect([nextFirst([], '2027-01-06'), nextFirst([phase()], '2027-01-06'), nextFirst([phase()], '2027-03-10')]).toEqual(['2027-01-04', '2027-02-01', '2027-03-08']);
});
it('says when a phase is', () => {
  expect([sayPhase(phase(), '2027-01-12'), sayPhase(phase(), '2026-12-01'), sayPhase(phase({ last_day: '2027-01-10' }), '2027-03-01')]).toEqual(['4 Jan to 31 Jan, now in week 2 of 4', '4 Jan to 31 Jan, 4 weeks', '4 Jan to 10 Jan, 1 week']);
});
