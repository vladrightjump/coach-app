import type { Page, Route } from '@playwright/test';
import { bestFrom, ONE_REP, type Rec } from '../../src/lib/records.ts';
import { canRank, inPlaces, mainOf, wasStopped, type Before, type Logged } from '../../src/lib/scores.ts';
import { isHidden, ruleFor, showsAt, type Rule } from '../../src/lib/when.ts';
import { isFor, ownDay, type Part, type SetLog } from '../../src/lib/workout.ts';

/** Stands in for Supabase and YouTube, so the tests need no network or accounts. */
const KINDS = ['warm_up', 'strength', 'engine', 'easy', 'cooldown'];
const PIXEL = Buffer.from('R0lGODlhAQABAIAAAMzMzP///yH5BAAAAAAALAAAAAABAAEAAAICRAEAOw==', 'base64');
const USER = { id: 'user-1', aud: 'authenticated', role: 'authenticated', email: 'ana@example.com', app_metadata: {}, user_metadata: {}, created_at: '2026-12-01T00:00:00Z' };

type Row = Record<string, unknown>;
export type State = { exercises: Row[]; videos: Row[]; invites: Row[]; people: Row[]; member: boolean; joined: Row[]; resets: Row[]; password: string; offline: boolean; google: boolean; sent: URL[]; group: Row[]; asked: boolean; /** Saves a day, and then the answer gets lost. */ lost: boolean; /** The clock for hidden plans, for tests that stop the one of the page. */ now: Date | null } & Record<Results, Row[]>;
const RESULTS = ['workout_parts', 'part_logs', 'set_logs', 'feedback', 'best_lifts', 'teams', 'team_members', 'messages', 'message_reads', 'settings', 'intake', 'coach_notes', 'own_days', 'templates', 'publish_rules', 'labels', 'label_people', 'titled_notes', 'records', 'cheers'] as const;
type Results = (typeof RESULTS)[number];

