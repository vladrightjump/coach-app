// Templates and copies: where they land, and who can read them, checked against the real migrations.
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { loosen, spread } from '../src/lib/spread.ts';
import { aboutOf, ANY, findTemplates, goneFrom, kindOf, lengthOf, narrow, sizeOf, tagsFrom, tagsIn, type Template } from '../src/lib/templates.ts';
import type { PartDraft } from '../src/lib/workout.ts';
import { STORAGE } from './storage.ts';

const squat = { id: 'i1', exercise_id: 'e1', name: 'Back Squat', sets: 3, reps: '5', pct: 80, kg: null, rest: null };
const draft = (day: string, position: number, name: string, more: Partial<PartDraft> = {}): PartDraft => ({ user_id: null, team_id: null, day, position, kind: 'strength', name, note: '', minutes: 20, effort: 8, score: 'done', format: null, items: [squat], own_day: false, ...more });
const nowhere = { next: () => 1, own: () => false };

describe('copies', () => {
  const week = loosen([draft('2026-12-31', 1, 'Thursday'), draft('2026-12-28', 2, 'Second'), draft('2026-12-28', 1, 'First')], '2026-12-28');

  it('keep their order and the days between them', () => {
    const made = spread(week, [{ user_id: null, team_id: 't1' }], '2027-01-05', nowhere);
    expect(made.map(({ draft: d }) => [d.name, d.day, d.position, d.team_id])).toEqual([['First', '2027-01-05', 1, 't1'], ['Second', '2027-01-05', 2, 't1'], ['Thursday', '2027-01-08', 1, 't1']]);
  });
  it('are new for every person, with nothing shared', () => {
    const made = spread(week, ['a', 'b'].map((user_id) => ({ user_id, team_id: null })), '2027-01-04', nowhere);
    expect(made).toHaveLength(6);
    expect(new Set(made.flatMap(({ id, draft: d }) => [id, ...d.items.map((i) => i.id)])).size).toBe(12);
    expect(week[0]!.items[0]!.id).toBe('i1');
  });
  it('come after what is there, and show on days that are different for one person', () => {
    const made = spread(week, [{ user_id: 'a', team_id: null }, { user_id: null, team_id: null }], '2027-01-04', { next: () => 4, own: (person, day) => person === 'a' && day === '2027-01-07' });
    expect(made.map(({ draft: d }) => [d.position, d.own_day])).toEqual([[4, false], [5, false], [4, true], [4, false], [5, false], [4, false]]);
  });
  it('come once for someone who shares them already, except on days that are different for them', () => {
    const room = { next: () => 4, own: (person: string, day: string) => person === 'a' && day === '2027-01-07', shares: (person: string) => person === 'a' };
    const made = spread(week, [{ user_id: null, team_id: 't1' }, { user_id: 'a', team_id: null }, { user_id: 'b', team_id: null }], '2027-01-04', room);
    expect(made.map(({ draft: d }) => [d.user_id ?? d.team_id, d.name, d.position])).toEqual([['t1', 'First', 4], ['t1', 'Second', 5], ['t1', 'Thursday', 4], ['a', 'Thursday', 4], ['b', 'First', 4], ['b', 'Second', 5], ['b', 'Thursday', 4]]);
  });
  it('know what they are together', () => {
    expect([kindOf(week), lengthOf('week', week)]).toEqual(['week', 7]);
    expect(kindOf(week.slice(0, 2))).toBe('day');
    expect([kindOf(week.slice(0, 1)), lengthOf('section', week.slice(0, 1))]).toEqual(['section', 1]);
  });
  it('are described, found, and say which exercises are gone', () => {
    const template: Template = { id: 't', kind: 'week', name: 'Base', length: 7, tags: [], parts: week };
    expect(aboutOf(template)).toBe('Week, 2 days, 60 min');
    expect(aboutOf({ kind: 'day', parts: week.slice(0, 2) })).toBe('Day, 2 sections, 40 min');
    expect(aboutOf({ kind: 'section', parts: week.slice(0, 1) })).toBe('Section, Back Squat');
    expect(sizeOf({ kind: 'section', parts: week.slice(0, 1) })).toBe('Section, 20 min');
    expect(sizeOf({ kind: 'section', parts: [{ ...week[0]!, minutes: null }] })).toBe('Section');
    expect(findTemplates([template], 'squat base')).toHaveLength(1);
    expect(findTemplates([template], 'bench')).toHaveLength(0);
    expect(goneFrom(template, [])).toEqual(['Back Squat']);
    expect(goneFrom(template, [{ id: 'e1' }])).toEqual([]);
  });
});

