import { describe, expect, it } from 'vitest';
import { stateOf, type Week } from '../src/lib/needs.ts';
import { unread, type Message } from '../src/lib/social.ts';
import { toKg, toPlates, toUnit } from '../src/lib/units.ts';
import { isFor, ownDay, parseLine, ranked, target, type Item, type Part } from '../src/lib/workout.ts';

const NOW = '2026-12-30';
const part = (day: string) => ({ id: day, day }) as Part;
const week = (more: Partial<Week> = {}): Week => ({ userId: 'm', joined: '2026-01-01T00:00:00Z', parts: [part('2026-12-28'), part('2026-12-30')], logs: [{ day: '2026-12-28' }] as Week['logs'], sets: [], feedback: [], messages: [], ahead: false, unit: 'kg', ...more });
const said = (pain: string, at: string) => [{ day: '2026-12-28', pain, feel: 4, energy: 2, note: '', sent_at: at }] as Week['feedback'];
const message = (from: string, at: string) => ({ client_id: 'm', sender_id: from, created_at: at }) as Message;

describe('who needs the coach', () => {
  it('leaves someone who follows the plan alone', () => expect(stateOf(week(), NOW)).toMatchObject({ text: 'On plan', needs: false, done: 1, planned: 2 }));
  it('does not count days from before someone joined', () => expect(stateOf(week({ joined: '2026-12-30T08:00:00Z', logs: [] }), NOW).text).not.toMatch(/Missed/));
  it('knows that a first week can start on Monday', () => {
    const empty = { joined: '2026-12-28T08:00:00Z', parts: [], logs: [] };
    expect(stateOf(week(empty), NOW).needs).toBe(true);
    expect(stateOf(week({ ...empty, ahead: true }), NOW)).toMatchObject({ text: 'Starts next week', needs: false });
  });
  it('does not call today missed', () => expect(stateOf(week({ parts: [part(NOW)], logs: [] }), NOW).needs).toBe(false));
  it('counts days nobody trained', () => expect(stateOf(week({ parts: [part('2026-12-28'), part('2026-12-29')], logs: [] }), NOW).text).toBe('Missed two workouts'));
  it('puts pain first, until the coach answers', () => {
    const hurt = { feedback: said('Knee', '2026-12-28T10:00:00Z'), parts: [part('2026-12-28'), part('2026-12-29')] };
    expect(stateOf(week(hurt), NOW)).toMatchObject({ text: 'Knee pain', needs: true, why: 'pain' });
    expect(stateOf(week({ ...hurt, messages: [message('coach', '2026-12-30T08:00:00Z')] }), NOW)).toMatchObject({ text: 'Knee pain', needs: false });
  });
  it('sees a message that waits', () => {
    expect(stateOf(week({ messages: [message('coach', '2026-12-28T08:00:00Z'), message('m', '2026-12-28T09:00:00Z')] }), NOW)).toMatchObject({ why: 'message', needs: true });
    expect(stateOf(week({ messages: [message('m', '2026-12-28T09:00:00Z'), message('coach', '2026-12-28T10:00:00Z')] }), NOW).needs).toBe(false);
  });
  it('says how far someone is off the plan', () => expect(stateOf(week({ sets: [{ day: '2026-12-28', kg: 60, planned_kg: 70, done_at: '2026-12-28T09:00:00Z' }] as Week['sets'] }), NOW).text).toBe('10 kg under the plan'));
  it('asks for a first week only in the first days', () => {
    expect(stateOf(week({ parts: [], logs: [], joined: '2026-12-29T09:00:00Z' }), NOW).why).toBe('new');
    expect(stateOf(week({ parts: [], logs: [] }), NOW)).toMatchObject({ text: 'Nothing planned this week', needs: false });
  });
});

describe('unread', () => {
  const all = [message('m', '2026-12-28T09:00:00Z'), message('coach', '2026-12-28T10:00:00Z')];
  it('is news for the reader only', () => {
    expect(unread(all, [], { userId: 'm', role: 'client' }).size).toBe(1);
    expect(unread(all, [{ client_id: 'm', read_at: '2026-12-28T10:00:00+00:00' }], { userId: 'm', role: 'client' }).size).toBe(0);
    // Another coach's answer isn't news for a coach.
    expect(unread(all, [{ client_id: 'm', read_at: '2026-12-28T09:30:00Z' }], { userId: 'coach-2', role: 'coach' }).size).toBe(0);
  });
  it('waits until it knows what was read', () => expect(unread(all, undefined, { userId: 'm', role: 'client' }).size).toBe(0));
});

describe('units', () => {
  it('keeps what was typed in pounds', () => { for (let lb = 5; lb <= 1000; lb += 5) expect(toUnit(toKg(lb, 'lb'), 'lb')).toBe(lb); });
  it('rounds to plates of each unit', () => {
    expect(toPlates(81, 'kg')).toBe(80);
    expect(toUnit(toPlates(81, 'lb'), 'lb') % 5).toBe(0);
    expect(toUnit(target({ kg: null, pct: 80 } as Item, 100, 'lb')!, 'lb')).toBe(175);
  });
  it('reads pounds in a typed line', () => {
    expect(parseLine('back squat 5x5 135 lb')).toMatchObject({ query: 'back squat', sets: 5, reps: '5', kg: 61.23 });
    expect(parseLine('deadlift 3x5 315lbs').kg).toBeCloseTo(142.88);
  });
});

it('hides shared parts on a day changed for one person', () => {
  const own = new Set([ownDay('m', NOW)]);
  const shared = { user_id: null, team_id: null, day: NOW } as Part;
  expect([isFor(shared, 'm', [], own), isFor(shared, 'x', [], own), isFor({ ...shared, user_id: 'm' }, 'm', [], own), isFor({ ...shared, day: '2026-12-31' }, 'm', [], own)]).toEqual([false, true, true, true]);
});

it('ranks times with shared places and by improvement', () => {
  const row = (name: string, seconds: number, better_by: number | null) => ({ user_id: name, name, level: 1, seconds, better_by, cheers: 0, cheered: false });
  const rows = [row('A', 900, null), row('B', 800, 5), row('C', 800, 60), row('D', 1000, -10)];
  expect(ranked(rows, 'fastest').map((r) => `${r.place}${r.name}`)).toEqual(['1B', '1C', '3A', '4D']);
  expect(ranked(rows, 'improved').map((r) => `${r.place}${r.name}`)).toEqual(['1C', '2B', '3D', '4A']);
});
