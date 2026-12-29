// When people see their plan, and how far it goes, checked against the real migrations.
// The last migration runs over data that was already there, as it does on the live database.
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import { hourOf, isHidden, nextShow, ruleFor, ruleWords, showsAt, whenWords, type Rule } from '../src/lib/when.ts';
import { STORAGE } from './storage.ts';

const id = (n: number) => `00000000-0000-0000-0000-00000000000${n}`;
const [COACH, DAN, EVA, OUT, OTHER_COACH] = [id(1), id(2), id(3), id(4), id(5)];
const db = new PGlite();
type Row = Record<string, unknown>;
let ws = '';
let team = '';
let other = '';
const old: Record<string, string> = {};

const as = (user: string, sql: string, params: unknown[] = []): Promise<Row[]> =>
  db.transaction(async (tx) => {
    await tx.query(`select set_config('test.uid', $1, true)`, [user]);
    await tx.exec('set local role authenticated');
    return (await tx.query<Row>(sql, params)).rows;
  });
const insert = (user: string, table: string, row: Row, more = 'returning *') =>
  as(user, `insert into ${table} (${Object.keys(row).join()}) values (${Object.keys(row).map((_, i) => `$${i + 1}`).join()}) ${more}`, Object.values(row));
const plan = async (columns: Row) => String((await insert(COACH, 'workout_parts', { workspace_id: ws, day: '2026-12-28', kind: 'strength', name: 'Strength', ...columns }))[0]!.id);
const rule = (user: string, columns: Row) => insert(user, 'publish_rules', { workspace_id: ws, ...columns });
const SUNDAY = { mode: 'week', weekday: 7, hour: 18 };
const seenAt = async (part: string) => ((await db.query<Row>('select visible_from from workout_parts where id = $1', [part])).rows[0]!.visible_from as Date | null)?.toISOString() ?? null;
const sees = async (user: string, part: string) => (await as(user, 'select id from workout_parts where id = $1', [part])).length === 1;
/** Puts the moment a section shows up next to now, because the clock of the database can't be moved. */
const shows = (part: string, when: string) => db.query(`update workout_parts set visible_from = now() + $2::interval where id = $1`, [part, when]);
const clear = async () => { await db.exec('delete from set_logs; delete from part_logs; delete from own_days; delete from publish_rules; delete from workout_parts'); };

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
  const files = readdirSync('supabase/migrations').sort();
  const at = files.findIndex((f) => f.endsWith('_how_it_went.sql'));
  for (const f of files.slice(0, at)) await db.exec(readFileSync(`supabase/migrations/${f}`, 'utf8'));
  ws = String((await db.query<Row>(`select private.new_workspace('One') id`)).rows[0]!.id);
  other = String((await db.query<Row>(`select private.new_workspace('Two') id`)).rows[0]!.id);
  await db.query(
    `insert into members (workspace_id, user_id, role, name) values ($1, $3, 'coach', 'Ana'), ($1, $4, 'client', 'Dan'), ($1, $5, 'client', 'Eva'), ($1, $6, 'client', 'Out'), ($2, $7, 'coach', 'Mia')`,
    [ws, other, COACH, DAN, EVA, OUT, OTHER_COACH],
  );
  team = String((await insert(COACH, 'teams', { workspace_id: ws, name: 'Morning', id: id(9) }))[0]!.id);
  for (const user_id of [DAN, EVA]) await as(COACH, 'insert into team_members (workspace_id, team_id, user_id) values ($1, $2, $3)', [ws, team, user_id]);
  await insert(COACH, 'settings', { workspace_id: ws, user_id: COACH, time_zone: 'Europe/Chisinau' });
  // What is on the live database before this stage.
  old.part = await plan({ day: '2030-01-07', team_id: team });
  await insert(DAN, 'intake', { workspace_id: ws, user_id: DAN, goal: 'First race', days: [1, 5], hurts: 'Knee' });
  await insert(COACH, 'coach_notes', { workspace_id: ws, user_id: DAN, note: 'Old knee injury' });
  old.message = String((await insert(DAN, 'messages', { workspace_id: ws, client_id: DAN, sender_id: DAN, body: 'Hi' }, 'returning id'))[0]!.id);
  for (const f of files.slice(at)) await db.exec(readFileSync(`supabase/migrations/${f}`, 'utf8'));
});

