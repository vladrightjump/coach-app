import { expect, it } from 'vitest';
import type { Person } from '../src/lib/data.ts';
import { choicesOf, findChoices, keyOf, shownOf } from '../src/pages/plan/choices.ts';

const people = ['Ana', 'Mihai', 'Elena', 'Dan', 'Ștefania Ionescu', 'Radu', 'Zoe'].map((name, i): Person => ({ user_id: `u${i}`, name, role: i ? 'client' : 'coach', joined_at: '', level: 1 }));
const all = choicesOf('u0', people, [{ id: 't1', name: 'Morning', chat: false, people: ['u1', 'u2'] }]);
const names = (some: typeof all) => some.map((c) => c.name);

it('lists everyone, then teams, then people', () => {
  expect(names(all)).toEqual(['Everyone', 'Morning', 'Me', 'Mihai', 'Elena', 'Dan', 'Ștefania Ionescu', 'Radu', 'Zoe']);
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
