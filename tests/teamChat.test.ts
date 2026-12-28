import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { stepsOf } from '../src/lib/firstSteps.ts';
import { outboxFor } from '../src/lib/outbox.ts';
import { useSendToMany } from '../src/lib/social.ts';
import { loosen, spread } from '../src/lib/spread.ts';
import { canDelete, newestUnread, talksOf, unreadTeams, type TeamMessage } from '../src/lib/teamChat.ts';
import type { Me } from '../src/lib/types.ts';
import { finished, isEmpty, type PartDraft } from '../src/lib/workout.ts';

type Sent = { table: string; method: string; body: Record<string, unknown> };
const server = { saved: [] as Sent[], told: [] as unknown[], lose: 0, down: false };
beforeEach(() => {
  Object.assign(server, { saved: [], told: [], lose: 0, down: false });
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem() {} }).stubGlobal('fetch', async (url: string | URL, init: RequestInit) => {
    if (server.down) throw new TypeError('Failed to fetch');
    const body = init.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
    const path = new URL(String(url)).pathname;
    if (path.startsWith('/functions/')) return server.told.push(body), Response.json({});
    if (init.method === 'POST' && server.saved.some((s) => s.body.id === body.id)) return Response.json({ code: '23505', message: 'duplicate key' }, { status: 409 });
    server.saved.push({ table: path.split('/').at(-1)!, method: String(init.method), body });
    if (server.lose-- > 0) throw new TypeError('Failed to fetch');
    return new Response(null, { status: 201 });
  });
});
afterEach(() => { vi.unstubAllGlobals(); });

const me = (userId: string) => ({ userId, workspaceId: 'w', role: 'coach', name: 'Ana' }) as Me;
/** What a hook gives inside the app. */
function inApp<T>(client: QueryClient, hook: () => T): T {
  let got: T;
  function Page() { got = hook(); return null; }
  renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(Page)));
  return got!;
}

it('sends one message to many, each in their own talk and once, also after a lost answer', async () => {
  const client = new QueryClient();
  client.setQueryData(['rows', 'messages', 'w'], [{ id: 'old', client_id: 'p1', sender_id: 'p1', body: 'Help', created_at: '2026-12-28T10:00:00Z' }]);
  const send = inApp(client, () => useSendToMany(me('many')));
  server.lose = 1;
  send(['p1', 'p2', 'p3', 'p4', 'p5', 'p1'], ' Gym is closed ');
  expect(client.getQueryData<unknown[]>(['rows', 'messages', 'w'])).toHaveLength(6);
  await vi.waitFor(async () => { await outboxFor('many').flush(); expect(outboxFor('many').waiting()).toEqual([]); });
  expect(server.saved.map((s) => [s.table, s.body.client_id, s.body.body, s.body.part_id])).toEqual(['p1', 'p2', 'p3', 'p4', 'p5'].map((p) => ['messages', p, 'Gym is closed', null]));
  expect(new Set(server.saved.map((s) => s.body.id)).size).toBe(5);
  // What someone wrote before stays unread: nothing was sent about reading it.
  expect(client.getQueryData(['reads', 'w', 'many'])).toBeUndefined();
});

const said = (id: string, team_id: string, sender_id: string, minute: number): TeamMessage => ({ id, workspace_id: 'w', team_id, sender_id, sender_name: 'Dan', body: 'Hi', created_at: `2026-12-28T10:0${minute}:00Z` });
it('sends a word to a team without the name and the time, and tells the others', async () => {
  const box = outboxFor('chatter');
  box.add({ table: 'team_messages', kind: 'save', row: said('m1', 't1', 'chatter', 1) });
  await vi.waitFor(() => expect(server.told).toEqual([{ kind: 'team_message', id: 'm1' }]));
  expect(server.saved).toEqual([{ table: 'team_messages', method: 'POST', body: { id: 'm1', workspace_id: 'w', team_id: 't1', sender_id: 'chatter', body: 'Hi' } }]);
});
it('never sends one that was deleted while it waited', async () => {
  const box = outboxFor('regret');
  server.down = true;
  box.add({ table: 'team_messages', kind: 'save', row: said('m2', 't1', 'regret', 1) });
  await new Promise((r) => setTimeout(r, 5));
  box.add({ table: 'team_messages', kind: 'remove', row: said('m2', 't1', 'regret', 1) });
  server.down = false;
  await vi.waitFor(async () => { await box.flush(); expect(box.waiting()).toEqual([]); });
  expect([server.saved.map((s) => s.method), server.told]).toEqual([['DELETE'], []]);
});
it('knows which chats have something new', () => {
  const all = [said('a', 't1', 'dan', 1), said('b', 't1', 'ana', 2), said('c', 't2', 'dan', 3), said('d', 't3', 'ana', 4)];
  const ana = { userId: 'ana' };
  expect([...unreadTeams(all, [], ana)]).toEqual(['t1', 't2']);
  expect([...unreadTeams(all, [{ team_id: 't1', read_at: '2026-12-28T10:01:00+00:00' }], ana)]).toEqual(['t2']);
  expect([...unreadTeams(all, undefined, ana)]).toEqual([]);
  expect(newestUnread(all, 't1', [], ana)).toBe(all[0]!.created_at);
  expect([canDelete(all[0]!, { userId: 'ana', role: 'coach' }), canDelete(all[0]!, { userId: 'dan', role: 'client' }), canDelete(all[0]!, { userId: 'eva', role: 'client' })]).toEqual([true, true, false]);
});

it('shows the chats that are on, and those that are off with something to read', () => {
  const team = (id: string, chat: boolean) => ({ id, name: id, chat, people: [] });
  const all = [said('a', 't1', 'dan', 0), said('b', 't1', 'ana', 1), said('c', 'gone', 'dan', 2)];
  const talks = talksOf([team('t1', false), team('t2', true), team('t3', false)], all, [], { userId: 'ana' });
  // A deleted team isn't in the list, so nothing in it counts as new.
  expect(talks.map((t) => [t.team.id, t.last?.id, t.isNew])).toEqual([['t1', 'b', true], ['t2', undefined, false]]);
});

it('knows the first steps of a new coach, and when they are over', () => {
  expect(stepsOf({ written: false, invites: 0, clients: 0 })).toEqual({ written: false, invited: false, joined: false, done: false });
  expect(stepsOf({ written: true, invites: 1, clients: 0 })).toEqual({ written: true, invited: true, joined: false, done: false });
  expect(stepsOf({ written: true, invites: 0, clients: 3 })).toEqual({ written: true, invited: true, joined: true, done: true });
});

it('keeps tips and media when a section is copied, and counts them as something in it', () => {
  const draft: PartDraft = { user_id: null, team_id: null, day: '2026-12-28', position: 1, kind: 'strength', name: '', note: '', minutes: null, score: 'done', format: null, items: [], own_day: false };
  const [copy] = spread(loosen([{ ...draft, tips: 'Slowly', media: ['a', 'b'] }], '2026-12-28'), [{ user_id: 'dan', team_id: null }], '2027-01-04', { next: () => 1, own: () => false });
  expect(copy!.draft).toMatchObject({ tips: 'Slowly', media: ['a', 'b'], user_id: 'dan' });
  expect([isEmpty(draft), isEmpty({ ...draft, media: ['a'] }), isEmpty({ ...draft, tips: 'Slowly' }), isEmpty({ ...draft, tips: ' ' })]).toEqual([true, false, false, true]);
  expect(finished({ ...draft, tips: ' Slowly ' })).toMatchObject({ tips: 'Slowly' });
});