describe('finding templates', () => {
  const one = (id: string, kind: Template['kind'], part: PartDraft['kind'], tags: string[]): Template => ({ id, kind, name: id, length: 1, tags, parts: loosen([draft('2026-12-28', 1, 'One', { kind: part })], '2026-12-28') });
  const all = [one('warm', 'section', 'warm_up', ['HYROX']), one('warm too', 'section', 'warm_up', []), one('squats', 'section', 'strength', ['HYROX']), one('monday', 'day', 'warm_up', ['HYROX', 'Base'])];
  const ids = (by: Partial<typeof ANY>) => narrow(all, { ...ANY, ...by }).map((t) => t.id);

  it('by the kind of training and a tag shows only sections with both', () => {
    expect(ids({ training: 'warm_up', tag: 'HYROX' })).toEqual(['warm']);
  });
  it('works with one filter, with none, and with words', () => {
    expect(ids({})).toHaveLength(4);
    expect(ids({ kind: 'day' })).toEqual(['monday']);
    expect(ids({ training: 'warm_up' })).toEqual(['warm', 'warm too']);
    expect(ids({ tag: 'HYROX', text: 'warm' })).toEqual(['warm']);
  });
  it('offers the tags in use once each, in order', () => {
    expect(tagsIn(all)).toEqual(['Base', 'HYROX']);
    expect(tagsIn([{ tags: ['Legs', 'CrossFit'] }, { tags: ['HYROX', 'Base'] }])).toEqual(['Base', 'HYROX', 'CrossFit', 'Legs']);
  });
  it('reads tags between commas, once each, and written like the ones in use', () => {
    expect(tagsFrom(' hyrox, Legs ,, legs,Heavy day ', ['HYROX'])).toEqual(['HYROX', 'Legs', 'Heavy day']);
    expect(tagsFrom(' , ', [])).toEqual([]);
  });
});

const id = (n: number) => `00000000-0000-0000-0000-00000000000${n}`;
const [COACH, DAN, EVA, OTHER_COACH, SECOND] = [id(1), id(2), id(3), id(4), id(5)];
const db = new PGlite();
type Row = Record<string, unknown>;
let ws = '';
const as = (user: string, sql: string, params: unknown[] = []): Promise<Row[]> =>
  db.transaction(async (tx) => {
    await tx.query(`select set_config('test.uid', $1, true)`, [user]);
    await tx.exec('set local role authenticated');
    return (await tx.query<Row>(sql, params)).rows;
  });
const keep = (user: string, name: string, parts: unknown = [{ offset: 0 }]) => as(user, `insert into templates (workspace_id, kind, name, parts) values ($1, 'section', $2, $3) returning id`, [ws, name, JSON.stringify(parts)]);
const save = (user: string, part: Row) => as(user, 'select save_day($1, $2)', [ws, JSON.stringify([{ id: id(9), user_id: DAN, team_id: null, day: '2026-12-28', position: 1, kind: 'strength', name: 'Strength', note: '', minutes: 20, score: 'done', format: null, items: [], ...part }])]);

