// Two people or two pages at the same time, clocks that differ, and long lists.
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Op } from '../src/lib/outbox.ts';
import { isSame } from '../src/lib/programs.ts';
import { bestFrom, saidBests } from '../src/lib/records.ts';
import type { Loose } from '../src/lib/spread.ts';
import { findTemplates, goneFrom, type Template } from '../src/lib/templates.ts';
import { STORAGE } from './storage.ts';

process.env.VITE_SUPABASE_URL = 'http://localhost';
const { touches } = await import('../src/lib/outbox.ts');
const { waitFor } = await import('../src/lib/publish.ts');
const { together, within } = await import('../src/lib/social.ts');
const { findBenchmarks } = await import('../src/lib/benchmarks.ts');
const { laterThan, placeFor } = await import('../src/lib/training.ts');
afterEach(() => vi.unstubAllGlobals());

describe('something that arrived', () => {
  const op = (table: Op['table'], row: Op['row']): Op => ({ table, kind: 'save', row });
  const set = op('set_logs', { user_id: 'me', day: '2026-12-30' });
  it('changes only the lists that its day and person are in', () => {
    expect([['me', '2026-12-28', '2027-01-03'], ['me', '2025-12-28', '2026-12-27'], ['you', '2026-12-28', '2027-01-03'], [null, '2026-12-28', '2027-01-03'], [null, undefined, undefined]].map((of) => touches(set, ['rows', 'set_logs', 'w', ...of]))).toEqual([true, false, false, true, true]);
  });
  it('changes what the database counts from it', () => {
    expect([['group', 'p'], ['rows', 'benchmarks', 'w'], ['rows', 'set_logs', 'w', 'me']].map((key) => touches(op('part_logs', { user_id: 'me' }), key))).toEqual([true, true, false]);
    expect([set, op('set_logs', { user_id: 'me', test: { reps: 1 } })].map((o) => touches(o, ['rows', 'records', 'w', 'me']))).toEqual([false, true]);
  });
  it('changes every talk that is read by itself', () => {
    expect([['rows', 'messages', 'w'], ['rows', 'messages', 'w', { client_id: 'a' }], ['rows', 'team_messages', 'w']].map((key) => touches(op('messages', { client_id: 'a' }), key))).toEqual([true, true, false]);
  });
});

it('a best that waits to be sent counts, also when it is lower than the one before', () => {
  const [waiting] = saidBests([{ table: 'best_lifts', kind: 'save', row: { workspace_id: 'w', user_id: 'me', exercise_id: 'e', kg: 100, updated_at: '2026-12-30T10:00:00Z' } }, { table: 'set_logs', kind: 'save', row: {} }]);
  expect(waiting).toMatchObject({ exercise_id: 'e', value: 100, day: '2026-12-30', set_best: true });
  expect(bestFrom([{ ...waiting!, value: 120, created_at: '2026-10-01T10:00:00Z' }, waiting!])).toBe(100);
});

it('a hidden plan is asked for right after its moment, and now and then when that has passed here but not there', () => {
  const now = Date.parse('2026-12-30T10:00:00Z');
  expect([waitFor('2026-12-30T10:01:00Z', now), waitFor('2026-12-30T10:00:00Z', now), waitFor('2026-12-30T09:55:00Z', now)]).toEqual([61_000, 15_000, 15_000]);
});

describe('one talk', () => {
  const m = (n: number, more = {}) => ({ id: `m${n}`, client_id: 'a', created_at: new Date(Date.UTC(2026, 0, n)).toISOString(), ...more });
  const ids = (all: { id: string }[]) => all.map((x) => x.id).join(' ');
  it('is its pages and the latest messages, in order and each once', () => {
    expect(ids(together([m(5), m(6)], undefined))).toBe('m5 m6');
    expect(ids(together([m(5), m(6)], [[m(5), m(4)], [m(3), m(2)]]))).toBe('m2 m3 m4 m5 m6');
    expect(ids(together([], [[m(5), m(4)]]))).toBe('m4 m5');
    // What isn't on a page yet waits for it.
    expect(ids(together([m(1), m(5), m(6)], [[m(6), m(5)]]))).toBe('m5 m6');
  });
  it('has nothing of others', () => expect(ids(within([m(1), m(2, { client_id: 'b' }), m(3, { part_id: 'p' })], { client_id: 'a', part_id: 'p' }))).toBe('m3'));
});

it('the same sections in another order of keys are the same', () => {
  expect(isSame([{ a: 1, b: { c: null, d: [1, 2] } }], [{ b: { d: [1, 2], c: null }, a: 1 }])).toBe(true);
  expect(isSame([{ d: [1, 2] }], [{ d: [2, 1] }])).toBe(false);
});

