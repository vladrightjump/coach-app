// Messages, group results, cheers, own days and the private bits, checked against the real migrations.
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, expect, it } from 'vitest';
import { readBeside, unread, type Message } from '../src/lib/social.ts';
import { STORAGE } from './storage.ts';

const id = (n: number) => `00000000-0000-0000-0000-00000000000${n}`;
const [COACH, DAN, EVA, OUT, OTHER_COACH, LEO] = [id(1), id(2), id(3), id(4), id(5), id(9)];
const db = new PGlite();
type Row = Record<string, unknown>;
let ws = '';
let squat = '';
const part: Record<string, string> = {};

const as = (user: string, sql: string, params: unknown[] = []): Promise<Row[]> =>
  db.transaction(async (tx) => {
    await tx.query(`select set_config('test.uid', $1, true)`, [user]);
    await tx.exec('set local role authenticated');
    return (await tx.query<Row>(sql, params)).rows;
  });
const plan = async (columns: Row) => {
  const all: Row = { workspace_id: ws, day: '2026-12-28', kind: 'engine', name: 'Engine', score: 'time', ...columns };
  const keys = Object.keys(all);
  return String((await as(COACH, `insert into workout_parts (${keys.join()}) values (${keys.map((_, i) => `$${i + 1}`).join()}) returning id`, Object.values(all)))[0]!.id);
};
const time = (user: string, p: string, seconds: number, day = '2026-12-28') =>
  as(user, 'insert into part_logs (workspace_id, part_id, user_id, day, seconds) values ($1, $2, $3, $4, $5)', [ws, p, user, day, seconds]);
