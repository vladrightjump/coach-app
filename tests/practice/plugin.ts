import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { Page, Route } from '@playwright/test';
import type { Plugin } from 'vite';
import { addDays, today, weekOf } from '../../src/lib/days.ts';
import { lastDayOf } from '../../src/lib/phases.ts';
import { asSections, dateOf } from '../../src/lib/programs.ts';
import { loosen, spread, type Loose } from '../../src/lib/spread.ts';
import { MAIN } from '../../src/lib/versions.ts';
import { ONE_REP } from '../../src/lib/records.ts';
import { showsAt, type Rule } from '../../src/lib/when.ts';
import { setsOf, setTarget, type Part, type PlanSet } from '../../src/lib/workout.ts';
import { serve, type State } from '../e2e/server.ts';

const HOST = 'https://practice.supabase.co';
/** Calls, pictures and videos go to this computer instead, by the name the page was opened with. */
const HERE = '/practice-api';

/** Runs in the page before the app: signs in. */
const start = () => `
  // Phones on the same Wi-Fi open this without https, where browsers leave this out.
  crypto.randomUUID ??= () => '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (+c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (+c / 4)))).toString(16));
  // The name Supabase gives it, from the address.
  localStorage.setItem('sb-' + location.hostname.split('.')[0] + '-auth-token', ${JSON.stringify(JSON.stringify(session))});
`;
const token = `e30.${Buffer.from(JSON.stringify({ sub: 'user-1', exp: 4102444800 })).toString('base64url')}.sig`;
const session = { access_token: token, refresh_token: 'r', token_type: 'bearer', expires_in: 360000, expires_at: 4102444800, user: { id: 'user-1', aud: 'authenticated', role: 'authenticated', email: 'practice@example.com', app_metadata: {}, user_metadata: {}, created_at: '2026-12-01T00:00:00Z' } };

/** Who can open the app here. The coach has the port of the server, the others the ones after it. All of them share one set of data. */
const WHO = [
  { id: 'user-1', name: 'Ana', about: 'The coach, with seven clients and two teams' },
  { id: 'user-2', name: 'Mihai', about: 'A client in the team Morning' },
  { id: 'user-5', name: 'Irina', about: 'A 1:1 client with a plan of her own' },
];

type Handler = (route: Route) => Promise<unknown>;
/** The stand-in server of the browser tests, without a browser. */
async function standIn(role: 'coach' | 'client'): Promise<{ state: State; answer: Handler }> {
  let answer: Handler | undefined;
  const page = { on: () => page, route: async (where: string | RegExp, handler: Handler) => { if (String(where).includes('supabase')) answer = handler; } };
  const state = await serve(page as unknown as Page, role);
  state.stamp = () => new Date().toISOString();
  return { state, answer: answer! };
}

/** One set of data for everyone, and who asks decides what the answer is. */
export async function shared(): Promise<{ state: State; answer: (who: string, route: Route) => Promise<void> }> {
  const { state, answer } = await standIn('coach');
  const client = await standIn('client');
  state.exercises = starters();
  state.videos = [];
  fill(state);
  client.state.files = state.files;
  client.state.group = state.group;
  // One question at a time, because a client's answer is made from a copy.
  let last: Promise<unknown> = Promise.resolve();
  const ask = async (who: string, route: Route) => {
    if (who === 'user-1') return void (await answer(route));
    // The stand-in takes whoever is signed in for user-1, so the two change places on the way in and back.
    Object.assign(client.state, swapped(state, who));
    try {
      await client.answer(theirs(client.state, route));
    } finally {
      Object.assign(state, swapped(client.state, who));
    }
  };
  return { state, answer: (who, route) => { const mine = last.then(() => ask(who, route)); last = mine.catch(() => undefined); return mine; } };
}
/** The rules of the database for what only its own person may read, which the browser tests don't need. */
const theirs = (state: State, route: Route): Route => {
  const name = new URL(route.request().url()).pathname.split('/').at(-1)!;
  const mine = new Set(state.team_members.filter((m) => m.user_id === 'user-1').map((m) => m.team_id));
  const rules: Record<string, (r: Record<string, unknown>) => boolean> = {
    messages: (r) => r.client_id === 'user-1', teams: (r) => mine.has(r.id), team_members: (r) => r.user_id === 'user-1', coach_notes: () => false, titled_notes: () => false, labels: () => false, label_people: () => false,
  };
  const sees = route.request().method() === 'GET' ? rules[name] : undefined;
  if (!sees) return route;
  return { request: () => route.request(), abort: () => route.abort(), fulfill: (with_: { json?: unknown }) => route.fulfill({ ...with_, json: Array.isArray(with_.json) ? with_.json.filter(sees) : with_.json }) } as unknown as Route;
};
const swapped = (state: State, who: string) => {
  const lists = Object.fromEntries(Object.entries(state).filter(([k, v]) => Array.isArray(v) && k !== 'sent'));
  return JSON.parse(JSON.stringify(lists).replace(/\buser-\d+\b/g, (id) => (id === 'user-1' ? who : id === who ? 'user-1' : id))) as Partial<State>;
};

/** The real starter list, as the SQL in supabase/seed makes it, without the instructions. */
const starters = () => (JSON.parse(readFileSync(new URL('./exercises.json', import.meta.url), 'utf8')) as Record<string, unknown>[]).map((e, i) => ({ ...e, id: `s${i}`, instructions: '', archived_at: null }));

