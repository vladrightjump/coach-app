// Programs, plans that wait for someone, versions, sections for several teams and phases:
// who can read and do what, checked against the real migrations.
// The last migration runs over data that was already there, as it does on the live database.
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { aboutProgram, addTo, asSections, dayLine, dayOf, fitLength, firstDays, lengthText, moveBy, stateOf, takeOut, toParts, weekLine, weeksIn, whoLine, withDay, type Start } from '../src/lib/programs.ts';
import { loosen } from '../src/lib/spread.ts';
import { MAIN } from '../src/lib/versions.ts';
import { STORAGE } from './storage.ts';

const id = (n: number) => `00000000-0000-0000-0000-0000000000${String(n).padStart(2, '0')}`;
const [COACH, DAN, EVA, OUT, OTHER_COACH, NEW, NEWER, LEFT, SECOND] = [id(1), id(2), id(3), id(4), id(5), id(6), id(7), id(8), id(9)];
const [MORNING, EVENING, NIGHT] = [id(21), id(22), id(23)];
const db = new PGlite();
type Row = Record<string, unknown>;
let ws = '';
let other = '';
const old: Record<string, string> = {};

const run = (role: string, user: string, sql: string, params: unknown[]): Promise<Row[]> =>
  db.transaction(async (tx) => {
    await tx.query(`select set_config('test.uid', $1, true)`, [user]);
    await tx.exec(`set local role ${role}`);
    return (await tx.query<Row>(sql, params)).rows;
  });
const as = (user: string, sql: string, params: unknown[] = []) => run('authenticated', user, sql, params);
const all = async (sql: string, params: unknown[] = []) => (await db.query<Row>(sql, params)).rows;
const insert = (user: string, table: string, row: Row, more = 'returning *') =>
  as(user, `insert into ${table} (${Object.keys(row).join()}) values (${Object.keys(row).map((_, i) => `$${i + 1}`).join()}) ${more}`, Object.values(row));
const plan = async (columns: Row) => String((await insert(COACH, 'workout_parts', { workspace_id: ws, day: '2031-01-06', kind: 'engine', name: 'Engine', score: 'time', ...columns }, 'returning id'))[0]!.id);
const log = (user: string, part: string, more: Row = {}) => insert(user, 'part_logs', { workspace_id: ws, part_id: part, user_id: user, day: '2031-01-06', ...more }, '');
const sees = async (user: string, part: string) => (await as(user, 'select id from workout_parts where id = $1', [part])).length === 1;
const save = (part: Row) => as(COACH, 'select save_day($1, $2)', [ws, JSON.stringify([{ user_id: null, team_id: null, day: '2031-01-06', position: 1, kind: 'engine', name: 'Engine', note: '', minutes: 20, score: 'time', items: [], ...part }])]);

