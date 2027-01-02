// Runs the real migrations in an in-memory Postgres and checks who can do what.
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { STORAGE } from './storage.ts';

const COACH = '00000000-0000-0000-0000-000000000001';
const CLIENT = '00000000-0000-0000-0000-000000000002';
const OTHER_COACH = '00000000-0000-0000-0000-000000000003';
const NEWCOMER = '00000000-0000-0000-0000-000000000004';
const db = new PGlite();
let ws = '';
let otherWs = '';

type Row = Record<string, unknown>;
async function as(user: string | null, sql: string, params: unknown[] = []): Promise<Row[]> {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('test.uid', $1, true)`, [user ?? '']);
    await tx.exec(`set local role ${user ? 'authenticated' : 'anon'}`);
    return (await tx.query<Row>(sql, params)).rows;
  });
}
const addExercise = (user: string, workspace: string, name: string) =>
  as(user, `insert into exercises (workspace_id, name, kind, measure) values ($1, $2, 'strength', 'weight_reps') returning id`, [workspace, name]);

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    ${STORAGE}
    create schema auth; grant usage on schema auth, public to anon, authenticated;
    create table auth.users (id uuid primary key, email text);
    create table auth.sessions (id serial, user_id uuid);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    insert into auth.users (id) values ('${COACH}'), ('${CLIENT}'), ('${OTHER_COACH}'), ('${NEWCOMER}');
  `);
  for (const f of readdirSync('supabase/migrations').sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, 'utf8'));
  await db.exec(`insert into private.starter_exercises (name, kind, measure) values ('Back Squat', 'strength', 'weight_reps')`);
  ws = String((await db.query<Row>(`select private.new_workspace('One') id`)).rows[0]!.id);
  otherWs = String((await db.query<Row>(`select private.new_workspace('Two') id`)).rows[0]!.id);
  await db.query(
    `insert into members (workspace_id, user_id, role, name) values ($1, $3, 'coach', 'Ana'), ($1, $4, 'client', 'Dan'), ($2, $5, 'coach', 'Mia')`,
    [ws, otherWs, COACH, CLIENT, OTHER_COACH],
  );
});

describe('exercise library', () => {
  it('gives each workspace its own copy of the starter list', async () => {
    expect(await as(COACH, 'select name, workspace_id from exercises')).toEqual([{ name: 'Back Squat', workspace_id: ws }]);
    expect(await as(OTHER_COACH, 'select workspace_id from exercises')).toEqual([{ workspace_id: otherWs }]);
  });

  it('lets coaches add and change exercises, and clients only read them', async () => {
    const [made] = await addExercise(COACH, ws, 'Wall Ball');
    await as(COACH, `update exercises set name = 'Wall Balls' where id = $1`, [made!.id]);
    expect(await as(CLIENT, 'select name from exercises order by name')).toEqual([{ name: 'Back Squat' }, { name: 'Wall Balls' }]);
    await expect(addExercise(CLIENT, ws, 'Nope')).rejects.toThrow(/row-level security/);
    expect(await as(CLIENT, `update exercises set name = 'Hacked' returning id`)).toEqual([]);
  });

  it('keeps coaches out of other workspaces', async () => {
    await expect(addExercise(OTHER_COACH, ws, 'Nope')).rejects.toThrow(/row-level security/);
    await expect(as(COACH, 'update exercises set workspace_id = $1', [otherWs])).rejects.toThrow(/permission denied/);
    const [theirs] = await as(OTHER_COACH, 'select id from exercises');
    await expect(
      as(COACH, `insert into exercise_videos (workspace_id, exercise_id, youtube_id) values ($1, $2, 'dQw4w9WgXcQ')`, [ws, theirs!.id]),
    ).rejects.toThrow(/foreign key/);
  });

  it('refuses a second exercise with the same name, but allows it after archiving', async () => {
    await expect(addExercise(COACH, ws, 'back squat')).rejects.toThrow(/exercises_name/);
    await as(COACH, `update exercises set archived_at = now() where name = 'Back Squat'`);
    await addExercise(COACH, ws, 'back squat');
  });

  it('shows nothing to people who are not signed in or have no role', async () => {
    await expect(as(null, 'select * from exercises')).rejects.toThrow(/permission denied/);
    expect(await as(NEWCOMER, 'select * from exercises')).toEqual([]);
    expect(await as(NEWCOMER, 'select * from members')).toEqual([]);
  });
});

