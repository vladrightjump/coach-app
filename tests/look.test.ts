// Who can change the name and the icon of a group, in the real migrations.
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, expect, it } from 'vitest';
import { letters } from '../src/lib/letters.ts';
import { STORAGE } from './storage.ts';

const [COACH, CLIENT, OTHER_COACH, ICON] = ['1', '2', '3', '9'].map((n) => `00000000-0000-0000-0000-00000000000${n}`) as [string, string, string, string];
const db = new PGlite();
let ws = '';
type Row = Record<string, unknown>;
const as = (user: string | null, sql: string, params: unknown[] = []) =>
  db.transaction(async (tx) => {
    await tx.query(`select set_config('test.uid', $1, true)`, [user ?? '']);
    await tx.exec(`set local role ${user ? 'authenticated' : 'anon'}`);
    return (await tx.query<Row>(sql, params)).rows;
  });
const save = (user: string | null, name = 'Ana Strength', color = 'blue') => as(user, 'select save_look($1, $2, $3, $4)', [ws, name, color, ICON]);
const send = (user: string, file: string, bucket = 'phone') => as(user, 'insert into storage.objects (bucket_id, name) values ($1, $2)', [bucket, file]);
const rename = (user: string, file: string) => as(user, `update storage.objects set created_at = now() where name = $1 returning name`, [file]);

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    ${STORAGE}
    create schema auth; grant usage on schema auth, public to anon, authenticated;
    create table auth.users (id uuid primary key, email text);
    create table auth.sessions (id serial, user_id uuid);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    insert into auth.users (id) values ('${COACH}'), ('${CLIENT}'), ('${OTHER_COACH}');
  `);
  for (const f of readdirSync('supabase/migrations').sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, 'utf8'));
  ws = String((await db.query<Row>(`select private.new_workspace('One') id`)).rows[0]!.id);
  const other = String((await db.query<Row>(`select private.new_workspace('Two') id`)).rows[0]!.id);
  await db.query(`insert into members (workspace_id, user_id, role, name) values ($1, $3, 'coach', 'Ana'), ($1, $4, 'client', 'Dan'), ($2, $5, 'coach', 'Mia')`, [ws, other, COACH, CLIENT, OTHER_COACH]);
});

it('lets only a coach of the group change its name and icon, and shows them to its people and on its invites', async () => {
  for (const user of [CLIENT, OTHER_COACH]) await expect(save(user)).rejects.toThrow(/not_allowed/);
  await expect(save(null)).rejects.toThrow(/permission denied/);
  const [invite] = await as(COACH, `select create_invite($1, 'Elena') token`, [ws]);
  await save(COACH, '  Ana Strength ');
  expect(await as(CLIENT, 'select name, color, icon from workspaces')).toEqual([{ name: 'Ana Strength', color: 'blue', icon: ICON }]);
  expect(await as(OTHER_COACH, 'select name, color from workspaces')).toEqual([{ name: 'Two', color: null }]);
  expect(await as(null, 'select workspace_name, icon from invite_preview($1)', [invite!.token])).toEqual([{ workspace_name: 'Ana Strength', icon: `${ws}/${ICON}` }]);
});

it('refuses a name without letters and a color that is not in the list', async () => {
  await expect(save(COACH, '   ')).rejects.toThrow(/check constraint/);
  await expect(save(COACH, 'One', 'url(x)')).rejects.toThrow(/check constraint/);
});

it('takes files only from a coach, only in the folder of their group, and only the ones of a look', async () => {
  const [name, picture] = [`${ws}/app.webmanifest`, `${ws}/${ICON}/180.png`];
  for (const user of [CLIENT, OTHER_COACH]) await expect(send(user, picture)).rejects.toThrow(/row-level security/);
  for (const file of [`${ws}/index.html`, `${ws}/${ICON}/180.html`, `${ws}/${ICON}/64.png`, `${ws}/x/180.png`, '180.png']) await expect(send(COACH, file)).rejects.toThrow(/row-level security/);
  await expect(send(COACH, picture, 'media')).rejects.toThrow(/row-level security/);
  await send(COACH, name);
  await send(COACH, picture);
  // The name file is written again for every change. A picture stays, because apps on phones point at it.
  expect(await rename(COACH, name)).toEqual([{ name }]);
  expect(await rename(COACH, picture)).toEqual([]);
  expect(await rename(OTHER_COACH, name)).toEqual([]);
});

it('takes the letters of the icon from the first two words', () => {
  expect(["Ana's coaching", 'CrossFit', 'the "North" box club', 'Școala Ță', '5 AM club', '🔥', '- Iron -'].map(letters)).toEqual(['AC', 'C', 'TN', 'ȘȚ', '5A', '🔥', 'I']);
});
