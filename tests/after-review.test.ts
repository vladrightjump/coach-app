// The database changes after the big review, run over data that was already there, as on the live database.
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { explain } from '../src/lib/errors.ts';
import { bestFrom, type Rec } from '../src/lib/records.ts';
import { showsAt, type Rule } from '../src/lib/when.ts';
import { workName } from '../src/lib/workout.ts';
import { SECTIONS } from '../src/lib/types.ts';
import { STORAGE } from './storage.ts';

const id = (n: number) => `00000000-0000-0000-0000-0000000000${String(n).padStart(2, '0')}`;
const [COACH, DAN, EVA, ION, LEO] = [id(1), id(2), id(3), id(4), id(5)];
const db = new PGlite();
type Row = Record<string, unknown>;
let [ws, team, squat, program] = ['', '', '', ''];
const old: Record<string, string> = {};
/** What was in the database just before and just after. */
const kept: { before: Row; after: Row }[] = [];

const all = async (sql: string, params: unknown[] = []) => (await db.query<Row>(sql, params)).rows;
const as = (user: string, sql: string, params: unknown[] = []): Promise<Row[]> =>
  db.transaction(async (tx) => {
    await tx.query(`select set_config('test.uid', $1, true)`, [user]);
    await tx.exec('set local role authenticated');
    return (await tx.query<Row>(sql, params)).rows;
  });
const insert = (user: string, table: string, columns: Row, more = 'returning *') =>
  as(user, `insert into ${table} (${Object.keys(columns).join()}) values (${Object.keys(columns).map((_, i) => `$${i + 1}`).join()}) ${more}`, Object.values(columns));