describe('what was there before', () => {
  it('stays as it was', async () => {
    expect(await sees(DAN, old.part!)).toBe(true);
    expect(await as(DAN, 'select goal, days, slots, hurts, goal_day, equipment from intake')).toEqual([{ goal: 'First race', days: [1, 5], slots: ['1', '5'], hurts: 'Knee', goal_day: null, equipment: [] }]);
    expect(await as(COACH, 'select note, due_on from coach_notes')).toEqual([{ note: 'Old knee injury', due_on: null }]);
    expect(await as(DAN, 'select part_id from messages where id = $1', [old.message])).toEqual([{ part_id: null }]);
  });
  it('shows a new plan at once when there is no rule', async () => {
    const part = await plan({ day: '2031-01-01' });
    expect([await seenAt(part), await sees(DAN, part), await sees(OUT, part)]).toEqual([null, true, true]);
  });
});

describe('rules for when people see their plan', () => {
  it('belong to coaches', async () => {
    await clear();
    await rule(COACH, SUNDAY);
    for (const who of [DAN, EVA, OTHER_COACH]) {
      expect(await as(who, 'select id from publish_rules')).toEqual([]);
      await expect(rule(who, { ...SUNDAY, user_id: who })).rejects.toThrow(/row-level security/);
      expect(await as(who, `update publish_rules set mode = 'at_once' returning id`)).toEqual([]);
      expect(await as(who, 'delete from publish_rules returning id')).toEqual([]);
    }
    await expect(rule(COACH, SUNDAY)).rejects.toThrow(/duplicate key/);
    await expect(rule(COACH, { ...SUNDAY, user_id: DAN, team_id: team })).rejects.toThrow(/check/);
    await expect(rule(COACH, { ...SUNDAY, user_id: OTHER_COACH })).rejects.toThrow(/foreign key/);
    await expect(rule(COACH, { mode: 'week', hour: 18, user_id: DAN })).rejects.toThrow(/check/);
    await expect(rule(COACH, { mode: 'days_ahead', days_ahead: 3, hour: 24, user_id: DAN })).rejects.toThrow(/check/);
  });
  it('hide a section until its hour, also from a direct request', async () => {
    await clear();
    await rule(COACH, SUNDAY);
    const part = await plan({ day: '2031-01-08', team_id: team, score: 'time' });
    const log = () => insert(DAN, 'part_logs', { workspace_id: ws, part_id: part, user_id: DAN, day: '2031-01-08', seconds: 100 });
    await shows(part, '1 minute');
    expect([await sees(COACH, part), await sees(DAN, part)]).toEqual([true, false]);
    await expect(log()).rejects.toThrow(/row-level security/);
    await insert(COACH, 'part_logs', { workspace_id: ws, part_id: part, user_id: COACH, day: '2031-01-08', seconds: 90 });
    expect(await as(DAN, 'select * from group_results($1)', [part])).toEqual([]);
    expect(await as(COACH, 'select name from group_results($1)', [part])).toEqual([{ name: 'Ana' }]);
    await expect(as(DAN, 'select cheer($1, $2, true)', [part, COACH])).rejects.toThrow(/not_allowed/);
    await shows(part, '0 minutes');
    expect(await sees(DAN, part)).toBe(true);
    await log();
    expect(await as(DAN, 'select name from group_results($1)', [part])).toHaveLength(2);
  });
  it('mean the same hour before and after the clocks change', async () => {
    await clear();
    await rule(COACH, SUNDAY);
    const at = async (d: string, more: Row = {}) => seenAt(await plan({ day: d, ...more }));
    // Chisinau is 2 hours ahead in winter and 3 in summer. The clocks change on 28 March and 31 October 2027.
    expect(await at('2027-03-25')).toBe('2027-03-21T16:00:00.000Z');
    expect(await at('2027-03-29')).toBe('2027-03-28T15:00:00.000Z');
    expect(await at('2027-04-04')).toBe('2027-03-28T15:00:00.000Z');
    expect(await at('2027-10-31')).toBe('2027-10-24T15:00:00.000Z');
    expect(await at('2027-11-01')).toBe('2027-10-31T16:00:00.000Z');
    await rule(COACH, { mode: 'days_ahead', days_ahead: 2, hour: 6, user_id: DAN });
    expect(await at('2027-03-29', { user_id: DAN })).toBe('2027-03-27T04:00:00.000Z');
    expect(await at('2027-03-30', { user_id: DAN })).toBe('2027-03-28T03:00:00.000Z');
    expect(await at('2027-11-02', { user_id: DAN })).toBe('2027-10-31T04:00:00.000Z');
  });
  it('follow the clock of the coach when it changes, and never fail on one nobody knows', async () => {
    await clear();
    await rule(COACH, SUNDAY);
    const part = await plan({ day: '2027-01-05' });
    const zone = (z: string) => as(COACH, 'update settings set time_zone = $1 where user_id = $2', [z, COACH]);
    await zone('Europe/Lisbon');
    expect(await seenAt(part)).toBe('2027-01-03T18:00:00.000Z');
    await zone('Mars/Base');
    expect(await seenAt(part)).toBe('2027-01-03T18:00:00.000Z');
    await zone('Europe/Chisinau');
    expect(await seenAt(part)).toBe('2027-01-03T16:00:00.000Z');
  });
  it('let the most personal one win', async () => {
    await clear();
    await rule(COACH, SUNDAY);
    await rule(COACH, { mode: 'week', weekday: 5, hour: 12, team_id: team });
    const at = async (more: Row) => seenAt(await plan({ day: '2027-01-05', ...more }));
    expect([await at({}), await at({ team_id: team }), await at({ user_id: DAN }), await at({ user_id: OUT })]).toEqual(['2027-01-03T16:00:00.000Z', '2027-01-01T10:00:00.000Z', '2027-01-01T10:00:00.000Z', '2027-01-03T16:00:00.000Z']);
    await rule(COACH, { mode: 'at_once', user_id: DAN });
    expect([await at({ user_id: DAN, day: '2027-01-06' }), await at({ user_id: EVA })]).toEqual([null, '2027-01-01T10:00:00.000Z']);
  });
  it('follow someone who joins or leaves a team, also when the team ends', async () => {
    await clear();
    await rule(COACH, SUNDAY);
    await rule(COACH, { mode: 'week', weekday: 5, hour: 12, team_id: team });
    const [hidden, open] = [await plan({ day: '2031-01-08', user_id: OUT }), await plan({ day: '2020-01-08', user_id: OUT })];
    const shown = await seenAt(open);
    const [sunday, friday] = ['2031-01-05T16:00:00.000Z', '2031-01-03T10:00:00.000Z'];
    expect(await seenAt(hidden)).toBe(sunday);
    await as(COACH, 'insert into team_members (workspace_id, team_id, user_id) values ($1, $2, $3)', [ws, team, OUT]);
    expect(await seenAt(hidden)).toBe(friday);
    await as(COACH, 'update teams set archived_at = now() where id = $1', [team]);
    expect(await seenAt(hidden)).toBe(sunday);
    await as(COACH, 'update teams set archived_at = null where id = $1', [team]);
    expect(await seenAt(hidden)).toBe(friday);
    await as(COACH, 'delete from team_members where user_id = $1', [OUT]);
    expect([await seenAt(hidden), await seenAt(open)]).toEqual([sunday, shown]);
  });
  it('change what is not visible yet, and never hide what was', async () => {
    await clear();
    const [open, hidden] = [await plan({ day: '2027-01-05' }), '2027-01-12'];
    await rule(COACH, SUNDAY);
    const later = await plan({ day: hidden });
    expect([await seenAt(open), await seenAt(later)]).toEqual([null, '2027-01-10T16:00:00.000Z']);
    await as(COACH, 'update publish_rules set weekday = 6, hour = 9');
    expect([await seenAt(open), await seenAt(later)]).toEqual([null, '2027-01-09T07:00:00.000Z']);
    await as(COACH, 'delete from publish_rules');
    expect([await seenAt(later), await sees(DAN, later)]).toEqual([null, true]);
  });
  it('give way when the coach shows a day by hand, also for what is added to it', async () => {
    await clear();
    await rule(COACH, SUNDAY);
    const [one, two] = [await plan({ day: '2031-01-08', team_id: team }), await plan({ day: '2031-01-09', team_id: team })];
    for (const who of [DAN, OTHER_COACH]) await expect(as(who, 'select show_parts($1, $2)', [ws, [one]])).rejects.toThrow(/not_allowed/);
    await expect(as(COACH, 'update workout_parts set visible_from = null where id = $1', [one])).rejects.toThrow(/permission denied/);
    // Naming their own group doesn't open the plan of another.
    await as(OTHER_COACH, 'select show_parts($1, $2)', [other, [one]]);
    expect(await sees(DAN, one)).toBe(false);
    await as(COACH, 'select show_parts($1, $2)', [ws, [one]]);
    expect([await sees(DAN, one), await sees(DAN, two)]).toEqual([true, false]);
    await as(COACH, 'update publish_rules set hour = 20');
    expect(await sees(DAN, one)).toBe(true);
    expect(await sees(DAN, await plan({ day: '2031-01-08', team_id: team, position: 2 }))).toBe(true);
    // Changed only for Eva: she could already see that day.
    await as(COACH, 'insert into own_days (workspace_id, user_id, day) values ($1, $2, $3)', [ws, EVA, '2031-01-08']);
    expect(await sees(EVA, await plan({ day: '2031-01-08', user_id: EVA, own_day: true }))).toBe(true);
    expect(await sees(EVA, await plan({ day: '2031-01-09', user_id: EVA }))).toBe(false);
  });
  it('hide a section moved into a hidden week, unless someone logged it', async () => {
    await clear();
    await rule(COACH, SUNDAY);
    const [near, far] = ['2020-01-01', '2031-01-08'];
    const [plain, logged, sets] = [await plan({ day: near }), await plan({ day: near }), await plan({ day: near })];
    await insert(DAN, 'part_logs', { workspace_id: ws, part_id: logged, user_id: DAN, day: near });
    const [lift] = await insert(COACH, 'exercises', { workspace_id: ws, name: 'Lift', kind: 'strength', measure: 'reps' });
    await insert(DAN, 'set_logs', { workspace_id: ws, part_id: sets, user_id: DAN, item_id: 'a', set_no: 1, exercise_id: lift!.id, day: near, reps: 5 });
    const move = (part: string, to: string) => as(COACH, 'update workout_parts set day = $2, position = 2 where id = $1', [part, to]);
    await move(plain, far);
    expect(await sees(DAN, plain)).toBe(false);
    await move(logged, '2031-02-08');
    await move(sets, '2031-03-08');
    expect([await sees(DAN, logged), await sees(DAN, sets)]).toEqual([true, true]);
    await move(plain, near);
    expect(await sees(DAN, plain)).toBe(true);
  });
  it('hold for a whole day saved at once, and saving it again changes nothing', async () => {
    await clear();
    await rule(COACH, SUNDAY);
    const part = crypto.randomUUID();
    const save = (more: Row = {}) => as(COACH, 'select save_day($1, $2)', [ws, JSON.stringify([{ id: part, user_id: null, team_id: null, day: '2031-01-08', position: 1, kind: 'strength', name: 'Strength', note: '', minutes: 20, score: 'done', items: [], ...more }])]);
    await save();
    expect(await sees(DAN, part)).toBe(false);
    await as(COACH, 'select show_parts($1, $2)', [ws, [part]]);
    await save({ name: 'Heavy day' });
    expect(await sees(DAN, part)).toBe(true);
    await save({ day: '2031-01-15' });
    expect(await sees(DAN, part)).toBe(false);
  });
  it('keep a hidden section out of the morning reminder', async () => {
    await clear();
    await as(DAN, `insert into settings (workspace_id, user_id, remind, time_zone) values ($1, $2, true, 'Europe/Chisinau')`, [ws, DAN]);
    await plan({ day: '2027-01-05', name: 'Run' });
    // Shows up at noon on the day itself, after the reminder.
    const late = await plan({ day: '2027-01-05', name: 'Secret', position: 2 });
    await db.query(`update workout_parts set visible_from = '2027-01-05T10:00:00Z' where id = $1`, [late]);
    const due = async () => (await db.query<Row>(`select title from due_reminders('2027-01-05T06:00:00Z')`)).rows;
    expect(await due()).toEqual([{ title: 'Today: Run' }]);
    await db.query(`update workout_parts set visible_from = '2027-01-05T06:00:00Z' where id = $1`, [late]);
    expect(await due()).toEqual([{ title: 'Today: Run, Secret' }]);
  });
  it('tell a client when the next plan comes, and nothing about what is in it', async () => {
    await clear();
    await rule(COACH, SUNDAY);
    const next = async (user: string) => (await as(user, `select next_plan($1, '2031-01-06', '2031-01-12') at`, [ws]))[0]!.at;
    expect(await next(DAN)).toBeNull();
    await plan({ day: '2031-01-08', user_id: DAN });
    expect(await next(DAN)).toEqual(new Date('2031-01-05T16:00:00Z'));
    expect([await next(EVA), await next(OUT), await next(OTHER_COACH)]).toEqual([null, null, null]);
    // What is for everyone is only for everyone in the group.
    await plan({ day: '2031-01-08' });
    expect([await next(EVA), await next(OTHER_COACH)]).toEqual([new Date('2031-01-05T16:00:00Z'), null]);
  });
});