const group = (user: string, p: string) => as(user, 'select name, seconds, better_by, cheers, cheered from group_results($1)', [p]);
const write = (user: string, client: string, body = 'Hi', sender = user) =>
  as(user, 'insert into messages (workspace_id, client_id, sender_id, body) values ($1, $2, $3, $4)', [ws, client, sender, body]);

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    ${STORAGE}
    create schema auth; grant usage on schema auth, public to anon, authenticated;
    create table auth.users (id uuid primary key, email text);
    create table auth.sessions (id serial, user_id uuid);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    insert into auth.users (id) select unnest(array['${[COACH, DAN, EVA, OUT, OTHER_COACH].join(`','`)}'])::uuid;
  `);
  for (const f of readdirSync('supabase/migrations').sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, 'utf8'));
  await db.exec(`insert into private.starter_exercises (name, kind, measure) values ('Back Squat', 'strength', 'weight_reps')`);
  ws = String((await db.query<Row>(`select private.new_workspace('One') id`)).rows[0]!.id);
  const other = String((await db.query<Row>(`select private.new_workspace('Two') id`)).rows[0]!.id);
  squat = String((await db.query<Row>('select id from exercises where workspace_id = $1', [ws])).rows[0]!.id);
  await db.query(
    `insert into members (workspace_id, user_id, role, name) values ($1, $3, 'coach', 'Ana'), ($1, $4, 'client', 'Dan'), ($1, $5, 'client', 'Eva'), ($1, $6, 'client', 'Out'), ($2, $7, 'coach', 'Mia')`,
    [ws, other, COACH, DAN, EVA, OUT, OTHER_COACH],
  );
  const [team] = await as(COACH, `insert into teams (id, workspace_id, name) values (gen_random_uuid(), $1, 'Morning') returning id`, [ws]);
  for (const p of [DAN, EVA]) await as(COACH, 'insert into team_members (workspace_id, team_id, user_id) values ($1, $2, $3)', [ws, team!.id, p]);
  part.before = await plan({ team_id: team!.id, day: '2026-12-21', name: 'row ' });
  part.team = await plan({ team_id: team!.id, name: 'Row' });
  part.dan = await plan({ user_id: DAN });
  await time(DAN, part.before!, 1000, '2026-12-21');
  await time(DAN, part.team!, 960);
  await time(EVA, part.team!, 990);
  await time(DAN, part.dan!, 100);
  // Only Dan did this one, so nobody else may work out its time.
  const alone = await plan({ user_id: DAN, day: '2026-12-22' });
  await time(DAN, alone, 500, '2026-12-22');
});

it('shows clients their coach, but not each other', async () => {
  const names = async (u: string) => (await as(u, 'select name from members order by name')).map((r) => r.name);
  expect(await names(DAN)).toEqual(['Ana', 'Dan']);
  expect(await names(COACH)).toEqual(['Ana', 'Dan', 'Eva', 'Out']);
  expect(await names(OTHER_COACH)).toEqual(['Mia']);
});

it('keeps a conversation between the client and the coach', async () => {
  await write(DAN, DAN, 'Knee hurts');
  await write(COACH, DAN, 'Skip squats');
  await expect(write(EVA, DAN)).rejects.toThrow(/row-level security/);
  await expect(write(DAN, DAN, 'Fake', COACH)).rejects.toThrow(/row-level security/);
  await expect(write(OTHER_COACH, DAN)).rejects.toThrow(/row-level security/);
  await expect(write(DAN, DAN, '  ')).rejects.toThrow(/check/);
  await expect(as(DAN, `update messages set body = 'x'`)).rejects.toThrow(/permission denied/);
  await expect(as(DAN, `insert into messages (workspace_id, client_id, sender_id, body, created_at) values ($1, $2, $2, 'Old', '2020-01-01')`, [ws, DAN])).rejects.toThrow(/permission denied/);
  for (const [who, count] of [[DAN, 2], [COACH, 2], [EVA, 0], [OTHER_COACH, 0]] as const) expect(await as(who, 'select id from messages')).toHaveLength(count);
});

it('lets people mark only their own reading', async () => {
  const read = (u: string, client: string, who = u) => as(u, 'insert into message_reads (workspace_id, client_id, user_id) values ($1, $2, $3)', [ws, client, who]);
  await read(COACH, DAN);
  await read(DAN, DAN);
  await expect(read(EVA, DAN)).rejects.toThrow(/row-level security/);
  await expect(read(EVA, EVA, DAN)).rejects.toThrow(/row-level security/);
  expect(await as(DAN, 'select user_id from message_reads')).toEqual([{ user_id: DAN }]);
});

it('shows times to the people of a part, and nothing else of them', async () => {
  const rows = [{ name: 'Dan', seconds: 960, better_by: 40, cheers: 0, cheered: false }, { name: 'Eva', seconds: 990, better_by: null, cheers: 0, cheered: false }];
  expect(await group(EVA, part.team!)).toEqual(rows);
  expect(await group(COACH, part.team!)).toEqual(rows);
  expect(await group(OUT, part.team!)).toEqual([]);
  expect(await group(OTHER_COACH, part.team!)).toEqual([]);
  expect(await group(DAN, part.dan!)).toEqual([]);
  expect(await group(COACH, part.dan!)).toEqual([]);
  expect(await as(EVA, 'select user_id from part_logs')).toEqual([{ user_id: EVA }]);
});

it('counts a cheer once, never for yourself, and only inside the group', async () => {
  const cheer = (u: string, person: string, on = true) => as(u, 'select cheer($1, $2, $3)', [part.team, person, on]);
  await cheer(EVA, DAN);
  await cheer(EVA, DAN);
  expect((await group(EVA, part.team!))[0]).toMatchObject({ cheers: 1, cheered: true });
  expect((await group(DAN, part.team!))[0]).toMatchObject({ cheers: 1, cheered: false });
  await expect(cheer(DAN, DAN)).rejects.toThrow(/not_allowed/);
  await expect(cheer(OUT, DAN)).rejects.toThrow(/not_allowed/);
  // Tapping on and off sends one notice, not one for every tap.
  await db.query(`insert into settings (workspace_id, user_id, cheer_notes) values ($1, $2, true)`, [ws, DAN]);
  const notice = async () => (await db.query('select * from cheer_notice($1, $2, $3)', [part.team, DAN, EVA])).rows;
  expect(await notice()).toHaveLength(1);
  await cheer(EVA, DAN, false);
  expect((await group(EVA, part.team!))[0]).toMatchObject({ cheers: 0, cheered: false });
  await cheer(EVA, DAN);
  expect((await group(EVA, part.team!))[0]).toMatchObject({ cheers: 1, cheered: true });
  expect(await notice()).toEqual([]);
  await db.query('delete from settings where user_id = $1', [DAN]);
  await expect(as(EVA, 'select * from cheers')).rejects.toThrow(/permission denied/);
});

it('hides someone from the group when they ask for it', async () => {
  const hide = (u: string, owner: string) => as(u, 'insert into settings (workspace_id, user_id, hidden) values ($1, $2, true)', [ws, owner]);
  await expect(hide(EVA, DAN)).rejects.toThrow(/row-level security/);
  await hide(DAN, DAN);
  expect((await group(EVA, part.team!)).map((r) => r.name)).toEqual(['Eva']);
  expect((await group(DAN, part.team!)).map((r) => r.name)).toEqual(['Dan', 'Eva']);
  await expect(as(EVA, 'select cheer($1, $2, true)', [part.team, DAN])).rejects.toThrow(/not_allowed/);
  expect(await as(COACH, 'select * from settings')).toEqual([]);
});

it('gives answers to the coach, and notes to the coach only', async () => {
  await as(DAN, `insert into intake (workspace_id, user_id, goal, days) values ($1, $2, 'First race', '{1,3}')`, [ws, DAN]);
  await expect(as(DAN, `update intake set days = '{9}'`)).rejects.toThrow(/check/);
  expect(await as(COACH, 'select goal from intake')).toEqual([{ goal: 'First race' }]);
  expect(await as(EVA, 'select goal from intake')).toEqual([]);
  await as(COACH, `insert into coach_notes (workspace_id, user_id, note) values ($1, $2, 'Old knee injury')`, [ws, DAN]);
  expect(await as(DAN, 'select note from coach_notes')).toEqual([]);
  await expect(as(EVA, `insert into coach_notes (workspace_id, user_id, note) values ($1, $2, 'Hi')`, [ws, EVA])).rejects.toThrow(/row-level security/);
});

it('lets only coaches set a level', async () => {
  expect(await as(COACH, 'update members set level = 2 where user_id = $1 returning level', [DAN])).toEqual([{ level: 2 }]);
  expect(await as(DAN, 'update members set level = 3 where user_id = $1 returning level', [DAN])).toEqual([]);
  await expect(as(COACH, `update members set role = 'coach' where user_id = $1`, [DAN])).rejects.toThrow(/permission denied/);
});

it('changes a day for one person and puts it back', async () => {
  const day = '2026-12-30';
  const shared = await plan({ day, name: 'Squats' });
  const row = (id: string, name: string, more: Row = {}) => ({ id, user_id: EVA, team_id: null, day, position: 1, kind: 'strength', name, note: '', minutes: 20, score: 'done', items: [{ id: 'a', exercise_id: squat }], own_day: true, ...more });
  const save = (u: string, own: 'on' | 'off' | null, { person = EVA as string, on = day, parts = [] as Row[], hide = [] as string[], show = [] as string[] } = {}) =>
    as(u, 'select save_day($1, $2::jsonb, $3, $4, $5, $6, $7)', [ws, JSON.stringify(parts), hide, show, person, on, own]);
  const own = async (u: string) => (await as(u, 'select name from workout_parts where own_day and archived_at is null order by position')).map((r) => r.name);
  const box = crypto.randomUUID();
  const run = crypto.randomUUID();

  await expect(save(EVA, 'on')).rejects.toThrow(/not_allowed/);
  await expect(save(EVA, 'off')).rejects.toThrow(/not_allowed/);
  await expect(save(COACH, 'on', { person: OTHER_COACH })).rejects.toThrow();
  await expect(save(COACH, 'on', { person: DAN, on: '2026-12-28' })).rejects.toThrow(/already_logged/);
  // One bad part, and nothing of the day is saved.
  await expect(save(COACH, 'on', { parts: [row(box, 'Box squats'), row(run, 'Run', { kind: 'nothing' })] })).rejects.toThrow(/check/);
  expect(await as(EVA, 'select day from own_days')).toEqual([]);

  // Sent twice, because the first answer got lost.
  for (let i = 0; i < 2; i++) await save(COACH, 'on', { parts: [row(box, 'Box squats'), row(run, 'Run', { position: 2 })] });
  expect(await own(EVA)).toEqual(['Box squats', 'Run']);
  expect(await as(EVA, 'select day from own_days')).toHaveLength(1);
  expect(await as(OUT, 'select day from own_days')).toEqual([]);
  await save(COACH, null, { parts: [row(box, 'Front squats')], hide: [run] });
  expect(await own(EVA)).toEqual(['Front squats']);

  // How it runs is kept, and an empty one means sets.
  const format = { type: 'amrap', minutes: 12 };
  const saved = async () => (await as(EVA, 'select score, format from workout_parts where id = $1', [box]))[0];
  await save(COACH, null, { parts: [row(box, 'Front squats', { score: 'rounds', format })] });
  expect(await saved()).toEqual({ score: 'rounds', format });
  await save(COACH, null, { parts: [row(box, 'Front squats', { format: null })] });
  expect(await saved()).toEqual({ score: 'done', format: null });
  await expect(save(COACH, null, { parts: [row(box, 'Front squats', { format: {} })] })).rejects.toThrow(/check/);

  await save(COACH, 'off');
  expect(await own(EVA)).toEqual([]);
  expect(await as(EVA, 'select day from own_days')).toEqual([]);
  await save(COACH, 'on', { show: [box] });
  expect(await own(EVA)).toEqual(['Front squats']);
  await time(EVA, box, 60, day);
  await expect(save(COACH, 'off')).rejects.toThrow(/already_logged/);

  // Another group's coach can't reach a part by its id.
  const [two] = await as(OTHER_COACH, 'select workspace_id from members');
  await expect(as(OTHER_COACH, 'select save_day($1, $2::jsonb)', [two!.workspace_id, JSON.stringify([row(shared, 'Taken', { user_id: null, own_day: false, items: [] })])])).rejects.toThrow(/row-level security/);
  await as(OTHER_COACH, `select save_day($1, '[]', $2)`, [two!.workspace_id, [shared]]);
  expect(await as(COACH, 'select name from workout_parts where id = $1 and archived_at is null', [shared])).toEqual([{ name: 'Squats' }]);
});

it('keeps devices private and only accepts browser makers', async () => {
  const save = (u: string, endpoint: string) => as(u, `select save_device($1, 'key', 'auth')`, [endpoint]);
  await save(DAN, 'https://fcm.googleapis.com/fcm/send/abc');
  await expect(save(DAN, 'https://evil.example/fcm.googleapis.com/')).rejects.toThrow(/check/);
  await expect(save(DAN, 'http://169.254.169.254/')).rejects.toThrow(/check/);
  expect(await as(EVA, 'select * from push_devices')).toEqual([]);
  await save(EVA, 'https://fcm.googleapis.com/fcm/send/abc');
  expect(await as(DAN, 'select * from push_devices')).toEqual([]);
  expect(await as(EVA, 'select endpoint from push_devices')).toHaveLength(1);
  for (let i = 0; i < 8; i++) await save(EVA, `https://fcm.googleapis.com/fcm/send/${i}`);
  const kept = (await as(EVA, 'select endpoint from push_devices order by endpoint')).map((r) => String(r.endpoint).at(-1));
  expect(kept).toEqual(['3', '4', '5', '6', '7']);
  for (const sql of ['select push_keys()', `select is_job('x')`, 'select * from due_reminders()', `select * from message_notice('${DAN}', '${DAN}')`]) {
    await expect(as(DAN, sql)).rejects.toThrow(/permission denied/);
  }
});