describe('invites', () => {
  const invite = async () => String((await as(COACH, `select create_invite($1, 'Elena') token`, [ws]))[0]!.token);

  it('gives the person a client role, once', async () => {
    const token = await invite();
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    expect(await as(null, 'select * from invite_preview($1)', [token])).toEqual([{ workspace_name: 'One', person: 'Elena', role: 'client', icon: null }]);
    await as(NEWCOMER, 'select accept_invite($1)', [token]);
    expect(await as(NEWCOMER, `select role, name from members where role = 'client'`)).toEqual([{ role: 'client', name: 'Elena' }]);
    await expect(as(OTHER_COACH, 'select accept_invite($1)', [token])).rejects.toThrow(/invite_invalid/);
    expect(await as(null, 'select * from invite_preview($1)', [token])).toEqual([]);
  });

  it('stays unused when a coach opens their own link', async () => {
    const token = await invite();
    await expect(as(COACH, 'select accept_invite($1)', [token])).rejects.toThrow(/already_member/);
    expect(await as(null, 'select person from invite_preview($1)', [token])).toHaveLength(1);
  });

  it('stops working after it expires', async () => {
    const token = await invite();
    await db.exec(`update invites set expires_at = now() - interval '1 minute' where used_at is null`);
    await expect(as(NEWCOMER, 'select accept_invite($1)', [token])).rejects.toThrow(/invite_invalid/);
  });

  it('can only be made by a coach, and never shows its secret', async () => {
    await expect(as(CLIENT, `select create_invite($1, 'X')`, [ws])).rejects.toThrow(/not_allowed/);
    await expect(as(OTHER_COACH, `select create_invite($1, 'X')`, [ws])).rejects.toThrow(/not_allowed/);
    await expect(as(COACH, 'select token_hash from invites')).rejects.toThrow(/permission denied/);
    expect(await as(CLIENT, 'select id from invites')).toEqual([]);
  });
});

describe('new password links', () => {
  const PERSON = '00000000-0000-0000-0000-000000000005';
  const make = (by: string, workspace = ws, person = PERSON) => as(by, 'select create_password_reset($1, $2) token', [workspace, person]).then((r) => String(r[0]!.token));
  const preview = (token: string) => as(null, 'select * from password_reset_preview($1)', [token]);
  /** What the edge function does, which signs in as the service role. */
  const service = (sql: string, token: string) =>
    db.transaction(async (tx) => {
      await tx.exec('set local role service_role');
      return (await tx.query<Row>(sql, [token])).rows;
    });
  beforeAll(async () => {
    await db.exec(`insert into auth.users values ('${PERSON}', 'ion@example.com')`);
    await db.query(`insert into members (workspace_id, user_id, role, name) values ($1, $2, 'client', 'Ion')`, [ws, PERSON]);
  });

  it('work once and sign the person out everywhere', async () => {
    await db.exec(`insert into auth.sessions (user_id) values ('${PERSON}'), ('${PERSON}'), ('${COACH}')`);
    const token = await make(COACH);
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    expect(await preview(token)).toEqual([{ person: 'Ion', email: 'ion@example.com' }]);
    expect(await service('select password_reset_user($1) id', token)).toEqual([{ id: PERSON }]);
    await service('select finish_password_reset($1)', token);
    expect(await preview(token)).toEqual([]);
    expect(await service('select password_reset_user($1) id', token)).toEqual([{ id: null }]);
    expect((await db.query('select user_id from auth.sessions')).rows).toEqual([{ user_id: COACH }]);
    // An ended link touches nobody.
    await service('select finish_password_reset($1)', token);
    expect((await db.query('select user_id from auth.sessions')).rows).toHaveLength(1);
  });

  it('stop working after a day, and when a newer one is made', async () => {
    const first = await make(COACH);
    const second = await make(COACH);
    expect(await preview(first)).toEqual([]);
    expect(await preview(second)).toHaveLength(1);
    await db.exec(`update private.password_resets set expires_at = now() - interval '1 minute'`);
    expect(await preview(second)).toEqual([]);
    expect(await service('select password_reset_user($1) id', second)).toEqual([{ id: null }]);
  });

  it('are only made by a coach, for their own clients', async () => {
    await expect(make(PERSON)).rejects.toThrow(/not_allowed/);
    await expect(make(OTHER_COACH)).rejects.toThrow(/not_allowed/);
    await expect(make(OTHER_COACH, otherWs)).rejects.toThrow(/not_allowed/);
    await expect(make(COACH, ws, COACH)).rejects.toThrow(/not_allowed/);
    await expect(as(null, 'select create_password_reset($1, $2)', [ws, PERSON])).rejects.toThrow(/permission denied/);
  });

  it('are never made for someone who is also in another group', async () => {
    await db.query(`insert into members (workspace_id, user_id, role, name) values ($1, $2, 'client', 'Ion')`, [otherWs, PERSON]);
    await expect(make(COACH)).rejects.toThrow(/in_other_group/);
    await db.query('delete from members where workspace_id = $1 and user_id = $2', [otherWs, PERSON]);
  });

  it('keep their steps and secrets out of reach', async () => {
    const token = await make(COACH);
    for (const who of [null, PERSON, COACH]) {
      await expect(as(who, 'select password_reset_user($1)', [token])).rejects.toThrow(/permission denied/);
      await expect(as(who, 'select finish_password_reset($1)', [token])).rejects.toThrow(/permission denied/);
      await expect(as(who, 'select private.new_password_reset($1, $2)', [ws, PERSON])).rejects.toThrow(/permission denied/);
      await expect(as(who, 'select * from private.password_resets')).rejects.toThrow(/permission denied/);
    }
  });

  it('end when the person is removed', async () => {
    const token = await make(COACH);
    await as(COACH, 'delete from members where user_id = $1', [PERSON]);
    expect(await preview(token)).toEqual([]);
    expect(await service('select password_reset_user($1) id', token)).toEqual([{ id: null }]);
  });
});