/** Last week, this one and the next, written like a coach would. */
function fill(state: State) {
  const idOf = (name: string) => state.exercises.find((e) => e.name === name)?.id;
  let n = 0;
  const item = (name: string, sets: number | null, reps: string, load: { pct?: number; kg?: number } = {}, rest: number | null = null, test?: string, plan?: PlanSet[]) => {
    const exercise_id = idOf(name);
    if (!exercise_id) throw new Error(`${name} isn't in the starter list`);
    return { id: `i${n++}`, exercise_id, name, sets, reps, pct: load.pct ?? null, kg: load.kg ?? null, rest, ...(test ? { test } : {}), ...(plan ? { plan } : {}) };
  };
  const part = (day: string, position: number, kind: string, minutes: number, items: object[], more = {}) =>
    state.workout_parts.push({ id: `p${n++}`, workspace_id: 'ws-1', user_id: null, team_id: null, day, position, kind, name: { warm_up: 'Warm-up', strength: 'Strength', engine: 'Engine', easy: 'Core', cooldown: 'Cooldown', test: 'Test' }[kind], note: '', minutes, effort: { warm_up: 3, strength: 7, engine: 8, easy: 5, cooldown: 2 }[kind] ?? null, score: 'done', items, own_day: false, archived_at: null, ...more });
  // A warm-up, two sets that get heavier, a hard single and a lighter one to finish.
  const ramp: PlanSet[] = [{ reps: '8', by: 'pct', load: 50, warm: true }, { reps: '5', by: 'pct', load: 70 }, { reps: '3', by: 'pct', load: 80 }, { reps: '1', by: 'rpe', load: 8 }, { reps: '8', by: 'pct', load: 65 }];
  const monday = weekOf(today())[0]!;
  for (const start of [addDays(monday, -7), monday, addDays(monday, 7)]) {
    part(start, 1, 'warm_up', 10, [item('RowErg', null, '500 m'), item('Single Leg Glute Bridge', 2, '15')]);
    part(start, 2, 'strength', 30, [item('Back Squat', 4, '5', { pct: 80 }, 120), item('Romanian Deadlift', 3, '8', { kg: 60 }, 90), item('Pull-Up', 4, '8')]);
    part(start, 3, 'engine', 20, [item('Run', null, '1000 m'), item('BikeErg', null, '20 cal'), item('Wall Ball', null, '25', { kg: 9 }), item('Sled Push', null, '25 m', { kg: 80 })], { score: 'time', format: { type: 'for_time', rounds: 4, cap: null } });
    part(start, 4, 'easy', 8, [item('Sit-Up', null, '15'), item('Push-Up', null, '10')], { score: 'rounds', format: { type: 'amrap', minutes: 8 } });
    part(start, 5, 'cooldown', 10, [item('Easy Run', null, '5 min'), item('90/90 Hamstring', 2, '30 s')]);
    part(addDays(start, 2), 1, 'warm_up', 10, [], { note: '3 rounds\n200 m easy\n10 air squats' });
    part(addDays(start, 2), 2, 'strength', 25, [item('Bench Press', 5, '8-5-3-1-8', {}, 120, undefined, ramp), item('Push Press', 4, '6', { pct: 70 })]);
    part(addDays(start, 4), 1, 'easy', 10, [item('Plank', 3, '45 s'), item('Toes to Bar', 3, '10')]);
  }
  const tests = () => [item('Back Squat', null, '1', {}, null, 'weight'), item('RowErg', null, '2000 m', {}, null, 'time'), item('Pull-Up', null, '', {}, null, 'reps')];
  const pft = () => [item('Run', null, '1000 m'), item('Burpee Broad Jump', null, '50'), item('Stationary Lunge', null, '100'), item('RowErg', null, '1000 m'), item('Hand-Release Push-Up', null, '30'), item('Wall Ball', null, '100', { kg: 6 })];
  const race = { name: 'HYROX fitness test', benchmark: 'HYROX fitness test', score: 'time', format: { type: 'for_time', rounds: null, cap: null } };
  part(addDays(monday, 5), 1, 'test', 40, tests());
  part(addDays(monday, 6), 1, 'test', 40, pft(), race);
  // The same tests some weeks ago, so there is something to compare with.
  for (const [weeks, squat, row, pull, whole] of [[12, 95, 492, 8, 1710], [6, 100, 484, 11, 1622]] as const) {
    const day = addDays(monday, -7 * weeks);
    part(day, 1, 'test', 40, tests());
    const one = state.workout_parts.at(-1)!;
    part(day, 2, 'test', 40, pft(), race);
    const all = state.workout_parts.at(-1)!;
    for (const user_id of ['user-1', 'user-2']) {
      const log = { workspace_id: 'ws-1', user_id, day, done_at: `${day}T10:00:00Z` };
      const items = one.items as { id: string; exercise_id: string }[];
      for (const [i, [test, value, kg, reps]] of ([['weight|1||', squat, squat, 1], ['time|2000 m||', row, null, null], ['reps|||', pull, null, pull]] as const).entries())
        state.set_logs.push({ ...log, part_id: one.id, item_id: items[i]!.id, set_no: 1, exercise_id: items[i]!.exercise_id, kg, reps, planned_kg: null, test, value });
      state.part_logs.push({ ...log, part_id: one.id, seconds: null, rounds: null, reps: null }, { ...log, part_id: all.id, seconds: whole, rounds: null, reps: null });
    }
  }
  records(state, monday, part, item);
  // Templates made from the plan above. One has an exercise that was deleted since.
  const written = state.workout_parts.filter((p) => String(p.day) >= monday && String(p.day) <= addDays(monday, 4)) as unknown as Part[];
  const on = (day: number, ...kinds: string[]) => written.filter((p) => p.day === addDays(monday, day) && (!kinds.length || kinds.includes(p.kind)));
  const template = (kind: string, name: string, parts: Part[], tags: string[] = []) => state.templates.push({ id: `t${n++}`, workspace_id: 'ws-1', kind, name, length: kind === 'week' ? 7 : 1, parts: loosen(parts, parts[0]!.day), tags, archived_at: null });
  template('week', 'Base week', written, ['HYROX', 'Base']);
  template('day', 'Strength, Monday', on(0, 'warm_up', 'strength', 'engine'), ['Base']);
  template('section', 'Bench day', on(2, 'strength'), ['Base']);
  template('section', 'Compromised run', on(0, 'engine'), ['HYROX']);
  template('section', 'Row and glutes', on(0, 'warm_up'), ['HYROX']);
  template('section', 'Three easy rounds', on(2, 'warm_up'));
  template('section', 'Long cooldown', on(0, 'cooldown').map((p) => ({ ...p, items: [...p.items, { ...p.items[1]!, id: 'gone', exercise_id: 'gone', name: 'Sleeping Pigeon' }] })));
  state.people.push(...['Elena', 'Dan'].map((name, i) => ({ user_id: `user-${i + 3}`, name, role: 'client', level: 1, joined_at: '2026-01-03T00:00:00Z' })));
  for (const [exercise, kg] of [['Back Squat', 100], ['Bench Press', 80], ['Push Press', 60]] as const) state.best_lifts.push({ workspace_id: 'ws-1', user_id: 'user-2', exercise_id: idOf(exercise), kg, updated_at: new Date().toISOString() });
  results(state, monday);
  programs(state, monday, part, item);
  team(state, monday);
  more(state, monday, part, item);
}