it('tells about a message once, only to people who asked', async () => {
  const set = (u: string, columns: string, values: string) =>
    as(u, `insert into settings (workspace_id, user_id, ${columns}) values ($1, $2, ${values}) on conflict (workspace_id, user_id) do update set (${columns}) = row(${values})`, [ws, u]);
  const [first] = await as(DAN, `insert into messages (workspace_id, client_id, sender_id, body) values ($1, $2, $2, 'Private words') returning id`, [ws, DAN]);
  const notice = async (m: unknown, sender: string) => (await db.query<Row>('select * from message_notice($1, $2)', [m, sender])).rows;
  expect(await notice(first!.id, EVA)).toEqual([]);
  await set(COACH, 'message_notes', 'true');
  expect(await notice(first!.id, DAN)).toEqual([{ user_id: COACH, title: 'Dan wrote to you', path: `/inbox?who=${DAN}` }]);
  expect(await notice(first!.id, DAN)).toEqual([]);
  // What a coach writes is for the client, not for the other coaches.
  await db.query(`insert into auth.users (id) values ($1)`, [LEO]);
  await db.query(`insert into members (workspace_id, user_id, role, name) values ($1, $2, 'coach', 'Leo')`, [ws, LEO]);
  await set(DAN, 'message_notes', 'true');
  const [answer] = await as(LEO, `insert into messages (workspace_id, client_id, sender_id, body) values ($1, $2, $3, 'x') returning id`, [ws, DAN, LEO]);
  expect(await notice(answer!.id, LEO)).toEqual([{ user_id: DAN, title: 'Leo wrote to you', path: '/messages?open=coach' }]);
  await db.query('delete from members where user_id = $1', [LEO]);
  await set(DAN, 'message_notes', 'false');

  await set(DAN, 'remind, hidden, time_zone', `true, false, 'Europe/Chisinau'`);
  const mine = await plan({ user_id: DAN, day: '2027-01-05', name: 'Run', position: 1 });
  await plan({ user_id: EVA, day: '2027-01-05', name: 'Not Dan' });
  const due = async (at: string) => (await db.query<Row>('select * from due_reminders($1)', [at])).rows;
  expect(await due('2027-01-05T06:00:00Z')).toEqual([{ user_id: DAN, title: 'Today: Run', path: '/today' }]);
  expect(await due('2027-01-05T07:00:00Z')).toEqual([]);
  await time(DAN, mine, 60, '2027-01-05');
  expect(await due('2027-01-05T06:00:00Z')).toEqual([]);
});