describe('members', () => {
  it('lets clients see only themselves and their coach, and give themselves nothing', async () => {
    expect(await as(CLIENT, 'select name from members order by name')).toEqual([{ name: 'Ana' }, { name: 'Dan' }]);
    await expect(as(CLIENT, `update members set role = 'coach'`)).rejects.toThrow(/permission denied/);
    await expect(as(CLIENT, `insert into members values ($1, $2, 'coach', 'Dan')`, [otherWs, CLIENT])).rejects.toThrow(/permission denied/);
  });

  it('lets a coach remove a client but not a coach', async () => {
    expect(await as(CLIENT, 'delete from members where user_id <> $1 returning name', [CLIENT])).toEqual([]);
    expect(await as(COACH, `delete from members where name in ('Dan', 'Ana') returning name`)).toEqual([{ name: 'Dan' }]);
    expect(await as(CLIENT, 'select * from exercises')).toEqual([]);
  });
});

it('opens nothing of what Supabase opens by itself', async () => {
  // Every new table and function in public starts open there, so each migration has to close its own.
  const open = async (role: string) => (await db.query<Row>(`select p.proname f from pg_proc p where p.pronamespace = 'public'::regnamespace and has_function_privilege($1, p.oid, 'execute') order by 1`, [role])).rows.map((r) => r.f);
  expect(await open('anon')).toEqual(['invite_preview', 'password_reset_preview']);
  expect(await open('authenticated')).toEqual(['accept_invite', 'benchmark_results', 'cheer', 'create_invite', 'create_password_reset', 'finish_media', 'give_program', 'group_results', 'invite_preview', 'media_uses', 'next_plan', 'own_phases', 'password_reset_preview', 'plan_reach', 'programs_of', 'ranking', 'renew_invite', 'save_day', 'save_device', 'save_look', 'show_parts', 'start_program', 'stop_program', 'team_sizes']);
  const tables = async (what: string, role: string) => (await db.query<Row>(`select c.relname t from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and (${what}) order by 1`, role ? [role] : [])).rows.map((r) => r.t);
  expect(await tables(`has_any_column_privilege($1, c.oid, 'select, insert, update') or has_table_privilege($1, c.oid, 'delete, truncate')`, 'anon')).toEqual([]);
  expect(await tables(`has_table_privilege($1, c.oid, 'truncate, references, trigger')`, 'authenticated')).toEqual([]);
  expect(await tables('not c.relrowsecurity', '')).toEqual([]);
});