type MakePart = (day: string, position: number, kind: string, minutes: number, items: object[], more?: object) => void;
type MakeItem = (name: string, sets: number | null, reps: string, load?: { pct?: number; kg?: number }) => object;
/** Records in every group, an own benchmark three people did twice, and a section with more scores than one. */
function records(state: State, monday: string, part: MakePart, item: MakeItem) {
  const idOf = (name: string) => state.exercises.find((e) => e.name === name)!.id;
  const [MIHAI, ELENA, DAN] = ['user-2', 'user-3', 'user-4'];
  const ws = { workspace_id: 'ws-1' };
  const typed = (user_id: string, name: string, key: string, all: [weeks: number, value: number][]) => {
    for (const [weeks, value] of all) {
      const day = addDays(monday, -7 * weeks);
      state.records.push({ id: `r${state.records.length}`, ...ws, user_id, exercise_id: idOf(name), key, value, day, part_id: null, item_id: null, set_no: null, set_best: false, created_at: `${day}T10:00:00Z` });
    }
  };
  for (const s of state.set_logs.filter((x) => x.test)) state.records.push({ id: `r${state.records.length}`, ...ws, user_id: s.user_id, exercise_id: s.exercise_id, key: s.test, value: s.value, day: s.day, part_id: s.part_id, item_id: s.item_id, set_no: s.set_no, set_best: false, created_at: s.done_at });
  typed(MIHAI, 'Bench Press', ONE_REP, [[20, 72.5], [9, 77.5], [0, 80]]);
  typed(MIHAI, 'Push Press', ONE_REP, [[9, 60]]);
  typed(MIHAI, 'Back Squat', 'weight|3||', [[15, 85], [4, 90]]);
  typed(MIHAI, 'Run', 'time|5000 m||', [[14, 1520], [3, 1490]]);
  typed(MIHAI, 'Run', 'distance|12 min||', [[8, 2650]]);
  typed(MIHAI, 'Push-Up', 'reps|2 min||', [[10, 41], [2, 48]]);
  typed(MIHAI, 'Plank', 'hold|||', [[5, 150]]);
  typed(ELENA, 'Back Squat', ONE_REP, [[7, 70]]);
  typed(ELENA, 'RowErg', 'time|2000 m||', [[7, 540]]);
  state.best_lifts.push({ ...ws, user_id: ELENA, exercise_id: idOf('Back Squat'), kg: 70, updated_at: `${monday}T10:00:00Z` });

  const did = (user_id: string, result: object) => { const p = state.workout_parts.at(-1)!; state.part_logs.push({ ...ws, part_id: p.id, user_id, day: p.day, done_at: `${String(p.day)}T18:00:00Z`, seconds: null, rounds: null, reps: null, score: null, value: null, words: null, capped: false, more: {}, ...result }); };
  const chipper = { name: 'Friday chipper', benchmark: 'chipper', score: 'time', better: null, also: ['calories', 'heart_rate'], format: { type: 'for_time', rounds: null, cap: 35 } };
  const moves = () => [item('RowErg', null, '50 cal'), item('Wall Ball', null, '50', { kg: 6 }), item('Burpees', null, '40'), item('Run', null, '1000 m')];
  part(addDays(monday, -31), 1, 'engine', 35, moves(), chipper);
  state.templates.push({ id: 'chipper', ...ws, kind: 'benchmark', name: 'Friday chipper', length: 1, parts: loosen([state.workout_parts.at(-1) as unknown as Part], addDays(monday, -31)), tags: ['HYROX'], archived_at: null });
  did(MIHAI, { seconds: 1660, more: { calories: 380, heart_rate: 171 } });
  did(ELENA, { seconds: 1755 });
  did(DAN, { rounds: 0, reps: 121, capped: true });
  part(addDays(monday, -3), 1, 'engine', 35, moves(), chipper);
  did(MIHAI, { seconds: 1602, more: { calories: 395, heart_rate: 174 } });
  did(ELENA, { seconds: 1602, more: { calories: 310 } });
  did(DAN, { rounds: 0, reps: 144, capped: true });
  part(addDays(monday, -4), 1, 'engine', 12, [item('BikeErg', null, '12 min')], { name: '12 min bike', score: 'calories', better: null, also: ['heart_rate', 'feel', 'words'], format: null });
  did(MIHAI, { score: 'calories', value: 188, more: { heart_rate: 168, feel: 4, words: 'Legs were heavy from the squats.' } });
  did(ELENA, { score: 'calories', value: 141, more: { feel: 3 } });
}