it('tells about a cheer once, and not while its section is hidden', async () => {
  const [group] = await as(COACH, 'select team_id from workout_parts where id = $1', [part.team]);
  const cheered = async () => {
    const p = await plan({ team_id: group!.team_id, name: 'Row' });
    await time(DAN, p, 600);
    await as(EVA, 'select cheer($1, $2, true)', [p, DAN]);
    return p;
  };
  const notice = async (p: string) => (await db.query<Row>('select * from cheer_notice($1, $2, $3)', [p, DAN, EVA])).rows;
  await as(DAN, `insert into settings (workspace_id, user_id, cheer_notes) values ($1, $2, true) on conflict (workspace_id, user_id) do update set cheer_notes = true`, [ws, DAN]);
  const [open, hidden] = [await cheered(), await cheered()];
  await db.query(`update workout_parts set visible_from = now() + interval '1 hour' where id = $1`, [hidden]);
  expect(await notice(hidden)).toEqual([]);
  expect(await notice(open)).toEqual([{ user_id: DAN, title: 'Eva cheered your Row', path: `/group?part=${open}` }]);
  expect(await notice(open)).toEqual([]);
});

it('puts a comment on a result, between the client and their coaches only', async () => {
  const say = (user: string, client: string, p: unknown, key = crypto.randomUUID()) => as(user, `insert into messages (id, workspace_id, client_id, sender_id, body, part_id) values ($1, $2, $3, $4, 'Last set was hard', $5) returning id`, [key, ws, client, user, p]);
  const own = await plan({ user_id: DAN, name: 'Back squat' });
  await say(COACH, DAN, own);
  await say(DAN, DAN, own);
  expect(await as(COACH, 'select sender_id from messages where part_id = $1', [own])).toHaveLength(2);
  for (const who of [EVA, OUT, OTHER_COACH]) expect(await as(who, 'select id from messages where part_id = $1', [own])).toEqual([]);
  // Somebody else's section, somebody else's talk, a team they aren't in, and another group.
  await expect(say(EVA, EVA, own)).rejects.toThrow(/row-level security/);
  await expect(say(EVA, DAN, own)).rejects.toThrow(/row-level security/);
  await expect(say(COACH, EVA, own)).rejects.toThrow(/row-level security/);
  await expect(say(OUT, OUT, part.team)).rejects.toThrow(/row-level security/);
  await expect(say(OTHER_COACH, DAN, own)).rejects.toThrow(/row-level security/);
  const [two] = await as(OTHER_COACH, 'select workspace_id from members');
  const theirs = (await as(OTHER_COACH, `insert into workout_parts (workspace_id, day, kind, name) values ($1, '2026-12-28', 'strength', 'Theirs') returning id`, [two!.workspace_id]))[0]!.id;
  await expect(say(COACH, DAN, theirs)).rejects.toThrow();
  // Sent again after the answer got lost: the same id can't make a second one.
  const key = crypto.randomUUID();
  await say(DAN, DAN, own, key);
  await expect(say(DAN, DAN, own, key)).rejects.toThrow(/duplicate key/);
});