export async function serve(page: Page, role: 'coach' | 'client', member = true): Promise<State> {
  const now = new Date().toISOString();
  const named = (id: string, name: string, kind: string, equipment: string, synonyms: string[] = []): Row => ({
    id, name, kind, equipment, synonyms, measure: 'weight_reps', muscles: ['quadriceps', 'glutes'], instructions: `Stand tall.\nMove with control.`, archived_at: null,
  });
  const state: State = {
    member,
    offline: false,
    google: false,
    sent: [],
    joined: [],
    resets: [],
    password: 'correct-password',
    workout_parts: [],
    part_logs: [],
    set_logs: [],
    feedback: [],
    best_lifts: [],
    teams: [],
    team_members: [],
    messages: [],
    message_reads: [],
    settings: [],
    intake: [],
    coach_notes: [],
    own_days: [],
    templates: [],
    publish_rules: [],
    labels: [],
    label_people: [],
    titled_notes: [],
    records: [],
    cheers: [],
    group: [],
    asked: true,
    lost: false,
    now: null,
    exercises: [
      named('e1', 'Back Squat', 'strength', 'barbell', ['BS', 'genuflexiuni']),
      named('e2', 'Front Squat', 'strength', 'barbell', ['FS']),
      named('e3', 'Wall Ball', 'engine', 'medicine ball', ['WB']),
      named('e4', 'Plank', 'easy', ''),
      ...Array.from({ length: 60 }, (_, i) => named(`x${i}`, `Drill ${String(i + 1).padStart(2, '0')}`, KINDS[i % 4]!, 'bands')),
    ],
    videos: [{ id: 'v1', exercise_id: 'e1', youtube_id: 'aaaaaaaaaaa', title: 'How to back squat', start_seconds: 0, position: 1, checked_at: now, unavailable: false }],
    invites: [],
    people: [{ user_id: 'user-1', name: 'Ana', role: 'coach', level: 1, joined_at: '2026-01-01T00:00:00Z' }, { user_id: 'user-2', name: 'Mihai', role: 'client', level: 1, joined_at: '2026-01-02T00:00:00Z' }],
  };
  // The rules of the database for who sees what and when.
  const isLater = (p: { visible_from?: unknown }) => isHidden(p as Part, state.now ?? new Date());
  const parts = () => state.workout_parts.filter((p) => !p.archived_at) as unknown as Part[];
  const teams = () => state.teams.map((t) => ({ id: String(t.id), people: state.team_members.filter((m) => m.team_id === t.id).map((m) => String(m.user_id)) }));
  const isTheirs = (p: Part, person: string) => isFor(p, person, teams(), new Set(state.own_days.map((o) => ownDay(String(o.user_id), String(o.day)))));
  const fromRule = (p: Row): string | null => {
    const rule = ruleFor(state.publish_rules as unknown as Rule[], p as unknown as Part, String(p.day), teams());
    return (rule && showsAt(rule, String(p.day))?.toISOString()) ?? null;
  };
  const place = (p: Row) => {
    const at = fromRule(p);
    const done = [...state.part_logs, ...state.set_logs].some((l) => l.part_id === p.id);
    const open = parts().some((x) => x.id !== p.id && x.day === p.day && x.user_id === (p.user_id ?? null) && x.team_id === (p.team_id ?? null) && !isLater(x));
    p.visible_from = isLater({ visible_from: at }) && (done || open) ? null : at;
  };
  const recount = () => state.workout_parts.filter((p) => isLater(p)).forEach((p) => { p.visible_from = fromRule(p); });
  const isBest = (b: Row, r: Row) => b.user_id === r.user_id && b.exercise_id === r.exercise_id;
  const bestIn = (r: Row) => bestFrom(state.records.filter((x) => isBest(x, r)) as Rec[]);
  const record = (r: Row) => void state.records.push({ id: crypto.randomUUID(), workspace_id: 'ws-1', part_id: null, item_id: null, set_no: null, set_best: false, created_at: new Date().toISOString(), ...r });
  /** What the triggers do: a best that someone said is in the history, */
  const said = () => state.best_lifts.filter((b) => bestIn(b) !== b.kg).forEach((b) => record({ user_id: b.user_id, exercise_id: b.exercise_id, key: ONE_REP, value: b.kg, day: String(b.updated_at ?? now).slice(0, 10), set_best: true }));
  /** each test has its record, */
  const tested = (logs: Row[], gone = false) => logs.forEach((s) => {
    const at = state.records.findIndex((r) => r.part_id === s.part_id && r.user_id === s.user_id && r.item_id === s.item_id && r.set_no === s.set_no);
    const { workspace_id, user_id, exercise_id, part_id, item_id, set_no, day, value } = s as unknown as SetLog;
    const row = !gone && s.test && value ? { workspace_id, user_id, exercise_id, part_id, item_id, set_no, day, value, key: s.test === 'weight|||' ? ONE_REP : s.test } : null;
    if (at < 0) { if (row) record(row); } else if (row) Object.assign(state.records[at]!, row);
    else state.records.splice(at, 1);
    follow(s);
  });
  /** and the best follows the history. */
  const follow = (r: Row) => {
    const kg = bestIn(r);
    const old = state.best_lifts.find((b) => isBest(b, r));
    if (kg === null) state.best_lifts = state.best_lifts.filter((b) => b !== old);
    else if (old) old.kg = kg;
    else state.best_lifts.push({ workspace_id: 'ws-1', user_id: r.user_id, exercise_id: r.exercise_id, kg, updated_at: new Date().toISOString() });
  };
  const countedOf = (l: Row) => (wasStopped(l as Logged) ? 'time' : mainOf(l as Logged)?.kind);
  const resultOf = (l: Row): Before => ({ seconds: null, rounds: null, reps: null, value: null, ...Object.fromEntries(['seconds', 'rounds', 'reps', 'value'].filter((k) => l[k] !== undefined).map((k) => [k, l[k]])), capped: wasStopped(l as Logged) });
  const sameWork = (a: Row, b: Row) => (a.benchmark && b.benchmark ? a.benchmark === b.benchmark : String(a.name).trim().toLowerCase() === String(b.name).trim().toLowerCase());
  /** Everyone who did a shared section, as the database ranks them. */
  const ranking = (part: unknown) => {
    const p = parts().find((x) => x.id === part && !x.user_id && canRank(x.score) && (role === 'coach' || !isLater(x)));
    if (!p || !canRank(p.score)) return [];
    const rows = state.part_logs.filter((l) => l.part_id === p.id && countedOf(l) === p.score).flatMap((l) => {
      const who = state.people.find((x) => x.user_id === l.user_id);
      const earlier = state.part_logs.filter((b) => b.user_id === l.user_id && String(b.day) < String(l.day) && countedOf(b) === p.score).toSorted((a, b) => String(b.day).localeCompare(String(a.day)))
        .find((b) => state.workout_parts.some((q) => q.id === b.part_id && !q.user_id && (q.team_id ?? null) === p.team_id && sameWork(q, p as unknown as Row)));
      const cheers = state.cheers.filter((c) => c.part_id === p.id && c.user_id === l.user_id);
      return who ? [{ user_id: String(who.user_id), name: String(who.name), level: Number(who.level), ...resultOf(l), score: p.score, before: earlier ? resultOf(earlier) : null, cheers: cheers.length, cheered: cheers.some((c) => c.from_id === 'user-1') }] : [];
    });
    return inPlaces(p.score, p.better, rows).map(({ score: _score, ...r }) => r);
  };
  /** Each of the two fills in the other, as a trigger does. */
  const inStep = (row: Row, sent: Row) => {
    const slots = (row.slots ?? []) as string[];
    if (sent.slots) row.days = [...new Set(slots.map((s) => Number(s[0])))].sort();
    else if (sent.days) row.slots = (sent.days as number[]).flatMap((d) => { const own = slots.filter((s) => s.startsWith(String(d))); return own.length ? own : [String(d)]; }).sort();
  };
  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({ status, json: body, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });

  page.on('pageerror', (e) => { throw e; });
  page.on('console', (m) => { if (m.type() === 'error' && /TypeError|ReferenceError|React/.test(m.text())) throw new Error(m.text()); });
  await page.route('https://i.ytimg.com/**', (r) => r.fulfill({ body: PIXEL, contentType: 'image/gif' }));
  await page.route('https://www.youtube-nocookie.com/**', (r) => r.fulfill({ body: '<body>player</body>', contentType: 'text/html' }));
  await page.route('https://*.supabase.co/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const method = req.method();
    if (method === 'OPTIONS') return json(route, {});
    if (state.offline) return route.abort('internetdisconnected');
    const path = url.pathname;
    const body = req.postData() ? (req.postDataJSON() as Row) : {};
    const single = req.headers().accept?.includes('vnd.pgrst.object') ?? false;
    const id = url.searchParams.get('id')?.replace('eq.', '');
    const give = (rows: Row[]) => json(route, single ? rows[0] : rows);

    if (path === '/auth/v1/token') {
      if (body.password !== state.password) return json(route, { code: 'invalid_credentials', error_code: 'invalid_credentials', msg: 'Invalid login credentials' }, 400);
      const payload = Buffer.from(JSON.stringify({ sub: USER.id, exp: 4102444800 })).toString('base64url');
      return json(route, { access_token: `e30.${payload}.sig`, refresh_token: 'r', token_type: 'bearer', expires_in: 360000, expires_at: 4102444800, user: USER });
    }
    if (path === '/auth/v1/settings') return json(route, { external: { google: state.google } });
    if (path === '/auth/v1/authorize') {
      // Google asks who it is, then Supabase sends the person back signed in.
      state.sent.push(url);
      const payload = Buffer.from(JSON.stringify({ sub: USER.id, exp: 4102444800 })).toString('base64url');
      const back = `${url.searchParams.get('redirect_to')}#access_token=e30.${payload}.sig&refresh_token=r&token_type=bearer&expires_in=360000&expires_at=4102444800`;
      return route.fulfill({ contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(back)})</script>` });
    }
    if (path === '/auth/v1/user' && method === 'PUT') state.password = String(body.password);
    if (path.startsWith('/auth/v1/')) return json(route, method === 'GET' ? USER : {});
    if (path === '/functions/v1/join') {
      state.joined.push(body);
      state.password = String(body.password);
      return json(route, { ok: true });
    }
    if (path === '/functions/v1/video-info') {
      return json(route, { videos: (body.ids as string[]).map((v) => (v === 'ggggggggggg' ? { id: v, status: 'unavailable', title: '' } : { id: v, status: 'ok', title: `Video ${v}` })) });
    }
    if (path === '/rest/v1/rpc/invite_preview') return json(route, body.token === 'f'.repeat(64) ? [{ workspace_name: "Ana's coaching", person: 'Mihai', role: 'client' }] : []);
    if (path === '/functions/v1/reset-password') {
      state.resets.push(body);
      state.password = String(body.password);
      return json(route, { ok: true });
    }
    if (path === '/rest/v1/rpc/create_password_reset') return json(route, 'b'.repeat(64));
    if (path === '/rest/v1/rpc/password_reset_preview') return json(route, body.token === 'b'.repeat(64) ? [{ person: 'Mihai', email: 'mihai@example.com' }] : []);
    if (path === '/rest/v1/rpc/accept_invite') {
      state.member = true;
      return json(route, 'ws-1');
    }
    if (path === '/functions/v1/notify') return json(route, { ok: true });
    if (path === '/rest/v1/rpc/group_results') return json(route, state.group);
    if (path === '/rest/v1/rpc/ranking') return json(route, ranking(body.part));
    if (path === '/rest/v1/rpc/benchmark_results') {
      const linked = state.workout_parts.filter((p) => p.benchmark);
      return json(route, state.part_logs.toSorted((a, b) => String(a.day).localeCompare(String(b.day))).flatMap((l) => {
        const p = state.workout_parts.find((x) => x.id === l.part_id);
        const benchmark = p?.benchmark ?? linked.find((q) => p && q.score === p.score && sameWork(q, p))?.benchmark ?? null;
        const mine = body.person ? l.user_id === body.person : role === 'coach' || l.user_id === 'user-1';
        return p && mine && countedOf(l) === p.score && (benchmark || p.kind === 'test') ? [{ user_id: l.user_id, benchmark, name: p.name, score: p.score, better: p.better ?? null, day: l.day, part_id: p.id, ...resultOf(l) }] : [];
      }));
    }
    if (path === '/rest/v1/rpc/cheer') {
      state.cheers = state.cheers.filter((c) => !(c.part_id === body.part && c.user_id === body.person && c.from_id === 'user-1'));
      if (body.on) state.cheers.push({ part_id: body.part, user_id: body.person, from_id: 'user-1' });
      Object.assign(state.group.find((p) => p.user_id === body.person) ?? {}, { cheered: body.on });
      return json(route, null);
    }
    if (path === '/rest/v1/rpc/save_day') {
      const hidden = (p: Row, on: boolean) => (p.archived_at = on ? now : null);
      if (body.own === 'on') state.own_days.push({ workspace_id: 'ws-1', user_id: body.person, day: body.on_day });
      if (body.own === 'off') {
        state.own_days.splice(0);
        state.workout_parts.filter((p) => p.own_day).forEach((p) => hidden(p, true));
      }
      state.workout_parts.filter((p) => (body.hide as string[]).includes(String(p.id))).forEach((p) => hidden(p, true));
      state.workout_parts.filter((p) => (body.show as string[]).includes(String(p.id))).forEach((p) => hidden(p, false));
      for (const p of body.parts as Row[]) {
        const old = state.workout_parts.find((x) => x.id === p.id);
        const moved = old?.day !== p.day;
        const row = old ? Object.assign(old, p) : { ...p, workspace_id: 'ws-1', archived_at: null };
        if (moved) place(row);
        if (!old) state.workout_parts.push(row);
      }
      if (state.lost) return route.abort('internetdisconnected');
      return json(route, null);
    }
    if (path === '/rest/v1/rpc/show_parts') {
      state.workout_parts.filter((p) => (body.parts as string[]).includes(String(p.id)) && isLater(p)).forEach((p) => { p.visible_from = (state.now ?? new Date()).toISOString(); });
      return json(route, null);
    }
    if (path === '/rest/v1/rpc/next_plan') {
      const hidden = parts().filter((p) => isLater(p) && p.day >= String(body.first) && p.day <= String(body.last) && isTheirs(p, 'user-1'));
      return json(route, hidden.map((p) => p.visible_from!).sort()[0] ?? null);
    }
    if (path === '/rest/v1/rpc/plan_reach') {
      return json(route, state.people.filter((p) => p.role === 'client').map((p) => {
        const note = state.coach_notes.find((n) => n.user_id === p.user_id);
        const days = parts().filter((x) => isTheirs(x, String(p.user_id))).map((x) => x.day).sort();
        return { user_id: p.user_id, last_day: days.at(-1) ?? null, due_on: note?.due_on ?? null, planned_to: note?.planned_to ?? null };
      }));
    }
    if (path === '/rest/v1/rpc/create_invite') {
      state.invites.push({ id: 'i1', name: body.person, expires_at: new Date(Date.now() + 14 * 86_400_000).toISOString() });
      return json(route, 'a'.repeat(64));
    }
    if (path === '/rest/v1/members') {
      if (method === 'PATCH') {
        const person = state.people.find((p) => p.user_id === url.searchParams.get('user_id')?.replace('eq.', ''))!;
        return give([Object.assign(person, body)]);
      }
      if (method === 'DELETE') return give(state.people.splice(1, 1));
      if (url.searchParams.get('select')?.includes('workspaces')) return json(route, state.member ? [{ workspace_id: 'ws-1', role, name: role === 'coach' ? 'Ana' : 'Mihai', workspaces: { name: "Ana's coaching", members: [{ user_id: role === 'coach' ? 'user-1' : 'coach', name: 'Ana', role: 'coach', joined_at: now }] }, settings: state.settings[0] ?? null, intake: state.asked || state.intake.length ? { sent_at: now } : null }] : []);
      return json(route, state.people);
    }
    if (path === '/rest/v1/invites') return give(method === 'DELETE' ? state.invites.splice(0, 1) : state.invites);
    const name = RESULTS.find((t) => path === `/rest/v1/${t}`);
    if (name) {
      // Tests put bests straight into the state, without a history.
      if (['best_lifts', 'records', 'set_logs'].includes(name)) said();
      const rows = state[name];
      const keys = url.searchParams.get('on_conflict')?.split(',');
      const test = (r: Row) =>
        [...url.searchParams].every(([k, v]) => {
          const [, op, value = ''] = /^(eq|gte|lte|is|in)\.(.*)$/.exec(v) ?? [];
          if (!op) return true;
          const own = String(r[k] ?? null);
          return op === 'eq' || op === 'is' ? own === value : op === 'in' ? value.slice(1, -1).split(',').includes(own) : op === 'gte' ? own >= value : own <= value;
        });
      if (method === 'POST') {
        const sent = (Array.isArray(body) ? body : [body]) as Row[];
        const made = sent.map((b, i) => ({ id: `${name}-${rows.length + i}`, archived_at: null, ...(name === 'messages' ? { created_at: '2026-12-30T10:00:00Z', part_id: null } : {}), ...(name === 'titled_notes' ? { created_at: now } : {}), ...b }));
        for (const [i, m] of (made as Row[]).entries()) {
          const old = keys ? rows.findIndex((r) => keys.every((k) => r[k] === m[k])) : -1;
          if (old >= 0) Object.assign(rows[old]!, sent[i]);
          else {
            if (name === 'workout_parts') place(m);
            if (name === 'intake') Object.assign(m, { goal: '', goal_day: null, days: [], slots: [], hurts: '', equipment: [], ...m });
            rows.push(m);
          }
          if (name === 'intake') inStep(old >= 0 ? rows[old]! : m, sent[i]!);
        }
        if (name === 'publish_rules') recount();
        if (name === 'set_logs') tested(made);
        if (name === 'best_lifts') said();
        if (name === 'records') { made.forEach((m) => Object.assign(m, { part_id: null, item_id: null, set_no: null, set_best: false, created_at: new Date().toISOString() })); made.forEach(follow); }
        return json(route, single ? made[0] : made, 201);
      }
      if (name === 'messages') rows.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
      // Results can bring the part they belong to.
      if (name === 'part_logs' && url.searchParams.get('select')?.includes('workout_parts')) {
        const asks = (k: string) => url.searchParams.get(k) ?? '';
        const of = (r: Row) => state.workout_parts.find((p) => p.id === r.part_id);
        const same = (r: Row) => ['name', 'kind', 'benchmark'].every((k) => !asks(`workout_parts.${k}`) || asks(`workout_parts.${k}`) === `eq.${String(of(r)?.[k])}`);
        const before = asks('day').replace('lt.', '') || '9999';
        const found = rows.filter((r) => of(r) && same(r) && asks('user_id') === `eq.${String(r.user_id)}` && String(r.day) < before && (!asks('seconds') || r.seconds));
        return give(found.map((r) => ({ ...r, workout_parts: of(r) })).sort((a: Row, b: Row) => String(b.day).localeCompare(String(a.day))));
      }
      const hit = rows.filter((r) => test(r) && (name !== 'workout_parts' || role === 'coach' || !isLater(r)));
      if (method === 'PATCH') hit.forEach((r) => {
        const moved = name === 'workout_parts' && body.day && body.day !== r.day;
        Object.assign(r, body);
        if (moved) place(r);
      });
      if (method === 'DELETE') hit.forEach((r) => rows.splice(rows.indexOf(r), 1));
      if (method === 'DELETE' && name === 'records') hit.forEach(follow);
      if (method === 'DELETE' && name === 'set_logs') tested(hit, true);
      if (method === 'DELETE' && name === 'publish_rules') recount();
      if (method === 'DELETE' && name === 'labels') state.label_people = state.label_people.filter((l) => !hit.some((h) => h.id === l.label_id));
      return give(hit);
    }
    const table = path === '/rest/v1/exercises' ? state.exercises : state.videos;
    if (method === 'POST') {
      const row = { id: `n${table.length}`, archived_at: null, unavailable: false, checked_at: now, title: '', start_seconds: 0, position: 1, ...body };
      table.push(row);
      return json(route, single ? row : [row], 201);
    }
    const match = table.filter((r) => (id ? r.id === id : table !== state.exercises || !r.archived_at));
    if (method === 'PATCH') match.forEach((r) => Object.assign(r, body));
    if (method === 'DELETE') match.forEach((r) => table.splice(table.indexOf(r), 1));
    return give(match.slice().sort((a, b) => (table === state.exercises ? String(a.name).localeCompare(String(b.name)) : Number(a.position) - Number(b.position))));
  });
  return state;
}

export async function signIn(page: Page, to?: string) {
  await page.goto('/');
  await page.getByLabel('Email').fill('ana@example.com');
  await page.getByLabel('Password').fill('correct-password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('navigation', { name: 'Main' }).waitFor();
  if (to) await page.goto(to);
}
