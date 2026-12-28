// Who can plan, see and log what, checked against the real migrations.
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, expect, it } from 'vitest';
import { STORAGE } from './storage.ts';

const COACH = '00000000-0000-0000-0000-000000000001';
const DAN = '00000000-0000-0000-0000-000000000002';
const EVA = '00000000-0000-0000-0000-000000000003';
const OTHER_COACH = '00000000-0000-0000-0000-000000000004';
const db = new PGlite();
type Row = Record<string, unknown>;
let ws = '';
let otherWs = '';
let squat = '';
const part: Record<string, string> = {};

const as = (user: string, sql: string, params: unknown[] = []): Promise<Row[]> =>
  db.transaction(async (tx) => {
    await tx.query(`select set_config('test.uid', $1, true)`, [user]);
    await tx.exec('set local role authenticated');
    return (await tx.query<Row>(sql, params)).rows;
  });
const plan = async (user: string, person: string | null, name: string) =>
  String((await as(user, `insert into workout_parts (workspace_id, user_id, day, kind, name) values ($1, $2, '2026-12-28', 'strength', $3) returning id`, [ws, person, name]))[0]!.id);
const done = (user: string, owner: string, id: string) =>
  as(user, `insert into part_logs (workspace_id, part_id, user_id, day) values ($1, $2, $3, '2026-12-28') returning part_id`, [ws, id, owner]);
