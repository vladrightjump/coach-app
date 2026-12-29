// Records, scores, rankings and benchmarks: who can read and write them, checked against the real migrations.
// The last migration runs over data that was already there, as it does on the live database.
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { bestFrom, type Rec } from '../src/lib/records.ts';
import { ALL, fits, inPlaces, type Kind, type Ranked, type Value } from '../src/lib/scores.ts';
import { STORAGE } from './storage.ts';

const id = (n: number) => `00000000-0000-0000-0000-00000000000${n}`;
const [COACH, DAN, EVA, OUT, OTHER_COACH, LEFT, ION] = [id(1), id(2), id(3), id(4), id(5), id(6), id(7)];
const db = new PGlite();
type Row = Record<string, unknown>;
let ws = '';
let team = '';
let squat = '';
let row = '';
const old: Record<string, string> = {};
const MAX = 'weight|1||';

const as = (user: string, sql: string, params: unknown[] = []): Promise<Row[]> =>
  db.transaction(async (tx) => {
    await tx.query(`select set_config('test.uid', $1, true)`, [user]);
    await tx.exec('set local role authenticated');
    return (await tx.query<Row>(sql, params)).rows;
  });
const all = async (sql: string, params: unknown[] = []) => (await db.query<Row>(sql, params)).rows;
const insert = (user: string, table: string, columns: Row, more = 'returning *') =>
  as(user, `insert into ${table} (${Object.keys(columns).join()}) values (${Object.keys(columns).map((_, i) => `$${i + 1}`).join()}) ${more}`, Object.values(columns));
const plan = async (columns: Row = {}) => String((await insert(COACH, 'workout_parts', { workspace_id: ws, day: '2026-12-28', kind: 'engine', name: 'Engine', score: 'time', ...columns }))[0]!.id);
/** What the app sends for a whole section. */
const log = async (user: string, part: string, result: Row, day = '2026-12-28') => {
  const columns: Row = { workspace_id: ws, part_id: part, user_id: user, day, ...result };
  await insert(user, 'part_logs', columns, `on conflict (part_id, user_id) do update set ${['day', ...Object.keys(result)].map((k) => `${k} = excluded.${k}`).join()} returning part_id`);
};
/** A best counts from the day it was said, which is today here. */
const TODAY = new Date().toISOString().slice(0, 10);
/** What every version of the app sends for a test. */
const tested = (user: string, part: string, value: number, { test = MAX, exercise = squat, day = TODAY, item = 'a' } = {}) =>
  as(user, `insert into set_logs (workspace_id, part_id, user_id, item_id, set_no, exercise_id, day, test, value) values ($1, $2, $3, $4, 1, $5, $6, $7, $8)
    on conflict (part_id, user_id, item_id, set_no) do update set test = excluded.test, value = excluded.value, done_at = now()`, [ws, part, user, item, exercise, day, test, value]);
const setBest = (user: string, person: string, kg: number, exercise = squat) =>
  as(user, `insert into best_lifts (workspace_id, user_id, exercise_id, kg) values ($1, $2, $3, $4) on conflict (workspace_id, user_id, exercise_id) do update set kg = excluded.kg`, [ws, person, exercise, kg]);
