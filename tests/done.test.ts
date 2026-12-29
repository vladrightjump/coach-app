// Finished, started or not yet, and the words about a person that a coach reads beside the plan.
import { describe, expect, it } from 'vitest';
import { countedIn, countOf, countText, didOf, setsText, type Results } from '../src/lib/done.ts';
import { labelsOf, peopleWith, type Label } from '../src/lib/labels.ts';
import { goalLine, timeOn, trainsOn, withTime } from '../src/lib/profile.ts';
import { within, type Message } from '../src/lib/social.ts';
import type { Exercise } from '../src/lib/types.ts';
import { ownDay, type Item, type Part, type SetLog } from '../src/lib/workout.ts';

const NOW = '2026-12-30';
const squat: Item = { id: 'i', exercise_id: 'e', name: 'Back Squat', sets: 4, reps: '5', pct: 80, kg: null, rest: null };
const part = (more: Partial<Part> = {}) => ({ id: 'p', day: NOW, user_id: null, team_id: null, items: [squat], own_day: false, ...more }) as Part;
const set = (user_id: string, set_no: number, item_id = 'i') => ({ part_id: 'p', user_id, set_no, item_id }) as SetLog;
const done = (...ids: string[]): Results => ({ logs: ids.map((user_id) => ({ part_id: 'p', user_id })), sets: [] });

describe('how a section went', () => {
  it('is started after two of four sets, and finished only when they said so', () => {
    const sets = [set('a', 1), set('a', 2)];
    expect(didOf(part(), 'a', { logs: [], sets }, NOW)).toBe('started');
    expect(didOf(part(), 'a', { ...done('a'), sets }, NOW)).toBe('done');
    expect(setsText(part(), 'a', [...sets, set('b', 1), set('a', 1, 'gone')], new Map([['e', { measure: 'weight_reps' } as Exercise]]))).toBe('2 of 4 sets');
    expect(setsText(part({ items: [] }), 'a', sets, new Map())).toBe('');
  });
  it('is missed only once the day is over', () => {
    expect(['2026-12-29', NOW, '2026-12-31'].map((day) => didOf(part({ day }), 'a', done(), NOW))).toEqual(['missed', 'open', 'open']);
  });
  it('counts everyone who has it', () => {
    const five = ['a', 'b', 'c', 'd', 'e'];
    const count = countOf(part(), five, { ...done('b', 'd', 'e'), sets: [set('c', 1)] }, {}, NOW);
    expect(countText(count)).toBe('3 of 5');
    expect(count.people.map((p) => p.id + p.did)).toEqual(['bdone', 'ddone', 'edone', 'cstarted', 'aopen']);
  });
  it('leaves out people with their own version of the day, and people outside the team', () => {
    const around = { teams: [{ id: 't', people: ['a', 'b'] }], ownDays: new Set([ownDay('b', NOW)]) };
    expect(countOf(part(), ['a', 'b', 'c'], done('a', 'b'), around, NOW)).toMatchObject({ done: 1, of: 2 });
    expect(countOf(part({ team_id: 't' }), ['a', 'b', 'c'], done(), around, NOW)).toMatchObject({ done: 0, of: 1 });
    expect(countOf(part({ user_id: 'b', own_day: true }), ['a', 'b', 'c'], done('b'), around, NOW)).toMatchObject({ done: 1, of: 1 });
    expect(countText({ done: 0, of: 0 })).toBe('');
  });
  it('waits for clients and for everyone in a team, and counts a coach who did it too', () => {
    const members = [{ user_id: 'coach', role: 'coach' as const }, { user_id: 'a', role: 'client' as const }, { user_id: 'b', role: 'client' as const }];
    expect(countedIn(part(), members, done('a'))).toEqual(['a', 'b']);
    expect(countedIn(part(), members, done('coach'))).toEqual(['coach', 'a', 'b']);
    expect(countedIn(part({ user_id: 'coach' }), members, done())).toEqual(['coach', 'a', 'b']);
    // The plan of a team counts only that team, also for sections of everyone.
    expect(countedIn(part(), members, done('a'), ['coach', 'b'])).toEqual(['coach', 'b']);
  });
});

it('finds the comments on one result', () => {
  const all = [{ id: '1', part_id: 'p', client_id: 'a' }, { id: '2', part_id: null, client_id: 'a' }, { id: '3', part_id: 'p', client_id: 'b' }] as Message[];
  expect(within(all, { part_id: 'p', client_id: 'a' }).map((m) => m.id)).toEqual(['1']);
});

it('picks everyone with one of the chosen labels once', () => {
  const labels: Label[] = [{ id: '1', name: 'At home', people: ['a', 'b'] }, { id: '2', name: 'Race', people: ['b', 'c'] }, { id: '3', name: 'New', people: ['d'] }];
  expect(peopleWith(labels, ['1', '2'])).toEqual(['a', 'b', 'c']);
  expect(peopleWith(labels, [])).toEqual([]);
  expect(labelsOf(labels, 'b').map((l) => l.name)).toEqual(['At home', 'Race']);
});

describe('a profile', () => {
  it('says when someone can train, as before when they only gave days', () => {
    expect(trainsOn(['1', '5'])).toBe('Mon, Fri');
    expect(trainsOn(['1am', '3am', '5am', '6', '2pm', '7am', '7pm'])).toBe('Mon, Wed, Fri in the morning, Tue in the afternoon, Sun in the morning or afternoon, Sat');
  });
  it('changes one day and leaves the rest', () => {
    const slots = ['1am', '3', '6pm'];
    expect([timeOn(slots, 1), timeOn(slots, 3), timeOn(slots, 4)]).toEqual(['am', 'any', null]);
    expect([withTime(slots, 1, 'both'), withTime(slots, 3, null), withTime(slots, 4, 'pm')]).toEqual([['1am', '1pm', '3', '6pm'], ['1am', '6pm'], ['1am', '3', '4pm', '6pm']]);
  });
  it('counts down to the goal', () => {
    const line = (goal_day: string | null, goal = 'HYROX Bucharest') => goalLine({ goal, goal_day }, NOW);
    expect([line(null), line('2027-03-03'), line('2027-01-04'), line(NOW), line('2026-12-01'), line('2027-01-04', '')]).toEqual(['HYROX Bucharest', 'HYROX Bucharest, in 9 weeks', 'HYROX Bucharest, in 5 days', 'HYROX Bucharest, today', 'HYROX Bucharest, done', 'In 5 days']);
  });
});
