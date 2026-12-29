// The chat of a team and more coaches: who reads, writes, deletes and removes, checked against the real migrations.
// The last migration runs over data that was already there, as it does on the live database.
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { STORAGE } from './storage.ts';

const id = (n: number) => `00000000-0000-0000-0000-0000000000${String(n).padStart(2, '0')}`;
const [COACH, DAN, EVA, OUT, OTHER_COACH, SECOND, NEW, NEWER, THIRD] = [id(1), id(2), id(3), id(4), id(5), id(6), id(7), id(8), id(9)];
const [MORNING, EVENING] = [id(21), id(22)];
const db = new PGlite();
type Row = Record<string, unknown>;
let ws = '';
let other = '';
let oldLink = '';

const run = (role: string, user: string, sql: string, params: unknown[]): Promise<Row[]> =>
  db.transaction(async (tx) => {
    await tx.query(`select set_config('test.uid', $1, true)`, [user]);
    await tx.exec(`set local role ${role}`);
    return (await tx.query<Row>(sql, params)).rows;
  });
const as = (user: string, sql: string, params: unknown[] = []) => run('authenticated', user, sql, params);
const all = async (sql: string, params: unknown[] = []) => (await db.query<Row>(sql, params)).rows;
const say = async (user: string, team = MORNING, body = 'See you at 7', sender = user, id = crypto.randomUUID()) => {
  await as(user, 'insert into team_messages (id, workspace_id, team_id, sender_id, body) values ($1, $2, $3, $4, $5)', [id, ws, team, sender, body]);
  return id;
};
const read = async (user: string, team = MORNING) => (await as(user, 'select body from team_messages where team_id = $1 order by created_at, id', [team])).map((r) => r.body);
const join = (user: string, team = MORNING) => as(COACH, 'insert into team_members (workspace_id, team_id, user_id) values ($1, $2, $3)', [ws, team, user]);
const leave = (user: string, team = MORNING) => as(COACH, 'delete from team_members where team_id = $1 and user_id = $2', [team, user]);
const chat = (on: boolean, team = MORNING) => as(COACH, 'update teams set chat = $1 where id = $2', [on, team]);
const mark = (user: string, team = MORNING, whose = user) =>
  as(user, 'insert into team_reads (workspace_id, team_id, user_id, read_at) values ($1, $2, $3, now()) on conflict (team_id, user_id) do update set read_at = excluded.read_at returning team_id', [ws, team, whose]);
