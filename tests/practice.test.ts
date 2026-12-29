import type { Route } from '@playwright/test';
import { expect, test } from 'vitest';
import { addDays, today } from '../src/lib/days.ts';
import { shared } from './practice/plugin.ts';

/** Asks the practice copy as one of its people. */
async function open() {
  const { answer } = await shared();
  return async (who: string, method: string, path: string, body?: unknown): Promise<Record<string, unknown>[]> => {
    let got: unknown;
    const request = { url: () => `https://practice.supabase.co/rest/v1/${path}`, method: () => method, headers: () => ({}), postData: () => (body ? JSON.stringify(body) : null), postDataJSON: () => body };
    await answer(who, { request: () => request, fulfill: async ({ json }: { json: unknown }) => { got = JSON.parse(JSON.stringify(json)); } } as unknown as Route);
    return got as Record<string, unknown>[];
  };
}

test('what the coach writes for Irina shows up for her, and what she logs shows up for the coach', async () => {
  const ask = await open();
  const day = addDays(today(), 2);
  await ask('user-1', 'POST', 'workout_parts', { id: 'new', user_id: 'user-5', team_id: null, day, position: 9, kind: 'easy', name: 'New', items: [] });
  // Whoever is signed in is user-1 for the app.
  expect(await ask('user-5', 'GET', 'workout_parts?id=eq.new')).toMatchObject([{ user_id: 'user-1', name: 'New' }]);
  expect(await ask('user-2', 'GET', 'workout_parts?id=eq.new')).toMatchObject([{ user_id: 'user-5' }]);
  await Promise.all([ask('user-5', 'POST', 'part_logs', { part_id: 'new', user_id: 'user-1', day }), ask('user-2', 'POST', 'messages', { client_id: 'user-1', sender_id: 'user-1', body: 'Hello' })]);
  expect(await ask('user-1', 'GET', 'part_logs?part_id=eq.new')).toMatchObject([{ user_id: 'user-5' }]);
  expect((await ask('user-1', 'GET', 'messages?client_id=eq.user-2')).map((m) => m.body)).toContain('Hello');
});

test('each of the three has a name, a role and something to look at', async () => {
  const ask = await open();
  const me = async (who: string) => (await ask(who, 'GET', 'members?select=workspaces'))[0]!;
  expect(await me('user-1')).toMatchObject({ name: 'Ana', role: 'coach' });
  expect(await me('user-2')).toMatchObject({ name: 'Mihai', role: 'client' });
  expect(await me('user-5')).toMatchObject({ name: 'Irina', role: 'client' });
  expect(await ask('user-5', 'GET', 'teams')).toEqual([]);
  expect((await ask('user-2', 'GET', 'teams')).map((t) => t.name)).toEqual(['Morning']);
  expect((await ask('user-5', 'GET', 'messages')).every((m) => m.client_id === 'user-1')).toBe(true);
  expect((await ask('user-5', 'GET', 'set_logs?user_id=eq.user-1')).length).toBeGreaterThan(50);
  expect((await ask('user-1', 'GET', 'members?select=user_id')).filter((p) => p.role === 'client')).toHaveLength(7);
});