it('marks a talk read beside a result, but never past something new that was not there', () => {
  const m = (minute: number, sender_id: string, part_id: string | null = null): Message => ({ id: String(minute), workspace_id: ws, client_id: DAN, sender_id, body: 'Hi', created_at: `2026-12-28T10:${minute}:00+00:00`, part_id });
  const dan = { userId: DAN, role: 'client' } as const;
  const ana = { userId: COACH, role: 'coach' } as const;
  const old = [{ client_id: DAN, read_at: '2026-12-28T10:10:00Z' }];
  const all = [m(10, COACH), m(11, COACH, 'squat'), m(12, DAN, 'squat'), m(13, COACH, 'squat')];
  const till = readBeside(all, 'squat', DAN, old, dan)!;
  expect(till).toBe(m(13, COACH).created_at);
  // The talk, the inbox and the mark at the top read the same moment.
  expect(unread(all, [{ client_id: DAN, read_at: till }], dan).size).toBe(0);
  expect(readBeside(all, 'squat', DAN, [{ client_id: DAN, read_at: till }], dan)).toBeNull();
  expect(readBeside(all, 'squat', DAN, old, ana)).toBe(m(12, DAN).created_at);
  // A plain message in between stays new, and so does what came after it.
  const between = [m(11, COACH, 'squat'), m(12, COACH), m(13, COACH, 'squat')];
  expect(readBeside(between, 'squat', DAN, old, dan)).toBe(m(11, COACH).created_at);
  expect(readBeside(between, 'run', DAN, old, dan)).toBeNull();
  expect(readBeside(all, 'squat', DAN, undefined, dan)).toBeNull();
});