const item = (n: string) => ({ id: n, exercise_id: id(90), name: 'Back Squat', sets: 3, reps: '5', pct: 80, kg: null, rest: null });
const section = (offset: number, name: string, more: Row = {}) => ({ offset, kind: 'strength', name, note: '', tips: '', media: [], minutes: 20, effort: 7, score: 'done', better: null, also: [], benchmark: null, format: null, items: [item('a')], versions: [], ...more });
/** Something to do on every day of four weeks, and two sections on the first. */
const FOUR_WEEKS = [section(0, 'Warm-up'), ...Array.from({ length: 28 }, (_, i) => section(i, `Day ${i + 1}`))];
const program = async (columns: Row = {}) => String((await insert(COACH, 'templates', { workspace_id: ws, kind: 'program', name: 'Base', length: 28, parts: JSON.stringify(FOUR_WEEKS), level: 'Has lifted a year', days_a_week: 7, minutes: 60, ...columns }, 'returning id'))[0]!.id);
const give = async (template: string, people: string[], first: string | null = null, by = COACH) => (await as(by, 'select person, start from give_program($1, $2, $3, $4)', [ws, template, people, first])).map((r) => String(r.start));
const start = async (user: string, given: string, first: string) => (await as(user, 'select start_program($1, $2)::text first', [given, first]))[0]!.first;
const stop = (user: string, given: string, from: string) => as(user, 'select stop_program($1, $2)', [given, from]);
const listed = (user: string, person: string | null = null) => as(user, 'select user_id, name, level, length, days_a_week, minutes, sections, first_day::text, stopped_on::text from programs_of($1, $2)', [ws, person]);
const daysOf = async (given: string) => (await all('select day::text from workout_parts where start_id = $1 and archived_at is null order by day, position', [given])).map((r) => String(r.day));

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    ${STORAGE}
    create schema auth; grant usage on schema auth, public to anon, authenticated;
    create table auth.users (id uuid primary key, email text);
    create table auth.sessions (id serial, user_id uuid);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    insert into auth.users (id) select unnest(array['${[COACH, DAN, EVA, OUT, OTHER_COACH, NEW, NEWER, LEFT, SECOND].join(`','`)}'])::uuid;
  `);
  const files = readdirSync('supabase/migrations').sort();
  const at = files.findIndex((f) => f.endsWith('_programs.sql'));
  if (at < 0) throw new Error('There is no migration for programs');
  for (const f of files.slice(0, at)) await db.exec(readFileSync(`supabase/migrations/${f}`, 'utf8'));
  ws = String((await all(`select private.new_workspace('One') id`))[0]!.id);
  other = String((await all(`select private.new_workspace('Two') id`))[0]!.id);
  await db.query(
    `insert into members (workspace_id, user_id, role, name) values ($1, $3, 'coach', 'Ana'), ($1, $4, 'client', 'Dan'), ($1, $5, 'client', 'Eva'), ($1, $6, 'client', 'Out'), ($2, $7, 'coach', 'Mia'), ($1, $8, 'client', 'Left'), ($1, $9, 'coach', 'Leo')`,
    [ws, other, COACH, DAN, EVA, OUT, OTHER_COACH, LEFT, SECOND],
  );
  for (const [team, name, people] of [[MORNING, 'Morning', [DAN, EVA]], [EVENING, 'Evening', [EVA]], [NIGHT, 'Night', []]] as const) {
    await insert(COACH, 'teams', { workspace_id: ws, name, id: team });
    for (const user_id of people) await as(COACH, 'insert into team_members (workspace_id, team_id, user_id) values ($1, $2, $3)', [ws, team, user_id]);
  }
  await insert(COACH, 'settings', { workspace_id: ws, user_id: COACH, time_zone: 'Europe/Chisinau' });
  // What is on the live database before this stage.
  old.timed = await plan({ day: '2026-12-01', team_id: MORNING });
  await log(DAN, old.timed, { seconds: 900, day: '2026-12-01' });
  old.token = String((await as(COACH, `select create_invite($1, 'Old') t`, [ws]))[0]!.t);
  old.template = String((await as(COACH, `insert into templates (workspace_id, kind, name, parts) values ($1, 'section', 'Old one', '[{"offset": 0}]') returning id`, [ws]))[0]!.id);
  for (const f of files.slice(at)) await db.exec(readFileSync(`supabase/migrations/${f}`, 'utf8'));
});
beforeEach(async () => { await db.exec(`delete from publish_rules; delete from phases; delete from own_days; delete from program_starts; delete from workout_parts where day > '2027-01-01'`); });

describe('what was there before', () => {
  it('stays as it was', async () => {
    expect(await as(DAN, 'select also_teams, versions, start_id from workout_parts where id = $1', [old.timed])).toEqual([{ also_teams: [], versions: [], start_id: null }]);
    expect(await as(DAN, 'select seconds, version, version_name from part_logs where part_id = $1', [old.timed])).toEqual([{ seconds: 900, version: MAIN, version_name: null }]);
    expect(await as(EVA, 'select name, place, version from ranking($1)', [old.timed])).toEqual([{ name: 'Dan', place: 1, version: MAIN }]);
    expect([await sees(EVA, old.timed!), await sees(OUT, old.timed!)]).toEqual([true, false]);
    expect(await as(COACH, 'select name, program_id from invites')).toEqual([{ name: 'Old', program_id: null }]);
    await expect(as(COACH, `insert into templates (workspace_id, kind, name, parts) values ($1, 'week', 'Empty', '[]')`, [ws])).rejects.toThrow(/check/);
  });
  it('lets an older app make an invite, and a link from before still works', async () => {
    const token = (await as(COACH, `select create_invite(ws => $1, person => 'Ion') t`, [ws]))[0]!.t;
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    await as(NEW, 'select accept_invite($1)', [old.token]);
    expect([await listed(NEW), (await as(NEW, 'select name from members where user_id = $1', [NEW]))[0]]).toEqual([[], { name: 'Old' }]);
    await db.query('delete from members where user_id = $1', [NEW]);
  });
  it('keeps what an older app leaves out when it saves a day', async () => {
    const part = crypto.randomUUID();
    const versions = [{ id: MAIN, name: 'As written', about: '' }, { id: 'v1', name: 'Easier', about: 'New', items: [item('b')] }];
    await save({ id: part, team_id: MORNING, effort: 8, better: 'more', also: ['calories'], benchmark: 'Fran', also_teams: [EVENING], versions });
    await save({ id: part, team_id: MORNING, name: 'New name' });
    expect(await as(COACH, 'select name, effort, better, also, benchmark, also_teams, versions from workout_parts where id = $1', [part])).toEqual([{ name: 'New name', effort: 8, better: 'more', also: ['calories'], benchmark: 'Fran', also_teams: [EVENING], versions }]);
    await save({ id: part, team_id: MORNING, effort: null, better: null, also: [], benchmark: null, also_teams: [], versions: [] });
    expect(await as(COACH, 'select effort, better, also, benchmark, also_teams, versions from workout_parts where id = $1', [part])).toEqual([{ effort: null, better: null, also: [], benchmark: null, also_teams: [], versions: [] }]);
  });
});

describe('a program', () => {
  it('belongs to coaches, and can be empty while it is written', async () => {
    await program({ name: 'Empty', parts: '[]' });
    for (const who of [DAN, OTHER_COACH]) {
      expect(await as(who, `select id from templates where kind = 'program'`)).toEqual([]);
      await expect(insert(who, 'templates', { workspace_id: ws, kind: 'program', name: 'Mine', parts: '[]' })).rejects.toThrow(/row-level security/);
    }
    await expect(program({ days_a_week: 8 })).rejects.toThrow(/check/);
  });
  it('is given by a coach, once while it waits, to people of the group', async () => {
    const base = await program();
    const [given] = await give(base, [DAN]);
    expect(await give(base, [DAN, EVA])).toEqual([given, expect.any(String)]);
    expect(await all('select id from program_starts')).toHaveLength(2);
    for (const who of [DAN, OTHER_COACH]) await expect(give(base, [DAN], null, who)).rejects.toThrow(/not_allowed/);
    await expect(give(base, [OTHER_COACH])).rejects.toThrow(/foreign key/);
    await expect(give(old.template!, [DAN])).rejects.toThrow(/not_allowed/);
    await expect(as(OTHER_COACH, 'select * from give_program($1, $2, $3)', [other, base, [OTHER_COACH]])).rejects.toThrow(/not_allowed/);
    await expect(as(DAN, 'insert into program_starts (workspace_id, user_id, program_id) values ($1, $2, $3)', [ws, DAN, base])).rejects.toThrow(/permission denied/);
    await expect(as(DAN, `update program_starts set first_day = '2031-01-06'`)).rejects.toThrow(/permission denied/);
  });
  it('says what it is before it starts, and nothing about its days', async () => {
    await give(await program(), [DAN]);
    const card = { user_id: DAN, name: 'Base', level: 'Has lifted a year', length: 28, days_a_week: 7, minutes: 60, sections: 29, first_day: null, stopped_on: null };
    expect([await listed(DAN), await listed(COACH), await listed(SECOND, DAN)]).toEqual([[card], [card], [card]]);
    for (const who of [EVA, OUT, OTHER_COACH]) expect([await listed(who), await listed(who, DAN), await as(who, 'select id from program_starts')]).toEqual([[], [], []]);
    expect(await as(DAN, 'select parts from templates')).toEqual([]);
    expect(await as(DAN, `select id from workout_parts where user_id = $1`, [DAN])).toEqual([]);
  });
  it('starts once, for the person or the coach, on the day that was picked first', async () => {
    const [given, evas] = await give(await program(), [DAN, EVA]) as [string, string];
    for (const who of [EVA, OUT, OTHER_COACH]) await expect(start(who, given, '2027-01-04')).rejects.toThrow(/not_allowed/);
    const soon = String((await all(`select (now() + interval '3 days')::date::text d`))[0]!.d);
    const later = String((await all(`select (now() + interval '4 days')::date::text d`))[0]!.d);
    expect([await start(DAN, given, soon), await start(DAN, given, soon), await start(COACH, given, later)]).toEqual([soon, soon, soon]);
    expect(await daysOf(given)).toHaveLength(29);
    expect((await listed(DAN))[0]).toMatchObject({ first_day: soon });
    expect(await start(COACH, evas, '2026-12-01')).toBe('2026-12-01');
  });
  it('can start today or later for a client, not in the past', async () => {
    const [given] = await give(await program(), [DAN]) as [string];
    await expect(start(DAN, given, '2026-01-01')).rejects.toThrow(/day_passed/);
    await expect(start(DAN, given, 'infinity')).rejects.toThrow(/day_passed/);
    await expect(start(COACH, given, 'infinity')).rejects.toThrow(/day_passed/);
  });
  it('writes ordinary sections, each with new exercises, after what is there', async () => {
    await plan({ day: '2031-01-06', position: 4 });
    const versions = [{ id: MAIN, name: 'As written', about: '' }, { id: 'v1', name: 'Easier', about: 'New', items: [item('b')] }];
    // The second one is from before there were versions and more scores.
    const { versions: _v, also: _a, better: _b, benchmark: _c, effort: _e, ...plain } = section(2, 'Row');
    const base = await program({ length: 7, parts: JSON.stringify([section(0, 'Squat', { score: 'time', also: ['calories'], benchmark: 'Fran', versions, format: { type: 'for_time' } }), plain]) });
    const [given] = await give(base, [DAN], '2031-01-06') as [string];
    const rows = await as(DAN, 'select day::text, position, name, user_id, team_id, own_day, effort, score, also, benchmark, format, items, versions, start_id from workout_parts where start_id is not null order by day');
    expect(rows).toMatchObject([
      { day: '2031-01-06', position: 5, name: 'Squat', user_id: DAN, team_id: null, own_day: false, effort: 7, score: 'time', also: ['calories'], benchmark: 'Fran', format: { type: 'for_time' }, start_id: given },
      { day: '2031-01-08', position: 1, name: 'Row', effort: null, also: [], versions: [], format: null },
    ]);
    const [first] = rows as { items: { id: string; name: string }[]; versions: { id: string; items?: { id: string }[] }[] }[];
    expect(first!.items[0]).toMatchObject({ name: 'Back Squat', pct: 80 });
    expect([first!.items[0]!.id, first!.versions[1]!.items![0]!.id]).not.toEqual(['a', 'b']);
    expect(first!.versions.map((v) => [v.id, 'items' in v])).toEqual([[MAIN, false], ['v1', true]]);
  });
  it('starts at once for several people when the coach picks the day, also when it is sent twice', async () => {
    const base = await program();
    const [waiting] = await give(base, [DAN]) as [string];
    const once = await give(base, [DAN, EVA], '2031-01-06');
    expect(once[0]).toBe(waiting);
    expect(await give(base, [DAN, EVA], '2031-01-06')).toEqual(once);
    expect(await all('select id from program_starts')).toHaveLength(2);
    expect(await all('select id from workout_parts where start_id is not null')).toHaveLength(58);
    // Given again for a second round, it can't begin on the same day.
    const [again] = await give(base, [DAN]) as [string];
    await expect(start(COACH, again, '2031-01-06')).rejects.toThrow(/already_started/);
    await start(COACH, again, '2031-02-10');
    expect(await listed(DAN)).toHaveLength(2);
  });
  it('without a section yet can be given but not started', async () => {
    const [given] = await give(await program({ parts: '[]' }), [DAN]) as [string];
    expect((await listed(DAN))[0]).toMatchObject({ sections: 0 });
    await expect(start(DAN, given, '2031-01-06')).rejects.toThrow(/program_empty/);
  });
  it('shows at once whatever the rule says, beside the team, and opens nothing else', async () => {
    await insert(COACH, 'publish_rules', { workspace_id: ws, mode: 'week', weekday: 7, hour: 18 });
    const hidden = await plan({ team_id: MORNING });
    const [given] = await give(await program(), [DAN], '2031-01-06') as [string];
    expect(await as(DAN, 'select id from workout_parts where start_id = $1', [given])).toHaveLength(29);
    // What the coach writes for Dan on that day still waits for its hour.
    const own = await plan({ user_id: DAN });
    expect([await sees(DAN, hidden), await sees(DAN, own)]).toEqual([false, false]);
    await as(COACH, 'select show_parts($1, $2)', [ws, [hidden]]);
    expect(await sees(DAN, hidden)).toBe(true);
    // Moved further away, it stays visible.
    await as(COACH, `update workout_parts set day = '2031-06-02' where start_id = $1 and name = 'Day 1'`, [given]);
    expect(await as(DAN, 'select id from workout_parts where start_id = $1', [given])).toHaveLength(29);
    expect(await as(EVA, 'select id from workout_parts where start_id = $1', [given])).toEqual([]);
  });
  it('can change without changing anything for people in it', async () => {
    const base = await program();
    const [dans, evas] = await give(base, [DAN, EVA]) as [string, string];
    await start(COACH, dans, '2031-01-06');
    await as(COACH, `update templates set name = 'Base two', length = 14, parts = $2 where id = $1`, [base, JSON.stringify([section(0, 'Only this')])]);
    expect(await daysOf(dans)).toHaveLength(29);
    expect((await listed(DAN))[0]).toMatchObject({ name: 'Base', length: 28 });
    // Who starts later gets it as it is then, also when it was archived meanwhile.
    expect((await listed(EVA))[0]).toMatchObject({ name: 'Base two', length: 14, sections: 1 });
    await as(COACH, 'update templates set archived_at = now() where id = $1', [base]);
    await start(COACH, evas, '2031-01-06');
    expect(await daysOf(evas)).toEqual(['2031-01-06']);
  });
  it('stops on day 10, and days 1 to 9 stay with their results', async () => {
    const [given] = await give(await program(), [DAN], '2031-01-04') as [string];
    const parts = await all('select id, day::text from workout_parts where start_id = $1 order by day', [given]);
    for (const p of parts.filter((x) => String(x.day) <= '2031-01-12' && x.day !== '2031-01-06')) await log(DAN, String(p.id), { day: p.day });
    // One of day 20 was done early.
    const early = parts.find((p) => p.day === '2031-01-23')!;
    await log(DAN, String(early.id), { day: early.day });
    const theirs = await plan({ day: '2031-01-20', user_id: DAN });
    for (const who of [DAN, EVA, OTHER_COACH]) await expect(stop(who, given, '2031-01-13')).rejects.toThrow(/not_allowed/);
    await stop(COACH, given, '2031-01-13');
    // Day 3 was missed. It is in the past, so it stays too.
    expect([...new Set(await daysOf(given))]).toEqual([...Array.from({ length: 9 }, (_, i) => `2031-01-${String(i + 4).padStart(2, '0')}`), '2031-01-23']);
    expect(await as(DAN, 'select part_id from part_logs where workspace_id = $1 and day > $2', [ws, '2031-01-01'])).toHaveLength(10);
    expect([await sees(DAN, theirs), (await listed(DAN))[0]!.stopped_on]).toEqual([true, '2031-01-13']);
    // Twice changes nothing.
    await stop(COACH, given, '2031-01-01');
    expect([(await listed(DAN))[0]!.stopped_on, (await daysOf(given)).length]).toEqual(['2031-01-13', 11]);
  });
  it('can be taken back before it starts, not after', async () => {
    const [given] = await give(await program(), [DAN]) as [string];
    for (const who of [DAN, OTHER_COACH]) expect(await as(who, 'delete from program_starts returning id')).toEqual([]);
    const [running] = await give(await program(), [EVA], '2031-01-06') as [string];
    expect(await as(COACH, 'delete from program_starts returning id')).toEqual([{ id: given }]);
    await expect(start(DAN, given, '2031-01-06')).rejects.toThrow(/not_allowed/);
    expect(await daysOf(running)).toHaveLength(29);
  });
  it('closes to someone who left, and keeps what they did', async () => {
    const [given] = await give(await program(), [LEFT], '2031-01-06') as [string];
    const [part] = await all('select id from workout_parts where start_id = $1 order by day limit 1', [given]);
    await log(LEFT, String(part!.id));
    await as(LEFT, 'delete from members where user_id = $1', [LEFT]);
    expect([await listed(LEFT), await as(LEFT, 'select id from program_starts'), await as(LEFT, 'select id from workout_parts')]).toEqual([[], [], []]);
    await expect(start(LEFT, given, '2031-01-06')).rejects.toThrow(/not_allowed/);
    expect(await as(COACH, 'select user_id from part_logs where part_id = $1', [part!.id])).toEqual([{ user_id: LEFT }]);
    await db.query(`insert into members (workspace_id, user_id, role, name) values ($1, $2, 'client', 'Left')`, [ws, LEFT]);
  });
});

describe('a plan before someone joins', () => {
  const invite = async (template: string | null) => String((await as(COACH, `select create_invite($1, 'Radu', $2) t`, [ws, template]))[0]!.t);
  const newest = async () => (await all(`select id, program_id from invites where used_at is null order by created_at desc limit 1`))[0]!;
  const archived = async (template: string) => (await all('select archived_at is not null a from templates where id = $1', [template]))[0]!.a;
  beforeEach(async () => { await db.query('delete from members where user_id = any ($1)', [[NEW, NEWER]]); });

  it('waits for them when they join, and they pick the first day', async () => {
    const own = await program({ name: 'For Radu', personal: true });
    const token = await invite(own);
    const preview = await run('anon', '', 'select * from invite_preview($1)', [token]);
    expect(preview).toEqual([{ workspace_name: 'One', icon: null, person: 'Radu', role: 'client' }]);
    await as(NEW, 'select accept_invite($1)', [token]);
    expect(await listed(NEW)).toMatchObject([{ name: 'For Radu', first_day: null }]);
    expect(await as(NEW, 'select id from workout_parts where user_id = $1', [NEW])).toEqual([]);
    const [given] = await as(NEW, 'select id from program_starts');
    await start(NEW, String(given!.id), String((await all('select current_date::text d'))[0]!.d));
    expect(await daysOf(String(given!.id))).toHaveLength(29);
  });
  it('is only a program of the same group, and only coaches see it', async () => {
    const theirs = String((await insert(OTHER_COACH, 'templates', { workspace_id: other, kind: 'program', name: 'Theirs', parts: '[]' }, 'returning id'))[0]!.id);
    for (const wrong of [theirs, old.template!]) await expect(invite(wrong)).rejects.toThrow(/not_allowed/);
    await invite(null);
    const { id: open } = await newest();
    const put = (user: string, template: string) => as(user, 'update invites set program_id = $2 where id = $1 returning program_id', [open, template]);
    for (const wrong of [theirs, old.template!]) await expect(put(COACH, wrong)).rejects.toThrow(/row-level security|foreign key/);
    const base = await program();
    for (const who of [DAN, OTHER_COACH]) expect(await put(who, base)).toEqual([]);
    expect(await put(COACH, base)).toEqual([{ program_id: base }]);
    await expect(as(COACH, `update invites set name = 'X'`)).rejects.toThrow(/permission denied/);
    expect(await as(DAN, 'select program_id from invites')).toEqual([]);
  });
  it('stays with the coach after the link ended, and goes on a new one', async () => {
    const own = await program({ personal: true });
    const token = await invite(own);
    const { id: open } = await newest();
    await db.query(`update invites set expires_at = now() - interval '1 minute' where id = $1`, [open]);
    await expect(as(NEWER, 'select accept_invite($1)', [token])).rejects.toThrow(/invite_invalid/);
    expect([await archived(own), (await newest()).program_id]).toEqual([false, own]);
    for (const who of [DAN, OTHER_COACH]) await expect(as(who, 'select renew_invite($1)', [open])).rejects.toThrow(/not_allowed/);
    const fresh = String((await as(COACH, 'select renew_invite($1) t', [open]))[0]!.t);
    expect(fresh).toMatch(/^[0-9a-f]{64}$/);
    await expect(as(NEWER, 'select accept_invite($1)', [token])).rejects.toThrow(/invite_invalid/);
    await as(NEWER, 'select accept_invite($1)', [fresh]);
    expect(await listed(NEWER)).toHaveLength(1);
    await expect(as(COACH, 'select renew_invite($1)', [open])).rejects.toThrow(/not_allowed/);
  });
  it('goes away with the invite when it was only for them', async () => {
    const [own, base] = [await program({ personal: true }), await program()];
    for (const template of [own, base]) {
      await invite(template);
      await as(COACH, 'delete from invites where id = $1', [(await newest()).id]);
    }
    expect([await archived(own), await archived(base)]).toEqual([true, false]);
    // While another link carries it, it stays.
    const twice = await program({ personal: true });
    await invite(twice);
    const { id: first } = await newest();
    await invite(twice);
    await as(COACH, 'delete from invites where id = $1', [first]);
    expect(await archived(twice)).toBe(false);
    await as(COACH, 'update invites set program_id = null where program_id = $1', [twice]);
    expect(await archived(twice)).toBe(true);
  });
});

it('keeps a plan that was only for an invite once someone has it', async () => {
  const own = await program({ personal: true });
  await as(COACH, `select create_invite($1, 'Radu', $2)`, [ws, own]);
  await give(own, [DAN]);
  await as(COACH, 'delete from invites where program_id = $1', [own]);
  expect(await all('select archived_at from templates where id = $1', [own])).toEqual([{ archived_at: null }]);
});

describe('versions of a section', () => {
  const versions = [{ id: MAIN, name: 'As written', about: '' }, { id: 'v1', name: 'Easier', about: 'New to barbells', items: [item('b')] }, { id: 'v2', name: 'Hardest', about: '', items: [item('c')] }];
  it('are three at most, each with its own exercises', async () => {
    await plan({ versions: JSON.stringify(versions) });
    for (const wrong of [versions.slice(0, 1), [...versions, { ...versions[1], id: 'v3' }], versions.slice(1), [versions[0], { ...versions[1], items: undefined }], [versions[0], versions[1], versions[1]], [versions[0], 'x'], {}, [{ ...versions[0], items: [] }, versions[1]]])
      await expect(plan({ versions: JSON.stringify(wrong) })).rejects.toThrow(/check/);
  });
  it('are ranked apart, and the log keeps which one it was', async () => {
    const part = await plan({ versions: JSON.stringify(versions) });
    await log(DAN, part, { seconds: 600 });
    await log(EVA, part, { seconds: 500, version: 'v1', version_name: 'Easier' });
    await log(OUT, part, { seconds: 550, version: 'v1', version_name: 'Easier' });
    const ranking = async () => as(DAN, 'select name, place, version, version_name from ranking($1)', [part]);
    const both = [{ name: 'Dan', place: 1, version: MAIN, version_name: null }, { name: 'Eva', place: 1, version: 'v1', version_name: 'Easier' }, { name: 'Out', place: 2, version: 'v1', version_name: 'Easier' }];
    expect(await ranking()).toEqual(expect.arrayContaining(both));
    // The list of older phones has only the one they show.
    expect(await as(EVA, 'select name from group_results($1)', [part])).toEqual([{ name: 'Dan' }]);
    // The coach takes the version away. Who did it keeps the result.
    await save({ id: part, versions: [] });
    expect(await ranking()).toEqual(expect.arrayContaining(both));
    expect(await as(EVA, 'select version, version_name from benchmark_results($1)', [ws])).toEqual([]);
  });
  it('are compared with the last time of the same version', async () => {
    const [before, now] = [await plan({ name: 'Ladder', versions: JSON.stringify(versions) }), await plan({ name: 'Ladder', day: '2031-01-13', versions: JSON.stringify(versions) })];
    await log(DAN, before, { seconds: 600, version: 'v1', version_name: 'Easier' });
    await log(EVA, before, { seconds: 650, version: 'v1', version_name: 'Easier' });
    await log(DAN, now, { seconds: 580, day: '2031-01-13' });
    await log(EVA, now, { seconds: 640, day: '2031-01-13', version: 'other', version_name: 'easier' });
    expect((await as(COACH, 'select name, before from ranking($1) order by name', [now])).map((r) => [r.name, (r.before as Row | null)?.seconds ?? null])).toEqual([['Dan', null], ['Eva', 650]]);
  });
});

describe('one section for several teams', () => {
  const both = () => plan({ team_id: EVENING, also_teams: [MORNING] });
  it('is seen by each of them, once, and by nobody else', async () => {
    const part = await both();
    expect([await sees(DAN, part), await sees(EVA, part), await sees(OUT, part), await sees(COACH, part), await sees(OTHER_COACH, part)]).toEqual([true, true, false, true, false]);
    expect(await as(EVA, `select id from workout_parts where day = '2031-01-06'`)).toEqual([{ id: part }]);
    await expect(plan({ also_teams: [MORNING] })).rejects.toThrow(/check/);
    await expect(plan({ team_id: MORNING, also_teams: [MORNING] })).rejects.toThrow(/check/);
    await expect(plan({ user_id: DAN, also_teams: [MORNING] })).rejects.toThrow(/check/);
  });
  it('goes to the next team when its team is deleted, with its results', async () => {
    const mine = (who: string, part: string) => as(who, 'select team_id, also_teams from workout_parts where id = $1', [part]);
    const [part, only] = [await plan({ team_id: MORNING, also_teams: [NIGHT, EVENING] }), await plan({ team_id: MORNING })];
    await log(DAN, part, { seconds: 600 });
    await log(EVA, part, { seconds: 500 });
    const archive = (team: string, on: boolean) => as(COACH, `update teams set archived_at = ${on ? 'now()' : 'null'} where id = $1`, [team]);
    await archive(NIGHT, true);
    expect((await mine(COACH, part))[0]).toMatchObject({ team_id: MORNING });
    await archive(MORNING, true);
    // The deleted one stays among the others, so it is back when that was a mistake.
    expect(await mine(COACH, part)).toEqual([{ team_id: EVENING, also_teams: [NIGHT, MORNING] }]);
    expect((await mine(COACH, only))[0]).toMatchObject({ team_id: MORNING });
    expect([await sees(EVA, part), await sees(DAN, part)]).toEqual([true, false]);
    expect((await as(EVA, 'select name from ranking($1)', [part])).map((r) => r.name)).toEqual(['Eva', 'Dan']);
    await archive(MORNING, false);
    expect([await sees(DAN, part), await sees(DAN, only)]).toEqual([true, true]);
    await archive(NIGHT, false);
  });
  it('has one ranking, also for cheers and older phones', async () => {
    const part = await both();
    await log(DAN, part, { seconds: 600 });
    await log(EVA, part, { seconds: 500 });
    for (const list of ['ranking', 'group_results']) {
      for (const who of [DAN, EVA, COACH]) expect(await as(who, `select name from ${list}($1)`, [part])).toEqual([{ name: 'Eva' }, { name: 'Dan' }]);
      for (const who of [OUT, OTHER_COACH]) expect(await as(who, `select name from ${list}($1)`, [part])).toEqual([]);
    }
    await as(DAN, 'select cheer($1, $2, true)', [part, EVA]);
    await expect(as(OUT, 'select cheer($1, $2, true)', [part, EVA])).rejects.toThrow(/not_allowed/);
    await expect(log(OUT, part, { seconds: 1 })).rejects.toThrow(/row-level security/);
  });
  it('finds the last time also when it was for one of the teams', async () => {
    const before = await plan({ team_id: MORNING, name: 'Ladder', day: '2030-12-30' });
    await log(DAN, before, { seconds: 700, day: '2030-12-30' });
    const part = await plan({ team_id: EVENING, also_teams: [MORNING], name: 'Ladder' });
    await log(DAN, part, { seconds: 600 });
    expect((await as(DAN, 'select before from ranking($1)', [part]))[0]!.before).toMatchObject({ seconds: 700 });
  });
  it('counts for reminders, for how far a plan goes and for what comes next', async () => {
    const part = await both();
    for (const who of [DAN, OUT]) await as(who, `insert into settings (workspace_id, user_id, remind, time_zone) values ($1, $2, true, 'Europe/Chisinau')`, [ws, who]);
    expect(await all(`select user_id, title from due_reminders('2031-01-06T06:00:00Z')`)).toEqual([{ user_id: DAN, title: 'Today: Engine' }]);
    const reach = Object.fromEntries((await as(COACH, 'select user_id, last_day::text from plan_reach($1)', [ws])).map((r) => [r.user_id, r.last_day]));
    expect([reach[DAN], reach[EVA], reach[OUT]]).toEqual(['2031-01-06', '2031-01-06', null]);
    await db.query(`update workout_parts set visible_from = now() + interval '1 hour' where id = $1`, [part]);
    const next = async (who: string) => (await as(who, `select next_plan($1, '2031-01-06', '2031-01-12') at`, [ws]))[0]!.at;
    expect([await next(DAN), await next(OUT)]).toEqual([expect.any(Date), null]);
    await as(COACH, 'select show_parts($1, $2)', [ws, [part]]);
    expect([await sees(DAN, part), await sees(EVA, part)]).toEqual([true, true]);
    await db.exec('update settings set remind = false');
  });
  it('gives way to a day changed for one person', async () => {
    const part = await both();
    await as(COACH, `insert into own_days (workspace_id, user_id, day) values ($1, $2, '2031-01-06')`, [ws, DAN]);
    expect((await as(COACH, 'select private.is_for($1, $2) a, private.is_for($1, $3) b', [part, DAN, EVA]))[0]).toEqual({ a: false, b: true });
  });
  it('closes to a team that is taken out or deleted, and keeps what its people did', async () => {
    const part = await both();
    await log(DAN, part, { seconds: 600 });
    await save({ id: part, team_id: EVENING, also_teams: [] });
    expect([await sees(DAN, part), await sees(EVA, part)]).toEqual([false, true]);
    expect(await as(DAN, 'select seconds from part_logs where part_id = $1', [part])).toEqual([{ seconds: 600 }]);
    await save({ id: part, team_id: EVENING, also_teams: [MORNING] });
    await as(COACH, 'update teams set archived_at = now() where id = $1', [MORNING]);
    expect(await sees(DAN, part)).toBe(false);
    await as(COACH, 'update teams set archived_at = null where id = $1', [MORNING]);
  });
  it('shows up when the last of the teams may see it', async () => {
    await insert(COACH, 'publish_rules', { workspace_id: ws, team_id: EVENING, mode: 'days_ahead', days_ahead: 5, hour: 6 });
    await insert(COACH, 'publish_rules', { workspace_id: ws, team_id: MORNING, mode: 'days_ahead', days_ahead: 2, hour: 6 });
    const at = async (part: string) => ((await all('select visible_from from workout_parts where id = $1', [part]))[0]!.visible_from as Date | null)?.toISOString().slice(0, 10) ?? null;
    const part = await both();
    expect([await at(await plan({ team_id: EVENING, day: '2031-01-20' })), await at(part)]).toEqual(['2031-01-15', '2031-01-04']);
    await as(COACH, `update workout_parts set also_teams = '{}' where id = $1`, [part]);
    expect(await at(part)).toBe('2031-01-01');
    await as(COACH, `update workout_parts set also_teams = array[$2::uuid] where id = $1`, [part, NIGHT]);
    expect(await at(part)).toBe('2031-01-01');
    // The evening team sees that day already, the morning team doesn't.
    await as(COACH, 'select show_parts($1, $2)', [ws, [part]]);
    expect([await at(await plan({ team_id: EVENING })), await at(await both())]).toEqual([null, '2031-01-04']);
    // Another team never hides what people have seen.
    await as(COACH, `update workout_parts set also_teams = array[$2::uuid] where id = $1`, [part, MORNING]);
    expect(await sees(EVA, part)).toBe(true);
  });
});

describe('training phases', () => {
  const phase = (user: string, more: Row = {}) => insert(user, 'phases', { workspace_id: ws, team_id: MORNING, name: 'Build', first_day: '2027-01-04', last_day: '2027-01-31', weekly_load: 1200, focus: JSON.stringify({ 1: ['strength'], 3: ['run', 'core', 'grip'] }), ...more });
  const theirs = (user: string) => as(user, 'select * from own_phases($1)', [ws]);
  it('are read by the people they are for, without the load to aim for', async () => {
    const [made] = await phase(COACH);
    await phase(COACH, { team_id: null, user_id: OUT, name: 'Taper' });
    expect(await theirs(DAN)).toEqual([{ id: made!.id, team_id: MORNING, user_id: null, name: 'Build', first_day: expect.any(Date), last_day: expect.any(Date), focus: { 1: ['strength'], 3: ['run', 'core', 'grip'] } }]);
    expect((await theirs(OUT)).map((p) => p.name)).toEqual(['Taper']);
    expect(await theirs(OTHER_COACH)).toEqual([]);
    for (const who of [DAN, OTHER_COACH]) {
      expect(await as(who, 'select weekly_load from phases')).toEqual([]);
      await expect(phase(who, { first_day: '2028-01-03', last_day: '2028-01-09' })).rejects.toThrow(/row-level security/);
      expect(await as(who, 'delete from phases returning id')).toEqual([]);
      expect(await as(who, `update phases set name = 'X' returning id`)).toEqual([]);
    }
    expect(await as(SECOND, 'select weekly_load from phases')).toHaveLength(2);
  });
  it('of one person or team never overlap', async () => {
    const [made] = await phase(COACH);
    for (const [first_day, last_day] of [['2027-01-31', '2027-02-28'], ['2026-12-28', '2027-01-04'], ['2027-01-11', '2027-01-17'], ['2026-12-01', '2027-03-01']]) await expect(phase(COACH, { first_day, last_day })).rejects.toThrow(/phase_overlaps/);
    const [next] = await phase(COACH, { first_day: '2027-02-01', last_day: '2027-02-28' });
    await phase(COACH, { team_id: null, user_id: DAN });
    await as(COACH, `update phases set name = 'Base', last_day = '2027-01-24' where id = $1`, [made!.id]);
    await expect(as(COACH, `update phases set first_day = '2027-01-20' where id = $1`, [next!.id])).rejects.toThrow(/phase_overlaps/);
    // Saving the same one again is not an overlap.
    await insert(COACH, 'phases', { id: made!.id, workspace_id: ws, team_id: MORNING, name: 'Base', first_day: '2027-01-04', last_day: '2027-01-31' }, 'on conflict (id) do update set last_day = excluded.last_day');
  });
  it('are for one person or team, end after they start, and have three words a day at most', async () => {
    for (const wrong of [{ team_id: null }, { user_id: DAN }, { last_day: '2027-01-03' }, { name: ' ' }, { weekly_load: 0 }, { focus: '{"1":["a","b","c","d"]}' }, { focus: '{"8":["a"]}' }, { focus: '{"1":"run"}' }, { focus: '{"1":[""]}' }, { focus: '[]' }, { focus: '{"1":[5]}' }]) await expect(phase(COACH, wrong)).rejects.toThrow(/check/);
    await expect(phase(COACH, { team_id: null, user_id: OTHER_COACH })).rejects.toThrow(/foreign key/);
  });
  it('go away without changing a section', async () => {
    await phase(COACH);
    const part = await plan({ team_id: MORNING, day: '2027-01-05' });
    await as(COACH, 'delete from phases');
    expect(await sees(DAN, part)).toBe(true);
  });
});

it('keeps the steps of the database out of reach', async () => {
  const open = await all(`select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private') and p.proname in ('start_program', 'stop_program', 'give_program', 'programs_of', 'renew_invite', 'create_invite', 'own_phases', 'ranking', 'benchmark_results', 'fresh_items', 'visible_from') and has_function_privilege('anon', p.oid, 'execute')`);
  expect(open).toEqual([]);
  expect((await all(`select has_function_privilege('authenticated', oid, 'execute') ok from pg_proc where proname in ('fresh_items', 'visible_from', 'no_overlap', 'plan_withdrawn')`)).map((r) => r.ok)).toEqual([false, false, false, false]);
  expect(await all(`select has_column_privilege('authenticated', 'workout_parts', 'start_id', 'insert') a, has_column_privilege('authenticated', 'workout_parts', 'start_id', 'update') b`)).toEqual([{ a: false, b: false }]);
});

