import type { Page, Route } from '@playwright/test';
import { today } from '../../src/lib/days.ts';
import { overlaps, type Phase } from '../../src/lib/phases.ts';
import { bestFrom, ONE_REP, type Rec } from '../../src/lib/records.ts';
import { canRank, inPlaces, mainOf, wasStopped, type Before, type Logged } from '../../src/lib/scores.ts';
import { spread, type Loose } from '../../src/lib/spread.ts';
import { MAIN } from '../../src/lib/versions.ts';
import { isHidden, ruleFor, showsAt, type Rule } from '../../src/lib/when.ts';
import { isFor, ownDay, sameWork as isSameWork, type Part, type SetLog } from '../../src/lib/workout.ts';

/** Stands in for Supabase and YouTube, so the tests need no network or accounts. */
const KINDS = ['warm_up', 'strength', 'engine', 'easy', 'cooldown'];
const PIXEL = Buffer.from('R0lGODlhAQABAIAAAMzMzP///yH5BAAAAAAALAAAAAABAAEAAAICRAEAOw==', 'base64');
/** Two seconds of a moving square, for every video nobody uploaded. */
const CLIP = Buffer.from('GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwEAAAAAAAMeEU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHYTbuMU6uEElTDZ1OsggEeTbuMU6uEHFO7a1OsggMI7AEAAAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmsirXsYMPQkBNgI1MYXZmNjAuMTYuMTAxV0GNTGF2ZjYwLjE2LjEwMUSJiECfQAAAAAAAFlSua8GuAQAAAAAAADjXgQFzxYgipfXM+90KHpyBACK1nIN1bmSIgQCGhVZfVlA4g4EBI+ODhAvrwgDgibCBYLqBSJqBAhJUw2f8c3OgY8CAZ8iaRaOHRU5DT0RFUkSHjUxhdmY2MC4xNi4xMDFzc9ZjwItjxYgipfXM+90KHmfIoUWjh0VOQ09ERVJEh5RMYXZjNjAuMzEuMTAyIGxpYnZweGfIoUWjiERVUkFUSU9ORIeTMDA6MDA6MDIuMDAwMDAwMDAwAB9DtnVBY+eBAKPOgQAAgDAEAJ0BKmAASAAFhwiFhYiFhIgdggAGpmwvP0pWZl5tdCku3SBvSUf58QD+7a/fbJ3iZv1aOv8mX8X/D4MOQ9osmAHbWzmUjd7Ao5qBAMgAUQIAFhFgABgAGFgv9AAI2MkQ8hyAAKOggQGQAPECABYRYAAYABkA1J/oMdYOngmyVtCLVhzw5ECjm4ECWABxAgAWEWAAGAAYWC5n6AispIgMtkRQAKObgQMgAHECABYRYAAYABhYLY/oCKHXKiX6lsAAo5yBA+gAkQIAFhFgABgAGFgtj+gIlVxwv3pdcgAAo5yBBLAAkQIAFhFgABgAGFgsz+gIj80zFw/WTAAAo56BBXgAkQIAFhDsFGAAZAC2P6DjSwhW3AY29ECZAgCjm4EGQABxAgAWEWAAGAAYWC14GAiUaIWD5TsAAKOdgQcIALECABYRYAAYABhYKlkQCGuTF03Ir+SSAAAcU7trkbuPs4EAt4r3gQHxggGf8IED', 'base64');
/** A made-up picture with a name on it. */
const drawing = (name: string) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300" width="400" height="300"><rect width="400" height="300" fill="#dfe6ee"/><path d="M0 300 130 150l80 80 70-60 120 130z" fill="#b9c7d6"/><circle cx="310" cy="80" r="32" fill="#fff"/><text x="20" y="44" font-family="sans-serif" font-size="24" fill="#333">${name.replace(/[<&]/g, '')}</text></svg>`);
const USER = { id: 'user-1', aud: 'authenticated', role: 'authenticated', email: 'ana@example.com', app_metadata: {}, user_metadata: {}, created_at: '2026-12-01T00:00:00Z' };