it('refuses a comment on a section that is still hidden, and keeps one whose section was deleted', async () => {
  const say = (p: string) => as(DAN, `insert into messages (workspace_id, client_id, sender_id, body, part_id) values ($1, $2, $2, 'Hard', $3) returning id`, [ws, DAN, p]);
  const hidden = await plan({ user_id: DAN, name: 'Hidden' });
  await db.query(`update workout_parts set visible_from = now() + interval '1 hour' where id = $1`, [hidden]);
  await expect(say(hidden)).rejects.toThrow(/row-level security/);
  // On a day that is different for Dan, the shared section isn't his.
  const shared = await plan({ day: '2027-02-01' });
  await as(COACH, `insert into own_days (workspace_id, user_id, day) values ($1, $2, '2027-02-01')`, [ws, DAN]);
  await expect(say(shared)).rejects.toThrow(/row-level security/);
  const own = await plan({ user_id: DAN, name: 'Deleted' });
  const [first] = await say(own);
  await as(COACH, 'update workout_parts set archived_at = now() where id = $1', [own]);
  expect(await as(DAN, 'select part_id from messages where id = $1', [first!.id])).toEqual([{ part_id: own }]);
  // An answer written without a signal still arrives.
  await say(own);
  await db.query('delete from workout_parts where id = $1', [own]);
  expect(await as(DAN, 'select part_id from messages where id = $1', [first!.id])).toEqual([{ part_id: null }]);
});