describe('in words', () => {
  const start: Start = { id: 's', user_id: 'dan', program_id: 'p', name: 'Base', level: '', length: 28, days_a_week: 4, minutes: 60, sections: 16, first_day: '2027-01-04', stopped_on: null, given_at: '2027-01-01T10:00:00Z' };
  it('the day someone is on', () => {
    expect(['2027-01-03', '2027-01-04', '2027-01-06', '2027-01-31', '2027-02-01'].map((d) => dayOf(start, d))).toEqual([null, 1, 3, 28, null]);
    expect(dayLine(start, '2027-01-06')).toBe('Day 3 of 28');
    expect(dayLine(start, '2027-01-02')).toBe('Starts 4 January');
    expect([dayLine({ ...start, first_day: null }, '2027-01-06'), dayLine(start, '2027-03-01'), dayLine({ ...start, stopped_on: '2027-01-13' }, '2027-01-20')]).toEqual(['Not started', 'Finished', 'Stopped on day 10']);
    expect(dayLine({ ...start, stopped_on: '2027-01-02' }, '2027-01-02')).toBe('Stopped before it started');
  });
  it('the state of it', () => {
    const at = (day: string, more: Partial<Start> = {}) => stateOf({ ...start, ...more }, day);
    expect([at('2027-01-02', { first_day: null }), at('2027-01-02'), at('2027-01-04'), at('2027-01-31'), at('2027-02-01'), at('2027-01-20', { stopped_on: '2027-01-13' })]).toEqual(['given', 'ahead', 'running', 'running', 'finished', 'stopped']);
    expect(dayOf({ ...start, stopped_on: '2027-01-13' }, '2027-01-12')).toBe(9);
    expect(dayOf({ ...start, stopped_on: '2027-01-13' }, '2027-01-13')).toBeNull();
  });
  it('how long it is', () => {
    expect([lengthText(28), lengthText(7), lengthText(10), lengthText(1)]).toEqual(['4 weeks', '1 week', '10 days', '1 day']);
    expect(aboutProgram(start)).toBe('4 weeks, 4 days a week, 60 min');
    expect(aboutProgram({ length: 10, days_a_week: null, minutes: null })).toBe('10 days');
    expect([weeksIn(28), weeksIn(10), weekLine(8, 28)]).toEqual([4, 2, 'Week 2 of 4']);
  });
  it('its days as sections of a plan, and back', () => {
    const loose = [...FOUR_WEEKS] as unknown as Parameters<typeof toParts>[0];
    const parts = toParts(loose, 'ws-1');
    expect(parts.slice(0, 3).map((p) => [p.day, p.position, p.name])).toEqual([['2000-01-03', 1, 'Warm-up'], ['2000-01-03', 2, 'Day 1'], ['2000-01-04', 1, 'Day 2']]);
    expect(new Set(parts.map((p) => p.id)).size).toBe(29);
    expect(asSections(parts)).toEqual(loose);
    expect(asSections(parts)).toEqual(loosen(parts, '2000-01-03'));
  });
  it('who is on it', () => {
    const names = new Map([['dan', 'Dan'], ['eva', 'Eva'], ['ion', 'Ion'], ['ana', 'Ana'], ['leo', 'Leo']]);
    const at = (user_id: string, more: Partial<Start> = {}): Start => ({ ...start, id: user_id, user_id, ...more });
    const line = (...all: Start[]) => whoLine(all, names, '2027-01-06');
    expect(line()).toBe('Nobody yet');
    expect(line(at('dan'), at('eva'))).toBe('Dan, Eva');
    expect(line(at('dan', { first_day: '2027-02-01' }))).toBe('Dan, starts 1 February');
    expect(line(at('dan'), at('eva', { first_day: null }))).toBe("Dan. Eva hasn't started");
    expect(line(at('dan'), at('eva'), at('ion'), at('ana'))).toBe('4 people');
    expect(line(at('dan', { first_day: null }), at('eva', { first_day: null }))).toBe("2 haven't started");
    expect(line(at('dan', { first_day: '2026-01-04' }), at('eva', { stopped_on: '2027-01-05' }))).toBe('1 finished it');
    expect(line(at('dan'), at('eva', { first_day: '2026-01-04' }))).toBe('Dan');
    // Only a stopped one is as good as nobody.
    expect(line(at('eva', { stopped_on: '2027-01-05' }))).toBe('Nobody now');
  });
  it('the days to start on, each once', () => {
    expect(firstDays('2026-12-30')).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-04']);
    // On a Saturday the next Monday is already among them.
    expect(firstDays('2027-01-02')).toEqual(['2027-01-02', '2027-01-03', '2027-01-04', '2027-01-05']);
  });
});