type Row = Record<string, unknown>;
export type State = { /** What the group is called and looks like. The icon is the folder of its pictures, without the group. */ group: { name: string; color: string | null; icon: string | null };  exercises: Row[]; videos: Row[]; invites: Row[]; people: Row[]; member: boolean; joined: Row[]; resets: Row[]; password: string; offline: boolean; google: boolean; sent: URL[]; asked: boolean; /** Saves a day, and then the answer gets lost. */ lost: boolean; /** The clock for hidden plans, for tests that stop the one of the page. */ now: Date | null; /** When a message is sent, for a stand-in that runs on real time. */ stamp?: () => string; /** What was uploaded, by its path. Bytes are null when the browser hid them from the test. */ files: Map<string, { type: string; size: number; got: number; bytes: Buffer | null }> } & Record<Results, Row[]>;
const RESULTS = ['workout_parts', 'part_logs', 'set_logs', 'feedback', 'best_lifts', 'teams', 'team_members', 'messages', 'message_reads', 'settings', 'intake', 'coach_notes', 'own_days', 'templates', 'publish_rules', 'labels', 'label_people', 'titled_notes', 'records', 'cheers', 'program_starts', 'phases', 'media', 'team_messages', 'team_reads'] as const;
type Results = (typeof RESULTS)[number];