/** What people did and said, and what the coach set for them: something for every state of the second stage. */
function results(state: State, monday: string) {
  const [MIHAI, ELENA, DAN] = ['user-2', 'user-3', 'user-4'];
  const now = today();
  const ws = { workspace_id: 'ws-1' };
  const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
  const all = state.workout_parts as unknown as Part[];

  // Next week shows up on Sunday evening. The coach sees it already.
  const rule: Rule = { user_id: null, team_id: null, mode: 'week', days_ahead: null, weekday: 7, hour: 18 };
  state.publish_rules.push({ id: 'rule-1', ...ws, ...rule });
  for (const p of all.filter((x) => x.day >= addDays(monday, 7))) p.visible_from = showsAt(rule, p.day)!.toISOString();

  state.teams.push({ id: 'team-1', ...ws, name: 'Morning', archived_at: null });
  for (const user_id of [MIHAI, ELENA]) state.team_members.push({ ...ws, team_id: 'team-1', user_id });
  const like = all.find((p) => p.day === monday && p.kind === 'easy')!;
  all.push({ ...like, id: 'team-core', team_id: 'team-1', day: now, position: 9, name: 'Morning finisher' });

  // Dan trains for the last time tomorrow, alone. After that nothing is written for him.
  all.push({ ...like, id: 'dan-core', user_id: DAN, day: addDays(now, 1), position: 9, name: 'Core for Dan' });
  for (const day of new Set(all.filter((p) => p.day > addDays(now, 1)).map((p) => p.day))) state.own_days.push({ ...ws, user_id: DAN, day });

  const how = (p: Part, who: string): 'done' | 'half' | null => {
    if (who === MIHAI) return p.day === now && p.position > 3 ? null : 'done';
    if (who === ELENA) return p.day < now || p.kind === 'warm_up' || p.team_id ? 'done' : p.kind === 'strength' ? 'half' : null;
    return p.day === addDays(monday, -7) ? 'done' : p.day < now && p.kind === 'strength' ? 'half' : null;
  };
  const best = (id: string) => state.best_lifts.find((b) => b.exercise_id === id)?.kg as number | undefined;
  const told = new Set(state.part_logs.map((l) => l.part_id));
  for (const p of all.filter((x) => !x.user_id && !told.has(x.id) && x.day >= addDays(monday, -7) && x.day <= now)) {
    for (const [i, user_id] of [MIHAI, ELENA, DAN].entries()) {
      const did = p.team_id && user_id === DAN ? null : how(p, user_id);
      if (!did) continue;
      const log = { ...ws, part_id: p.id, user_id, day: p.day, done_at: `${p.day}T10:00:00Z` };
      if (p.kind === 'strength') {
        const sets = p.items.flatMap((item) => setsOf(item).map((set, at) => ({ item, set, at })));
        for (const { item, set, at } of did === 'done' ? sets : sets.slice(0, 2)) {
          const planned = setTarget(set, best(item.exercise_id));
          state.set_logs.push({ ...log, item_id: item.id, set_no: at + 1, exercise_id: item.exercise_id, reps: Number(set.reps), kg: planned && planned + 2.5 - 2.5 * i, planned_kg: planned });
        }
      }
      if (did === 'done') state.part_logs.push({ ...log, seconds: p.score === 'time' ? 1880 + 130 * i : null, rounds: p.score === 'rounds' ? 6 - i : null, reps: p.score === 'rounds' ? 12 : null });
    }
  }

  // A month of feeling, with a sore knee two weeks ago.
  for (let d = 28; d >= 0; d--) {
    const day = addDays(now, -d);
    if (![0, 2, 4].includes(weekOf(day).indexOf(day))) continue;
    for (const [i, user_id] of [MIHAI, ELENA].entries()) {
      const sore = user_id === MIHAI && d > 10 && d < 16;
      state.feedback.push({ ...ws, user_id, day, feel: sore ? 5 : 2 + ((d + i) % 3), energy: sore ? 2 : 3 + ((d + i) % 2), pain: sore ? 'Knee' : '', note: sore ? 'My left knee hurt from the third set.' : '', sent_at: `${day}T11:00:00Z` });
    }
  }

  const lift = all.find((p) => p.day === monday && p.kind === 'strength')!;
  const say = (client_id: string, sender_id: string, body: string, minutes: number, part_id: string | null = null) => state.messages.push({ id: `m${state.messages.length}`, ...ws, client_id, sender_id, body, part_id, created_at: ago(minutes) });
  say(MIHAI, MIHAI, 'See you on Monday', 3000);
  say(MIHAI, MIHAI, 'The last set was hard', 50, lift.id);
  say(MIHAI, 'user-1', 'Strong. Stay at this weight next week.', 40, lift.id);
  say(ELENA, ELENA, 'Is this deep enough for the squat?', 20, lift.id);

  state.intake.push(
    { ...ws, user_id: MIHAI, goal: 'HYROX Bucharest', goal_day: addDays(now, 63), days: [1, 3, 5, 6], slots: ['1am', '3am', '5am', '6'], hurts: 'Left knee, when running down', equipment: [{ place: 'At home', things: 'Dumbbells to 24 kg, bench' }, { place: 'At the gym', things: 'Everything' }, { place: 'When traveling', things: 'Bands' }], body_kg: 82 },
    // Answered before people could say more.
    { ...ws, user_id: ELENA, goal: 'Get stronger', goal_day: null, days: [1, 3, 5], slots: ['1', '3', '5'], hurts: 'Nothing', equipment: [], body_kg: null },
  );
  const last = all.filter((p) => !p.user_id).map((p) => p.day).sort().at(-1);
  state.coach_notes.push({ ...ws, user_id: MIHAI, note: 'Likes short sessions. Moves in January.', due_on: null, planned_to: null }, { ...ws, user_id: ELENA, note: '', due_on: addDays(now, 1), planned_to: last });
  state.titled_notes.push({ id: 'note-1', ...ws, user_id: MIHAI, title: 'Knee', note: 'Ask again after the second week of running.', created_at: ago(9000) }, { id: 'note-2', ...ws, user_id: MIHAI, title: 'Race', note: 'Wants to run it with Elena.', created_at: ago(8000) });
  state.labels.push({ id: 'label-1', ...ws, name: 'At home' }, { id: 'label-2', ...ws, name: 'Race' });
  for (const [label_id, user_id] of [['label-1', ELENA], ['label-1', DAN], ['label-2', MIHAI]] as const) state.label_people.push({ ...ws, label_id, user_id });
}