const set = (user: string, id: string, kg: number) =>
  as(
    user,
    `insert into set_logs (workspace_id, part_id, user_id, item_id, set_no, exercise_id, day, kg, reps) values ($1, $2, $3, 'a', 1, $4, '2026-12-28', $5, 5)
     on conflict (part_id, user_id, item_id, set_no) do update set kg = excluded.kg returning kg`,
    [ws, id, user, squat, kg],
  );

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    ${STORAGE}
    create schema auth; grant usage on schema auth, public to anon, authenticated;
    create table auth.users (id uuid primary key, email text);
    create table auth.sessions (id serial, user_id uuid);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    insert into auth.users (id) values ('${COACH}'), ('${DAN}'), ('${EVA}'), ('${OTHER_COACH}');
  `);
  for (const f of readdirSync('supabase/migrations').sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, 'utf8'));
  await db.exec(`insert into private.starter_exercises (name, kind, measure) values ('Back Squat', 'strength', 'weight_reps')`);
  ws = String((await db.query<Row>(`select private.new_workspace('One') id`)).rows[0]!.id);
  otherWs = String((await db.query<Row>(`select private.new_workspace('Two') id`)).rows[0]!.id);
  squat = String((await db.query<Row>('select id from exercises where workspace_id = $1', [ws])).rows[0]!.id);
  await db.query(
    `insert into members (workspace_id, user_id, role, name) values ($1, $3, 'coach', 'Ana'), ($1, $4, 'client', 'Dan'), ($1, $5, 'client', 'Eva'), ($2, $6, 'coach', 'Mia')`,
    [ws, otherWs, COACH, DAN, EVA, OTHER_COACH],
  );
  part.all = await plan(COACH, null, 'Everyone');
  part.dan = await plan(COACH, DAN, 'For Dan');
  part.eva = await plan(COACH, EVA, 'For Eva');
});

it('shows people the shared plan and their own, and nobody else the plan', async () => {
  const names = async (u: string) => (await as(u, 'select name from workout_parts order by name')).map((r) => r.name);
  expect(await names(DAN)).toEqual(['Everyone', 'For Dan']);
  expect(await names(COACH)).toEqual(['Everyone', 'For Dan', 'For Eva']);
  expect(await names(OTHER_COACH)).toEqual([]);
});

it('lets only the coach plan, and only for their own members', async () => {
  await expect(plan(DAN, DAN, 'Mine')).rejects.toThrow(/row-level security/);
  await expect(plan(COACH, OTHER_COACH, 'Stranger')).rejects.toThrow(/row-level security/);
  await expect(plan(OTHER_COACH, null, 'Intruder')).rejects.toThrow(/row-level security/);
  expect(await as(DAN, `update workout_parts set name = 'Hacked' returning id`)).toEqual([]);
  await expect(as(COACH, 'update workout_parts set user_id = null')).rejects.toThrow(/permission denied/);
});

it('lets people log only their own results, in parts they can see', async () => {
  expect(await done(DAN, DAN, part.all!)).toHaveLength(1);
  expect(await done(DAN, DAN, part.dan!)).toHaveLength(1);
  await expect(done(DAN, DAN, part.eva!)).rejects.toThrow(/row-level security/);
  await expect(done(DAN, EVA, part.all!)).rejects.toThrow(/row-level security/);
  await expect(done(COACH, DAN, part.all!)).rejects.toThrow();
  expect(await set(DAN, part.dan!, 80)).toEqual([{ kg: '80.00' }]);
  expect(await set(DAN, part.dan!, 82.5)).toEqual([{ kg: '82.50' }]);
  await expect(set(DAN, part.eva!, 80)).rejects.toThrow(/row-level security/);
});

it('shows results to the person and their coach only', async () => {
  for (const [who, count] of [[DAN, 1], [COACH, 1], [EVA, 0], [OTHER_COACH, 0]] as const) {
    expect(await as(who, 'select kg from set_logs')).toHaveLength(count);
  }
});

it('keeps feedback private to the person and their coach', async () => {
  const send = (u: string, owner: string) =>
    as(u, `insert into feedback (workspace_id, user_id, day, feel, energy, note) values ($1, $2, '2026-12-28', 4, 3, 'Knee hurt') returning day`, [ws, owner]);
  await send(DAN, DAN);
  await expect(send(EVA, DAN)).rejects.toThrow();
  await expect(send(OTHER_COACH, OTHER_COACH)).rejects.toThrow(/row-level security/);
  expect(await as(EVA, 'select note from feedback')).toEqual([]);
  expect(await as(COACH, 'select note from feedback')).toEqual([{ note: 'Knee hurt' }]);
});

it('lets the person and the coach set a best lift', async () => {
  const best = (u: string, owner: string, kg: number) =>
    as(u, `insert into best_lifts (workspace_id, user_id, exercise_id, kg) values ($1, $2, $3, $4) on conflict (workspace_id, user_id, exercise_id) do update set kg = excluded.kg returning kg`, [ws, owner, squat, kg]);
  await best(DAN, DAN, 100);
  expect(await best(COACH, DAN, 105)).toEqual([{ kg: '105.00' }]);
  await expect(best(EVA, DAN, 1)).rejects.toThrow(/row-level security/);
  await expect(best(COACH, OTHER_COACH, 1)).rejects.toThrow(/row-level security/);
});

it('shows a team plan to the team only', async () => {
  const [team] = await as(COACH, `insert into teams (id, workspace_id, name) values (gen_random_uuid(), $1, 'Morning') returning id`, [ws]);
  const join = (u: string, person: string) => as(u, 'insert into team_members (workspace_id, team_id, user_id) values ($1, $2, $3)', [ws, team!.id, person]);
  await join(COACH, EVA);
  await expect(join(DAN, DAN)).rejects.toThrow(/row-level security/);
  await expect(join(COACH, OTHER_COACH)).rejects.toThrow(/foreign key/);
  const write = (u: string, columns: string, values: string) =>
    as(u, `insert into workout_parts (workspace_id, team_id, day, kind, name${columns}) values ($1, $2, '2026-12-28', 'cooldown', 'Team row'${values}) returning id`, [ws, team!.id]);
  const [p] = await write(COACH, '', '');
  await expect(write(COACH, ', user_id', `, '${EVA}'`)).rejects.toThrow(/one_target/);
  await expect(write(EVA, '', '')).rejects.toThrow(/row-level security/);
  const sees = async (u: string) => (await as(u, 'select id from workout_parts where id = $1', [p!.id])).length;
  expect([await sees(EVA), await sees(DAN), await sees(COACH), await sees(OTHER_COACH)]).toEqual([1, 0, 1, 0]);
  expect([(await as(EVA, 'select name from teams')).length, (await as(DAN, 'select name from teams')).length]).toEqual([1, 0]);
  await done(EVA, EVA, String(p!.id));
  await expect(done(DAN, DAN, String(p!.id))).rejects.toThrow(/row-level security/);

  await as(COACH, 'update teams set archived_at = now() where id = $1', [team!.id]);
  expect(await sees(EVA)).toBe(0);
  expect(await as(EVA, 'select part_id from part_logs')).toHaveLength(1);
});

it('hides a deleted part but keeps its results', async () => {
  await as(COACH, 'update workout_parts set archived_at = now() where id = $1', [part.dan]);
  expect(await as(DAN, 'select id from workout_parts where id = $1', [part.dan])).toEqual([]);
  expect(await as(DAN, 'select kg from set_logs')).toHaveLength(1);
});

it('takes what was done without a signal before the coach withdrew the section, and shows it nowhere new', async () => {
  const [team] = await as(COACH, `insert into teams (id, workspace_id, name) values (gen_random_uuid(), $1, 'Offline') returning id`, [ws]);
  const add = (person: string) => as(COACH, 'insert into team_members (workspace_id, team_id, user_id) values ($1, $2, $3)', [ws, team!.id, person]);
  const make = async (columns: Row = {}) => {
    const row: Row = { workspace_id: ws, day: '2026-12-29', kind: 'engine', name: 'Withdrawn', score: 'time', ...columns };
    return String((await as(COACH, `insert into workout_parts (${Object.keys(row).join()}) values (${Object.keys(row).map((_, i) => `$${i + 1}`).join()}) returning id`, Object.values(row)))[0]!.id);
  };
  const withdraw = (p: string) => as(COACH, 'update workout_parts set archived_at = now() where id = $1', [p]);
  const comment = (user: string, p: string) => as(user, `insert into messages (workspace_id, client_id, sender_id, body, part_id) values ($1, $2, $2, 'Hard', $3)`, [ws, user, p]);
  /** As the app sends it: again when the answer got lost. */
  const send = async (user: string, p: string) => {
    for (const seconds of [600, 590]) await as(user, `insert into part_logs (workspace_id, part_id, user_id, day, seconds) values ($1, $2, $3, '2026-12-29', $4) on conflict (part_id, user_id) do update set seconds = excluded.seconds`, [ws, p, user, seconds]);
    await set(user, p, 60);
    await set(user, p, 62.5);
    await comment(user, p);
  };
  const refused = async (user: string, p: string) => { for (const write of [done(user, user, p), set(user, p, 1), comment(user, p)]) await expect(write).rejects.toThrow(/row-level security/); };
  await add(DAN);

  const [own, all, teams] = [await make({ user_id: DAN }), await make(), await make({ team_id: team!.id })];
  for (const p of [own, all, teams]) {
    await withdraw(p);
    await send(DAN, p);
  }
  // Nothing of it comes back into the plan, the ranking or another person's view.
  for (const p of [own, all, teams]) {
    expect(await as(DAN, 'select id from workout_parts where id = $1', [p])).toEqual([]);
    for (const who of [DAN, EVA, COACH]) expect([...await as(who, 'select name from ranking($1)', [p]), ...await as(who, 'select name from group_results($1)', [p])]).toEqual([]);
    expect(await as(EVA, 'select part_id from part_logs where part_id = $1', [p])).toEqual([]);
    expect(await as(COACH, 'select seconds from part_logs where part_id = $1', [p])).toEqual([{ seconds: 590 }]);
  }
  // It was never theirs: somebody else's, another team's, another group's, or one that was still hidden.
  for (const p of [own, teams]) await refused(EVA, p);
  for (const p of [own, all, teams]) await expect(done(OTHER_COACH, OTHER_COACH, p)).rejects.toThrow(/row-level security/);
  const hidden = await make({ user_id: DAN });
  await db.query(`update workout_parts set visible_from = now() + interval '1 hour', archived_at = now() where id = $1`, [hidden]);
  await refused(DAN, hidden);
  // Its hour passes, but by then it was gone.
  await db.query(`update workout_parts set visible_from = now() - interval '1 minute', archived_at = now() - interval '1 hour' where id = $1`, [hidden]);
  await refused(DAN, hidden);
  // It was gone before they came.
  await db.query(`update workout_parts set archived_at = now() - interval '1 day' where id = $1`, [teams]);
  await add(EVA);
  await refused(EVA, teams);

  // The whole team was deleted, or they were taken out of it halfway through.
  const [later, half] = [await make({ team_id: team!.id }), await make({ team_id: team!.id })];
  await set(DAN, half, 50);
  await as(COACH, 'delete from team_members where team_id = $1 and user_id = $2', [team!.id, DAN]);
  await send(DAN, half);
  await refused(DAN, later);
  await as(COACH, 'update teams set archived_at = now() where id = $1', [team!.id]);
  await send(EVA, later);
  expect(await as(EVA, 'select id from workout_parts where id = $1', [later])).toEqual([]);
  await db.query('delete from set_logs where part_id = any ($1)', [[own, all, teams, half, later]]);
  await db.query('delete from part_logs where part_id = any ($1)', [[own, all, teams, half, later]]);
});

it('keeps results when someone leaves, but closes their access', async () => {
  await as(COACH, 'delete from members where user_id = $1', [DAN]);
  expect(await as(DAN, 'select * from set_logs')).toEqual([]);
  expect(await as(DAN, 'select * from workout_parts')).toEqual([]);
  await expect(as(DAN, `insert into set_logs (workspace_id, part_id, user_id, item_id, set_no, exercise_id, day) values ($1, $2, $3, 'late', 1, $4, '2026-12-28')`, [ws, part.dan, DAN, squat])).rejects.toThrow(/row-level security/);
  expect(await as(COACH, 'select kg from set_logs')).toHaveLength(1);
});

it('keeps the rounds and extra reps of an AMRAP', async () => {
  const [row] = await as(COACH, `insert into workout_parts (workspace_id, day, kind, name, score, format) values ($1, '2026-12-28', 'engine', 'Cindy', 'rounds', '{"type": "amrap", "minutes": 20}') returning id`, [ws]);
  const save = (rounds: number, reps: number) =>
    as(EVA, `insert into part_logs (workspace_id, part_id, user_id, day, rounds, reps) values ($1, $2, $3, '2026-12-28', $4, $5) on conflict (part_id, user_id) do update set rounds = excluded.rounds, reps = excluded.reps returning rounds, reps`, [ws, row!.id, EVA, rounds, reps]);
  expect(await save(17, 4)).toEqual([{ rounds: 17, reps: 4 }]);
  expect(await save(18, 0)).toEqual([{ rounds: 18, reps: 0 }]);
  await expect(save(-1, 0)).rejects.toThrow(/check/);
});

it('keeps the result of a test next to the sets', async () => {
  const id = String((await as(COACH, `insert into workout_parts (workspace_id, user_id, day, kind, name) values ($1, $2, '2026-12-28', 'test', 'Test') returning id`, [ws, EVA]))[0]!.id);
  const save = (test: string | null, value: number | null) =>
    as(EVA, `insert into set_logs (workspace_id, part_id, user_id, item_id, set_no, exercise_id, day, test, value) values ($1, $2, $3, 'a', 1, $4, '2026-12-28', $5, $6)
      on conflict (part_id, user_id, item_id, set_no) do update set test = excluded.test, value = excluded.value returning test, value`, [ws, id, EVA, squat, test, value]);
  expect(await save('time|2000 m||', 484)).toHaveLength(1);
  expect((await as(COACH, 'select value::float from set_logs where part_id = $1', [id]))[0]!.value).toBe(484);
  await expect(save('time|2000 m||', null)).rejects.toThrow(/set_logs_test_value/);
  await expect(save('time|2000 m||', 0)).rejects.toThrow(/check/);
  await expect(as(COACH, `insert into exercises (workspace_id, name, kind, measure) values ($1, 'Odd', 'test', 'reps')`, [ws])).rejects.toThrow(/kind_check/);
});

it('adds the movements of the HYROX fitness test to libraries that lack them, once', async () => {
  const sql = readFileSync('supabase/migrations/20261228150000_tests.sql', 'utf8');
  const extra = sql.slice(sql.indexOf('with extra'));
  const count = async () => (await db.query<{ n: number }>(`select count(*)::int n from exercises where name in ('Stationary Lunge', 'Hand-Release Push-Up')`)).rows[0]!.n;
  await db.exec(extra);
  expect(await count()).toBe(4);
  await db.exec(extra);
  expect(await count()).toBe(4);
});