it('tells once about a comment, with the section and not the words', async () => {
  const own = await plan({ user_id: DAN, name: 'Back squat' });
  const say = async (user: string) => (await as(user, `insert into messages (workspace_id, client_id, sender_id, body, part_id) values ($1, $2, $3, 'Private words', $4) returning id`, [ws, DAN, user, own]))[0]!.id;
  for (const who of [COACH, DAN]) await as(who, `insert into settings (workspace_id, user_id, message_notes) values ($1, $2, true) on conflict (workspace_id, user_id) do update set message_notes = true`, [ws, who]);
  const notice = async (m: unknown, sender: string) => (await db.query<Row>('select * from message_notice($1, $2)', [m, sender])).rows;
  const [mine, hers] = [await say(DAN), await say(COACH)];
  expect(await notice(mine, DAN)).toEqual([{ user_id: COACH, title: 'Dan commented on Back squat', path: `/inbox?who=${DAN}` }]);
  expect(await notice(mine, DAN)).toEqual([]);
  expect(await notice(hers, COACH)).toEqual([{ user_id: DAN, title: 'Ana commented on your Back squat', path: '/messages?open=coach' }]);
});

it('keeps the days of an older app and the new times of day in step', async () => {
  const mine = async () => (await as(EVA, 'select days, slots, goal, goal_day::text, equipment from intake'))[0];
  const save = (row: Row) => {
    const all: Row = { workspace_id: ws, user_id: EVA, ...row };
    const keys = Object.keys(all);
    return as(EVA, `insert into intake (${keys.join()}) values (${keys.map((_, i) => `$${i + 1}`).join()}) on conflict (workspace_id, user_id) do update set ${keys.map((k) => `${k} = excluded.${k}`).join()}`, Object.values(all));
  };
  const equipment = [{ place: 'At home', things: 'Dumbbells' }];
  await save({ goal: 'Race', goal_day: '2027-03-06', slots: ['1am', '3', '6pm', '6am'], equipment: JSON.stringify(equipment) });
  expect(await mine()).toEqual({ goal: 'Race', goal_day: '2027-03-06', days: [1, 3, 6], slots: ['1am', '3', '6pm', '6am'], equipment });
  // The older app knows goal, days and what hurts. It drops Wednesday and adds Friday.
  await save({ goal: 'Get fitter', days: [6, 1, 5], hurts: 'Knee' });
  expect(await mine()).toEqual({ goal: 'Get fitter', goal_day: '2027-03-06', days: [6, 1, 5], slots: ['1am', '5', '6am', '6pm'], equipment });
  await save({ slots: [] });
  expect(await mine()).toMatchObject({ days: [], slots: [] });
  await expect(save({ slots: ['8am'] })).rejects.toThrow(/check/);
  await expect(save({ equipment: '{}' })).rejects.toThrow(/check/);
  expect(await as(COACH, 'select goal from intake where user_id = $1', [EVA])).toEqual([{ goal: 'Get fitter' }]);
  for (const who of [DAN, OUT, OTHER_COACH]) expect(await as(who, 'select goal from intake where user_id = $1', [EVA])).toEqual([]);
});