/** Programs that are running, waiting and old, a plan for someone who hasn't joined, versions, a section for two teams, and phases. */
function programs(state: State, monday: string, part: MakePart, item: MakeItem) {
  const [MIHAI, ELENA, DAN] = ['user-2', 'user-3', 'user-4'];
  const now = today();
  const ws = { workspace_id: 'ws-1' };
  const all = state.workout_parts as unknown as Part[];
  const program = (id: string, name: string, weeks: number, on: number[], about: object, write: (day: string, turn: number) => void, more = {}) => {
    const from = all.length;
    for (let w = 0; w < weeks; w++) on.forEach((d, turn) => write(dateOf(w * 7 + d), turn));
    state.templates.push({ id, ...ws, kind: 'program', name, length: weeks * 7, parts: asSections(all.splice(from)), tags: [], personal: false, archived_at: null, ...about, ...more });
  };
  program('base', 'Base for HYROX', 4, [1, 3, 5, 6], { level: 'Can run 3 km without stopping', days_a_week: 4, minutes: 60 }, (day, turn) => {
    if (turn === 0) {
      part(day, 1, 'warm_up', 10, [item('RowErg', null, '500 m')]);
      part(day, 2, 'strength', 30, [item('Back Squat', 4, '5', { pct: 75 })]);
    } else if (turn === 1) part(day, 1, 'engine', 35, [item('Run', null, '35 min')], { name: 'Easy run' });
    else if (turn === 2) part(day, 1, 'engine', 30, [item('RowErg', 6, '500 m')], { name: 'Intervals' });
    else part(day, 1, 'engine', 25, [item('Run', null, '1000 m'), item('Wall Ball', null, '30', { kg: 6 })], { name: 'Compromised run', score: 'time', format: { type: 'for_time', rounds: 4, cap: 30 } });
  });
  program('pull-up', 'First pull-up', 6, [1, 3, 5], { level: 'Beginner', days_a_week: 3, minutes: 25 }, (day) => part(day, 1, 'strength', 25, [item('Pull-Up', 5, '3'), item('Plank', 3, '45 s')], { name: 'Pull' }));
  program('waves', 'Squat, three waves', 9, [1, 4], { level: 'Has lifted a year', days_a_week: 2, minutes: 45 }, (day) => part(day, 1, 'strength', 45, [item('Back Squat', 5, '3', { pct: 80 })], { name: 'Squat' }), { archived_at: new Date().toISOString() });
  program('radu', 'Plan for Radu', 2, [1, 3, 5], { level: '', days_a_week: 3, minutes: 40 }, (day) => part(day, 1, 'strength', 40, [item('Back Squat', 3, '8', { kg: 40 }), item('Push-Up', 3, '10')]), { personal: true });

  // Mihai is on day 8. Elena was given one and hasn't picked a day. Radu's waits until he joins.
  const first = addDays(now, -7);
  const base = state.templates.find((t) => t.id === 'base')!;
  const given = { ...ws, program_id: 'base', first_day: null, name: null, length: null, stopped_on: null, given_at: `${addDays(now, -9)}T10:00:00Z` };
  state.program_starts.push({ ...given, id: 'start-mihai', user_id: MIHAI, first_day: first, name: base.name, length: base.length }, { ...given, id: 'start-elena', user_id: ELENA, program_id: 'pull-up' });
  for (const { id, draft } of spread(base.parts as Loose[], [{ user_id: MIHAI, team_id: null }], first, { next: () => 20, own: () => false })) {
    all.push({ ...draft, id, ...ws, start_id: 'start-mihai', visible_from: null });
    state.workout_parts.at(-1)!.archived_at = null;
    if (draft.day < now) state.part_logs.push({ ...ws, part_id: id, user_id: MIHAI, day: draft.day, done_at: `${draft.day}T17:00:00Z`, seconds: draft.score === 'time' ? 1510 : null, rounds: null, reps: null });
  }
  state.invites.push({ id: 'i-radu', name: 'Radu', expires_at: `${addDays(now, 12)}T10:00:00Z`, program_id: 'radu' });

  // Monday's engine has three versions. Elena and Dan did the easier one.
  for (const p of all.filter((x) => x.kind === 'engine' && x.position === 3 && [-7, 0, 7].some((d) => x.day === addDays(monday, d)))) {
    p.versions = [
      { id: MAIN, name: 'As written', about: '' },
      { id: 'easier', name: 'Easier', about: 'New to barbells, or coming back after a break', items: [item('Run', null, '400 m'), item('BikeErg', null, '12 cal'), item('Wall Ball', null, '15', { kg: 4 }), item('Sled Push', null, '25 m', { kg: 40 })] as Part['items'] },
      { id: 'hardest', name: 'Hardest', about: 'Has done a HYROX race', items: [item('Run', null, '1000 m'), item('BikeErg', null, '30 cal'), item('Wall Ball', null, '35', { kg: 9 }), item('Sled Push', null, '25 m', { kg: 125 })] as Part['items'] },
    ];
    state.part_logs.filter((l) => l.part_id === p.id && l.user_id !== MIHAI).forEach((l) => Object.assign(l, { version: 'easier', version_name: 'Easier' }));
  }
  // The finisher is for the evening team too, with one ranking.
  state.teams.push({ id: 'team-2', ...ws, name: 'Evening', archived_at: null });
  for (const user_id of [ELENA, DAN]) state.team_members.push({ ...ws, team_id: 'team-2', user_id });
  all.find((p) => p.id === 'team-core')!.also_teams = ['team-2'];

  const phase = (id: string, name: string, start: string, weeks: number, more: object) => state.phases.push({ id, ...ws, user_id: null, team_id: null, name, first_day: start, last_day: lastDayOf(start, weeks), weekly_load: null, focus: {}, ...more });
  phase('phase-1', 'Build', addDays(monday, -7), 4, { team_id: 'team-1', weekly_load: 1500, focus: { 1: ['strength'], 3: ['press', 'core'], 6: ['test'] } });
  phase('phase-2', 'Taper', addDays(monday, 21), 2, { team_id: 'team-1', weekly_load: 800 });
  phase('phase-3', 'Race build', addDays(monday, -14), 6, { user_id: MIHAI, weekly_load: 1800, focus: { 1: ['strength'], 2: ['run'], 5: ['run', 'wall balls'] } });
}