it('a search finds what is only in another version', () => {
  const item = (exercise_id: string, name: string) => ({ id: name, exercise_id, name, sets: 3, reps: '5' });
  const part = { offset: 0, kind: 'strength', name: 'Legs', note: '', minutes: 20, score: 'done', format: null, items: [item('e1', 'Back Squat')], versions: [{ id: 'main', name: 'Rx', about: '' }, { id: 'v2', name: 'Lighter', about: '', items: [item('e2', 'Goblet Squat')] }] } as unknown as Loose;
  const template: Template = { id: 't', kind: 'section', name: 'Legs', length: 1, tags: [], parts: [part] };
  expect(['back squat', 'goblet', 'lighter', 'bench'].map((words) => [findTemplates([template], words).length, findBenchmarks([{ id: 'b', name: 'Legs', tags: [], part } as unknown as Parameters<typeof findBenchmarks>[0][number]], words).length])).toEqual([[1, 1], [1, 1], [1, 1], [0, 0]]);
  expect(goneFrom(template, [{ id: 'e1' }])).toEqual(['Goblet Squat']);
});

it('days that are different for one person are all read, also after the first thousand', async () => {
  const rows = [...Array.from({ length: 1000 }, (_, n) => ({ user_id: `p${n}`, day: '2027-01-04' })), { user_id: 'last', day: '2027-01-04' }];
  vi.stubGlobal('localStorage', { getItem: () => null, setItem() {}, removeItem() {} }).stubGlobal('fetch', async (input: string | URL) => {
    const url = new URL(input);
    const from = Number(url.searchParams.get('offset') ?? 0);
    return Response.json(url.pathname.endsWith('/own_days') ? rows.slice(from, from + Math.min(1000, Number(url.searchParams.get('limit') ?? 1000))) : []);
  });
  const loose = { offset: 0, kind: 'strength', name: 'Legs', note: '', items: [] } as unknown as Loose;
  const { parts } = await placeFor('w', [loose], [{ user_id: 'last', team_id: null }], '2027-01-04');
  expect(parts!.map((p) => p.draft.own_day)).toEqual([true]);
});

describe('the count of changes to a program', () => {
  const [COACH, MIA] = ['00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002'];
  const db = new PGlite();
  let id = '';
  const as = (user: string, sql: string, params: unknown[] = []) => db.transaction(async (tx) => {
    await tx.query(`select set_config('test.uid', $1, true)`, [user]);
    await tx.exec('set local role authenticated');
    return (await tx.query<Record<string, unknown>>(sql, params)).rows;
  });
  beforeAll(async () => {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      ${STORAGE}
      create schema auth; grant usage on schema auth, public to anon, authenticated;
      create table auth.users (id uuid primary key, email text);
      create table auth.sessions (id serial, user_id uuid);
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
      insert into auth.users (id) values ('${COACH}'), ('${MIA}');
    `);
    for (const f of readdirSync('supabase/migrations').sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, 'utf8'));
    const ws = (await db.query<{ id: string }>(`select private.new_workspace('One') id`)).rows[0]!.id;
    await db.query(`insert into members (workspace_id, user_id, role, name) values ($1, $2, 'coach', 'Ana'), ($1, $3, 'coach', 'Mia')`, [ws, COACH, MIA]);
    id = String((await as(COACH, `insert into templates (workspace_id, kind, name, length, parts) values ($1, 'program', 'Base', 7, '[]') returning id`, [ws]))[0]!.id);
  });
  it('refuses a change made from an old copy, and nobody can set the count', async () => {
    const change = (who: string, name: string, edits: number) => as(who, 'update templates set name = $1 where id = $2 and edits = $3 returning edits', [name, id, edits]);
    expect(await change(COACH, 'Ana', 0)).toEqual([{ edits: 1 }]);
    expect(await change(MIA, 'Mia', 0)).toEqual([]);
    expect(await change(MIA, 'Mia', 1)).toEqual([{ edits: 2 }]);
    await as(COACH, 'update templates set archived_at = now() where id = $1', [id]);
    expect(await as(COACH, 'select name, edits from templates')).toEqual([{ name: 'Mia', edits: 2 }]);
    await expect(as(COACH, 'update templates set edits = 0 where id = $1', [id])).rejects.toThrow(/permission denied/);
  });
});

describe('a result that is changed', () => {
  const seen = { workspace_id: 'w', part_id: 'p', user_id: 'me', seconds: 600, done_at: '2026-12-30T10:00:00.123456+00:00' };
  const save = (done_at: string, more = {}): Op => ({ table: 'part_logs', kind: 'save', row: { ...seen, seconds: 610, done_at, ...more } });
  const at = (op: Op, rows: Op['row'][] = [seen]) => Date.parse(String(laterThan(op, rows).row.done_at));
  it('is later than what it changes, also when the clock of the phone is slow', () => {
    expect(at(save('2026-12-30T09:00:00Z'))).toBe(Date.parse('2026-12-30T10:00:00.124Z'));
    expect(at(save('2026-12-30T11:00:00Z'))).toBe(Date.parse('2026-12-30T11:00:00Z'));
  });
  it('keeps its time when this phone shows nothing else for it', () => {
    expect(at(save('2026-12-30T09:00:00Z', { part_id: 'q' }))).toBe(Date.parse('2026-12-30T09:00:00Z'));
    const gone: Op = { ...save('2026-12-30T09:00:00Z'), kind: 'remove' };
    expect(laterThan(gone, [seen])).toBe(gone);
  });
});
