import { describe, expect, it } from 'vitest';
import type { Label } from '../src/lib/labels.ts';
import { answersOf, feltOn, feltWords, inFilter, runwayOf, shortReach, stateOf, type Reach } from '../src/lib/needs.ts';
import type { Message } from '../src/lib/social.ts';
import type { Feedback } from '../src/lib/workout.ts';

const NOW = '2026-12-30'; // A Wednesday.
const said = (user_id: string, day: string, feel: number, more: Partial<Feedback> = {}): Feedback => ({ workspace_id: 'ws', user_id, day, feel, energy: 3, pain: '', note: '', sent_at: `${day}T10:00:00Z`, ...more });
const until = (last: string | null, due: string | null = null): Reach => ({ last, due, plannedTo: due && last });

describe('how a day felt', () => {
  it('is what one person said, in words', () => {
    const rows = [said('m', NOW, 4, { energy: 2, pain: 'Knee' }), said('m', '2026-12-29', 1)];
    expect(feltWords(feltOn(rows, NOW)!)).toBe('Hard, energy low. Pain: knee');
    expect(feltWords(feltOn(rows, '2026-12-29')!)).toBe('Very easy, energy okay');
    expect(feltOn(rows, '2026-12-28')).toBeNull();
  });
  it('is the average of a team, with how many answered', () => {
    const rows = [said('m', NOW, 5, { pain: 'Knee' }), said('e', NOW, 4), said('d', NOW, 2, { pain: 'knee' })];
    expect(feltOn(rows, NOW)).toMatchObject({ feel: 11 / 3, said: 3 });
    expect(feltWords(feltOn(rows, NOW)!, 5)).toBe('Hard on average, energy okay, 3 of 5 answered. Pain: knee');
  });
  it('is read out for seven days, and says when there is nothing', () => {
    expect(answersOf([said('m', '2026-12-28', 4), said('m', NOW, 5, { pain: 'Back' }), said('m', '2026-12-23', 1)], NOW)).toBe('Monday hard, Wednesday all out with pain');
    expect(answersOf([], NOW)).toBe('Nothing said');
  });
});

describe('who is in a filter', () => {
  const labels: Label[] = [{ id: 'l', name: 'At home', people: ['e'] }];
  const teams = [{ id: 't', name: 'Morning', people: ['m', 'e'] }];
  const row = (user_id: string, reach: Reach, needs = false) => ({ user_id, state: { needs, runway: runwayOf(reach, NOW) } });
  const rows = [row('m', until('2026-12-31')), row('e', until('2027-01-20')), row('d', until(NOW), true), row('f', until('2027-01-20', '2026-12-31')), row('new', until(null), true)];
  it.each([
    ['all', ['m', 'e', 'd', 'f', 'new']],
    ['needs', ['d', 'new']],
    // Tomorrow is soon enough to write now, and a day set by hand counts too.
    ['out', ['m', 'd', 'f']],
    ['team:t', ['m', 'e']],
    ['label:l', ['e']],
  ])('%s', (filter, people) => expect(rows.filter((r) => inFilter(r, filter, teams, labels)).map((r) => r.user_id)).toEqual(people));
});

it('says how far a plan goes in fewer words on a phone', () => {
  const short = (reach: Reach) => shortReach(runwayOf(reach, NOW).words);
  expect([until('2027-01-01'), until('2026-12-31'), until('2027-01-17'), until('2026-12-20'), until(null), until('2027-01-20', '2027-01-01')].map(short)).toEqual(['Until Friday', 'Until tomorrow', 'Until 17 January', 'Empty', 'No plan', 'Due on Friday']);
});

it('asks for a first week from the coach, unless a program waits for its first day', () => {
  const week = { userId: 'm', joined: `${NOW}T08:00:00Z`, parts: [], reach: until(null), logs: [], sets: [], feedback: [], messages: [], unit: 'kg' as const };
  expect(stateOf({ ...week, given: false }, NOW)).toMatchObject({ text: 'Just joined. Write the first week', needs: true });
  expect(stateOf({ ...week, given: true }, NOW)).toMatchObject({ text: 'Just joined. Has a plan to start', needs: false });
});

it('still waits for an answer after the coach wrote the same words to several people', () => {
  const at = (hour: number) => `${NOW}T${String(hour).padStart(2, '0')}:00:00Z`;
  const wrote = (sender_id: string, hour: number, more = {}): Message => ({ id: `${hour}`, workspace_id: 'ws', client_id: 'm', sender_id, body: 'Hi', created_at: at(hour), part_id: null, ...more });
  const week = { userId: 'm', joined: '2026-01-01T08:00:00Z', parts: [], reach: until('2027-01-20'), logs: [], sets: [], feedback: [], messages: [], unit: 'kg' as const };
  const why = (messages: Message[], feedback: Feedback[] = []) => { const s = stateOf({ ...week, messages, feedback }, NOW); return s.needs && s.why; };
  const pain = said('m', NOW, 3, { pain: 'Knee', sent_at: at(9) });
  expect([why([wrote('m', 9)]), why([wrote('m', 9), wrote('coach', 10, { to_many: true })]), why([wrote('m', 9), wrote('coach', 10)])]).toEqual(['message', 'message', false]);
  expect([why([wrote('coach', 10, { to_many: true })], [pain]), why([wrote('coach', 10)], [pain])]).toEqual(['pain', false]);
});