describe('how far a plan goes', () => {
  const reach = async (user = COACH) => Object.fromEntries((await as(user, 'select user_id, last_day::text, due_on::text, planned_to::text from plan_reach($1)', [ws])).map((r) => [r.user_id, [r.last_day, r.due_on, r.planned_to]]));
  it('counts sections for the person, their teams and everyone, also hidden ones', async () => {
    await clear();
    expect(await reach()).toEqual({ [DAN]: [null, null, null], [EVA]: [null, null, null], [OUT]: [null, null, null] });
    await rule(COACH, SUNDAY);
    await plan({ day: '2027-01-02' });
    await plan({ day: '2027-01-04', team_id: team });
    await plan({ day: '2027-01-06', user_id: EVA });
    const gone = await plan({ day: '2027-02-01' });
    await as(COACH, 'update workout_parts set archived_at = now() where id = $1', [gone]);
    expect(await reach()).toMatchObject({ [DAN]: ['2027-01-04', null, null], [EVA]: ['2027-01-06', null, null], [OUT]: ['2027-01-02', null, null] });
    // Dan rests on Monday instead of training with the team.
    await as(COACH, `insert into own_days (workspace_id, user_id, day) values ($1, $2, '2027-01-04')`, [ws, DAN]);
    expect((await reach())[DAN]).toEqual(['2027-01-02', null, null]);
  });
  it('says the same as asking the rule of the plan for each section', async () => {
    await clear();
    // Twenty people, four teams of which one was deleted, and sections of every kind. The numbers are the same each time.
    let seed = 7;
    const pick = <T,>(of: T[]) => of[(seed = (seed * 48271) % 2147483647) % of.length]!;
    const [people, teams] = [Array.from({ length: 20 }, (_, i) => `10000000-0000-0000-0000-0000000000${String(i + 10)}`), Array.from({ length: 4 }, (_, i) => `20000000-0000-0000-0000-00000000000${i}`)];
    await db.query('insert into auth.users (id) select unnest($1::uuid[])', [people]);
    await db.query(`insert into members (workspace_id, user_id, role, name) select $1, unnest($2::uuid[]), 'client', 'Someone'`, [ws, people]);
    for (const t of teams) await insert(COACH, 'teams', { id: t, workspace_id: ws, name: 'Team' });
    for (const p of people) for (const t of teams) if (pick([0, 0, 1])) await db.query('insert into team_members (workspace_id, team_id, user_id) values ($1, $2, $3)', [ws, t, p]);
    await db.query('update teams set archived_at = now() where id = $1', [teams[3]]);
    const slow = async () => Object.fromEntries((await db.query<Row>(`select m.user_id, max(p.day)::text d from members m left join workout_parts p on p.workspace_id = m.workspace_id and p.archived_at is null and private.is_for(p.id, m.user_id) where m.workspace_id = $1 and m.role = 'client' group by 1`, [ws])).rows.map((r) => [r.user_id, r.d]));
    const day = () => `2027-0${pick([1, 2, 3])}-${pick(['04', '11', '18', '25'])}`;
    for (let round = 0; round < 12; round++) {
      await clear();
      for (let i = 0; i < 6 + round; i++) {
        const [kind, first] = [pick(['person', 'team', 'teams', 'all']), pick(teams)];
        await db.query('insert into workout_parts (workspace_id, day, kind, name, user_id, team_id, also_teams, archived_at) values ($1, $2, $3, $4, $5, $6, $7, $8)', [
          ws, day(), 'easy', 'Core', kind === 'person' ? pick(people) : null, kind.startsWith('team') ? first : null, kind === 'teams' ? teams.filter((t) => t !== first && pick([0, 1])) : [], pick([null, null, null, '2026-12-01'])]);
      }
      for (let i = 0; i < 40; i++) await db.query('insert into own_days (workspace_id, user_id, day) values ($1, $2, $3) on conflict do nothing', [ws, pick(people), day()]);
      const expected = await slow();
      expect(Object.keys(expected)).toHaveLength(23);
      expect(Object.fromEntries(Object.entries(await reach() as Record<string, unknown[]>).map(([who, r]) => [who, r[0]]))).toEqual(expected);
    }
    await clear();
    await db.query('delete from teams where id = any ($1)', [teams]);
    await db.query('delete from auth.users where id = any ($1)', [people]);
  });
  it('is for coaches, and so is the day the next plan is due', async () => {
    await as(COACH, `insert into coach_notes (workspace_id, user_id, due_on, planned_to) values ($1, $2, '2027-01-08', '2027-01-10') on conflict (workspace_id, user_id) do update set due_on = excluded.due_on, planned_to = excluded.planned_to`, [ws, DAN]);
    expect((await reach())[DAN]!.slice(1)).toEqual(['2027-01-08', '2027-01-10']);
    // An older copy of the app saves the note and knows nothing about the day.
    await as(COACH, `insert into coach_notes (workspace_id, user_id, note) values ($1, $2, 'New') on conflict (workspace_id, user_id) do update set note = excluded.note`, [ws, DAN]);
    expect(await as(COACH, 'select note, due_on::text from coach_notes')).toEqual([{ note: 'New', due_on: '2027-01-08' }]);
    for (const who of [DAN, EVA, OTHER_COACH]) {
      expect(await reach(who)).toEqual({});
      expect(await as(who, 'select due_on from coach_notes')).toEqual([]);
    }
  });
  it('closes to someone who left', async () => {
    await clear();
    const part = await plan({ day: '2027-01-05' });
    await rule(COACH, { ...SUNDAY, user_id: OUT });
    await as(OUT, 'delete from members where user_id = $1', [OUT]);
    expect([await sees(OUT, part), (await as(OUT, `select next_plan($1, '2027-01-01', '2027-12-31') at`, [ws]))[0]!.at]).toEqual([false, null]);
    expect(await as(COACH, 'select id from publish_rules')).toEqual([]);
  });
});