const add = (user: string, person: string, value: number, more: Row = {}) => insert(user, 'records', { workspace_id: ws, user_id: person, exercise_id: squat, key: MAX, value, day: TODAY, ...more });
const best = async (person: string, exercise = squat) => (await all('select kg::float kg from best_lifts where user_id = $1 and exercise_id = $2', [person, exercise]))[0]?.kg ?? null;
const history = async (person: string, key = MAX) => (await all('select value::float v from records where user_id = $1 and key = $2 order by created_at', [person, key])).map((r) => r.v);
/** The same rule as in the app, which shows a best before the server has answered. */
const sameAsApp = async (person: string) => expect(bestFrom((await all('select *, value::float as value, day::text as day, created_at::text as created_at from records where user_id = $1 and exercise_id = $2', [person, squat])) as Rec[])).toBe(await best(person));
const ranking = (user: string, part: string) => as(user, 'select * from ranking($1)', [part]);
const places = async (user: string, part: string) => (await ranking(user, part)).map((r) => `${String(r.place)} ${String(r.name)}`);

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    ${STORAGE}
    create schema auth; grant usage on schema auth, public to anon, authenticated;
    create table auth.users (id uuid primary key, email text);
    create table auth.sessions (id serial, user_id uuid);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    insert into auth.users (id) select unnest(array['${[COACH, DAN, EVA, OUT, OTHER_COACH, LEFT, ION].join(`','`)}'])::uuid;
  `);
  const files = readdirSync('supabase/migrations').sort();
  const at = files.findIndex((f) => f.endsWith('_records.sql'));
  for (const f of files.slice(0, at)) await db.exec(readFileSync(`supabase/migrations/${f}`, 'utf8'));
  await db.exec(`insert into private.starter_exercises (name, kind, measure) values ('Back Squat', 'strength', 'weight_reps'), ('RowErg', 'engine', 'distance_time')`);
  ws = String((await all(`select private.new_workspace('One') id`))[0]!.id);
  const other = String((await all(`select private.new_workspace('Two') id`))[0]!.id);
  [squat, row] = (await all('select id from exercises where workspace_id = $1 order by name', [ws])).map((r) => String(r.id)) as [string, string];
  await db.query(
    `insert into members (workspace_id, user_id, role, name) values ($1, $3, 'coach', 'Ana'), ($1, $4, 'client', 'Dan'), ($1, $5, 'client', 'Eva'), ($1, $6, 'client', 'Out'), ($2, $7, 'coach', 'Mia'), ($1, $8, 'client', 'Left'), ($1, $9, 'client', 'Ion')`,
    [ws, other, COACH, DAN, EVA, OUT, OTHER_COACH, LEFT, ION],
  );
  team = String((await insert(COACH, 'teams', { workspace_id: ws, name: 'Morning', id: id(9) }))[0]!.id);
  for (const user_id of [DAN, EVA, ION]) await as(COACH, 'insert into team_members (workspace_id, team_id, user_id) values ($1, $2, $3)', [ws, team, user_id]);
  // What is on the live database before this stage.
  old.test = await plan({ day: '2026-10-05', kind: 'test', name: 'Test', score: 'done' });
  await tested(DAN, old.test, 110, { day: '2026-10-05' });
  await tested(DAN, old.test, 492, { day: '2026-10-05', test: 'time|2000 m||', exercise: row, item: 'b' });
  await tested(EVA, old.test, 80, { day: '2026-10-05', test: 'weight|||' });
  await setBest(DAN, DAN, 105);
  await setBest(EVA, EVA, 80);
  await setBest(EVA, EVA, 60, row);
  old.fran = await plan({ day: '2026-10-06', name: 'Fran ' });
  old.timed = await plan({ day: '2026-10-07', team_id: team });
  await log(DAN, old.timed, { seconds: 1000 }, '2026-10-07');
  old.amrap = await plan({ day: '2026-10-07', name: 'Cindy', score: 'rounds' });
  await log(DAN, old.amrap, { rounds: 17, reps: 4 }, '2026-10-07');
  old.done = await plan({ day: '2026-10-07', kind: 'strength', name: 'Strength', score: 'done' });
  await log(DAN, old.done, {}, '2026-10-07');
  // What is locked when it starts to copy tests and bests, so one that is saved at that moment is copied or followed, never missed.
  const sql = readFileSync(`supabase/migrations/${files[at]}`, 'utf8');
  await db.transaction(async (tx) => {
    await tx.exec(sql.slice(0, sql.indexOf('insert into public.records')));
    old.locked = (await tx.query<Row>(`select relation::regclass::text t from pg_locks where mode = 'ShareRowExclusiveLock' and relation in ('set_logs'::regclass, 'best_lifts'::regclass) order by 1`)).rows.map((r) => r.t).join();
    await tx.rollback();
  });
  for (const f of files.slice(at)) await db.exec(readFileSync(`supabase/migrations/${f}`, 'utf8'));
});

describe('what was there before', () => {
  it('keeps every best as it was, and starts the history with tests and bests', async () => {
    expect([await best(DAN), await best(EVA), await best(EVA, row)]).toEqual([105, 80, 60]);
    // Lower than an earlier test, because Dan said so.
    expect(await history(DAN)).toEqual([110, 105]);
    expect(await history(DAN, 'time|2000 m||')).toEqual([492]);
    // Told by the test already, so it isn't there twice.
    expect(await all('select key, value::float, set_best from records where user_id = $1 and exercise_id = $2', [EVA, squat])).toEqual([{ key: MAX, value: 80, set_best: false }]);
    await sameAsApp(DAN);
  });
  it('can not change while it is copied', () => {
    expect(old.locked).toBe('best_lifts,set_logs');
  });
  it('asks for the same results as before', async () => {
    expect(await as(DAN, 'select score, better, also, benchmark from workout_parts where id = any ($1) order by score', [[old.timed, old.amrap, old.done]])).toEqual([
      { score: 'done', better: null, also: [], benchmark: null }, { score: 'rounds', better: null, also: [], benchmark: 'Cindy' }, { score: 'time', better: null, also: [], benchmark: null },
    ]);
    expect((await as(DAN, 'select seconds, rounds, reps, score, capped, more from part_logs order by seconds, rounds'))).toEqual([
      { seconds: 1000, rounds: null, reps: null, score: null, capped: false, more: {} }, { seconds: null, rounds: 17, reps: 4, score: null, capped: false, more: {} }, { seconds: null, rounds: null, reps: null, score: null, capped: false, more: {} },
    ]);
    expect(await as(EVA, 'select name, seconds from group_results($1)', [old.timed])).toEqual([{ name: 'Dan', seconds: 1000 }]);
  });
  it('knows ready-made workouts people already have', async () => {
    expect((await all('select benchmark from workout_parts where id = $1', [old.fran]))[0]).toEqual({ benchmark: 'Fran' });
  });
});

describe('records', () => {
  it('belong to the person and their coaches', async () => {
    await add(DAN, DAN, 50, { key: 'weight|5||' });
    await add(COACH, DAN, 55, { key: 'weight|5||' });
    for (const [who, count] of [[DAN, 2], [COACH, 2], [EVA, 0], [OTHER_COACH, 0]] as const) expect(await as(who, `select value from records where key = 'weight|5||'`)).toHaveLength(count);
    for (const who of [EVA, OTHER_COACH]) {
      await expect(add(who, DAN, 1)).rejects.toThrow(/row-level security/);
      expect(await as(who, 'delete from records where user_id = $1 returning id', [DAN])).toEqual([]);
    }
    await expect(add(COACH, OTHER_COACH, 1)).rejects.toThrow(/row-level security/);
  });
  it('close when someone leaves', async () => {
    await add(LEFT, LEFT, 70);
    await tested(LEFT, old.test!, 80);
    await as(COACH, 'delete from members where user_id = $1', [LEFT]);
    expect(await as(LEFT, 'select * from records')).toEqual([]);
    expect(await as(LEFT, 'delete from records returning id')).toEqual([]);
    await expect(add(LEFT, LEFT, 71)).rejects.toThrow(/row-level security/);
    expect(await as(COACH, 'select value::float from records where user_id = $1 order by value', [LEFT])).toEqual([{ value: 70 }, { value: 80 }]);
  });
  it('can only be typed in or deleted, and only as something the app knows', async () => {
    await expect(as(DAN, 'update records set value = 1')).rejects.toThrow(/permission denied/);
    await expect(add(DAN, DAN, 1, { set_best: true })).rejects.toThrow(/permission denied/);
    await expect(add(DAN, DAN, 1, { part_id: old.test })).rejects.toThrow(/permission denied/);
    await expect(add(DAN, DAN, 0)).rejects.toThrow(/check/);
    await expect(add(DAN, DAN, 5, { key: 'luck|1||' })).rejects.toThrow(/check/);
  });
  it('get a best that an older app saves, and the plan follows a deleted mistake', async () => {
    await setBest(OUT, OUT, 100);
    await setBest(OUT, OUT, 100);
    expect(await history(OUT)).toEqual([100]);
    await setBest(COACH, OUT, 200);
    expect([await history(OUT), await best(OUT)]).toEqual([[100, 200], 200]);
    await as(OUT, 'delete from records where value = 200');
    expect([await history(OUT), await best(OUT)]).toEqual([[100], 100]);
    await sameAsApp(OUT);
  });
  it('take a higher test as the best by itself, and only a higher one', async () => {
    const test = await plan({ kind: 'test', name: 'Test', score: 'done' });
    await tested(OUT, test, 95);
    expect(await best(OUT)).toBe(100);
    await tested(OUT, test, 110);
    // An older app sends the best too. It is there already.
    await setBest(OUT, OUT, 110);
    expect([await history(OUT), await best(OUT)]).toEqual([[100, 110], 110]);
    await tested(OUT, test, 105);
    expect(await best(OUT)).toBe(105);
    await as(OUT, 'delete from set_logs where part_id = $1', [test]);
    expect([await history(OUT), await best(OUT)]).toEqual([[100], 100]);
  });
  it('believe someone who says their best is lower now', async () => {
    await setBest(OUT, OUT, 90);
    await add(OUT, OUT, 92.5);
    expect(await best(OUT)).toBe(92.5);
    await add(OUT, OUT, 80, { day: '2026-01-01' });
    expect(await best(OUT)).toBe(92.5);
    await sameAsApp(OUT);
  });
  it('stay deleted when the same test is sent again', async () => {
    const test = await plan({ kind: 'test', name: 'Test', score: 'done' });
    await tested(ION, test, 9, { test: 'reps|||' });
    await as(ION, 'delete from records');
    await tested(ION, test, 9, { test: 'reps|||' });
    expect(await history(ION, 'reps|||')).toEqual([]);
    await tested(ION, test, 10, { test: 'reps|||' });
    expect(await history(ION, 'reps|||')).toEqual([10]);
  });
  it('never stop a set or a test from being saved', async () => {
    const test = await plan({ kind: 'test', name: 'Test', score: 'done' });
    await tested(ION, test, 2000);
    await tested(ION, test, 3, { test: 'something else', item: 'b' });
    expect(await as(ION, 'select value::float from set_logs where part_id = $1 order by value', [test])).toEqual([{ value: 3 }, { value: 2000 }]);
    expect(await best(ION)).toBeNull();
  });
  it('are counted for one person and exercise at a time, so two phones at once give the right best', async () => {
    const test = await plan({ kind: 'test', name: 'Test', score: 'done' });
    // One connection can't show the second phone waiting, only the lock it waits for.
    const locks = (sql: string, params: unknown[]) => db.transaction(async (tx) => {
      await tx.query(sql, params);
      const held = (await tx.query<Row>(`select objid from pg_locks where locktype = 'advisory'`)).rows.map((r) => r.objid);
      await tx.rollback();
      return held;
    });
    const tests = (person: string) => locks(`insert into set_logs (workspace_id, part_id, user_id, item_id, set_no, exercise_id, day, test, value) values ($1, $2, $3, 'a', 1, $4, '2026-12-28', $5, 300)`, [ws, test, person, squat, MAX]);
    const said = (person: string) => locks('insert into best_lifts (workspace_id, user_id, exercise_id, kg) values ($1, $2, $3, 301) on conflict (workspace_id, user_id, exercise_id) do update set kg = excluded.kg', [ws, person, squat]);
    const dans = await tests(DAN);
    expect([dans.length, await said(DAN)]).toEqual([1, dans]);
    expect(await tests(EVA)).not.toEqual(dans);
  });
  it('go with an account that is deleted', async () => {
    await all('delete from auth.users where id = $1', [LEFT]);
    expect(await all('select id from records where user_id = $1', [LEFT])).toEqual([]);
    expect(await best(LEFT)).toBeNull();
  });
});

describe('scores', () => {
  const part: Record<string, string> = {};
  const good: Record<Kind, Value> = { time: 60, rounds: { rounds: 3, reps: 0 }, weight: 82.5, reps: 0, calories: 212, meters: 4200, centimeters: 41.5, watts: 250, cadence: 90, heart_rate: 168, feel: 5, words: 'Felt fast' };
  const bad: Record<Kind, Value> = { time: 0, rounds: { rounds: -1, reps: 0 }, weight: 1001, reps: -1, calories: 10_001, meters: 100_001, centimeters: 10_001, watts: 3001, cadence: 301, heart_rate: 0, feel: 6, words: '  ' };
  const columns = (kind: Kind, v: Value): Row => (kind === 'time' ? { seconds: v } : kind === 'rounds' ? (v as Row) : kind === 'words' ? { score: kind, words: v } : { score: kind, value: v });

  it('of every kind are kept, and one that can\'t be true is refused', async () => {
    for (const kind of ALL) {
      part[kind] = await plan({ score: kind, name: kind, team_id: team });
      expect([kind, fits(kind, good[kind]), fits(kind, bad[kind])]).toEqual([kind, true, false]);
      await log(DAN, part[kind]!, columns(kind, good[kind]));
      await expect(log(DAN, part[kind]!, columns(kind, bad[kind])), kind).rejects.toThrow(/check/);
      const other = ALL[(ALL.indexOf(kind) + 1) % ALL.length]!;
      await log(DAN, part[other] ?? old.done!, { more: JSON.stringify({ [kind]: good[kind] }) });
      await expect(log(DAN, old.done!, { more: JSON.stringify({ [kind]: bad[kind] }) }), `more ${kind}`).rejects.toThrow(/check/);
    }
  });
  it('need to say what they count', async () => {
    await expect(log(DAN, old.done!, { value: 5 })).rejects.toThrow(/check/);
    await expect(log(DAN, old.done!, { score: 'luck', value: 5 })).rejects.toThrow(/check/);
    await expect(log(DAN, old.done!, { score: 'words' })).rejects.toThrow(/check/);
    await expect(log(DAN, old.done!, { more: JSON.stringify({ luck: 5 }) })).rejects.toThrow(/check/);
    await expect(log(DAN, old.done!, { more: JSON.stringify([5]) })).rejects.toThrow(/check/);
    await expect(log(DAN, old.done!, { more: JSON.stringify({ time: 60, weight: 1, reps: 1, calories: 1, meters: 1 }) })).rejects.toThrow(/check/);
  });
  it('are asked for by the coach: four more at most, and only known ones', async () => {
    await plan({ also: ['calories', 'heart_rate', 'feel', 'words'] });
    await expect(plan({ also: ['calories', 'heart_rate', 'feel', 'words', 'reps'] })).rejects.toThrow(/check/);
    await expect(plan({ also: ['luck'] })).rejects.toThrow(/check/);
    await expect(plan({ score: 'luck' })).rejects.toThrow(/check/);
    await expect(plan({ better: 'both' })).rejects.toThrow(/check/);
  });
  it('are read only by the person and their coaches, words too', async () => {
    for (const [who, count] of [[DAN, 1], [COACH, 1], [EVA, 0], [OTHER_COACH, 0]] as const) expect(await as(who, 'select words from part_logs where part_id = $1', [part.words])).toHaveLength(count);
  });
  it('never rank words, faces, heart rate or a tick', async () => {
    for (const kind of ['words', 'feel', 'heart_rate'] as const) for (const who of [DAN, EVA, COACH]) expect([kind, await ranking(who, part[kind]!)]).toEqual([kind, []]);
    expect(await ranking(COACH, old.done!)).toEqual([]);
    for (const kind of ['time', 'rounds', 'weight', 'reps', 'calories', 'meters', 'centimeters', 'watts', 'cadence']) expect([kind, await places(EVA, part[kind]!)]).toEqual([kind, ['1 Dan']]);
  });
  it('have a usual one that belongs to the coach who chose it', async () => {
    await insert(COACH, 'settings', { workspace_id: ws, user_id: COACH, usual_team: 'time', usual_person: 'weight' });
    expect(await as(COACH, 'select usual_team, usual_person from settings')).toEqual([{ usual_team: 'time', usual_person: 'weight' }]);
    expect(await as(DAN, 'select usual_team from settings')).toEqual([]);
    await expect(as(COACH, `update settings set usual_team = 'luck'`)).rejects.toThrow(/check/);
  });
});

describe('a section saved by an older app', () => {
  const sent = { id: id(8), user_id: null, team_id: null, day: '2026-12-29', position: 1, kind: 'engine', name: 'Bike', note: '', minutes: 20, effort: 7, score: 'calories', format: null, items: [], own_day: false };
  const save = (more: Row = {}) => as(COACH, 'select save_day($1, $2::jsonb)', [ws, JSON.stringify([{ ...sent, ...more }])]);
  const saved = async () => (await all('select name, score, better, also, benchmark from workout_parts where id = $1', [id(8)]))[0];
  it('keeps the score it doesn\'t know', async () => {
    await save({ better: 'less', also: ['heart_rate'], benchmark: 'b1' });
    await save({ name: 'Bike sprints' });
    expect(await saved()).toEqual({ name: 'Bike sprints', score: 'calories', better: 'less', also: ['heart_rate'], benchmark: 'b1' });
    // Less was about the calories.
    await save({ score: 'rounds' });
    expect(await saved()).toMatchObject({ score: 'rounds', better: null, also: ['heart_rate'], benchmark: 'b1' });
    await save({ better: null, also: [], benchmark: null });
    expect(await saved()).toEqual({ name: 'Bike', score: 'calories', better: null, also: [], benchmark: null });
  });
  it('starts without anything new', async () => {
    await as(COACH, 'select save_day($1, $2::jsonb)', [ws, JSON.stringify([{ ...sent, id: id(9), score: 'time' }])]);
    expect((await all('select better, also, benchmark from workout_parts where id = $1', [id(9)]))[0]).toEqual({ better: null, also: [], benchmark: null });
  });
});

describe('the ranking', () => {
  let race = '';
  it('puts people stopped by the limit after everyone who finished', async () => {
    race = await plan({ team_id: team, name: 'Race', format: JSON.stringify({ type: 'for_time', cap: 12 }) });
    await log(COACH, race, { seconds: 700 });
    await log(ION, race, { seconds: 658 });
    await log(DAN, race, { rounds: 3, reps: 10, capped: true });
    expect(await places(EVA, race)).toEqual(['1 Ion', '2 Ana', '3 Dan']);
    await log(EVA, race, { rounds: 4, reps: 0, capped: true });
    expect(await places(DAN, race)).toEqual(['1 Ion', '2 Ana', '3 Eva', '4 Dan']);
    // An older app shows only the times, as it always did.
    expect((await as(DAN, 'select name, seconds from group_results($1)', [race]))).toEqual([{ name: 'Ion', seconds: 658 }, { name: 'Ana', seconds: 700 }]);
  });
  it('is for the people of the section, and never for one-to-one plans', async () => {
    expect([(await ranking(DAN, race)).length, (await ranking(COACH, race)).length, (await ranking(OUT, race)).length, (await ranking(OTHER_COACH, race)).length, (await ranking(LEFT, race)).length]).toEqual([4, 4, 0, 0, 0]);
    const own = await plan({ user_id: DAN });
    await log(DAN, own, { seconds: 100 });
    for (const who of [DAN, EVA, COACH]) expect(await ranking(who, own)).toEqual([]);
    await as(COACH, 'update workout_parts set archived_at = now() where id = $1', [own]);
    await expect(as(EVA, 'select private.counted(l) from part_logs l')).rejects.toThrow(/permission denied/);
    await expect(db.transaction(async (tx) => { await tx.exec('set local role anon'); await tx.query('select * from ranking($1)', [race]); })).rejects.toThrow(/permission denied/);
  });
  it('waits until a hidden section shows up', async () => {
    await db.query(`update workout_parts set visible_from = now() + interval '1 day' where id = $1`, [race]);
    expect([(await ranking(DAN, race)).length, (await ranking(COACH, race)).length]).toEqual([0, 4]);
    await expect(as(DAN, 'select cheer($1, $2, true)', [race, ION])).rejects.toThrow(/not_allowed/);
    await db.query('update workout_parts set visible_from = null where id = $1', [race]);
  });
  it('leaves out people who hide their results, except for themselves', async () => {
    await insert(ION, 'settings', { workspace_id: ws, user_id: ION, hidden: true });
    expect(await places(DAN, race)).toEqual(['1 Ana', '2 Eva', '3 Dan']);
    expect(await places(COACH, race)).toEqual(['1 Ana', '2 Eva', '3 Dan']);
    expect((await places(ION, race))[0]).toBe('1 Ion');
    await expect(as(DAN, 'select cheer($1, $2, true)', [race, ION])).rejects.toThrow(/not_allowed/);
    await as(ION, 'update settings set hidden = false');
  });
  it('shares a place between equal results, within a level', async () => {
    const part = await plan({ team_id: team, score: 'rounds', name: 'AMRAP' });
    await log(DAN, part, { rounds: 7, reps: 2 });
    await log(EVA, part, { rounds: 7, reps: 2 });
    await log(ION, part, { rounds: 7, reps: 1 });
    await log(COACH, part, { rounds: 8, reps: 0 });
    expect(await places(DAN, part)).toEqual(['1 Ana', '2 Dan', '2 Eva', '4 Ion']);
    await as(COACH, 'update members set level = 2 where user_id = $1', [ION]);
    expect(await places(DAN, part)).toEqual(['1 Ana', '2 Dan', '2 Eva', '1 Ion']);
    await as(COACH, 'update members set level = 1 where user_id = $1', [ION]);
  });
  it('counts what the coach says is better, and only what the section asks for now', async () => {
    const part = await plan({ team_id: team, score: 'calories', name: 'Bike' });
    await log(DAN, part, { score: 'calories', value: 200 });
    await log(EVA, part, { score: 'calories', value: 212 });
    await log(ION, part, { score: 'meters', value: 5000 });
    expect(await places(DAN, part)).toEqual(['1 Eva', '2 Dan']);
    await as(COACH, `update workout_parts set better = 'less' where id = $1`, [part]);
    expect(await places(DAN, part)).toEqual(['1 Dan', '2 Eva']);
    await as(COACH, `update workout_parts set better = null, score = 'time' where id = $1`, [part]);
    expect(await places(DAN, part)).toEqual([]);
    expect(await as(DAN, 'select score, value::float from part_logs where part_id = $1', [part])).toEqual([{ score: 'calories', value: 200 }]);
  });
  it('gives the same places as the app', async () => {
    const rows = await ranking(DAN, race) as Ranked[];
    expect(inPlaces('time', null, rows).map((r) => [r.place, r.name])).toEqual(rows.map((r) => [r.place, r.name]));
  });
  it('lets people cheer for any result in it', async () => {
    await as(EVA, 'select cheer($1, $2, true)', [race, DAN]);
    const dan = async (who: string) => (await ranking(who, race)).find((r) => r.name === 'Dan');
    expect([await dan(EVA), await dan(ION)]).toMatchObject([{ cheers: 1, cheered: true }, { cheers: 1, cheered: false }]);
    await expect(as(DAN, 'select cheer($1, $2, true)', [race, DAN])).rejects.toThrow(/not_allowed/);
    await expect(as(OUT, 'select cheer($1, $2, true)', [race, DAN])).rejects.toThrow(/not_allowed/);
  });
  it('brings the last time from the same group, by the name', async () => {
    const before = async (part: string) => (await ranking(EVA, part)).find((r) => r.name === 'Dan')!.before;
    const next = await plan({ team_id: team, name: 'race', day: '2026-12-30' });
    await log(DAN, next, { seconds: 690 }, '2026-12-30');
    expect(await before(next)).toEqual({ seconds: null, rounds: 3, reps: 10, value: null, capped: true });
    // For everyone, so what was done in the team stays there. A personal one stays with Dan.
    const wide = await plan({ name: 'Race', day: '2026-12-31' });
    await log(DAN, wide, { seconds: 680 }, '2026-12-31');
    expect(await before(wide)).toBeNull();
  });
  it('shows a client only times from sections they have too', async () => {
    const evening = String((await insert(COACH, 'teams', { workspace_id: ws, name: 'Evening', id: id(8).replace('-0000-', '-1111-') }, 'returning id'))[0]!.id);
    for (const user_id of [DAN, OUT]) await as(COACH, 'insert into team_members (workspace_id, team_id, user_id) values ($1, $2, $3)', [ws, evening, user_id]);
    const alone = await plan({ team_id: evening, name: 'Ladder', day: '2026-12-01' });
    await log(DAN, alone, { seconds: 500 }, '2026-12-01');
    const both = await plan({ team_id: evening, also_teams: [team], name: 'Ladder', day: '2026-12-08' });
    await log(DAN, both, { seconds: 480 }, '2026-12-08');
    const before = async (who: string, part = both) => ((await ranking(who, part)).find((r) => r.name === 'Dan')!.before as Row | null)?.seconds ?? null;
    const better = async (who: string) => (await as(who, `select better_by from group_results($1) where name = 'Dan'`, [both]))[0]!.better_by;
    // Eva is only in the morning. Dan did it with the evening.
    expect([await before(EVA), await before(OUT), await before(DAN), await before(COACH)]).toEqual([null, 500, 500, 500]);
    expect([await better(EVA), await better(OUT), await better(DAN), await better(COACH)]).toEqual([null, 20, 20, 20]);
    // An earlier one they do have, but that they can't see yet.
    await db.query(`update workout_parts set visible_from = now() + interval '1 day' where id = $1`, [alone]);
    expect([await before(OUT), await before(DAN), await before(COACH)]).toEqual([null, 500, 500]);
  });
});

describe('benchmarks', () => {
  const B = '11111111-1111-1111-1111-111111111111';
  it('compare with last time after they are renamed', async () => {
    const first = await plan({ team_id: team, name: 'Friday chipper', benchmark: B, day: '2026-11-06' });
    await log(DAN, first, { seconds: 2090 }, '2026-11-06');
    const second = await plan({ team_id: team, name: 'The long one', benchmark: B, day: '2026-12-04' });
    await log(DAN, second, { seconds: 2060 }, '2026-12-04');
    // Another workout with the old name isn't the same one.
    const third = await plan({ team_id: team, name: 'Friday chipper', benchmark: 'other', day: '2026-12-11' });
    await log(DAN, third, { seconds: 500 }, '2026-12-11');
    expect((await ranking(EVA, second))[0]!.before).toMatchObject({ seconds: 2090 });
    expect((await ranking(EVA, third))[0]!.before).toBeNull();
  });
  it('give people their own results and coaches everyone\'s', async () => {
    const results = async (who: string, person: string | null = null) => (await as(who, 'select name, user_id, seconds from benchmark_results($1, $2) where benchmark = $3', [ws, person, B]));
    expect((await results(DAN)).map((r) => [r.name, r.seconds])).toEqual([['Friday chipper', 2090], ['The long one', 2060]]);
    expect(await results(COACH)).toHaveLength(2);
    expect(await results(COACH, EVA)).toEqual([]);
    for (const who of [EVA, OTHER_COACH, LEFT]) expect(await results(who, DAN)).toEqual([]);
    // Still theirs after the section is deleted.
    await as(COACH, 'update workout_parts set archived_at = now() where benchmark = $1', [B]);
    expect(await results(DAN)).toHaveLength(2);
  });
  it('find results from before by the name, and whole tests without one', async () => {
    const before = await plan({ user_id: EVA, name: 'fran', day: '2026-09-01' });
    await log(EVA, before, { seconds: 300 }, '2026-09-01');
    const test = await plan({ user_id: EVA, kind: 'test', name: 'My race', day: '2026-09-02' });
    await log(EVA, test, { seconds: 3000 }, '2026-09-02');
    const other = await plan({ user_id: EVA, name: 'Just a run', day: '2026-09-03' });
    await log(EVA, other, { seconds: 900 }, '2026-09-03');
    expect((await as(EVA, 'select benchmark, name, score, day::text from benchmark_results($1)', [ws]))).toEqual([{ benchmark: 'Fran', name: 'fran', score: 'time', day: '2026-09-01' }, { benchmark: null, name: 'My race', score: 'time', day: '2026-09-02' }]);
  });
});

it('lets a whole workspace go, with its records and bests', async () => {
  await all('delete from workspaces where id = $1', [ws]);
  expect(await all('select id from records')).toEqual([]);
  expect(await all('select kg from best_lifts')).toEqual([]);
});