const draft = (more: Row = {}): Row => ({ user_id: null, team_id: null, day: '2026-12-21', position: 1, kind: 'engine', name: 'Engine', note: '', minutes: 20, score: 'time', items: [], ...more });
const plan = async (more: Row = {}) => String((await insert(COACH, 'workout_parts', { workspace_id: ws, ...draft(more), items: '[]' }))[0]!.id);
/** Upserts like the app: every column that is sent replaces the old one. */
const send = (user: string, table: string, keys: string, row: Row) => insert(user, table, row, `on conflict (${keys}) do update set ${Object.keys(row).map((k) => `${k} = excluded.${k}`).join()}`);
const log = (user: string, part: string, more: Row = {}) => send(user, 'part_logs', 'part_id, user_id', { workspace_id: ws, part_id: part, user_id: user, day: '2026-12-21', done_at: ago(0), ...more });
const setBest = (user: string, person: string, kg: number, updated_at: string) => send(user, 'best_lifts', 'workspace_id, user_id, exercise_id', { workspace_id: ws, user_id: person, exercise_id: squat, kg, updated_at });
const typed = (person: string, value: number, day: string) => insert(person, 'records', { workspace_id: ws, user_id: person, exercise_id: squat, key: 'weight|1||', value, day });
const best = async (person: string) => (await all('select kg::float kg from best_lifts where user_id = $1', [person]))[0]?.kg ?? null;
const inApp = async (person: string) => bestFrom((await all('select *, value::float as value, day::text as day, created_at::text as created_at from records where user_id = $1', [person])) as unknown as Rec[]);
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const dayIn = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
const save = (parts: Row[], more: { person?: string; day?: string; own?: string } = {}) => as(COACH, 'select save_day($1, $2, person => $3, on_day => $4, own => $5)', [ws, JSON.stringify(parts), more.person ?? null, more.day ?? null, more.own ?? null]);
const dayOf = async (part: string) => (await all('select day::text from workout_parts where id = $1', [part]))[0]!.day;
const counts = async () => Object.fromEntries(await Promise.all(['workout_parts', 'part_logs', 'set_logs', 'feedback', 'records', 'messages', 'members', 'publish_rules', 'templates'].map(async (t) => [t, (await all(`select count(*)::int n from ${t}`))[0]!.n])));
/** Who may run each function, and how it runs. */
const functions = async () => Object.fromEntries((await all(`select p.oid::regprocedure::text f, coalesce(p.proacl::text, '') acl, p.prosecdef d, p.provolatile v, p.proconfig::text c, pg_get_function_result(p.oid) r from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'private') order by 1`)).map(({ f, ...r }) => [f, r]));

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    ${STORAGE}
    create schema auth; grant usage on schema auth, public to anon, authenticated;
    create table auth.users (id uuid primary key, email text);
    create table auth.sessions (id serial, user_id uuid);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    insert into auth.users (id) select unnest(array['${[COACH, DAN, EVA, ION, LEO].join(`','`)}'])::uuid;
  `);
  const files = readdirSync('supabase/migrations').sort();
  const at = files.findIndex((f) => f.endsWith('_after_review.sql'));
  const run = async (some: string[]) => { for (const f of some) await db.exec(readFileSync(`supabase/migrations/${f}`, 'utf8')); };
  await run(at < 0 ? files : files.slice(0, at));
  await db.exec(`insert into private.starter_exercises (name, kind, measure) values ('Back Squat', 'strength', 'weight_reps')`);
  ws = String((await all(`select private.new_workspace('One') id`))[0]!.id);
  squat = String((await all('select id from exercises'))[0]!.id);
  await db.query(`insert into members (workspace_id, user_id, role, name) values ($1, $2, 'coach', 'Ana'), ($1, $3, 'client', 'Dan'), ($1, $4, 'client', 'Eva'), ($1, $5, 'client', 'Ion'), ($1, $6, 'client', 'Leo')`, [ws, COACH, DAN, EVA, ION, LEO]);
  team = String((await insert(COACH, 'teams', { workspace_id: ws, name: 'Morning', id: id(9) }))[0]!.id);
  for (const user_id of [DAN, EVA]) await insert(COACH, 'team_members', { workspace_id: ws, team_id: team, user_id }, '');
  program = String((await insert(COACH, 'templates', { workspace_id: ws, kind: 'program', name: 'Base', length: 14, parts: JSON.stringify([0, 3, 8].map((offset) => ({ offset, kind: 'strength', name: `Day ${offset}`, items: [] }))) }))[0]!.id);
  // The live data has all of these.
  old.run = await plan({ note: '5 km run' });
  old.row = await plan({ day: '2026-12-23', note: '500 m row' });
  await log(EVA, old.run, { seconds: 1500 });
  await log(EVA, old.row, { seconds: 110, day: '2026-12-23' });
  old.future = await plan({ name: 'Fast clock' });
  await log(EVA, old.future, { seconds: 900, done_at: ago(-60 * 24 * 30) });
  await setBest(DAN, DAN, 100, ago(5));
  await typed(DAN, 140, '2020-05-01');
  await setBest(EVA, EVA, 80, ago(5));
  await typed(EVA, 85, dayIn(1));
  await insert(EVA, 'feedback', { workspace_id: ws, user_id: EVA, day: '2026-12-21', feel: 3, energy: 3 }, '');
  await insert(EVA, 'messages', { workspace_id: ws, client_id: EVA, sender_id: EVA, body: 'My knee hurts' }, '');
  await insert(COACH, 'publish_rules', { workspace_id: ws, team_id: team, mode: 'days_ahead', days_ahead: 3, hour: 6 }, '');
  const look = async () => ({ counts: await counts(), functions: await functions(), best: [await best(DAN), await best(EVA)], logs: await all('select * from part_logs order by part_id, user_id') });
  const before = await look();
  await run(at < 0 ? [] : files.slice(at, at + 1));
  kept.push({ before, after: await look() });
  // Later changes have tests of their own, and what follows here has to stay true with them.
  await run(at < 0 ? [] : files.slice(at + 1));
});

describe('the change itself', () => {
  it('keeps every row, and who may run each function', () => {
    const [{ before, after }] = kept as [(typeof kept)[number]];
    expect([after.counts, after.logs]).toEqual([before.counts, before.logs]);
    expect(after.functions).toMatchObject(before.functions as object);
    const added = Object.keys(after.functions as object).filter((f) => !(f in (before.functions as object)));
    expect(added.sort()).toEqual(['private.member_left()', 'private.newer_stays()', 'private.own_name(text,text)']);
    for (const f of added) expect((after.functions as Record<string, Row>)[f]!.acl).not.toMatch(/(^|[{,])=X|authenticated|anon/);
  });
  it('takes back a best that a result from years before had raised, and no other', () => {
    expect([kept[0]!.before.best, kept[0]!.after.best]).toEqual([[140, 85], [100, 85]]);
  });
});

describe('a section that someone logged', () => {
  it('stays on its day, with everything else that was sent with it', async () => {
    const [done, sets, free] = [await plan({ name: 'Done' }), await plan({ name: 'Sets', kind: 'strength', score: 'done' }), await plan({ name: 'Free' })];
    await log(EVA, done, { seconds: 600 });
    await insert(EVA, 'set_logs', { workspace_id: ws, part_id: sets, user_id: EVA, item_id: 'a', set_no: 1, exercise_id: squat, day: '2026-12-21', kg: 50, reps: 5 }, '');
    for (const part of [done, sets]) await expect(save([draft({ id: free, name: 'Changed' }), draft({ id: part, day: '2026-12-24' })])).rejects.toMatchObject({ message: 'already_logged', detail: 'moved' });
    expect([await dayOf(done), (await all('select name from workout_parts where id = $1', [free]))[0]!.name]).toEqual(['2026-12-21', 'Free']);
    // What it says can still change, one without results can still move, and back again.
    await save([draft({ id: done, name: 'Better' }), draft({ id: free, day: '2026-12-24' })]);
    expect([(await all('select name from workout_parts where id = $1', [done]))[0]!.name, await dayOf(free)]).toEqual(['Better', '2026-12-24']);
    await save([draft({ id: free })]);
    expect(await dayOf(free)).toBe('2026-12-21');
  });
  it('can be sent again on the same day, also with new ones and for a day of one person', async () => {
    const [mine, fresh] = [crypto.randomUUID(), crypto.randomUUID()];
    const own = draft({ id: mine, user_id: LEO, own_day: true, day: '2027-03-01' });
    await save([own], { person: LEO, day: '2027-03-01', own: 'on' });
    await log(LEO, mine, { seconds: 300, day: '2027-03-01' });
    await save([own, draft({ id: fresh, day: '2027-03-02' })]);
    expect([await dayOf(mine), await dayOf(fresh)]).toEqual(['2027-03-01', '2027-03-02']);
    await expect(save([], { person: LEO, day: '2027-03-01', own: 'off' })).rejects.toThrow(/already_logged/);
  });
});

describe('the same workout', () => {
  const before = async (part: string) => (await as(EVA, 'select before from ranking($1)', [part]))[0]!.before as Row | null;
  const better = async (part: string) => (await as(EVA, 'select better_by from group_results($1)', [part]))[0]!.better_by;
  it('is never one that is only called after its kind', async () => {
    expect([await before(old.row!), await better(old.row!)]).toEqual([null, null]);
  });
  it('is one with the same own name, with any capitals', async () => {
    const [first, second] = [await plan({ name: 'Long Row' }), await plan({ name: ' long row', day: '2026-12-22' })];
    await log(EVA, first, { seconds: 1000 });
    await log(EVA, second, { seconds: 990, day: '2026-12-22' });
    expect([(await before(second))?.seconds, await better(second)]).toEqual([1000, 10]);
  });
  it('is one with the same benchmark, and what is only called after its kind isn\'t part of it', async () => {
    const [first, second] = [await plan({ benchmark: 'b' }), await plan({ benchmark: 'b', name: 'Friday', day: '2026-12-22' })];
    await log(EVA, first, { seconds: 800 });
    await log(EVA, second, { seconds: 790, day: '2026-12-22' });
    expect((await before(second))?.seconds).toBe(800);
    expect((await as(EVA, `select seconds from benchmark_results($1) where benchmark = 'b'`, [ws])).map((r) => r.seconds)).toEqual([800, 790]);
  });
  it('has the same name in the database and in the app', async () => {
    for (const { id: kind, name } of SECTIONS)
      for (const given of [name, name.toUpperCase(), ` ${name} `, 'Fran', 'FRAN ', '', 'Engine'])
        expect(((await all('select private.own_name($1, $2) n', [kind, given]))[0]!.n ?? ''), `${kind} ${given}`).toBe(workName({ kind, name: given, items: [], score: 'time' }));
  });
});

describe('a best', () => {
  it('counts from the day it was said, whatever is told later about the days before', async () => {
    await setBest(COACH, ION, 100, ago(1));
    await typed(ION, 140, '2020-05-01');
    expect([await best(ION), await inApp(ION)]).toEqual([100, 100]);
    await typed(ION, 105, dayIn(0));
    expect([await best(ION), await inApp(ION)]).toEqual([105, 105]);
    // The same day still counts after it is said lower.
    await setBest(ION, ION, 90, ago(0));
    expect([await best(ION), await inApp(ION)]).toEqual([90, 90]);
  });
  it('that was said earlier doesn\'t replace one that was said later', async () => {
    await setBest(COACH, LEO, 120, ago(10));
    await setBest(LEO, LEO, 100, ago(30));
    expect(await best(LEO)).toBe(120);
    expect(await all('select value::float v from records where user_id = $1', [LEO])).toEqual([{ v: 120 }]);
  });
  it('that was said without a signal still counts after a result that came in between', async () => {
    await typed(LEO, 125, dayIn(0));
    await setBest(LEO, LEO, 130, ago(5));
    expect([await best(LEO), await inApp(LEO)]).toEqual([130, 130]);
  });
});

describe('a result from two phones', () => {
  const secondsOf = async (part: string) => (await all('select seconds from part_logs where part_id = $1', [part]))[0]!.seconds;
  it('is the one that was logged last, not the one that arrived last', async () => {
    const part = await plan({ name: 'Two phones' });
    await log(EVA, part, { seconds: 1440, done_at: ago(5) });
    await log(EVA, part, { seconds: 1800, done_at: ago(30) });
    expect(await secondsOf(part)).toBe(1440);
    await log(EVA, part, { seconds: 1430, done_at: ago(1) });
    expect(await secondsOf(part)).toBe(1430);
  });
  it('is the same for sets and for how a day felt', async () => {
    const part = await plan({ name: 'Sets', kind: 'strength', score: 'done' });
    const set = (reps: number, done_at: string) => send(EVA, 'set_logs', 'part_id, user_id, item_id, set_no', { workspace_id: ws, part_id: part, user_id: EVA, item_id: 'a', set_no: 1, exercise_id: squat, day: '2026-12-21', kg: 50, reps, done_at });
    const felt = (feel: number, sent_at: string) => send(EVA, 'feedback', 'workspace_id, user_id, day', { workspace_id: ws, user_id: EVA, day: '2026-12-22', feel, energy: 3, sent_at });
    await set(5, ago(5)); await set(3, ago(30));
    await felt(4, ago(5)); await felt(1, ago(30));
    expect([(await all('select reps from set_logs where part_id = $1', [part]))[0]!.reps, (await all(`select feel from feedback where day = '2026-12-22'`))[0]!.feel]).toEqual([5, 4]);
  });
  it('can be corrected after a phone with a fast clock sent it, also one from before', async () => {
    const part = await plan({ name: 'Fast' });
    await log(EVA, part, { seconds: 600, done_at: ago(-600) });
    expect((await all('select done_at <= now() ok from part_logs where part_id = $1', [part]))[0]!.ok).toBe(true);
    await log(EVA, part, { seconds: 610 });
    await log(EVA, old.future!, { seconds: 910 });
    expect([await secondsOf(part), await secondsOf(old.future!)]).toEqual([610, 910]);
  });
  it('can still be sent by a copy of the app that says no time', async () => {
    const part = await plan({ name: 'Plain' });
    await insert(EVA, 'part_logs', { workspace_id: ws, part_id: part, user_id: EVA, day: '2026-12-21', seconds: 60 }, '');
    await as(EVA, 'update part_logs set seconds = 61 where part_id = $1', [part]);
    expect(await secondsOf(part)).toBe(61);
  });
});

it('a message says that it went to several people, and one from before didn\'t', async () => {
  await insert(COACH, 'messages', { workspace_id: ws, client_id: EVA, sender_id: COACH, body: 'Gym is closed', to_many: true }, '');
  expect(await as(COACH, 'select body, to_many from messages where client_id = $1 order by created_at', [EVA])).toEqual([{ body: 'My knee hurts', to_many: false }, { body: 'Gym is closed', to_many: true }]);
  await expect(as(COACH, 'update messages set to_many = false')).rejects.toThrow(/permission denied/);
});

it('a plan can show up on the day itself, and never after it', async () => {
  const rule = (days_ahead: number): Rule => ({ user_id: DAN, team_id: null, mode: 'days_ahead', days_ahead, weekday: null, hour: 6 });
  await expect(insert(COACH, 'publish_rules', { workspace_id: ws, ...rule(-1) })).rejects.toThrow(/check/);
  await expect(insert(COACH, 'publish_rules', { workspace_id: ws, ...rule(61) })).rejects.toThrow(/check/);
  await insert(COACH, 'publish_rules', { workspace_id: ws, ...rule(0) }, '');
  const part = await plan({ user_id: DAN, day: '2027-02-01' });
  const at = (await all('select visible_from at time zone private.coach_zone(workspace_id) as t from workout_parts where id = $1', [part]))[0]!.t as Date;
  const inWords = (d: Date) => [d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()];
  expect(inWords(at)).toEqual(inWords(showsAt(rule(0), '2027-02-01')!));
});

it('a program that is too large says so, and not that the connection is bad', async () => {
  const parts = JSON.stringify(Array.from({ length: 150 }, (_, offset) => ({ offset, kind: 'strength', name: 'Long', note: Array.from({ length: 400 }, () => crypto.randomUUID()).join(' '), items: [] })));
  const error = await as(COACH, 'update templates set parts = $1 where id = $2', [parts, program]).then(() => null, (e: { code: string; message: string }) => ({ code: e.code, message: e.message }));
  expect(error).toMatchObject({ code: '23514' });
  expect(explain(error)).toMatch(/^This is too much to save in one piece/);
  expect(explain({ code: '23514', message: 'another check' })).toMatch(/Check your connection/);
});

describe('someone who is removed', () => {
  it('leaves no plan from today on, and keeps every result with its section', async () => {
    const day = dayIn(-1);
    await as(COACH, 'select give_program($1, $2, $3, $4)', [ws, program, [ION], day]);
    const theirs = async () => (await all(`select name, archived_at is null shown from workout_parts where user_id = $1 order by day, name`, [ION])).map((r) => [r.name, r.shown]);
    const logged = await plan({ user_id: ION, name: 'Logged', day: dayIn(5) });
    const changed = draft({ id: crypto.randomUUID(), user_id: ION, own_day: true, day: dayIn(4), name: 'Changed' });
    await log(ION, logged, { seconds: 60, day: dayIn(5) });
    await save([changed], { person: ION, day: dayIn(4), own: 'on' });
    const shared = await plan({ name: 'Shared', day: dayIn(4) });
    await as(COACH, 'delete from members where workspace_id = $1 and user_id = $2', [ws, ION]);
    expect(await theirs()).toEqual([['Day 0', true], ['Day 3', false], ['Changed', false], ['Logged', true], ['Day 8', false]]);
    expect(await all('select seconds from part_logs where user_id = $1', [ION])).toEqual([{ seconds: 60 }]);
    // Back again: the shared day, and nothing of the old one next to it.
    await db.query(`insert into members (workspace_id, user_id, role, name) values ($1, $2, 'client', 'Ion')`, [ws, ION]);
    expect((await as(ION, 'select id from workout_parts where day = $1', [dayIn(4)])).map((r) => r.id)).toEqual([shared]);
  });
  it('can delete the account, and a whole group can go', async () => {
    await plan({ user_id: LEO, day: dayIn(3) });
    await db.query('delete from auth.users where id = $1', [LEO]);
    expect(await all('select id from workout_parts where user_id = $1', [LEO])).toEqual([]);
    await db.query('delete from workspaces where id = $1', [ws]);
    expect(await all('select id from workout_parts')).toEqual([]);
  });
});
