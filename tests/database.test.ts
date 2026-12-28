// Runs the real migrations in an in-memory Postgres and checks who can do what.
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';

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
    create schema auth; grant usage on schema auth, public to anon, authenticated;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    insert into auth.users values ('${COACH}'), ('${CLIENT}'), ('${OTHER_COACH}'), ('${NEWCOMER}');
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
    expect(await as(null, 'select * from invite_preview($1)', [token])).toEqual([{ workspace_name: 'One', person: 'Elena', role: 'client' }]);
    await as(NEWCOMER, 'select accept_invite($1)', [token]);
    expect(await as(NEWCOMER, 'select role, name from members')).toEqual([{ role: 'client', name: 'Elena' }]);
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

describe('members', () => {
  it('lets clients see only themselves and give themselves nothing', async () => {
    expect(await as(CLIENT, 'select name from members')).toEqual([{ name: 'Dan' }]);
    await expect(as(CLIENT, `update members set role = 'coach'`)).rejects.toThrow(/permission denied/);
    await expect(as(CLIENT, `insert into members values ($1, $2, 'coach', 'Dan')`, [otherWs, CLIENT])).rejects.toThrow(/permission denied/);
  });

  it('lets a coach remove a client but not a coach', async () => {
    expect(await as(CLIENT, 'delete from members returning name')).toEqual([]);
    expect(await as(COACH, `delete from members where name in ('Dan', 'Ana') returning name`)).toEqual([{ name: 'Dan' }]);
    expect(await as(CLIENT, 'select * from exercises')).toEqual([]);
  });
});