const link = async (user: string, role: string, name = 'Leo') => String((await as(user, 'select create_invite(ws => $1, person => $2, role => $3) t', [ws, name, role]))[0]!.t);
const remove = (user: string, person: string) => as(user, 'delete from members where workspace_id = $1 and user_id = $2 returning name', [ws, person]);

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    ${STORAGE}
    create schema auth; grant usage on schema auth, public to anon, authenticated;
    create table auth.users (id uuid primary key, email text);
    create table auth.sessions (id serial, user_id uuid);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    insert into auth.users (id) select unnest(array['${[COACH, DAN, EVA, OUT, OTHER_COACH, SECOND, NEW, NEWER, THIRD].join(`','`)}'])::uuid;
  `);
  const files = readdirSync('supabase/migrations').sort();
  const at = files.findIndex((f) => f.endsWith('_team_and_media.sql'));
  if (at < 0) throw new Error('There is no migration for team and media');
  for (const f of files.slice(0, at)) await db.exec(readFileSync(`supabase/migrations/${f}`, 'utf8'));
  ws = String((await all(`select private.new_workspace('One') id`))[0]!.id);
  other = String((await all(`select private.new_workspace('Two') id`))[0]!.id);
  await db.query(
    `insert into members (workspace_id, user_id, role, name, joined_at) values ($1, $8, 'coach', 'Leo', now()), ($1, $3, 'coach', 'Ana', now() - interval '1 year'), ($1, $4, 'client', 'Dan', now()), ($1, $5, 'client', 'Eva', now()), ($1, $6, 'client', 'Out', now()), ($2, $7, 'coach', 'Mia', now())`,
    [ws, other, COACH, DAN, EVA, OUT, OTHER_COACH, SECOND],
  );
  for (const [team, name] of [[MORNING, 'Morning'], [EVENING, 'Evening']]) await as(COACH, 'insert into teams (id, workspace_id, name) values ($1, $2, $3)', [team, ws, name]);
  for (const who of [DAN, EVA]) await join(who);
  oldLink = String((await as(COACH, 'select create_invite($1, $2) t', [ws, 'Old']))[0]!.t);
  for (const f of files.slice(at)) await db.exec(readFileSync(`supabase/migrations/${f}`, 'utf8'));
});

describe('the chat of a team', () => {
  it('is off until a coach turns it on', async () => {
    for (const who of [COACH, DAN]) await expect(say(who)).rejects.toThrow(/row-level security/);
    expect(await as(DAN, 'update teams set chat = true returning id')).toEqual([]);
    await chat(true);
    expect(await as(DAN, 'select name, chat from teams')).toEqual([{ name: 'Morning', chat: true }]);
  });
  it('is read and written by the team and the coaches', async () => {
    await say(COACH, MORNING, 'Tomorrow we test');
    await say(DAN, MORNING, 'Good');
    for (const who of [COACH, SECOND, DAN, EVA]) expect(await read(who)).toEqual(['Tomorrow we test', 'Good']);
    for (const who of [OUT, OTHER_COACH]) {
      expect(await read(who)).toEqual([]);
      await expect(say(who)).rejects.toThrow(/row-level security/);
    }
    expect((await as(EVA, 'select sender_name from team_messages order by created_at')).map((r) => r.sender_name)).toEqual(['Ana', 'Dan']);
  });
  it('can not be written for someone else, under another name, into the past or twice', async () => {
    await expect(say(DAN, MORNING, 'Fake', COACH)).rejects.toThrow(/row-level security/);
    for (const [column, value] of [['sender_name', 'Ana'], ['created_at', '2020-01-01'], ['told', 'true']]) await expect(as(DAN, `insert into team_messages (workspace_id, team_id, sender_id, body, ${column}) values ($1, $2, $3, 'x', $4)`, [ws, MORNING, DAN, value])).rejects.toThrow(/permission denied/);
    await expect(as(DAN, `update team_messages set body = 'x'`)).rejects.toThrow(/permission denied/);
    await expect(as(OTHER_COACH, `insert into team_messages (workspace_id, team_id, sender_id, body) values ($1, $2, $3, 'x')`, [other, MORNING, OTHER_COACH])).rejects.toThrow(/row-level security|foreign key/);
    const same = await say(DAN, MORNING, 'Once');
    await expect(say(DAN, MORNING, 'Once', DAN, same)).rejects.toThrow(/duplicate key/);
  });
  it('shows someone new only what comes after they joined', async () => {
    await join(OUT);
    expect(await read(OUT)).toEqual([]);
    await say(EVA, MORNING, 'Welcome');
    expect(await read(OUT)).toEqual(['Welcome']);
    await expect(as(COACH, `insert into team_members (workspace_id, team_id, user_id, joined_at) values ($1, $2, $3, '2020-01-01')`, [ws, EVENING, OUT])).rejects.toThrow(/permission denied/);
  });
  it('is closed for someone who left, also for old messages', async () => {
    const mine = await say(OUT, MORNING, 'Bye');
    await mark(OUT);
    await leave(OUT);
    expect(await read(OUT)).toEqual([]);
    await expect(say(OUT)).rejects.toThrow(/row-level security/);
    await expect(mark(OUT)).rejects.toThrow(/row-level security/);
    expect(await as(OUT, 'select * from team_reads')).toEqual([]);
    expect(await as(OUT, 'delete from team_messages where id = $1 returning id', [mine])).toEqual([]);
    await join(OUT);
    expect(await read(OUT)).toEqual([]);
    await leave(OUT);
  });
  it('lets people delete their own messages, and a coach any', async () => {
    const [dans, evas, coachs] = [await say(DAN), await say(EVA), await say(COACH)];
    const drop = async (who: string, message: string) => (await as(who, 'delete from team_messages where id = $1 returning id', [message])).length;
    expect([await drop(DAN, evas), await drop(DAN, coachs), await drop(OTHER_COACH, dans), await drop(DAN, dans), await drop(SECOND, evas), await drop(SECOND, coachs)]).toEqual([0, 0, 0, 1, 1, 1]);
  });
  it('keeps the marks of what was read apart', async () => {
    await mark(DAN);
    await mark(DAN);
    await mark(COACH);
    expect(await as(DAN, 'select user_id from team_reads')).toEqual([{ user_id: DAN }]);
    expect(await as(EVA, 'select user_id from team_reads')).toEqual([]);
    await expect(mark(DAN, MORNING, EVA)).rejects.toThrow(/row-level security/);
    await expect(mark(DAN, EVENING)).rejects.toThrow(/row-level security/);
    // Each rule by itself, without the reading that an upsert does too.
    const plain = (team: string) => as(DAN, 'insert into team_reads (workspace_id, team_id, user_id) values ($1, $2, $3)', [ws, team, DAN]);
    await expect(plain(EVENING)).rejects.toThrow(/row-level security/);
    await expect(as(DAN, 'update team_reads set team_id = $1', [EVENING])).rejects.toThrow(/row-level security/);
    const at = () => all('select read_at from team_reads where user_id = $1', [DAN]);
    const before = await at();
    await leave(DAN);
    await as(DAN, `update team_reads set read_at = '2020-01-01'`);
    await join(DAN);
    expect(await at()).toEqual(before);
  });
  it('says how many are in it, to those who are', async () => {
    const sizes = (who: string) => as(who, 'select * from team_sizes($1)', [ws]);
    for (const who of [DAN, SECOND]) expect(await sizes(who)).toEqual([{ team_id: MORNING, people: 2 }]);
    for (const who of [OUT, OTHER_COACH]) expect(await sizes(who)).toEqual([]);
  });
  it('counts the coaches apart, also one who trains with the team', async () => {
    await join(SECOND);
    expect(await as(DAN, 'select * from team_sizes($1)', [ws])).toEqual([{ team_id: MORNING, people: 2 }]);
    await leave(SECOND);
  });
  it('tells once, only those who asked, and never what was written', async () => {
    for (const who of [COACH, SECOND, DAN, EVA, OUT]) await as(who, `insert into settings (workspace_id, user_id, message_notes) values ($1, $2, true)`, [ws, who]);
    const tell = (message: string, sender: string) => run('service_role', '', 'select * from team_message_notice($1, $2) order by user_id', [message, sender]);
    expect(await tell(await say(DAN, MORNING, 'Secret'), DAN)).toEqual([]);
    await db.exec('update settings set team_notes = true');
    const message = await say(DAN, MORNING, 'Secret');
    expect(await tell(message, EVA)).toEqual([]);
    expect(await tell(message, DAN)).toEqual([
      { user_id: COACH, title: 'Dan wrote in Morning', path: `/inbox?team=${MORNING}` },
      { user_id: EVA, title: 'Dan wrote in Morning', path: `/messages?team=${MORNING}` },
      { user_id: SECOND, title: 'Dan wrote in Morning', path: `/inbox?team=${MORNING}` },
    ]);
    expect(await tell(message, DAN)).toEqual([]);
    await expect(as(DAN, 'select * from team_message_notice($1, $2)', [message, DAN])).rejects.toThrow(/permission denied/);
  });
  it('can be turned off, and then only be read', async () => {
    const before = await read(DAN);
    await chat(false);
    for (const who of [COACH, DAN]) await expect(say(who)).rejects.toThrow(/row-level security/);
    expect(await read(DAN)).toEqual(before);
    await chat(true);
    await as(COACH, 'update teams set archived_at = now() where id = $1', [MORNING]);
    await expect(say(COACH)).rejects.toThrow(/row-level security/);
    expect(await read(DAN)).toEqual([]);
    await as(COACH, 'update teams set archived_at = null where id = $1', [MORNING]);
  });
});

describe('more coaches', () => {
  it('are invited by coaches only, without a program', async () => {
    for (const who of [DAN, OTHER_COACH]) await expect(link(who, 'coach')).rejects.toThrow(/not_allowed/);
    await expect(link(COACH, 'owner')).rejects.toThrow(/check/);
    const [program] = await as(COACH, `insert into templates (workspace_id, kind, name, parts) values ($1, 'program', 'Base', '[]') returning id`, [ws]);
    await expect(as(COACH, `select create_invite($1, 'Leo', $2, 'coach')`, [ws, program!.id])).rejects.toThrow(/check/);
    await expect(as(COACH, `update invites set role = 'coach'`)).rejects.toThrow(/permission denied/);
    // As older copies of the app call it.
    for (const call of ['create_invite(ws => $1, person => $2)', 'create_invite(ws => $1, person => $2, program => null)']) expect((await as(COACH, `select ${call} t`, [ws, 'Ion']))[0]!.t).toMatch(/^[0-9a-f]{64}$/);
    expect(await as(COACH, 'select distinct role from invites')).toEqual([{ role: 'client' }]);
    expect(await run('anon', '', 'select role from invite_preview($1)', [oldLink])).toEqual([{ role: 'client' }]);
  });
  it('see and do everything once they joined', async () => {
    const token = await link(SECOND, 'coach', 'Zoe');
    expect(await run('anon', '', 'select person, role from invite_preview($1)', [token])).toEqual([{ person: 'Zoe', role: 'coach' }]);
    await as(NEW, 'select accept_invite($1)', [token]);
    expect((await as(NEW, 'select name from members order by name')).map((r) => r.name)).toEqual(['Ana', 'Dan', 'Eva', 'Leo', 'Out', 'Zoe']);
    expect(await read(NEW)).toEqual(await read(COACH));
    await as(NEW, `insert into workout_parts (workspace_id, day, kind, name) values ($1, '2027-01-04', 'easy', 'Core')`, [ws]);
  });
  it('can not remove the first one, who came before the others', async () => {
    expect(await as(DAN, 'select first_coach from workspaces')).toEqual([{ first_coach: COACH }]);
    expect((await all('select first_coach from workspaces where id = $1', [other]))[0]).toEqual({ first_coach: OTHER_COACH });
    for (const who of [SECOND, NEW, COACH, DAN]) expect(await remove(who, COACH)).toEqual([]);
    for (const who of [DAN, OTHER_COACH]) expect(await remove(who, NEW)).toEqual([]);
    await expect(as(SECOND, 'update workspaces set first_coach = $1', [SECOND])).rejects.toThrow(/permission denied/);
    await expect(as(SECOND, `update members set role = 'client'`)).rejects.toThrow(/permission denied/);
  });
  it('see nothing from the moment they are removed, and can not come back with their own link', async () => {
    await say(NEW, MORNING, 'From Zoe');
    await as(NEW, 'insert into message_reads (workspace_id, client_id, user_id) values ($1, $2, $3)', [ws, DAN, NEW]);
    const [own, clients, renewed] = [await link(NEW, 'coach', 'Again'), await link(NEW, 'client', 'Ion'), await link(COACH, 'coach', 'Max')];
    const [max] = await all(`select id from invites where name = 'Max'`);
    const again = String((await as(NEW, 'select renew_invite($1) t', [max!.id]))[0]!.t);
    expect(await remove(SECOND, NEW)).toEqual([{ name: 'Zoe' }]);
    const tables = (await all(`select tablename t from pg_tables where schemaname = 'public'`)).map((r) => String(r.t));
    for (const t of tables) expect([t, await as(NEW, `select count(*)::int n from ${t}`).catch((e: Error) => { expect(e.message).toMatch(/permission denied/); return [{ n: 0 }]; })]).toEqual([t, [{ n: 0 }]]);
    await expect(link(NEW, 'client')).rejects.toThrow(/not_allowed/);
    // Not even as a client, with a link they made for someone else.
    for (const token of [own, renewed, again, clients]) await expect(as(NEW, 'select accept_invite($1)', [token])).rejects.toThrow(/invite_invalid/);
    // The links for clients still work, because those people wait for them.
    await as(NEWER, 'select accept_invite($1)', [clients]);
  });
  it('are remembered from the start in a new workspace', async () => {
    const fresh = String((await all(`select private.new_workspace('Three') id`))[0]!.id);
    await db.query(`insert into members (workspace_id, user_id, role, name) values ($1, $2, 'client', 'Eva')`, [fresh, EVA]);
    await db.query(`insert into members (workspace_id, user_id, role, name) values ($1, $2, 'coach', 'Tom')`, [fresh, THIRD]);
    await db.query(`insert into members (workspace_id, user_id, role, name) values ($1, $2, 'coach', 'Ana')`, [fresh, COACH]);
    expect(await all('select first_coach from workspaces where id = $1', [fresh])).toEqual([{ first_coach: THIRD }]);
  });
  it('take the password links of the group with them', async () => {
    await as(NEWER, 'select accept_invite($1)', [await link(COACH, 'coach', 'Zoe')]).catch((e: Error) => expect(e.message).toMatch(/already_member/));
    await db.query(`update members set role = 'coach' where workspace_id = $1 and user_id = $2`, [ws, NEWER]);
    const token = (await as(NEWER, 'select create_password_reset($1, $2) t', [ws, OUT]))[0]!.t;
    const opens = async () => (await run('service_role', '', 'select password_reset_user($1) p', [token]))[0]!.p;
    expect(await opens()).toBe(OUT);
    expect(await remove(COACH, NEWER)).toHaveLength(1);
    expect(await opens()).toBeNull();
  });
  it('hand the place of the first to who is there longest, when the first deletes the account', async () => {
    const [one, two, three, four] = [31, 32, 33, 34].map(id) as [string, string, string, string];
    await db.query('insert into auth.users (id) select unnest($1::uuid[])', [[one, two, three, four]]);
    const group = String((await all(`select private.new_workspace('Four') id`))[0]!.id);
    const coach = (who: string, ago: string) => db.query(`insert into members (workspace_id, user_id, role, name, joined_at) values ($1, $2, 'coach', 'Coach', now() - $3::interval)`, [group, who, ago]);
    const first = async () => (await all('select first_coach from workspaces where id = $1', [group]))[0]!.first_coach;
    await coach(one, '3 days');
    await coach(three, '1 day');
    await coach(two, '2 days');
    await db.query('delete from auth.users where id = $1', [one]);
    expect(await first()).toBe(two);
    await coach(four, '0 days');
    expect(await first()).toBe(two);
    expect(await as(three, 'delete from members where user_id = $1 returning name', [two])).toEqual([]);
    // Several at once, and then nobody is left.
    await db.query('delete from auth.users where id = any ($1)', [[two, three]]);
    expect(await first()).toBe(four);
    await db.query('delete from auth.users where id = $1', [four]);
    expect(await first()).toBeNull();
  });
});

describe('an invite into a team', () => {
  const ION = [41, 42, 43].map(id) as [string, string, string];
  const into = async (team: string | null, role = 'client') => String((await as(COACH, 'select create_invite(ws => $1, person => $2, role => $3, team => $4) t', [ws, 'Ion', role, team]))[0]!.t);
  const teamsOf = async (user: string) => (await all('select team_id from team_members where user_id = $1', [user])).map((r) => r.team_id);
  beforeAll(() => db.query('insert into auth.users (id) select unnest($1::uuid[])', [ION]));

  it('puts the client in it when they join', async () => {
    const token = await into(EVENING);
    expect(await teamsOf(ION[0])).toEqual([]);
    await as(ION[0], 'select accept_invite($1)', [token]);
    expect(await teamsOf(ION[0])).toEqual([EVENING]);
  });
  it('can change while they wait, also to no team', async () => {
    const token = await into(MORNING);
    const change = (user: string, team: string | null) => as(user, `update invites set team_id = $1 where used_at is null and team_id is not distinct from $2 and name = 'Ion' returning id`, [team, team ? null : MORNING]);
    for (const who of [DAN, OTHER_COACH]) expect(await change(who, null)).toEqual([]);
    expect(await change(COACH, null)).toHaveLength(1);
    await as(ION[1], 'select accept_invite($1)', [token]);
    expect(await teamsOf(ION[1])).toEqual([]);
  });
  it('still works when the team was deleted meanwhile', async () => {
    const token = await into(EVENING);
    await as(COACH, 'update teams set archived_at = now() where id = $1', [EVENING]);
    await as(ION[2], 'select accept_invite($1)', [token]);
    expect(await teamsOf(ION[2])).toEqual([]);
    await expect(into(EVENING)).rejects.toThrow(/not_allowed/);
  });
  it('is not for a coach, and not for a team of another group', async () => {
    await expect(into(MORNING, 'coach')).rejects.toThrow(/check/);
    const theirs = id(29);
    await as(OTHER_COACH, `insert into teams (id, workspace_id, name) values ($1, $2, 'Theirs')`, [theirs, other]);
    await expect(into(theirs)).rejects.toThrow(/not_allowed/);
    await into(null);
    await expect(as(COACH, `update invites set team_id = $1 where used_at is null and name = 'Ion'`, [theirs])).rejects.toThrow(/foreign key/);
  });
});