describe('the same rules in words', () => {
  const week: Rule = { user_id: null, team_id: null, mode: 'week', days_ahead: null, weekday: 7, hour: 18 };
  const ahead: Rule = { ...week, mode: 'days_ahead', days_ahead: 3, weekday: null, hour: 6 };
  const local = (d: Date | null) => d && [d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours()];
  it('show a week on a day before it starts', () => {
    expect(['2027-01-04', '2027-01-10', '2027-03-29'].map((d) => local(showsAt(week, d)))).toEqual([[2027, 1, 3, 18], [2027, 1, 3, 18], [2027, 3, 28, 18]]);
    expect(local(showsAt({ ...week, weekday: 1 }, '2027-01-06'))).toEqual([2026, 12, 28, 18]);
    expect([local(showsAt(ahead, '2027-01-02')), showsAt({ ...week, mode: 'at_once' }, '2027-01-02')]).toEqual([[2026, 12, 30, 6], null]);
  });
  it('find the rule of a section', () => {
    const [team, person] = [{ ...week, team_id: 't' }, { ...ahead, user_id: 'p' }];
    const teams = [{ id: 't', people: ['p', 'q'] }];
    const of = (user_id: string | null, team_id: string | null) => ruleFor([week, team, person], { user_id, team_id }, '2027-01-05', teams);
    expect([of('p', null), of('q', null), of('z', null), of(null, 't'), of(null, 'u'), of(null, null)]).toEqual([person, team, week, team, week, week]);
    // A section for two teams waits for the later one, and a team without a rule follows the one for everyone.
    const later = { ...ahead, days_ahead: 1, team_id: 'u' };
    expect([ruleFor([week, team, later], { user_id: null, team_id: 't', also_teams: ['u'] }, '2027-01-05'), ruleFor([later, week], { user_id: null, team_id: 'u', also_teams: ['v'] }, '2027-01-05')]).toEqual([later, later]);
    expect(ruleFor([], { user_id: 'p', team_id: null }, '2027-01-05', teams)).toBeNull();
  });
  it('say it', () => {
    expect([ruleWords(null), ruleWords(week), ruleWords(ahead), ruleWords({ ...ahead, days_ahead: 1 }), ruleWords({ ...ahead, days_ahead: 0 })]).toEqual(['At once', 'The whole week on Sunday, 18:00', '3 days ahead, 06:00', '1 day ahead, 06:00', 'On the day itself, 06:00']);
    expect(hourOf(6)).toBe('06:00');
    expect(local(nextShow(week, new Date(2026, 11, 30, 12)))).toEqual([2027, 1, 3, 18]);
    expect(local(nextShow(week, new Date(2027, 0, 3, 18)))).toEqual([2027, 1, 10, 18]);
  });
  it('tell a moment in the clock of whoever reads it', () => {
    const now = new Date('2026-12-30T10:00:00Z');
    const say = (at: string, zone = 'Europe/Chisinau') => whenWords(at, now, zone);
    expect([say('2026-12-30T16:00:00Z'), say('2026-12-31T04:00:00Z'), say('2027-01-03T16:00:00Z'), say('2027-01-10T16:00:00Z')]).toEqual(['today at 18:00', 'tomorrow at 06:00', 'on Sunday at 18:00', 'on Sunday 10 January at 18:00']);
    expect([say('2027-01-03T16:00:00Z', 'Europe/London'), say('2027-01-03T23:30:00Z')]).toEqual(['on Sunday at 16:00', 'on Monday at 01:30']);
  });
  it('know what is still hidden', () => {
    const now = new Date('2026-12-30T10:00:00Z');
    expect([null, undefined, '2026-12-30T10:00:00Z', '2026-12-30T10:01:00Z'].map((visible_from) => isHidden({ visible_from }, now))).toEqual([false, false, false, true]);
  });
});