/** Tips, a library with every kind of thing in it, a video with a result, a chat that is on and one that is off, and a second coach. */
function team(state: State, monday: string) {
  const [MIHAI, ELENA] = ['user-2', 'user-3'];
  const ws = { workspace_id: 'ws-1' };
  const all = state.workout_parts as unknown as Part[];
  const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
  // Trains alone, so the coach finds her with the 1:1 clients.
  state.people.push({ user_id: 'user-5', name: 'Irina', role: 'client', level: 1, joined_at: '2026-10-01T00:00:00Z' });
  state.people.push({ user_id: 'user-9', name: 'Leo', role: 'coach', level: 1, joined_at: '2026-03-01T00:00:00Z' });
  state.invites.push({ id: 'i-coach', name: 'Sofia', role: 'coach', expires_at: `${addDays(today(), 10)}T10:00:00Z`, program_id: null });

  const add = (id: string, kind: string, name: string, more: object = {}) => {
    const file = { picture: { type: 'image/jpeg', size: 310_000 }, video: { type: 'video/quicktime', size: 18_400_000, seconds: 24 }, link: {} }[kind];
    state.media.push({ id, ...ws, message_id: null, kind, name, url: null, type: null, size: null, seconds: null, path: kind === 'link' ? null : `ws-1/${id}`, arrived: kind !== 'link', made_by: 'user-1', created_at: ago(2000 - state.media.length), ...file, ...more });
  };
  add('depth', 'video', 'Squat depth');
  add('lanes', 'picture', 'Sled lanes');
  add('wall-ball', 'link', 'Wall ball tips', { url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ' });
  add('hips', 'video', 'Hip opener', { seconds: 70 });
  add('boxes', 'picture', 'Box heights for everyone who trains in the morning');
  add('rower', 'link', 'RowErg settings', { url: 'https://www.concept2.com/training/damper-setting-101' });

  for (const p of all.filter((x) => !x.user_id && x.position < 4 && [-7, 0, 7].some((d) => x.day === addDays(monday, d)))) {
    if (p.kind === 'strength') Object.assign(p, { tips: '**Sit between your heels**, not behind them.\n_Breathe in at the top._\n---\nWatch [how deep is deep enough](https://www.youtube.com/watch?v=aqz-KE-bpKQ).', media: ['depth', 'boxes'] });
    if (p.kind === 'engine') Object.assign(p, { tips: 'Start slower than you want to.', media: ['lanes', 'wall-ball'] });
  }
  all.push({ ...all.find((p) => p.day === monday && p.kind === 'cooldown')!, id: 'only-media', position: 6, name: 'Hips', minutes: null, items: [], media: ['hips'] });
  state.templates.find((t) => t.name === 'Bench day')!.parts = (state.templates.find((t) => t.name === 'Bench day')!.parts as Loose[]).map((p) => ({ ...p, tips: 'Feet stay on the floor.', media: ['boxes'] }));

  const lift = state.messages.find((m) => m.client_id === ELENA && m.part_id)!;
  add('elena-lift', 'video', '', { message_id: lift.id, made_by: ELENA, seconds: 18 });

  state.teams.forEach((t) => { t.chat = t.id === 'team-1'; });
  const says = (sender_id: string, sender_name: string, body: string, minutes: number) => state.team_messages.push({ id: `tm${state.team_messages.length}`, ...ws, team_id: 'team-1', sender_id, sender_name, body, created_at: ago(minutes) });
  says('user-1', 'Ana', 'Tomorrow we test the squat. Sleep well.', 1500);
  says(ELENA, 'Elena', 'Can I come at 8?', 1440);
  says('user-1', 'Ana', 'Yes', 1430);
  says(MIHAI, 'Mihai', 'See you at 7', 60);
  state.team_reads.push({ ...ws, team_id: 'team-1', user_id: 'user-1', read_at: ago(1430) });
}

/** Irina has a plan of her own and eight weeks of getting stronger. The others make the list look like a real one. */
function more(state: State, monday: string, part: MakePart, item: MakeItem) {
  const [MIHAI, IRINA, VICTOR, NADIA, PAVEL] = ['user-2', 'user-5', 'user-6', 'user-7', 'user-8'];
  const ws = { workspace_id: 'ws-1' };
  const now = today();
  const all = state.workout_parts as unknown as Part[];
  const idOf = (name: string) => state.exercises.find((e) => e.name === name)!.id;
  const at = (day: string) => `${day}T17:30:00Z`;
  const done = (p: Part, user_id: string, result: object = {}) => state.part_logs.push({ ...ws, part_id: p.id, user_id, day: p.day, done_at: at(p.day), seconds: null, rounds: null, reps: null, ...result });
  const lift = (p: Part, user_id: string, extra = 0) => p.items.forEach((i) => setsOf(i).forEach((set, n) => {
    const planned = setTarget(set, state.best_lifts.find((b) => b.user_id === user_id && b.exercise_id === i.exercise_id)?.kg as number | undefined);
    state.set_logs.push({ ...ws, part_id: p.id, user_id, day: p.day, done_at: at(p.day), item_id: i.id, set_no: n + 1, exercise_id: i.exercise_id, reps: Number(set.reps) || 8, kg: planned && planned + extra, planned_kg: planned });
  }));
  state.people.push(...([[VICTOR, 'Victor'], [NADIA, 'Nadia'], [PAVEL, 'Pavel']] as const).map(([user_id, name]) => ({ user_id, name, role: 'client', level: 1, joined_at: '2026-06-01T00:00:00Z' })));
  state.team_members.push({ ...ws, team_id: 'team-2', user_id: VICTOR }, { ...ws, team_id: 'team-1', user_id: PAVEL });

  // What Victor and Pavel did of the plan for all.
  for (const p of all.filter((x) => !x.user_id && !x.team_id && x.day >= addDays(monday, -7) && x.day < now)) {
    for (const [i, who] of [VICTOR, PAVEL].entries()) {
      if (p.kind === 'strength') lift(p, who);
      done(p, who, p.score === 'time' ? { seconds: 1990 + 75 * i } : p.score === 'rounds' ? { rounds: 5, reps: 4 + 6 * i } : {});
    }
  }

  // Irina never gets the days for all, only hers.
  for (const day of new Set(all.filter((p) => !p.user_id && !p.team_id).map((p) => p.day))) state.own_days.push({ ...ws, user_id: IRINA, day });
  const hers = (day: string, position: number, kind: string, minutes: number, items: object[], about: object = {}) => { part(day, position, kind, minutes, items, { user_id: IRINA, ...about }); return all.at(-1)!; };
  for (let w = -8; w <= 1; w++) {
    const day = (d: number) => addDays(monday, 7 * w + d);
    const step = w + 8;
    const week = [
      hers(day(0), 1, 'warm_up', 8, [item('RowErg', null, '500 m'), item('Single Leg Glute Bridge', 2, '12')]),
      hers(day(0), 2, 'strength', 35, [item('Back Squat', 4, '6', { kg: 40 + 2.5 * step }), item('Romanian Deadlift', 3, '8', { kg: 35 + 2.5 * step })], { name: 'Legs' }),
      hers(day(1), 1, 'engine', 25, [item('Run', null, '1000 m'), item('Wall Ball', null, '20', { kg: 4 })], { name: 'Run and wall balls', score: 'time', format: { type: 'for_time', rounds: 3, cap: null } }),
      hers(day(3), 1, 'strength', 30, [item('Bench Press', 4, '6', { kg: 25 + 1.25 * step }), item('Push Press', 3, '8', { kg: 20 + 1.25 * step })], { name: 'Upper body' }),
      hers(day(3), 2, 'easy', 8, [item('Plank', 3, '45 s')]),
      hers(day(5), 1, 'engine', 40, [item('Run', null, '40 min')], { name: 'Long easy run' }),
    ];
    for (const p of week.filter((x) => x.day < now)) {
      if (w === -3 && p.name === 'Long easy run') continue; // One she missed.
      if (p.kind === 'strength') lift(p, IRINA, step === 5 ? -2.5 : 0);
      done(p, IRINA, p.score === 'time' ? { seconds: 1500 - 18 * step } : {});
    }
  }
  const best = (user_id: string, name: string, kg: number) => state.best_lifts.push({ ...ws, user_id, exercise_id: idOf(name), kg, updated_at: at(addDays(monday, -7)) });
  best(IRINA, 'Back Squat', 70);
  best(IRINA, 'Bench Press', 42.5);
  best(VICTOR, 'Back Squat', 120);
  best(PAVEL, 'Back Squat', 90);
  for (const [name, key, list] of [['Run', 'time|5000 m||', [[16, 1830], [9, 1765], [2, 1702]]], ['Back Squat', 'weight|3||', [[8, 50], [4, 57.5]]], ['Plank', 'hold|||', [[7, 80], [1, 125]]]] as [string, string, [number, number][]][])
    for (const [weeks, value] of list) state.records.push({ id: `r${state.records.length}`, ...ws, user_id: IRINA, exercise_id: idOf(name), key, value, day: addDays(monday, -7 * weeks), part_id: null, item_id: null, set_no: null, set_best: false, created_at: at(addDays(monday, -7 * weeks)) });

  for (let d = 28; d > 0; d--) {
    const day = addDays(now, -d);
    if ([0, 1, 3, 5].includes(weekOf(day).indexOf(day))) state.feedback.push({ ...ws, user_id: IRINA, day, feel: 2 + (d % 3), energy: 3 + (d % 3 ? 1 : 0), pain: '', note: d < 4 ? 'Felt strong today.' : '', sent_at: `${day}T18:00:00Z` });
    if (d > 9 && weekOf(day).indexOf(day) === 2) state.feedback.push({ ...ws, user_id: NADIA, day, feel: 4, energy: 2, pain: '', note: '', sent_at: `${day}T18:00:00Z` });
  }
  state.intake.push({ ...ws, user_id: IRINA, goal: 'First half marathon', goal_day: addDays(now, 110), days: [1, 2, 4, 6], slots: ['1pm', '2pm', '4pm', '6am'], hurts: 'Nothing', equipment: [{ place: 'At the gym', things: 'Everything' }], body_kg: null });
  state.coach_notes.push({ ...ws, user_id: IRINA, note: 'Adds weight every week. Runs with her sister on Saturdays.', due_on: null, planned_to: null });
  const say = (sender_id: string, body: string, minutes: number) => state.messages.push({ id: `m${state.messages.length}`, ...ws, client_id: IRINA, sender_id, body, part_id: null, created_at: new Date(Date.now() - minutes * 60_000).toISOString() });
  say(IRINA, 'Can we move the long run to Sunday next week?', 2900);
  say('user-1', 'Yes, no problem.', 2800);
  state.labels.push({ id: 'label-3', ...ws, name: 'Running' });
  for (const user_id of [IRINA, MIHAI]) state.label_people.push({ ...ws, label_id: 'label-3', user_id });
}

const read = async (req: IncomingMessage) => {
  const all: Buffer[] = [];
  for await (const piece of req) all.push(piece as Buffer);
  return Buffer.concat(all);
};

/** A page to choose who to be. Each one keeps an own tab, so they can be open side by side. */
const whoPage = (port: number) => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Who are you?</title>
<style>:root{color-scheme:light dark}body{font:17px/1.4 system-ui,sans-serif;max-width:480px;margin:10vh auto;padding:0 20px}h1{font-size:32px;margin:0 0 8px}p{margin:0 0 24px;opacity:.7}a{display:block;margin:0 0 12px;padding:18px 20px;border-radius:20px;background:color-mix(in srgb,currentColor 8%,transparent);color:inherit;text-decoration:none}b,small{display:block}small{font-size:15px;opacity:.7}</style>
<h1>Who are you?</h1><p>Made-up people, with no passwords. What one of them does shows up for the others. A restart brings the first data back.</p>
${WHO.map((w, i) => `<a data-port="${port + i}" target="practice-${w.id}"><b>${w.name}</b><small>${w.about}</small></a>`).join('')}
<script>document.querySelectorAll('a').forEach((a) => { a.href = 'http://' + location.hostname + ':' + a.dataset.port + '/'; });</script></html>`;

/** The app with made-up data, for trying changes. A restart brings the first data back. */
export function practice(): Plugin {
  return {
    name: 'practice',
    enforce: 'pre',
    transform: (code, id) => (id.endsWith('/src/lib/supabase.ts') ? code.replace('import.meta.env.VITE_SUPABASE_URL', `location.origin + '${HERE}'`) : undefined),
    transformIndexHtml: () => [{ tag: 'script', children: start(), injectTo: 'head-prepend' }],
    async configureServer(server) {
      const { answer } = await shared();
      const port = server.config.server.port ?? 5180;
      for (const [i, w] of WHO.entries()) {
        if (!i) continue;
        const own = createServer(server.middlewares);
        own.on('error', (e) => server.config.logger.error(`${w.name} can't open: ${e.message}`));
        own.listen(port + i, () => server.config.logger.info(`  ${w.name}: http://localhost:${port + i}/`));
        server.httpServer?.on('close', () => own.close());
      }
      server.middlewares.use('/who', (_req, res) => void res.writeHead(200, { 'content-type': 'text/html' }).end(whoPage(port)));
      // The files of the group's look, which vercel.json sends to the storage.
      server.middlewares.use((req, _res, next) => { if (req.url?.startsWith('/phone/')) req.url = `${HERE}/storage/v1/object/public${req.url}`; next(); });
      server.middlewares.use(HERE, async (req: IncomingMessage, res: ServerResponse) => {
        const body = await read(req);
        const request = { url: () => HOST + req.url, method: () => req.method, headers: () => req.headers, postData: () => body.toString() || null, postDataBuffer: () => body, postDataJSON: () => JSON.parse(body.toString()) as unknown };
        const fulfill = async ({ status = 200, json, body: file, contentType, headers }: { status?: number; json?: unknown; body?: Buffer | string; contentType?: string; headers?: Record<string, string> }) => {
          const plain = file === undefined && !req.url?.startsWith('/storage/v1/upload');
          res.writeHead(status, { 'content-type': contentType ?? 'application/json', ...headers }).end(plain ? JSON.stringify(json ?? null) : file);
        };
        try {
          await answer(WHO[(req.socket.localPort ?? port) - port]?.id ?? 'user-1', { request: () => request, fulfill, abort: async () => void res.destroy() } as unknown as Route);
        } catch (e) {
          server.config.logger.error(String(e));
          res.writeHead(500, { 'content-type': 'application/json' }).end('{"message":"practice failed"}');
        }
      });
    },
  };
}