describe('in the database', () => {
  beforeAll(async () => {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      ${STORAGE}
      create schema auth; grant usage on schema auth, public to anon, authenticated;
      create table auth.users (id uuid primary key, email text);
      create table auth.sessions (id serial, user_id uuid);
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
      insert into auth.users (id) select unnest(array['${[COACH, DAN, EVA, OTHER_COACH, SECOND].join(`','`)}'])::uuid;
    `);
    for (const f of readdirSync('supabase/migrations').sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, 'utf8'));
    ws = String((await db.query<Row>(`select private.new_workspace('One') id`)).rows[0]!.id);
    const other = String((await db.query<Row>(`select private.new_workspace('Two') id`)).rows[0]!.id);
    await db.query(
      `insert into members (workspace_id, user_id, role, name) values ($1, $3, 'coach', 'Ana'), ($1, $4, 'client', 'Dan'), ($1, $5, 'client', 'Eva'), ($2, $6, 'coach', 'Mia'), ($1, $7, 'coach', 'Leo')`,
      [ws, other, COACH, DAN, EVA, OTHER_COACH, SECOND],
    );
  });

  it('lets only coaches of the workspace use templates', async () => {
    await keep(COACH, 'Leg day');
    for (const [who, count] of [[COACH, 1], [SECOND, 1], [DAN, 0], [OTHER_COACH, 0]] as const) expect(await as(who, 'select name from templates')).toHaveLength(count);
    for (const who of [DAN, OTHER_COACH]) {
      await expect(keep(who, 'Mine')).rejects.toThrow(/row-level security/);
      expect(await as(who, `update templates set name = 'Hacked' returning id`)).toEqual([]);
    }
    await expect(as(COACH, 'delete from templates')).rejects.toThrow(/permission denied/);
  });
  it('closes the templates to a coach who left', async () => {
    await db.query('delete from members where user_id = $1', [SECOND]);
    expect(await as(SECOND, 'select name from templates')).toEqual([]);
    await expect(keep(SECOND, 'Mine')).rejects.toThrow(/row-level security/);
  });
  it('refuses a template without a name or without sections', async () => {
    await expect(keep(COACH, '  ')).rejects.toThrow(/check/);
    await expect(keep(COACH, 'Empty', [])).rejects.toThrow(/check/);
  });
  it('keeps the effort of a section, and only from 1 to 10', async () => {
    await save(COACH, { effort: 8 });
    expect(await as(DAN, 'select effort from workout_parts')).toEqual([{ effort: 8 }]);
    // An older copy of the app doesn't know it, so it must not take it away.
    await save(COACH, { minutes: 25 });
    expect(await as(DAN, 'select minutes, effort from workout_parts')).toEqual([{ minutes: 25, effort: 8 }]);
    await save(COACH, { effort: null });
    expect(await as(DAN, 'select effort from workout_parts')).toEqual([{ effort: null }]);
    await expect(save(COACH, { effort: 11 })).rejects.toThrow(/check/);
    await expect(save(DAN, { effort: 1 })).rejects.toThrow(/not_allowed/);
  });
  it('has room for 30 exercises with 12 sets each', async () => {
    const plan = Array.from({ length: 12 }, () => ({ reps: '10', by: 'pct', load: 62.5, warm: true }));
    await save(COACH, { items: Array.from({ length: 30 }, (_, i) => ({ ...squat, id: `${i}${'x'.repeat(30)}`, plan })) });
    expect(await as(DAN, 'select jsonb_array_length(items) n from workout_parts')).toEqual([{ n: 30 }]);
  });
  it('shows body weight to the person and their coach, and nobody else', async () => {
    const weigh = (user: string, kg: number, who = user) => as(user, `insert into intake (workspace_id, user_id, body_kg) values ($1, $2, $3) on conflict (workspace_id, user_id) do update set body_kg = excluded.body_kg`, [ws, who, kg]);
    await weigh(DAN, 80.5);
    for (const [who, count] of [[DAN, 1], [COACH, 1], [EVA, 0], [OTHER_COACH, 0]] as const) expect(await as(who, 'select body_kg from intake')).toHaveLength(count);
    await expect(weigh(EVA, 70, DAN)).rejects.toThrow(/row-level security/);
    await expect(weigh(DAN, 5)).rejects.toThrow(/check/);
  });
});

it('keeps how a section runs when an older app leaves it out, in every version of saving a day', async () => {
  const old = new PGlite();
  await old.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    ${STORAGE}
    create schema auth; grant usage on schema auth, public to anon, authenticated;
    create table auth.users (id uuid primary key, email text);
    create table auth.sessions (id serial, user_id uuid);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    insert into auth.users (id) values ('${COACH}');
  `);
  const files = readdirSync('supabase/migrations').sort();
  const at = files.findIndex((f) => f.endsWith('_faster_plans.sql'));
  for (const f of files.slice(0, at)) await old.exec(readFileSync(`supabase/migrations/${f}`, 'utf8'));
  const group = String((await old.query<Row>(`select private.new_workspace('One') id`)).rows[0]!.id);
  await old.query(`insert into members (workspace_id, user_id, role, name) values ($1, $2, 'coach', 'Ana')`, [group, COACH]);
  const format = { type: 'amrap', minutes: 20 };
  const save = async (more: Row) => {
    await old.query(`select set_config('test.uid', $1, false)`, [COACH]);
    await old.query('select save_day($1, $2)', [group, JSON.stringify([{ id: id(9), user_id: null, team_id: null, day: '2026-12-28', position: 1, kind: 'engine', name: 'Cindy', note: '', minutes: 20, score: 'rounds', items: [], ...more }])]);
    return (await old.query<Row>('select name, format from workout_parts where id = $1', [id(9)])).rows[0];
  };
  for (const f of files.slice(at)) {
    await old.exec(readFileSync(`supabase/migrations/${f}`, 'utf8'));
    expect([f, await save({ format })]).toEqual([f, { name: 'Cindy', format }]);
    expect([f, await save({ name: 'Cindy again' })]).toEqual([f, { name: 'Cindy again', format }]);
    expect([f, await save({ format: null })]).toEqual([f, { name: 'Cindy', format: null }]);
  }
});