it('keeps notes with a title and labels for coaches', async () => {
  const note = (user: string, person = DAN) => as(user, `insert into titled_notes (workspace_id, user_id, title, note) values ($1, $2, 'Knee', 'Ask again') returning id`, [ws, person]);
  const [made] = await note(COACH);
  const [label] = await as(COACH, `insert into labels (workspace_id, name) values ($1, 'At home') returning id`, [ws]);
  const give = (user: string, person: string) => as(user, 'insert into label_people (workspace_id, label_id, user_id) values ($1, $2, $3)', [ws, label!.id, person]);
  await give(COACH, DAN);
  await give(COACH, EVA);
  for (const who of [DAN, EVA, OUT, OTHER_COACH]) {
    await expect(note(who)).rejects.toThrow(/row-level security/);
    await expect(give(who, who)).rejects.toThrow(/row-level security/);
    await expect(as(who, `insert into labels (workspace_id, name) values ($1, 'Mine')`, [ws])).rejects.toThrow(/row-level security/);
    for (const table of ['titled_notes', 'labels', 'label_people']) {
      expect(await as(who, `select * from ${table}`)).toEqual([]);
      expect(await as(who, `delete from ${table} returning *`)).toEqual([]);
    }
  }
  await expect(note(COACH, OTHER_COACH)).rejects.toThrow(/foreign key/);
  await expect(give(COACH, OTHER_COACH)).rejects.toThrow(/foreign key/);
  await expect(as(COACH, `insert into labels (workspace_id, name) values ($1, 'at home')`, [ws])).rejects.toThrow(/duplicate key/);
  await as(COACH, `update titled_notes set note = 'Better' where id = $1`, [made!.id]);
  const before = await as(COACH, 'select count(*) n from workout_parts');
  await as(COACH, 'delete from labels where id = $1', [label!.id]);
  expect(await as(COACH, 'select * from label_people')).toEqual([]);
  expect(await as(COACH, 'select count(*) n from workout_parts')).toEqual(before);
  await as(COACH, 'delete from titled_notes where id = $1', [made!.id]);
  expect(await as(COACH, 'select * from titled_notes')).toEqual([]);
});

it('lets a client leave, and nobody else make them', async () => {
  expect(await as(EVA, 'delete from members where user_id = $1 returning name', [OUT])).toEqual([]);
  expect(await as(COACH, 'delete from members where user_id = $1 returning name', [COACH])).toEqual([]);
  expect(await as(OUT, 'delete from members where user_id = $1 returning name', [OUT])).toEqual([{ name: 'Out' }]);
  expect(await as(OUT, 'select * from workout_parts')).toEqual([]);
});

it('ends new password links and notices when an account changes hands', async () => {
  const link = async () => String((await as(COACH, 'select create_password_reset($1, $2) token', [ws, EVA]))[0]!.token);
  const opens = async (token: string) => (await db.query<Row>('select password_reset_user($1) person', [token])).rows[0]!.person;
  const first = await link();
  expect(await opens(first)).toBe(EVA);
  await db.query('select finish_password_reset($1)', [first]);
  expect(await opens(first)).toBeNull();
  expect(await as(EVA, 'select * from push_devices')).toEqual([]);

  const second = await link();
  await db.query(`insert into members (workspace_id, user_id, role, name) select id, $1, 'client', 'Eva' from workspaces where id <> $2`, [EVA, ws]);
  expect(await opens(second)).toBeNull();
});