describe('changing the days of a program', () => {
  const all = [section(0, 'A'), section(0, 'B'), section(3, 'C')] as unknown as Parameters<typeof toParts>[0];
  const names = (of: typeof all) => of.map((s) => [s.offset, s.name]);
  it('puts what is added after what is there', () => {
    expect(names(addTo(all, all.slice(1), 4))).toEqual([[0, 'A'], [0, 'B'], [3, 'C'], [3, 'B'], [6, 'C']]);
  });
  it('moves and takes out only what is ticked', () => {
    expect(names(moveBy(all, new Set(['0']), 3))).toEqual([[0, 'B'], [3, 'C'], [3, 'A']]);
    expect(names(takeOut(all, new Set(['0', '2'])))).toEqual([[0, 'B']]);
  });
  it('replaces one day and leaves the others', () => {
    expect(names(withDay(all, 1, [section(0, 'New') as unknown as (typeof all)[0]]))).toEqual([[0, 'New'], [3, 'C']]);
    expect(names(withDay(all, 4, []))).toEqual([[0, 'A'], [0, 'B']]);
  });
  it('gets longer by whole weeks when something lands after its end, and never shorter', () => {
    const at = (offset: number) => [section(offset, 'X')] as unknown as typeof all;
    expect([fitLength(28, at(27)), fitLength(28, at(28)), fitLength(10, at(11)), fitLength(28, [])]).toEqual([28, 35, 12, 28]);
  });
});