export async function serve(page: Page, role: 'coach' | 'client', member = true): Promise<State> {
  const now = new Date().toISOString();
  const named = (id: string, name: string, kind: string, equipment: string, synonyms: string[] = []): Row => ({
    id, name, kind, equipment, synonyms, measure: 'weight_reps', muscles: ['quadriceps', 'glutes'], instructions: `Stand tall.\nMove with control.`, archived_at: null,
  });
  const state: State = {
    group: { name: "Ana's coaching", color: null, icon: null },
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
    program_starts: [],
    phases: [],
    media: [],
    team_messages: [],
    team_reads: [],
    files: new Map(),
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
    const open = [p.team_id ?? null, ...((p.also_teams ?? []) as string[])].every((team) =>
      parts().some((x) => x.id !== p.id && !x.start_id && x.day === p.day && x.user_id === (p.user_id ?? null) && (x.team_id === team || (team && x.also_teams?.includes(String(team)))) && !isLater(x)));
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
  const sameWork = (a: Row, b: Row) => isSameWork({ ...a, items: [] } as unknown as Part, { ...b, items: [] } as unknown as Part);
  const versionOf = (l: Row) => ({ version: String(l.version ?? MAIN), version_name: (l.version_name ?? null) as string | null });
  const sameVersion = (a: Row, b: Row) => versionOf(a).version === versionOf(b).version || (a.version_name && String(a.version_name).toLowerCase() === String(b.version_name).toLowerCase());
  const teamsOf = (p: Row) => [p.team_id ?? null, ...((p.also_teams ?? []) as string[])];
  /** Everyone who did a shared section, as the database ranks them: each version on its own. */
  const ranking = (part: unknown) => {
    const p = parts().find((x) => x.id === part && !x.user_id && canRank(x.score) && (role === 'coach' || !isLater(x)));
    if (!p || !canRank(p.score)) return [];
    const rows = state.part_logs.filter((l) => l.part_id === p.id && countedOf(l) === p.score).flatMap((l) => {
      const who = state.people.find((x) => x.user_id === l.user_id);
      const earlier = state.part_logs.filter((b) => b.user_id === l.user_id && String(b.day) < String(l.day) && countedOf(b) === p.score && sameVersion(b, l)).toSorted((a, b) => String(b.day).localeCompare(String(a.day)))
        .find((b) => state.workout_parts.some((q) => q.id === b.part_id && !q.user_id && (role === 'coach' || l.user_id === 'user-1' || (!isLater(q) && isFor(q as unknown as Part, 'user-1', teams()))) && teamsOf(q).some((t) => teamsOf(p as unknown as Row).includes(t)) && sameWork(q, p as unknown as Row)));
      const cheers = state.cheers.filter((c) => c.part_id === p.id && c.user_id === l.user_id);
      return who ? [{ user_id: String(who.user_id), name: String(who.name), level: Number(who.level), ...resultOf(l), ...versionOf(l), score: p.score, before: earlier ? resultOf(earlier) : null, cheers: cheers.length, cheered: cheers.some((c) => c.from_id === 'user-1') }] : [];
    });
    return [...new Set(rows.map((r) => r.version))].sort().flatMap((v) => inPlaces(p.score as Exclude<typeof p.score, 'done'>, p.better, rows.filter((r) => r.version === v))).map(({ score: _score, ...r }) => r);
  };
  /** Each of the two fills in the other, as a trigger does. */
  const inStep = (row: Row, sent: Row) => {
    const slots = (row.slots ?? []) as string[];
    if (sent.slots) row.days = [...new Set(slots.map((s) => Number(s[0])))].sort();
    else if (sent.days) row.slots = (sent.days as number[]).flatMap((d) => { const own = slots.filter((s) => s.startsWith(String(d))); return own.length ? own : [String(d)]; }).sort();
  };
  /** A program that was given, with what it is and nothing about its days. */
  const given = (s: Row) => {
    const t = state.templates.find((x) => x.id === s.program_id)!;
    const { id, user_id, program_id, first_day, stopped_on, given_at } = s;
    return { id, user_id, program_id, name: s.name ?? t.name, level: t.level ?? '', length: s.length ?? t.length, days_a_week: t.days_a_week ?? null, minutes: t.minutes ?? null, sections: (t.parts as Row[]).length, first_day, stopped_on, given_at };
  };
  const same = (user_id: unknown, program_id: unknown, first: unknown) => state.program_starts.find((s) => s.user_id === user_id && s.program_id === program_id && s.first_day === first && !s.stopped_on);
  /** Gives a program, once while it waits. */
  const hand = (user_id: unknown, program_id: unknown): Row => {
    const old = same(user_id, program_id, null);
    const row = old ?? { id: crypto.randomUUID(), workspace_id: 'ws-1', user_id, program_id, first_day: null, name: null, length: null, stopped_on: null, given_at: new Date().toISOString() };
    if (!old) state.program_starts.push(row);
    return row;
  };
  /** Copies the days into the plan of the person. Returns what went wrong, or nothing. */
  const begin = (s: Row, first: string): string | null => {
    if (s.first_day) return null;
    const t = state.templates.find((x) => x.id === s.program_id)!;
    if (role === 'client' && first < today()) return 'day_passed';
    if (!(t.parts as Row[]).length) return 'program_empty';
    if (same(s.user_id, s.program_id, first)) return 'already_started';
    Object.assign(s, { first_day: first, name: t.name, length: t.length });
    const next = (day: string) => Math.max(0, ...parts().filter((p) => p.day === day).map((p) => p.position)) + 1;
    for (const { id, draft } of spread(t.parts as Loose[], [{ user_id: String(s.user_id), team_id: null }], first, { next, own: () => false }))
      state.workout_parts.push({ ...draft, id, workspace_id: 'ws-1', start_id: s.id, visible_from: null, archived_at: null });
    return null;
  };
  /** A plan that was only for an invite goes away with it. */
  const withdrawn = (program: unknown) => state.templates.filter((t) => t.id === program && t.personal && !state.invites.some((i) => i.program_id === t.id) && !state.program_starts.some((s) => s.program_id === t.id)).forEach((t) => { t.archived_at = now; });
  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({ status, json: body, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
  /** What a function of the database answers when it raises an error by name. */
  const refuse = (route: Route, message: string) => json(route, { code: message === 'not_allowed' ? '42501' : 'P0001', message }, 400);
  /** What a client may read of the chats and the pictures, and a coach all of it. */
  const inTeam = (team: unknown) => role === 'coach' || state.team_members.some((m) => m.team_id === team && m.user_id === 'user-1');
  const seesMedia = (m: Row) => role === 'coach' || (m.message_id ? state.messages.some((x) => x.id === m.message_id && x.client_id === 'user-1') : parts().some((p) => p.media?.includes(String(m.id)) && !isLater(p) && isTheirs(p, 'user-1')));
  /** The files of Supabase: uploads in pieces, and addresses that open them. */
  const storage = (route: Route, path: string) => {
    const req = route.request();
    const headers = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'location, upload-offset, content-range' };
    const asked = req.headers();
    // The look of the group. Only its coach sends the files, and everyone can open them.
    if (path.startsWith('/storage/v1/object/public/phone/')) {
      const file = state.files.get(path.replace('/storage/v1/object/public/', ''));
      return file?.bytes ? route.fulfill({ status: 200, contentType: file.type, headers, body: file.bytes }) : route.fulfill({ status: 400, headers, body: 'not found' });
    }
    if (path.startsWith('/storage/v1/object/phone/')) {
      const name = path.replace('/storage/v1/object/', '');
      if (role !== 'coach' || (state.files.has(name) && asked['x-upsert'] !== 'true')) return json(route, { message: 'refused' }, 400);
      const bytes = req.postDataBuffer()!;
      state.files.set(name, { type: asked['content-type']!, size: bytes.length, got: bytes.length, bytes });
      return json(route, { Id: name, Key: name });
    }
    if (path === '/storage/v1/upload/resumable') {
      const about = Object.fromEntries(asked['upload-metadata']!.split(',').map((m) => m.split(' ')).map(([k, v]) => [k, Buffer.from(v!, 'base64').toString()]));
      const row = state.media.find((m) => m.path === about.objectName && !m.arrived);
      const size = Number(asked['upload-length']);
      if (!row || size > 50 * 1024 * 1024) return route.fulfill({ status: row ? 413 : 403, headers, body: 'refused' });
      state.files.set(about.objectName, { type: about.contentType, size, got: 0, bytes: null });
      return route.fulfill({ status: 201, headers: { ...headers, location: `resumable/${encodeURIComponent(about.objectName)}` } });
    }
    if (path.startsWith('/storage/v1/upload/resumable/')) {
      const file = state.files.get(decodeURIComponent(path.split('/').at(-1)!));
      if (!file) return route.fulfill({ status: 404, headers });
      if (req.method() === 'PATCH') {
        // A browser under test can hide the bytes of a file someone picked. Then only the count is right.
        const piece = req.postDataBuffer();
        if (piece?.length) file.bytes = Buffer.concat([file.bytes ?? Buffer.alloc(0), piece]);
        file.got = Math.min(file.size, file.got + (piece?.length || 6 * 1024 * 1024));
      }
      return route.fulfill({ status: req.method() === 'PATCH' ? 204 : 200, headers: { ...headers, 'upload-offset': String(file.got) } });
    }
    if (req.method() === 'POST') return json(route, (req.postDataJSON() as { paths: string[] }).paths.map((p) => (state.media.some((m) => m.path === p && seesMedia(m)) ? { path: p, signedURL: `/object/sign/media/${p}?token=t`, error: null } : { path: p, signedURL: null, error: 'Either the object does not exist or you do not have access to it' })));
    const name = decodeURIComponent(path.replace('/storage/v1/object/sign/media/', ''));
    const row = state.media.find((m) => m.path === name);
    if (!row) return route.fulfill({ status: 400, headers, body: 'not found' });
    const file = state.files.get(name);
    const video = row.kind === 'video';
    const [body, contentType] = file?.bytes ? [file.bytes, file.type] : video ? [CLIP, 'video/webm'] : [drawing(String(row.name)), 'image/svg+xml'];
    // Phones play a video only when they can ask for a part of it.
    const range = /^bytes=(\d+)-(\d*)$/.exec(asked.range ?? '');
    if (!range) return route.fulfill({ status: 200, contentType, headers: { ...headers, 'accept-ranges': 'bytes' }, body });
    const [from, to] = [Number(range[1]), Math.min(body.length - 1, Number(range[2] || body.length - 1))];
    return route.fulfill({ status: 206, contentType, headers: { ...headers, 'accept-ranges': 'bytes', 'content-range': `bytes ${from}-${to}/${body.length}` }, body: body.subarray(from, to + 1) });
  };
  const inTwoWeeks = () => new Date(Date.now() + 14 * 86_400_000).toISOString();

  page.on('pageerror', (e) => { throw e; });
  page.on('console', (m) => { if (m.type() === 'error' && /TypeError|ReferenceError|React/.test(m.text())) throw new Error(m.text()); });
  await page.route('https://i.ytimg.com/**', (r) => r.fulfill({ body: PIXEL, contentType: 'image/gif' }));
  await page.route('https://www.youtube-nocookie.com/**', (r) => r.fulfill({ body: '<body>player</body>', contentType: 'text/html' }));
  // vercel.json sends these to the storage.
  await page.route(/^http:\/\/localhost:\d+\/phone\//, (route) => storage(route, `/storage/v1/object/public${new URL(route.request().url()).pathname}`));
  await page.route('https://*.supabase.co/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const method = req.method();
    if (method === 'OPTIONS') return json(route, {});
    if (state.offline) return route.abort('internetdisconnected');
    const path = url.pathname;
    if (path.startsWith('/storage/v1/')) return storage(route, path);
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
    if (path === '/rest/v1/rpc/invite_preview') return json(route, body.token === 'f'.repeat(64) ? [{ workspace_name: state.group.name, icon: state.group.icon && `ws-1/${state.group.icon}`, person: 'Mihai', role: 'client' }] : body.token === 'c'.repeat(64) ? [{ workspace_name: state.group.name, icon: state.group.icon && `ws-1/${state.group.icon}`, person: 'Leo', role: 'coach' }] : []);
    if (path === '/functions/v1/reset-password') {
      state.resets.push(body);
      state.password = String(body.password);
      return json(route, { ok: true });
    }
    if (path === '/rest/v1/rpc/save_look') {
      if (role !== 'coach') return json(route, { code: '42501', message: 'not_allowed' }, 403);
      Object.assign(state.group, { name: body.called, color: body.tint, icon: body.picture });
      return json(route, null);
    }
    if (path === '/rest/v1/rpc/create_password_reset') return json(route, 'b'.repeat(64));
    if (path === '/rest/v1/rpc/password_reset_preview') return json(route, body.token === 'b'.repeat(64) ? [{ person: 'Mihai', email: 'mihai@example.com' }] : []);
    if (path === '/rest/v1/rpc/accept_invite') {
      state.member = true;
      // Tests that wait for a plan put the token of the link on the invite.
      const used = state.invites.find((i) => i.token === body.token);
      state.invites = state.invites.filter((i) => i !== used);
      if (used?.team_id) state.team_members.push({ workspace_id: 'ws-1', team_id: used.team_id, user_id: 'user-1' });
      if (used?.program_id) hand('user-1', used.program_id);
      return json(route, 'ws-1');
    }
    if (path === '/functions/v1/notify') return json(route, { ok: true });
    if (path === '/rest/v1/rpc/ranking') return json(route, ranking(body.part));
    if (path === '/rest/v1/rpc/benchmark_results') {
      const linked = state.workout_parts.filter((p) => p.benchmark);
      return json(route, state.part_logs.toSorted((a, b) => String(a.day).localeCompare(String(b.day))).flatMap((l) => {
        const p = state.workout_parts.find((x) => x.id === l.part_id);
        const benchmark = p?.benchmark ?? linked.find((q) => p && q.score === p.score && sameWork(q, p))?.benchmark ?? null;
        const mine = body.person ? l.user_id === body.person : role === 'coach' || l.user_id === 'user-1';
        return p && mine && countedOf(l) === p.score && (benchmark || p.kind === 'test') ? [{ user_id: l.user_id, benchmark, name: p.name, score: p.score, better: p.better ?? null, day: l.day, part_id: p.id, ...resultOf(l), ...versionOf(l) }] : [];
      }));
    }
    if (path === '/rest/v1/rpc/cheer') {
      state.cheers = state.cheers.filter((c) => !(c.part_id === body.part && c.user_id === body.person && c.from_id === 'user-1'));
      if (body.on) state.cheers.push({ part_id: body.part, user_id: body.person, from_id: 'user-1' });
      return json(route, null);
    }
    if (path === '/rest/v1/rpc/save_day') {
      const hidden = (p: Row, on: boolean) => (p.archived_at = on ? now : null);
      const goes = (body.parts as Row[]).filter((p) => state.workout_parts.some((x) => x.id === p.id && x.day !== p.day));
      if ([...state.part_logs, ...state.set_logs].some((l) => goes.some((p) => p.id === l.part_id))) return json(route, { code: 'P0001', message: 'already_logged', details: 'moved' }, 400);
      if (body.own === 'on') state.own_days.push({ workspace_id: 'ws-1', user_id: body.person, day: body.on_day });
      if (body.own === 'off') {
        state.own_days = state.own_days.filter((o) => o.user_id !== body.person || o.day !== body.on_day);
        state.workout_parts.filter((p) => p.own_day && p.user_id === body.person && p.day === body.on_day).forEach((p) => hidden(p, true));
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
    if (path === '/rest/v1/rpc/finish_media') {
      const m = state.media.find((x) => x.id === body.item);
      const file = state.files.get(String(m?.path));
      if (!m || !file || file.got < file.size) return refuse(route, m ? 'not_arrived' : 'not_allowed');
      m.arrived = true;
      return json(route, null);
    }
    if (path === '/rest/v1/rpc/media_uses') {
      const has = (p: { media?: unknown }) => ((p.media ?? []) as unknown[]).includes(body.item);
      return json(route, [
        ...parts().filter(has).map((p) => ({ id: p.id, kind: 'plan', name: p.name, day: p.day, user_id: p.user_id, team_id: p.team_id })).sort((a, b) => b.day.localeCompare(a.day)),
        ...state.templates.filter((t) => !t.archived_at && (t.parts as Row[]).some(has)).map((t) => ({ id: t.id, kind: t.kind, name: t.name, day: null, user_id: null, team_id: null })),
      ]);
    }
    if (path === '/rest/v1/rpc/team_sizes') return json(route, state.teams.filter((t) => t.chat && !t.archived_at && inTeam(t.id)).map((t) => ({ team_id: t.id, people: state.team_members.filter((m) => m.team_id === t.id && !(m.user_id === 'user-1' ? role === 'coach' : state.people.some((p) => p.user_id === m.user_id && p.role === 'coach'))).length })));
    if (path === '/rest/v1/rpc/create_invite') {
      state.invites.push({ id: `i${state.invites.length + 1}`, name: body.person, role: body.role ?? 'client', expires_at: inTwoWeeks(), program_id: body.program ?? null, team_id: body.team ?? null, token: 'a'.repeat(64) });
      return json(route, 'a'.repeat(64));
    }
    if (path === '/rest/v1/rpc/renew_invite') {
      Object.assign(state.invites.find((i) => i.id === body.invite)!, { expires_at: inTwoWeeks(), token: 'a'.repeat(64) });
      return json(route, 'a'.repeat(64));
    }
    if (path === '/rest/v1/rpc/programs_of') return json(route, state.program_starts.filter((s) => (!body.person || s.user_id === body.person) && (role === 'coach' || s.user_id === 'user-1')).map(given));
    if (path === '/rest/v1/rpc/start_program') {
      const s = state.program_starts.find((x) => x.id === body.start && (role === 'coach' || x.user_id === 'user-1'));
      const wrong = s ? begin(s, String(body.first)) : 'not_allowed';
      return wrong ? refuse(route, wrong) : json(route, s!.first_day);
    }
    if (path === '/rest/v1/rpc/give_program') {
      const all: Row[] = [];
      for (const person of body.people as string[]) {
        const s = (body.first ? same(person, body.program, body.first) : null) ?? hand(person, body.program);
        const wrong = body.first ? begin(s, String(body.first)) : null;
        if (wrong) return refuse(route, wrong);
        all.push({ person, start: s.id });
      }
      return json(route, all);
    }
    if (path === '/rest/v1/rpc/stop_program') {
      const s = state.program_starts.find((x) => x.id === body.start)!;
      if (s.first_day && !s.stopped_on) {
        s.stopped_on = body.from_day;
        const done = new Set([...state.part_logs, ...state.set_logs].map((l) => l.part_id));
        state.workout_parts.filter((p) => p.start_id === s.id && String(p.day) >= String(body.from_day) && !done.has(p.id)).forEach((p) => { p.archived_at = now; });
      }
      return json(route, null);
    }
    if (path === '/rest/v1/rpc/own_phases') return json(route, state.phases.filter((p) => p.user_id === 'user-1' || teams().some((t) => t.id === p.team_id && t.people.includes('user-1'))).map(({ weekly_load: _load, ...p }) => p));
    if (path === '/rest/v1/members') {
      if (method === 'PATCH') {
        const person = state.people.find((p) => p.user_id === url.searchParams.get('user_id')?.replace('eq.', ''))!;
        return give([Object.assign(person, body)]);
      }
      if (method === 'DELETE') {
        const at = state.people.findIndex((p) => p.user_id === url.searchParams.get('user_id')?.replace('eq.', '') && p.user_id !== 'user-1');
        return give(at < 0 ? [] : state.people.splice(at, 1));
      }
      if (url.searchParams.get('select')?.includes('workspaces')) return json(route, state.member ? [{ workspace_id: 'ws-1', role, name: state.people.find((p) => p.user_id === 'user-1' && p.role === role)?.name ?? 'Mihai', workspaces: { ...state.group, first_coach: role === 'coach' ? 'user-1' : 'coach', members: [{ user_id: role === 'coach' ? 'user-1' : 'coach', name: 'Ana', role: 'coach', joined_at: '2026-01-01T00:00:00Z' }, ...state.people.filter((p) => p.user_id !== 'user-1' && p.role === 'coach')] }, settings: state.settings[0] ?? null, intake: state.asked || state.intake.length ? { sent_at: now } : null }] : []);
      return json(route, state.people);
    }
    if (path === '/rest/v1/invites') {
      if (method === 'GET') return give(state.invites.map((i) => ({ role: 'client', team_id: null, ...i })));
      const hit = state.invites.filter((i) => i.id === id);
      const old = hit[0]?.program_id;
      if (method === 'DELETE') state.invites = state.invites.filter((i) => !hit.includes(i));
      if (method === 'PATCH') hit.forEach((i) => Object.assign(i, body));
      withdrawn(old);
      return give(hit);
    }
    const name = RESULTS.find((t) => path === `/rest/v1/${t}`);
    if (name) {
      if (role === 'client' && (name === 'templates' || name === 'phases')) return give([]);
      // Tests put bests straight into the state, without a history.
      if (['best_lifts', 'records', 'set_logs'].includes(name)) said();
      const rows = state[name];
      if (name === 'templates') rows.forEach((r) => { r.edits ??= 0; });
      const keys = url.searchParams.get('on_conflict')?.split(',');
      const test = (r: Row) =>
        [...url.searchParams].every(([k, v]) => {
          if (v === 'not.is.null') return (r[k] ?? null) !== null;
          const [, op, value = ''] = /^(eq|gte|lte|is|in)\.(.*)$/.exec(v) ?? [];
          if (!op) return true;
          const own = String(r[k] ?? (k === 'personal' ? false : null));
          return op === 'eq' || op === 'is' ? own === value : op === 'in' ? value.slice(1, -1).split(',').includes(own) : op === 'gte' ? own >= value : own <= value;
        });
      if (method === 'POST') {
        const sent = (Array.isArray(body) ? body : [body]) as Row[];
        if (name === 'phases' && sent.some((p) => overlaps(rows as unknown as Phase[], p as unknown as Phase))) return refuse(route, 'phase_overlaps');
        // The ids of these come from the page, so a second try finds the first one.
        if ((name === 'media' || name === 'team_messages') && sent.some((b) => rows.some((r) => r.id === b.id))) return json(route, { code: '23505', message: 'duplicate key' }, 409);
        if (name === 'team_messages' && sent.some((b) => !state.teams.some((t) => t.id === b.team_id && t.chat && !t.archived_at) || !inTeam(b.team_id))) return json(route, { code: '42501', message: 'new row violates row-level security policy' }, 403);
        const made: Row[] = sent.map((b, i) => ({ id: `${name}-${rows.length + i}`, archived_at: null, ...(name === 'messages' ? { created_at: state.stamp?.() ?? '2026-12-30T10:00:00Z', part_id: null } : {}), ...(name === 'titled_notes' ? { created_at: now } : {}), ...(name === 'team_messages' ? { created_at: (state.now ?? new Date()).toISOString(), sender_name: role === 'coach' ? 'Ana' : 'Mihai' } : {}), ...(name === 'media' ? { message_id: null, url: null, type: null, size: null, seconds: null, arrived: false, created_at: new Date().toISOString(), path: b.kind === 'link' ? null : `${String(b.workspace_id)}/${String(b.id)}` } : {}), ...(name === 'templates' ? { level: '', days_a_week: null, minutes: null, personal: false, tags: [] } : {}), ...b }));
        for (const [i, m] of (made as Row[]).entries()) {
          const old = keys ? rows.findIndex((r) => keys.every((k) => r[k] === m[k])) : -1;
          // What was logged later stays.
          const at = ({ part_logs: 'done_at', set_logs: 'done_at', feedback: 'sent_at', best_lifts: 'updated_at' } as Record<string, string>)[name];
          if (old >= 0 && at && Date.parse(String(rows[old]![at])) > Date.parse(String(m[at]))) continue;
          if (old >= 0) Object.assign(rows[old]!, sent[i]);
          else {
            if (name === 'workout_parts') place(m);
            if (name === 'intake') Object.assign(m, { goal: '', goal_day: null, days: [], slots: [], hurts: '', equipment: [], ...m });
            rows.push(m);
          }
          if (name === 'intake') inStep(old >= 0 ? rows[old]! : m, sent[i]!);
        }
        if (name === 'publish_rules' || name === 'team_members') recount();
        if (name === 'set_logs') tested(made);
        if (name === 'best_lifts') said();
        if (name === 'records') { made.forEach((m) => Object.assign(m, { part_id: null, item_id: null, set_no: null, set_best: false, created_at: new Date().toISOString() })); made.forEach(follow); }
        return json(route, single ? made[0] : made, 201);
      }
      if (['messages', 'team_messages', 'media'].includes(name)) rows.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
      // Results can bring the part they belong to.
      if (name === 'part_logs' && url.searchParams.get('select')?.includes('workout_parts')) {
        const asks = (k: string) => url.searchParams.get(k) ?? '';
        const of = (r: Row) => state.workout_parts.find((p) => p.id === r.part_id);
        const same = (r: Row) => ['name', 'kind', 'benchmark'].every((k) => !asks(`workout_parts.${k}`) || asks(`workout_parts.${k}`) === `eq.${String(of(r)?.[k])}` || asks(`workout_parts.${k}`).toLowerCase() === `ilike.${String(of(r)?.[k]).toLowerCase()}`);
        const before = asks('day').replace('lt.', '') || '9999';
        const found = rows.filter((r) => of(r) && same(r) && asks('user_id') === `eq.${String(r.user_id)}` && String(r.day) < before && (!asks('seconds') || r.seconds));
        return give(found.map((r) => ({ ...r, workout_parts: of(r) })).sort((a: Row, b: Row) => String(b.day).localeCompare(String(a.day))));
      }
      const hit = rows.filter((r) => test(r) && (method !== 'DELETE' || name !== 'program_starts' || !r.first_day) && (name !== 'workout_parts' || role === 'coach' || !isLater(r)) && (name !== 'media' || seesMedia(r)) && (name !== 'team_messages' || inTeam(r.team_id)));
      // What a deleted team shares goes to the next team.
      if (method === 'PATCH' && name === 'teams' && body.archived_at) hit.forEach((t) => state.workout_parts.filter((p) => p.team_id === t.id).forEach((p) => {
        const others = (p.also_teams ?? []) as unknown[];
        const next = others.find((o) => state.teams.some((x) => x.id === o && !x.archived_at));
        if (next) Object.assign(p, { team_id: next, also_teams: [...others.filter((o) => o !== next), t.id] });
      }));
      if (method === 'PATCH') hit.forEach((r) => {
        const moved = name === 'workout_parts' && body.day && body.day !== r.day;
        Object.assign(r, body);
        if (name === 'templates' && !('archived_at' in body)) r.edits = Number(r.edits) + 1;
        if (moved) place(r);
      });
      if (method === 'DELETE') hit.forEach((r) => rows.splice(rows.indexOf(r), 1));
      if (method === 'DELETE' && name === 'media') state.workout_parts.forEach((p) => { if (p.media) p.media = (p.media as string[]).filter((m) => !hit.some((h) => h.id === m)); });
      if (method === 'DELETE' && name === 'records') hit.forEach(follow);
      if (method === 'DELETE' && name === 'set_logs') tested(hit, true);
      if ((method === 'DELETE' && (name === 'publish_rules' || name === 'team_members')) || (method === 'PATCH' && name === 'teams' && 'archived_at' in body)) recount();
      if (method === 'DELETE' && name === 'labels') state.label_people = state.label_people.filter((l) => !hit.some((h) => h.id === l.label_id));
      // Only talks are read in pages here.
      const [skip, most] = ['offset', 'limit'].map((k) => Number(url.searchParams.get(k) ?? 0));
      return give(name === 'messages' || name === 'team_messages' ? hit.slice(skip, skip! + (most || hit.length)) : hit);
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
