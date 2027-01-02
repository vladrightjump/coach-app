// Pictures, videos, tips and links: who opens which file, checked against the real migrations.
// The last migration runs over data that was already there, as it does on the live database.
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { aboutMedia, findMedia, fitIn, kindOf, lengthText, MOST_BYTES, nameFrom, secondsOf, sentText, sizeText, whyNot, type Media } from '../src/lib/media.ts';
import { supabase } from '../src/lib/supabase.ts';
import { server as real, Uploads, type Upload } from '../src/lib/uploads.ts';
import { STORAGE } from './storage.ts';

const id = (n: number) => `00000000-0000-0000-0000-0000000000${String(n).padStart(2, '0')}`;
const [COACH, DAN, EVA, SECOND, OTHER_COACH, OTHER_CLIENT, LEAVER] = [id(1), id(2), id(3), id(4), id(5), id(6), id(7)];
const TEAM = id(21);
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
const plan = async (columns: Row = {}) => String((await insert(COACH, 'workout_parts', { workspace_id: ws, day: '2027-01-04', kind: 'strength', name: 'Squat', ...columns }, 'returning id'))[0]!.id);
const say = async (user: string, client: string, part_id: string | null = null) => {
  const message = crypto.randomUUID();
  await insert(user, 'messages', { id: message, workspace_id: ws, client_id: client, sender_id: user, body: 'Video', part_id }, '');
  return message;
};
const picture = (user: string, more: Row = {}): Row => ({ workspace_id: ws, kind: 'picture', name: 'Depth', type: 'image/jpeg', size: 1000, made_by: user, ...more });
const video = (user: string, message_id: string, more: Row = {}) => picture(user, { kind: 'video', name: '', type: 'video/quicktime', message_id, ...more });
const upload = (user: string, path: unknown) => as(user, `insert into storage.objects (bucket_id, name) values ('media', $1)`, [path]);
/** Adds something with its file, as the app does. Returns its id and where the file is. */
const add = async (user: string, row: Row) => {
  const [made] = await insert(user, 'media', row, 'returning id, path');
  await upload(user, made!.path);
  await as(user, 'select finish_media($1)', [made!.id]);
  return { id: String(made!.id), path: String(made!.path) };
};
const opens = async (user: string, { id: item, path }: { id: string; path: string }) => {
  const [row, file] = [await as(user, 'select id from media where id = $1', [item]), await as(user, 'select id from storage.objects where name = $1', [path])];
  expect(file.length).toBe(row.length);
  return file.length === 1;
};
const waiting = async () => (await run('service_role', '', 'select * from files_to_remove() p', [])).map((r) => r.p);
const save = (part: Row) => as(COACH, 'select save_day($1, $2)', [ws, JSON.stringify([{ user_id: null, team_id: null, day: '2027-01-04', position: 1, kind: 'strength', name: 'Squat', note: '', minutes: 20, score: 'done', items: [], ...part }])]);

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    ${STORAGE}
    create schema auth; grant usage on schema auth, public to anon, authenticated;
    create table auth.users (id uuid primary key, email text);
    create table auth.sessions (id serial, user_id uuid);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    insert into auth.users (id) select unnest(array['${[COACH, DAN, EVA, SECOND, OTHER_COACH, OTHER_CLIENT, LEAVER].join(`','`)}'])::uuid;
  `);
  const files = readdirSync('supabase/migrations').sort();
  const at = files.findIndex((f) => f.endsWith('_team_and_media.sql'));
  if (at < 0) throw new Error('There is no migration for team and media');
  for (const f of files.slice(0, at)) await db.exec(readFileSync(`supabase/migrations/${f}`, 'utf8'));
  ws = String((await all(`select private.new_workspace('One') id`))[0]!.id);
  other = String((await all(`select private.new_workspace('Two') id`))[0]!.id);
  await db.query(
    `insert into members (workspace_id, user_id, role, name) values ($1, $3, 'coach', 'Ana'), ($1, $4, 'client', 'Dan'), ($1, $5, 'client', 'Eva'), ($1, $6, 'coach', 'Leo'), ($2, $7, 'coach', 'Mia'), ($2, $8, 'client', 'Pia'), ($1, $9, 'client', 'Lea')`,
    [ws, other, COACH, DAN, EVA, SECOND, OTHER_COACH, OTHER_CLIENT, LEAVER],
  );
  await insert(COACH, 'teams', { id: TEAM, workspace_id: ws, name: 'Morning' });
  await as(COACH, 'insert into team_members (workspace_id, team_id, user_id) values ($1, $2, $3)', [ws, TEAM, DAN]);
  old.part = await plan({ note: '**Hard** _today_' });
  for (const f of files.slice(at)) await db.exec(readFileSync(`supabase/migrations/${f}`, 'utf8'));
});

describe('the library', () => {
  it('is for the coaches, and a client opens only what is in a section they can see', async () => {
    const depth = await add(COACH, picture(COACH));
    expect([await opens(COACH, depth), await opens(SECOND, depth), await opens(DAN, depth), await opens(OTHER_COACH, depth), await opens(OTHER_CLIENT, depth)]).toEqual([true, true, false, false, false]);
    const part = await plan({ team_id: TEAM, media: [depth.id] });
    expect([await opens(DAN, depth), await opens(EVA, depth), await opens(OTHER_COACH, depth), await opens(OTHER_CLIENT, depth)]).toEqual([true, false, false, false]);
    await as(COACH, 'update workout_parts set archived_at = now() where id = $1', [part]);
    expect(await opens(DAN, depth)).toBe(false);
  });
  it('keeps what is in a hidden section hidden', async () => {
    const depth = await add(COACH, picture(COACH));
    await insert(COACH, 'publish_rules', { workspace_id: ws, mode: 'days_ahead', days_ahead: 1, hour: 18 }, '');
    await plan({ user_id: EVA, day: '2090-01-02', media: [depth.id] });
    expect(await opens(EVA, depth)).toBe(false);
    await plan({ user_id: EVA, day: '2026-01-02', media: [depth.id] });
    expect(await opens(EVA, depth)).toBe(true);
    await as(COACH, 'delete from publish_rules');
  });
  it('is written by coaches only, each file in the folder of its workspace', async () => {
    const depth = await add(COACH, picture(COACH));
    expect(depth.path).toBe(`${ws}/${depth.id}`);
    for (const who of [DAN, OTHER_COACH]) await expect(insert(who, 'media', picture(who))).rejects.toThrow(/row-level security/);
    await expect(insert(COACH, 'media', picture(DAN))).rejects.toThrow(/row-level security/);
    await expect(insert(COACH, 'media', picture(COACH, { path: `${other}/x` }))).rejects.toThrow(/non-DEFAULT/);
    await expect(insert(COACH, 'media', picture(COACH, { arrived: true }))).rejects.toThrow(/permission denied/);
    expect(await as(SECOND, `update media set name = 'Squat depth' where id = $1 returning name`, [depth.id])).toEqual([{ name: 'Squat depth' }]);
    for (const who of [DAN, OTHER_COACH]) {
      expect(await as(who, `update media set name = 'Mine' where id = $1 returning id`, [depth.id])).toEqual([]);
      expect(await as(who, 'delete from media where id = $1 returning id', [depth.id])).toEqual([]);
    }
  });
  it('takes links to https only, and refuses other files and too large ones', async () => {
    const link = (url: string) => insert(COACH, 'media', { workspace_id: ws, kind: 'link', name: 'RowErg settings', url, made_by: COACH }, 'returning path');
    expect(await link('https://youtu.be/aaaaaaaaaaa')).toEqual([{ path: null }]);
    for (const bad of ['javascript:alert(1)', 'http://example.com', 'https://a b']) await expect(link(bad)).rejects.toThrow(/check/);
    for (const bad of [{ type: 'image/svg+xml' }, { type: 'video/mp4' }, { size: 52428801 }, { size: null }, { type: null }, { name: ' ' }, { url: 'https://a.b' }]) await expect(insert(COACH, 'media', picture(COACH, bad))).rejects.toThrow(/check/);
    expect(await all('select public, file_size_limit::int, allowed_mime_types from storage.buckets where id = $1', ['media'])).toEqual([{ public: false, file_size_limit: 52428800, allowed_mime_types: ['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/quicktime', 'video/webm'] }]);
  });
  it('says where something is used, to coaches', async () => {
    const depth = await add(COACH, picture(COACH));
    const part = await plan({ user_id: DAN, media: [depth.id] });
    await insert(COACH, 'templates', { workspace_id: ws, kind: 'program', name: 'Base', length: 7, parts: JSON.stringify([{ offset: 0, media: [depth.id] }]) });
    await insert(COACH, 'templates', { workspace_id: ws, kind: 'section', name: 'Without', parts: JSON.stringify([{ offset: 0 }]) });
    const uses = (who: string) => as(who, 'select id, kind, name, day::text, user_id, team_id from media_uses($1)', [depth.id]);
    expect(await uses(SECOND)).toEqual([{ id: part, kind: 'plan', name: 'Squat', day: '2027-01-04', user_id: DAN, team_id: null }, { id: expect.any(String), kind: 'program', name: 'Base', day: null, user_id: null, team_id: null }]);
    expect([await uses(DAN), await uses(OTHER_COACH)]).toEqual([[], []]);
  });
  it('takes a deleted item out of the plan and marks its file, so nobody opens it again', async () => {
    const [depth, lanes] = [await add(COACH, picture(COACH)), await add(COACH, picture(COACH, { name: 'Lanes' }))];
    const part = await plan({ media: [depth.id, lanes.id] });
    await as(SECOND, 'delete from media where id = $1', [depth.id]);
    expect(await as(DAN, 'select media from workout_parts where id = $1', [part])).toEqual([{ media: [lanes.id] }]);
    expect([await opens(COACH, depth), await opens(DAN, depth), await opens(DAN, lanes)]).toEqual([false, false, true]);
    expect(await waiting()).toContain(depth.path);
  });
});

describe('uploads', () => {
  it('go only where the row of the person who made it says', async () => {
    const [made] = await insert(COACH, 'media', picture(COACH), 'returning id, path');
    for (const who of [DAN, SECOND, OTHER_COACH]) await expect(upload(who, made!.path)).rejects.toThrow(/row-level security/);
    for (const where of [`${ws}/other`, 'x', `${other}/${String(made!.id)}`]) await expect(upload(COACH, where)).rejects.toThrow(/row-level security/);
    await expect(as(COACH, 'select finish_media($1)', [made!.id])).rejects.toThrow(/not_arrived/);
    await upload(COACH, made!.path);
    expect(await as(COACH, 'select arrived from media where id = $1', [made!.id])).toEqual([{ arrived: false }]);
    await expect(as(SECOND, 'select finish_media($1)', [made!.id])).rejects.toThrow(/not_allowed/);
    // Twice, because the first answer can get lost.
    await as(COACH, 'select finish_media($1)', [made!.id]);
    await as(COACH, 'select finish_media($1)', [made!.id]);
    expect(await as(COACH, 'select arrived from media where id = $1', [made!.id])).toEqual([{ arrived: true }]);
  });
  it('can not be changed or removed by hand afterwards', async () => {
    const depth = await add(COACH, picture(COACH));
    expect(await as(COACH, `update storage.objects set name = 'x' where name = $1 returning id`, [depth.path])).toEqual([]);
    expect(await as(COACH, 'delete from storage.objects where name = $1 returning id', [depth.path])).toEqual([]);
  });
  it('stay on the list for two days, for one that was still on its way', async () => {
    await expect(as(COACH, 'select * from files_to_remove()')).rejects.toThrow(/permission denied/);
    await db.exec(`insert into private.gone_files (path, gone_at) values ('old', now() - interval '3 days'), ('new', now())`);
    await run('service_role', '', `select files_removed(array['old', 'new'])`, []);
    expect(await waiting()).toContain('new');
    expect(await waiting()).not.toContain('old');
  });
  it('take turns when more were deleted than one hour removes', async () => {
    await db.exec(`insert into private.gone_files (path, gone_at) select 'many/' || n, now() - interval '1 hour' from generate_series(1, 1000) n; insert into private.gone_files (path) values ('last')`);
    const first = await waiting();
    expect([first.length, first.includes('last')]).toEqual([1000, false]);
    await run('service_role', '', 'select files_removed($1)', [first]);
    expect(await waiting()).toContain('last');
    await db.exec(`delete from private.gone_files where path like 'many/%' or path = 'last'`);
  });
});

describe('a video with a result', () => {
  it('opens for that person and their coaches only', async () => {
    const part = await plan({ team_id: TEAM });
    const lift = await add(DAN, video(DAN, await say(DAN, DAN, part)));
    expect([await opens(DAN, lift), await opens(COACH, lift), await opens(SECOND, lift)]).toEqual([true, true, true]);
    for (const who of [EVA, OTHER_COACH, OTHER_CLIENT]) expect(await opens(who, lift)).toBe(false);
  });
  it('belongs to the words of whoever adds it', async () => {
    const [mine, coachs] = [await say(DAN, DAN), await say(COACH, DAN)];
    for (const [who, message] of [[EVA, mine], [COACH, mine], [DAN, coachs], [OTHER_COACH, mine]] as const) await expect(insert(who, 'media', video(who, message))).rejects.toThrow(/row-level security/);
    await expect(insert(OTHER_COACH, 'media', video(OTHER_COACH, mine, { workspace_id: other }))).rejects.toThrow(/row-level security/);
    await expect(insert(DAN, 'media', { workspace_id: ws, kind: 'link', url: 'https://a.b', message_id: mine, made_by: DAN })).rejects.toThrow(/check/);
    expect(await opens(DAN, await add(COACH, video(COACH, coachs)))).toBe(true);
  });
  it('can not be shown to others by putting it in a section', async () => {
    const lift = await add(DAN, video(DAN, await say(DAN, DAN)));
    const part = await plan({ media: [lift.id] });
    expect([await as(COACH, 'select media from workout_parts where id = $1', [part]), await opens(EVA, lift)]).toEqual([[{ media: [] }], false]);
  });
  it('is deleted by that person or a coach, and its comment stays', async () => {
    const message = await say(DAN, DAN);
    const [one, two] = [await add(DAN, video(DAN, message)), await add(DAN, video(DAN, message))];
    expect(await as(EVA, 'delete from media where id = $1 returning id', [one.id])).toEqual([]);
    await as(DAN, 'delete from media where id = $1', [one.id]);
    await as(SECOND, 'delete from media where id = $1', [two.id]);
    expect(await waiting()).toEqual(expect.arrayContaining([one.path, two.path]));
    expect(await as(DAN, 'select body from messages where id = $1', [message])).toEqual([{ body: 'Video' }]);
  });
  it('goes away with the comment, and with someone who leaves', async () => {
    const message = await say(LEAVER, LEAVER);
    const [first, second] = [await add(LEAVER, video(LEAVER, message)), await add(LEAVER, video(LEAVER, await say(LEAVER, LEAVER)))];
    await db.query('delete from messages where id = $1', [message]);
    expect([await opens(COACH, first), await opens(COACH, second)]).toEqual([false, true]);
    await as(LEAVER, 'delete from members where user_id = $1', [LEAVER]);
    expect([await opens(COACH, second), await opens(LEAVER, second)]).toEqual([false, false]);
    expect(await waiting()).toEqual(expect.arrayContaining([first.path, second.path]));
  });
});

it('goes with a message ten times at most', async () => {
  const message = await say(DAN, DAN);
  for (let i = 0; i < 10; i++) await insert(DAN, 'media', video(DAN, message));
  await expect(insert(DAN, 'media', video(DAN, message))).rejects.toThrow(/too_many_files/);
  await insert(DAN, 'media', video(DAN, await say(DAN, DAN)));
  // The library has no such end.
  for (let i = 0; i < 11; i++) await insert(COACH, 'media', picture(COACH));
});

describe('sections', () => {
  it('from before have no tips and no media, and keep their notes', async () => {
    expect(await as(EVA, 'select note, tips, media from workout_parts where id = $1', [old.part])).toEqual([{ note: '**Hard** _today_', tips: '', media: [] }]);
  });
  it('are saved with tips and media in their order, and an older app leaves both as they are', async () => {
    const [a, b] = [await add(COACH, picture(COACH)), await add(COACH, picture(COACH))];
    const part = crypto.randomUUID();
    const kept = () => as(EVA, 'select name, tips, media from workout_parts where id = $1', [part]);
    await save({ id: part, tips: 'Sit **back**', media: [b.id, a.id, id(99), b.id] });
    expect(await kept()).toEqual([{ name: 'Squat', tips: 'Sit **back**', media: [b.id, a.id] }]);
    await save({ id: part, name: 'New name' });
    expect(await kept()).toEqual([{ name: 'New name', tips: 'Sit **back**', media: [b.id, a.id] }]);
    await save({ id: part, tips: '', media: [] });
    expect(await kept()).toEqual([{ name: 'Squat', tips: '', media: [] }]);
  });
  it('never take something from the library of another group', async () => {
    const theirs = await add(OTHER_COACH, picture(OTHER_COACH, { workspace_id: other }));
    const part = await plan({ media: [theirs.id] });
    expect(await as(COACH, 'select media from workout_parts where id = $1', [part])).toEqual([{ media: [] }]);
  });
  it('bring them along when a program starts, without what was deleted since', async () => {
    const [a, gone] = [await add(COACH, picture(COACH)), await add(COACH, picture(COACH))];
    const [program] = await insert(COACH, 'templates', { workspace_id: ws, kind: 'program', name: 'Base', length: 7, parts: JSON.stringify([{ offset: 0, kind: 'strength', name: 'One', tips: 'Slowly', media: [gone.id, a.id] }, { offset: 1, kind: 'easy', name: 'From before' }]) }, 'returning id');
    await as(COACH, 'delete from media where id = $1', [gone.id]);
    await as(COACH, `select * from give_program($1, $2, $3, '2030-01-07')`, [ws, program!.id, [EVA]]);
    expect(await as(EVA, 'select name, tips, media from workout_parts where start_id is not null order by day')).toEqual([{ name: 'One', tips: 'Slowly', media: [a.id] }, { name: 'From before', tips: '', media: [] }]);
    expect(await opens(EVA, a)).toBe(true);
  });
});

it('marks every file when a whole workspace goes', async () => {
  const [made] = await insert(OTHER_COACH, 'media', { ...picture(OTHER_COACH), workspace_id: other }, 'returning id, path');
  await db.query('insert into workout_parts (workspace_id, day, kind, name, media) values ($1, $2, $3, $4, $5)', [other, '2027-01-01', 'easy', 'Core', [made!.id]]);
  await db.query('delete from workspaces where id = $1', [other]);
  expect(await waiting()).toContain(made!.path);
});

describe('a file before it is sent', () => {
  const file = (type: string, size = 10, name = 'x') => ({ type, size, name });
  it('is a picture or a video, small enough', () => {
    expect([kindOf(file('image/heic')), kindOf(file('video/quicktime')), kindOf(file('', 10, 'IMG_1.MOV')), kindOf(file('application/pdf')), kindOf(file('video/x-msvideo'))]).toEqual(['picture', 'video', 'video', null, null]);
    expect([whyNot(file('video/mp4', MOST_BYTES)), whyNot(file('image/jpeg', 80_000_000))]).toEqual([null, null]);
    expect(whyNot(file('video/mp4', MOST_BYTES + 1))).toBe('file_too_large');
    expect(whyNot(file('application/pdf'))).toBe('file_type');
    expect(whyNot(file('video/mp4', 0))).toBe('file_empty');
  });
  it('gets smaller and keeps its shape', () => {
    expect([fitIn(4032, 3024), fitIn(3024, 4032), fitIn(800, 600), fitIn(10000, 1)]).toEqual([[1600, 1200], [1200, 1600], [800, 600], [1600, 1]]);
  });
  it('says how long a video is, wherever the phone wrote it', async () => {
    const box = (type: string, body: Uint8Array) => { const b = new Uint8Array(8 + body.length); new DataView(b.buffer).setUint32(0, b.length); b.set([...type].map((c) => c.charCodeAt(0)), 4); b.set(body, 8); return b; };
    const head = (version: number) => { const b = new Uint8Array(version ? 32 : 20); const v = new DataView(b.buffer); b[0] = version; v.setUint32(version ? 20 : 12, 600); if (version) v.setBigUint64(24, 14_700n); else v.setUint32(16, 14_700); return b; };
    for (const version of [0, 1]) expect(await secondsOf(new Blob([box('ftyp', new Uint8Array(12)), box('mdat', new Uint8Array(5000)), box('moov', box('mvhd', head(version)))]))).toBe(25);
    for (const odd of [new Uint8Array(0), new Uint8Array(400), box('mdat', new Uint8Array(9))]) expect(await secondsOf(new Blob([odd]))).toBe(null);
  });
  it('shows how much of it was sent', () => {
    expect([sentText({ sent: 18_000_000, size: 30_000_000 }), lengthText(24), lengthText(70), sizeText(900)]).toEqual(['18 of 30 MB', '0:24', '1:10', '1 KB']);
  });
});

describe('sending a file', () => {
  const settle = () => new Promise((r) => setTimeout(r, 0));
  const shelf = () => { const kept = new Map<string, Upload>(); return { kept, all: async () => [...kept.values()], put: async (u: Upload) => void kept.set(u.id, { ...u }), note: async (u: Upload) => { if (kept.has(u.id)) kept.set(u.id, { ...u }); }, has: async (one: string) => kept.has(one), leave: async (u: Upload) => void kept.delete(u.id), drop: async (gone: string) => void kept.delete(gone) }; };
  const upload = (more: Partial<Upload> = {}): Upload => ({ id: 'm1', user: 'u', workspace_id: 'w', message_id: null, kind: 'video', name: 'Lunge', type: 'video/mp4', seconds: 3, size: 15 * 1024 * 1024, file: new Blob([new Uint8Array(15 * 1024 * 1024)]), state: 'waiting', sent: 0, ...more });
  /** Supabase's storage, which keeps what it got. */
  function server() {
    vi.spyOn(supabase.auth, 'getSession').mockResolvedValue({ data: { session: { access_token: 'a', user: { id: 'u' } } }, error: null } as never);
    const s = { rows: [] as Row[], got: 0, there: false, down: false, cut: false, starts: 0, asks: [] as string[], refuse: 0 };
    vi.stubGlobal('localStorage', { getItem: () => null, setItem() {}, removeItem() {} }).stubGlobal('fetch', async (input: string | URL, init: RequestInit) => {
      const [url, method, headers] = [new URL(String(input)), init.method ?? 'GET', new Headers(init.headers)];
      if (s.down) throw new TypeError('Failed to fetch');
      s.asks.push(`${method} ${url.pathname.split('/').at(-1)}`);
      if (url.pathname.endsWith('/rest/v1/media')) {
        if (s.rows.length) return Response.json({ code: '23505', message: 'duplicate key' }, { status: 409 });
        s.rows.push(JSON.parse(String(init.body)) as Row);
        return new Response(null, { status: 201 });
      }
      if (url.pathname.endsWith('/rpc/finish_media')) return s.there ? new Response(null, { status: 204 }) : Response.json({ code: 'P0001', message: 'not_arrived' }, { status: 400 });
      if (method === 'POST') {
        if (s.refuse) return new Response('no', { status: s.refuse });
        if (s.there) return new Response('exists', { status: 409 });
        s.starts++;
        s.got = 0;
        expect(headers.get('upload-metadata')).toContain(`objectName ${btoa('w/m1')}`);
        return new Response(null, { status: 201, headers: { location: '/storage/v1/upload/resumable/one' } });
      }
      if (method === 'HEAD') return new Response(null, { status: 200, headers: { 'upload-offset': String(s.got) } });
      expect(Number(headers.get('upload-offset'))).toBe(s.got);
      s.got += (init.body as Blob).size;
      s.there = s.got === 15 * 1024 * 1024;
      if (s.cut) { s.cut = false; s.down = true; throw new TypeError('Failed to fetch'); }
      return new Response(null, { status: 204, headers: { 'upload-offset': String(s.got) } });
    });
    return s;
  }
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it('goes in pieces, and continues where it stopped, also after the app was closed', async () => {
    const [s, files] = [server(), shelf()];
    s.cut = true;
    const first = new Uploads('u', files, real);
    first.add(upload());
    await vi.waitFor(() => expect([s.down, first.all()[0]!.state]).toEqual([true, 'waiting']));
    expect(files.kept.get('m1')).toMatchObject({ state: 'waiting', url: expect.stringContaining('/one') });
    s.down = false;
    s.asks.length = 0;
    const second = new Uploads('u', files, real);
    await second.flush();
    expect(s.asks).toEqual(['HEAD one', 'PATCH one', 'PATCH one', 'POST finish_media']);
    expect([s.starts, s.there, second.all(), files.kept.size]).toEqual([1, true, [], 0]);
    expect(s.rows).toEqual([{ id: 'm1', workspace_id: 'w', message_id: null, kind: 'video', name: 'Lunge', type: 'video/mp4', seconds: 3, size: 15 * 1024 * 1024, made_by: 'u' }]);
  });
  it('is done when it was already there and only the answer got lost', async () => {
    const s = server();
    s.there = true;
    const box = new Uploads('u', shelf(), real);
    box.add(upload());
    await vi.waitFor(() => expect(box.all()).toEqual([]));
  });
  it('waits for its message, and says when the server refuses it', async () => {
    const [s, files] = [server(), shelf()];
    let blocked = true;
    const box = new Uploads('u', files, real, () => blocked);
    box.add(upload({ message_id: 'c1' }));
    await settle();
    expect(s.asks).toEqual([]);
    blocked = false;
    s.refuse = 413;
    await box.flush();
    expect(box.all()[0]!.state).toBe('refused');
    await box.flush();
    s.refuse = 0;
    box.retry('m1');
    await vi.waitFor(() => expect(box.all()).toEqual([]));
  });
  it('still goes when the phone has no room to keep it', async () => {
    const s = server();
    const full = async () => { throw new Error('full'); };
    const box = new Uploads('u', { all: full, put: full, note: full, has: full, leave: full, drop: full }, real);
    box.add(upload());
    await vi.waitFor(() => expect([s.there, box.all()]).toEqual([true, []]));
  });
});

it('lets the page show pictures and videos from the address of the database, and from nowhere new', () => {
  const headers = (JSON.parse(readFileSync('vercel.json', 'utf8')) as { headers: { headers: { key: string; value: string }[] }[] }).headers[0]!.headers;
  const rules = Object.fromEntries(headers.find((h) => h.key === 'Content-Security-Policy')!.value.split('; ').map((r) => [r.split(' ')[0], r.split(' ').slice(1)]));
  const supabase = /VITE_SUPABASE_URL=(.*)/.exec(readFileSync('.env', 'utf8'))![1]!;
  expect([rules['media-src'], rules['img-src'], rules['connect-src']]).toEqual([[supabase], ["'self'", 'data:', 'https://i.ytimg.com', supabase], ["'self'", supabase]]);
});

describe('the library', () => {
  const item = (name: string, more: Partial<Media> = {}): Media => ({ id: name, message_id: null, kind: 'picture', name, url: null, path: 'p', type: 'image/jpeg', size: 1, seconds: null, arrived: true, made_by: null, created_at: '', ...more });
  const all = [item('Squat depth', { kind: 'video', seconds: 24 }), item('Sled lanes'), item('Wall ball tips', { kind: 'link', url: 'https://youtu.be/aqz-KE-bpKQ' }), item('Damper', { kind: 'link', url: 'https://www.concept2.com/training' })];
  it('says what something is', () => {
    expect(all.map(aboutMedia)).toEqual(['Video, 0:24', 'Picture', 'YouTube', 'concept2.com']);
  });
  it('finds by name, by what it is, and by kind', () => {
    const names = (text: string, kind: Media['kind'] | null = null) => findMedia(all, { text, kind }).map((m) => m.name);
    expect(names('ball wall')).toEqual(['Wall ball tips']);
    expect(names('youtube')).toEqual(['Wall ball tips']);
    expect(names('', 'link')).toEqual(['Wall ball tips', 'Damper']);
    expect(names('squat', 'link')).toEqual([]);
  });
  it('names a file that has no name yet after itself', () => {
    expect(['Sled_push  low.MOV', 'IMG_2041.jpeg', '.png', 'a'.repeat(100)].map(nameFrom)).toEqual(['Sled push low', 'IMG 2041', 'No name', 'a'.repeat(80)]);
  });
});
