import { expect, it } from 'vitest';
import type { Person } from '../src/lib/data.ts';
import { choicesIn, choicesOf, findChoices, keyOf, groupOf, shownOf } from '../src/pages/plan/choices.ts';

const people = ['Ana', 'Mihai', 'Elena', 'Dan', 'Ștefania Ionescu', 'Radu', 'Zoe'].map((name, i): Person => ({ user_id: `u${i}`, name, role: i ? 'client' : 'coach', joined_at: '', level: 1 }));
const all = choicesOf('u0', people, [{ id: 't1', name: 'Morning', chat: false, people: ['u1', 'u2'] }]);
const names = (some: typeof all) => some.map((c) => c.name);

it('lists everyone, then teams, then people', () => {
  expect(names(all)).toEqual(['All clients', 'Morning', 'Me', 'Mihai', 'Elena', 'Dan', 'Ștefania Ionescu', 'Radu', 'Zoe']);
  expect(all.slice(0, 3).map((c) => keyOf(c.target))).toEqual(['all', 't1', 'u0']);
});
it('shows seven, and the chosen one when it is not among them', () => {
  expect(shownOf(all, 'all')).toHaveLength(7);
  expect(names(shownOf(all, 'u6'))).toEqual([...names(all.slice(0, 7)), 'Zoe']);
  expect(shownOf(all, 'u1')).toHaveLength(7);
});
it('finds a name by the start of its words, without accents', () => {
  expect(names(findChoices(all, 'stef'))).toEqual(['Ștefania Ionescu']);
  expect(names(findChoices(all, 'ion st'))).toEqual(['Ștefania Ionescu']);
  expect(names(findChoices(all, 'm'))).toEqual(['Morning', 'Me', 'Mihai']);
  expect(findChoices(all, 'xyz')).toEqual([]);
});

const teams = [{ id: 't1', name: 'Morning', chat: false, people: ['u0', 'u1', 'u2'] }, { id: 't2', name: 'Evening', chat: false, people: ['u2'] }];
const some = choicesOf('u0', [...people, { user_id: 'u9', name: 'Leo', role: 'coach', joined_at: '', level: 1 }], teams);
const shows = (...of: Parameters<typeof choicesIn>) => names(choicesIn(...of));
it('keeps people in a team out of the 1:1 ones, and other coaches too', () => {
  expect(shows('one', some, 'u0', teams, null, 'all')).toEqual(['Me', 'Dan', 'Ștefania Ionescu', 'Radu', 'Zoe']);
  expect(shows('one', some, 'u0', teams, null, 'u9')).toContain('Leo');
  expect(shows('all', some, 'u0', teams, null, 'all')).toEqual(names(some));
});
it('shows the people of the open team under it', () => {
  expect(shows('teams', some, 'u0', teams, null, 'all')).toEqual(['All clients', 'Morning', 'Evening']);
  expect(shows('teams', some, 'u0', teams, 't1', 't1')).toEqual(['All clients', 'Morning', 'Mihai', 'Elena', 'Evening']);
});
it('knows where the chosen one is listed', () => {
  expect([null, 'u0', 'u1', 'u3'].map((who) => groupOf(who, 'u0', teams))).toEqual(['teams', 'one', 'teams', 'one']);
});
