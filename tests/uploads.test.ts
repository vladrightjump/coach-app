// Files on their way, when someone cancels, signs in as someone else, or the phone has no room.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { supabase } from '../src/lib/supabase.ts';
import { server, Uploads, type Upload } from '../src/lib/uploads.ts';

const MB = 1024 * 1024;
type Row = { id: string; arrived: boolean };
/** Supabase, with what it was asked. `at` runs before it answers. */
const s = { who: 'ana' as string | null, rows: new Map<string, Row>(), asks: [] as string[], down: false, at: async (_ask: string) => {} };
beforeEach(() => {
  Object.assign(s, { who: 'ana', rows: new Map(), asks: [], down: false, at: async () => {} });
  vi.spyOn(supabase.auth, 'getSession').mockImplementation(async () => ({ data: { session: s.who ? { access_token: s.who, user: { id: s.who } } : null }, error: null }) as never);
  vi.stubGlobal('localStorage', { getItem: () => null, setItem() {}, removeItem() {} }).stubGlobal('fetch', async (input: string | URL, init: RequestInit) => {
    const [url, method, headers] = [new URL(String(input)), init.method!, new Headers(init.headers)];
    const what = `${method} ${url.pathname.split('/').at(-1)}`;
    s.asks.push(what);
    await s.at(what);
    if (s.down) throw new TypeError('Failed to fetch');
    const no = () => Response.json({ code: '42501', message: 'new row violates row-level security policy' }, { status: 403 });
    if (url.pathname.endsWith('/rest/v1/media')) {
      if (method === 'DELETE') {
        const row = s.rows.get(url.searchParams.get('id')!.slice(3));
        if (row && !(url.searchParams.has('arrived') && row.arrived)) s.rows.delete(row.id);
        return new Response(null, { status: 204 });
      }
      const row = JSON.parse(String(init.body)) as { id: string; made_by: string; message_id: string | null };
      if (row.made_by !== s.who || row.message_id === 'refused') return no();
      if (s.rows.has(row.id)) return Response.json({ code: '23505', message: 'duplicate key' }, { status: 409 });
      s.rows.set(row.id, { id: row.id, arrived: false });
      return new Response(null, { status: 201 });
    }
    if (url.pathname.endsWith('/rpc/finish_media')) {
      const row = s.rows.get((JSON.parse(String(init.body)) as { item: string }).item);
      if (!row) return no();
      row.arrived = true;
      return new Response(null, { status: 204 });
    }
    if (method === 'POST') return new Response(null, { status: 201, headers: { location: '/storage/v1/upload/resumable/file' } });
    return new Response(null, { status: 204, headers: { 'upload-offset': String(Number(headers.get('upload-offset') ?? 0) + ((init.body as Blob | null)?.size ?? 0)) } });
  });
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const settle = () => new Promise((r) => setTimeout(r, 30));
/** The storage of a phone, shared by its tabs. */
function phone() {
  const [files, notes] = [new Map<string, Blob>(), new Map<string, Upload>()];
  const p = { files, notes, stored: 0 };
  return Object.assign(p, {
    all: async (user: string) => [...notes.values()].filter((u) => u.user === user).map((u) => ({ ...u, file: files.get(u.id) ?? u.file })),
    put: async (u: Upload) => { p.stored += u.file.size; files.set(u.id, u.file); notes.set(u.id, { ...u }); },
    note: async (u: Upload) => { if ((notes.get(u.id)?.state ?? 'gone') !== 'gone') notes.set(u.id, { ...u }); },
    has: async (id: string) => (notes.get(id)?.state ?? 'gone') !== 'gone',
    leave: async (u: Upload) => { files.delete(u.id); notes.set(u.id, u); },
    drop: async (id: string) => { files.delete(id); notes.delete(id); },
  });
}
const file = (id: string, size = MB, more: Partial<Upload> = {}): Upload => ({ id, user: 'ana', workspace_id: 'w', message_id: null, kind: 'video', name: 'Lunge', type: 'video/mp4', seconds: 3, size, file: new Blob([new Uint8Array(size)]), state: 'waiting', sent: 0, ...more });
const pieces = () => s.asks.filter((a) => a === 'PATCH file').length;

it('stops a file that is cancelled while its row is made', async () => {
  const kept = phone();
  let answer = () => {};
  const held = new Promise<void>((done) => { answer = done; });
  const box = new Uploads('ana', kept, server);
  s.at = async (ask) => { if (ask === 'POST media') await held; };
  box.add(file('one'));
  await settle();
  await box.drop('one');
  answer();
  await settle();
  expect([s.rows.size, pieces(), box.all(), kept.notes.size]).toEqual([0, 0, [], 0]);
});
it('stops a file that is cancelled after some of it went, and sends the next one', async () => {
  const box = new Uploads('ana', phone(), server);
  s.at = async (ask) => { if (ask === 'PATCH file' && pieces() === 1) await box.drop('one'); };
  box.add(file('one', 30 * MB));
  box.add(file('two'));
  await settle();
  expect([[...s.rows.values()], pieces()]).toEqual([[{ id: 'two', arrived: true }], 2]);
});
it('stops a file that another tab cancelled, and leaves one alone that another tab sent', async () => {
  const kept = phone();
  const first = new Uploads('ana', kept, server);
  s.down = true;
  first.add(file('one', 12 * MB));
  first.add(file('two', 12 * MB));
  await settle();
  const second = new Uploads('ana', kept, server);
  s.at = async (ask) => { if (ask === 'PATCH file' && pieces() === 1) await first.drop('one'); };
  s.down = false;
  s.asks.length = 0;
  await second.flush();
  expect([...s.rows.values()]).toEqual([{ id: 'two', arrived: true }]);
  await first.flush();
  expect([[...s.rows.values()], first.all(), second.all(), kept.notes.size]).toEqual([[{ id: 'two', arrived: true }], [], [], 0]);
});
it('deletes the row of a cancelled file later when there is no signal, also after the app was closed', async () => {
  const kept = phone();
  const box = new Uploads('ana', kept, server);
  s.at = async (ask) => { if (ask === 'PATCH file') s.down = true; };
  box.add(file('one'));
  await settle();
  await box.drop('one');
  expect([s.rows.size, box.all(), kept.files.size]).toEqual([1, [], 0]);
  Object.assign(s, { down: false, at: async () => {} });
  const again = new Uploads('ana', kept, server);
  await again.flush();
  expect([s.rows.size, again.all(), kept.notes.size]).toEqual([0, [], 0]);
});

it('waits when someone else signs in, and sends nothing with their sign-in', async () => {
  const box = new Uploads('ana', phone(), server);
  s.at = async (ask) => { if (ask === 'PATCH file' && pieces() === 2) s.who = 'leo'; };
  box.add(file('one', 30 * MB));
  box.add(file('two'));
  await settle();
  await box.flush();
  expect([pieces(), box.all().map((u) => u.state)]).toEqual([2, ['waiting', 'waiting']]);
  Object.assign(s, { who: 'ana', at: async () => {} });
  await box.flush();
  expect([...s.rows.values()].map((r) => r.arrived)).toEqual([true, true]);
});
it('keeps the row of the first person when the sign-in changes while it is made', async () => {
  const box = new Uploads('ana', phone(), server);
  s.at = async (ask) => { if (ask === 'POST media') s.who = 'leo'; };
  box.add(file('one', MB, { message_id: 'm' }));
  await settle();
  expect(box.all().map((u) => u.state)).toEqual(['waiting']);
});

it('stores a file once, however often it is tried', async () => {
  const kept = phone();
  const box = new Uploads('ana', kept, server);
  s.down = true;
  box.add(file('one', 5 * MB));
  for (let i = 0; i < 20; i++) await box.flush();
  await settle();
  expect(kept.stored).toBe(5 * MB);
});
it('says when the phone could not keep a file', async () => {
  const box = new Uploads('ana', { ...phone(), put: async () => { throw new Error('full'); }, has: async () => false }, server);
  s.down = true;
  box.add(file('one'));
  await settle();
  expect(box.all()).toMatchObject([{ kept: false }]);
  s.down = false;
  await box.flush();
  expect([...s.rows.values()]).toEqual([{ id: 'one', arrived: true }]);
});
it('drops the file of a message the server refused', async () => {
  const kept = phone();
  const box = new Uploads('ana', kept, server);
  box.add(file('one', MB, { message_id: 'refused' }));
  await settle();
  expect([box.all(), kept.notes.size, kept.files.size]).toEqual([[], 0, 0]);
});
it('sends the rest when a file can not be read any more', async () => {
  const box = new Uploads('ana', phone(), server);
  const bad = new Blob([new Uint8Array(MB)]);
  bad.slice = () => ({ arrayBuffer: () => Promise.reject(new DOMException('gone', 'NotReadableError')) }) as unknown as Blob;
  box.add(file('one', MB, { file: bad }));
  box.add(file('two'));
  await settle();
  expect(box.all()).toMatchObject([{ id: 'one', state: 'refused' }]);
  expect(s.rows.get('two')).toEqual({ id: 'two', arrived: true });
});
it('forgets everything of someone who signs out, also what another tab has', async () => {
  const kept = phone();
  const [here, there] = [new Uploads('ana', kept, server), new Uploads('ana', kept, server)];
  await settle();
  s.down = true;
  there.add(file('one'));
  await settle();
  expect(await here.left()).toBe(1);
  s.down = false;
  await here.clear();
  expect([here.all(), kept.notes.size, kept.files.size]).toEqual([[], 0, 0]);
  await there.flush();
  expect([there.all(), s.rows.size]).toEqual([[], 0]);
});
