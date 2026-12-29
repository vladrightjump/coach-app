import { describe, expect, it, vi } from 'vitest';
import { addDays, isDay, monday, weekName, weekOf } from '../src/lib/days.ts';
import { apply, type Op, type Result } from '../src/lib/outbox.ts';
import { allSame, amountOf, effortHint, history, isLogged, itemFrom, loadsOf, parseLine, isEmpty, prescription, sameOf, setsOf, setTarget, target, titleOf, typedSets, withoutOldPlan, withPlan, withSame, type Item, type PlanSet, type PartDraft, type SetLog, unitsOf, usualUnit, withUnit } from '../src/lib/workout.ts';
import { stateOf, type Week } from '../src/lib/needs.ts';
import type { Exercise } from '../src/lib/types.ts';

const set = (reps: string, by: PlanSet['by'], load: number | null, warm?: boolean): PlanSet => ({ reps, by, load, ...(warm ? { warm } : {}) });

describe('days', () => {
  it('starts weeks on Monday and crosses years', () => {
    expect(monday('2027-01-03')).toBe('2026-12-28');
    expect(weekOf('2026-12-30').at(-1)).toBe('2027-01-03');
    expect(addDays('2026-03-28', 2)).toBe('2026-03-30');
    expect(weekName('2027-01-13')).toBe('11 to 17 January');
    expect(weekName('2026-12-30')).toBe('28 Dec to 3 Jan');
  });
  it('knows a real day', () => {
    expect(isDay('2026-02-28')).toBe(true);
    expect(isDay('2026-02-31')).toBe(false);
    expect(isDay(5)).toBe(false);
  });
});

describe('reading a typed line', () => {
  it.each([
    ['back squat 5x5 80%', { query: 'back squat', sets: 5, reps: '5', pct: 80, kg: null }],
    ['5 x 5 back squat @ 80%', { query: 'back squat', sets: 5, reps: '5', pct: 80, kg: null }],
    ['bench press 3x8-10 at 62,5 kg', { query: 'bench press', sets: 3, reps: '8-10', pct: null, kg: 62.5 }],
    ['sled push 4x25m 100kg', { query: 'sled push', sets: 4, reps: '25 m', pct: null, kg: 100 }],
    ['plank 3x30s', { query: 'plank', sets: 3, reps: '30 s', pct: null, kg: null }],
    ['thruster 21-15-9 43kg', { query: 'thruster', sets: null, reps: '21-15-9', pct: null, kg: 43 }],
    ['wall ball', { query: 'wall ball', sets: null, reps: null, pct: null, kg: null }],
    ['90 90 hamstring', { query: '90 90 hamstring', sets: null, reps: null, pct: null, kg: null }],
    ['back squat 5@60% 3@75% 1@rpe8', { query: 'back squat', sets: 3, reps: '5', pct: null, kg: null, plan: [set('5', 'pct', 60), set('3', 'pct', 75), set('1', 'rpe', 8)] }],
    ['bench 2x5@80kg, 3 rir 2', { query: 'bench', sets: 3, reps: '5', pct: null, kg: null, plan: [set('5', 'kg', 80), set('5', 'kg', 80), set('3', 'rir', 2)] }],
    ['squat 5x5@80%', { query: 'squat', sets: 5, reps: '5', pct: 80, kg: null }],
    ['squat 5@60% 3@200%', { query: 'squat 5 3@200%', sets: null, reps: null, pct: 60, kg: null }],
    ['squat 200%', { query: 'squat 200%', sets: null, reps: null, pct: null, kg: null }],
  ])('%s', (text, line) => expect(parseLine(text)).toEqual(line));
});

describe('names of sections', () => {
  const squat = { id: 'a', exercise_id: 'e', name: 'Back Squat', sets: 5, reps: '5', pct: 80, kg: null, rest: null };
  const part = (more: Partial<PartDraft>): PartDraft => ({ user_id: null, team_id: null, day: '2026-12-30', position: 1, kind: 'strength', name: '', note: '', minutes: 20, score: 'done', format: null, items: [squat], own_day: false, ...more });
  it.each([
    ['its kind', {}, 'Strength'],
    ['its kind when it was called after its first exercise', { name: 'Back Squat' }, 'Strength'],
    ['the name the coach gave', { name: ' Heavy day ' }, 'Heavy day'],
    // Times are compared by name.
    ['the old name when people log a time', { name: 'Back Squat', score: 'time' as const }, 'Back Squat'],
  ])('are %s', (_, more, title) => expect(titleOf(part(more))).toBe(title));
  it('count as content only when a coach gave them', () => {
    expect(isEmpty(part({ items: [], name: 'Strength' }))).toBe(true);
    expect(isEmpty(part({ items: [], name: 'Heavy day' }))).toBe(false);
    expect(isEmpty(part({ items: [], note: 'Rest' }))).toBe(false);
  });
});

describe('loads', () => {
  const item: Item = { ...itemFrom({ id: 'e', name: 'Back Squat', measure: 'weight_reps' }, parseLine('back squat 5x5 80%')), id: 'i' };
  it('turns a percentage into plates for each person', () => {
    expect(target(item, 101)).toBe(80);
    expect(target(item, undefined)).toBeNull();
    expect(prescription(item, 101)).toBe('5 × 5 at 80 kg');
    expect(prescription(item)).toBe('5 × 5 at 80%');
  });
  it('leaves out what is not set', () => {
    expect(prescription(itemFrom({ id: 'e', name: 'Run', measure: 'distance_time' }, parseLine('run')))).toBe('');
  });
  it('counts in reps, distance, time or calories', () => {
    expect(['500 m', '8-10', '20 cal', '1:30 min', 'max', ''].map(amountOf).map((a) => [a.amount, a.unit])).toEqual([['500', 'm'], ['8-10', 'reps'], ['20', 'cal'], ['1:30', 'min'], ['max', null], ['', null]]);
    expect([withUnit('500', 'm'), withUnit('8', 'reps'), withUnit('max', 'm'), withUnit('5 km', 'm'), withUnit('', 'm')]).toEqual(['500 m', '8', 'max', '5 km', '']);
    expect([usualUnit({ measure: 'distance_time' }, 'engine'), usualUnit({ measure: 'distance_time' }, 'cooldown'), usualUnit({ measure: 'time' }, 'easy'), usualUnit({ measure: 'reps' }, 'engine')]).toEqual(['m', 'min', 's', 'reps']);
    expect(['run 5 km', 'bike 20 cals', 'row 5x500m', 'easy run 10 minutes', 'ski 4x30 sec', 'run 1.5km', 'run 4,000 m'].map(parseLine).map((l) => [l.query, l.sets, l.reps])).toEqual([['run', null, '5000 m'], ['bike', null, '20 cal'], ['row', 5, '500 m'], ['easy run', null, '10 min'], ['ski', 4, '30 s'], ['run', null, '1500 m'], ['run', null, '4000 m']]);
    expect(amountOf('1,5-2 km')).toEqual({ amount: '1500-2000', unit: 'm' });
    expect(unitsOf({ measure: 'distance_time' })).toEqual(['m', 'min', 's', 'cal']);
    expect(itemFrom({ id: 'e', name: 'Row', measure: 'distance_time' }, parseLine('row 5x500')).reps).toBe('500 m');
    const kb = { measure: 'weight_reps' } as Exercise;
    expect([isLogged({ ...item, reps: '1 min' }, kb), isLogged(item, kb), isLogged({ ...item, reps: '25 m' }, { measure: 'distance_time' } as Exercise)]).toEqual([false, true, false]);
  });
  it('offers the weights that fit an exercise', () => {
    const loads = (measure: Exercise['measure'], equipment: string, kg: number | null = null, kind: Exercise['kind'] = 'strength') => loadsOf({ ...item, pct: null, kg }, { kind, measure, equipment });
    expect(loads('weight_reps', 'barbell')).toEqual(['pct', 'kg']);
    expect(loads('weight_reps', '')).toEqual(['pct', 'kg', 'body']);
    expect(loads('reps', '')).toEqual(['kg', 'body']);
    expect(loads('reps', 'medicine ball')).toEqual(['kg']);
    expect(loads('distance_time', 'sled')).toEqual(['kg']);
    expect(loads('distance_time', '')).toEqual([]);
    expect(loads('time', '')).toEqual(['kg', 'body']);
    expect(loads('time', '', null, 'warm_up')).toEqual([]);
    expect(loads('distance_time', '', 10)).toEqual(['kg']);
  });
  it('keeps the best set of each day', () => {
    const s = (day: string, kg: number, reps: number) => ({ exercise_id: 'e', day, kg, reps }) as SetLog;
    expect(history([s('2026-12-28', 80, 5), s('2026-12-21', 75, 5), s('2026-12-28', 82.5, 3)], 'e')).toEqual([
      { day: '2026-12-21', kg: 75, reps: 5, planned: null },
      { day: '2026-12-28', kg: 82.5, reps: 3, planned: null },
    ]);
  });
});

describe('a plan for each set', () => {
  const squat: Item = { id: 'i', exercise_id: 'e', name: 'Back Squat', sets: 5, reps: '5', pct: 80, kg: null, rest: 120 };
  const wave = withPlan(squat, [set('5', 'pct', 40, true), set('5', 'pct', 60), set('3', 'pct', 75), set('1', 'rpe', 8), set('1', 'rpe', 8)]);
  it('is told in one line, with the weights once the best is known', () => {
    expect(prescription(wave)).toBe('Warm-up 5 at 40%, then 5 at 60%, 3 at 75%, 2 × 1 at RPE 8');
    expect(prescription(wave, 100)).toBe('Warm-up 5 at 40 kg, then 5 at 60 kg, 3 at 75 kg, 2 × 1 at RPE 8');
    expect(target(wave, 100)).toBeNull();
    expect(prescription(withPlan(squat, [set('5', 'body', 50), set('', null, null), set('8', null, null)]), undefined, 'kg', 81)).toBe('5 at 40 kg, 1 set, 8 reps');
  });
  it('gives each set its own weight, and none where only the feeling counts', () => {
    expect(wave.plan!.map((s) => setTarget(s, 100))).toEqual([40, 60, 75, null, null]);
    expect(setTarget(set('5', 'body', 50), 100)).toBeNull();
    expect([effortHint(set('1', 'rpe', 8)), effortHint(set('1', 'rir', 0)), effortHint(set('5', 'pct', 80))]).toEqual(['Stop when you could do 2 more', 'Nothing left at the end', '']);
  });
  it('is summed up for older copies of the app', () => {
    expect(wave).toMatchObject({ sets: 5, reps: '5-5-3-1-1', pct: null, kg: null, rest: 120 });
    expect(isLogged(wave, { measure: 'weight_reps' } as Exercise)).toBe(true);
    expect(isLogged(withPlan(squat, [set('30 s', null, null)]), { measure: 'reps' } as Exercise)).toBe(false);
  });
  it('comes from equal sets and goes back to them', () => {
    expect(setsOf(squat)).toEqual(Array.from({ length: 5 }, () => set('5', 'pct', 80)));
    expect(allSame(withPlan(squat, setsOf(squat)))).toEqual(squat);
    expect(allSame(wave)).toEqual({ ...squat, sets: 4, pct: 60 });
    // How hard it feels only fits sets one by one.
    expect(allSame(withPlan(squat, [set('5', 'rpe', 8), set('3', 'pct', 80)])).plan).toEqual([set('5', 'rpe', 8), set('5', 'rpe', 8)]);
  });
  it('fits on one line when the sets are the same, also when only the feeling counts', () => {
    expect(sameOf(squat)).toEqual({ sets: 5, reps: '5', by: 'pct', load: 80 });
    expect(sameOf(wave)).toBeNull();
    const hard = withSame(squat, { sets: 3, reps: '5', by: 'rpe', load: 8 });
    expect(hard).toMatchObject({ sets: 3, reps: '5', pct: null, kg: null, plan: [set('5', 'rpe', 8), set('5', 'rpe', 8), set('5', 'rpe', 8)] });
    expect(prescription(hard)).toBe('3 × 5 at RPE 8');
    expect(sameOf(withSame(hard, { ...sameOf(hard)!, sets: null }))).toEqual({ sets: null, reps: '5', by: 'rpe', load: 8 });
    expect(withSame(hard, { sets: 5, reps: '5', by: 'pct', load: 80 })).toEqual(squat);
  });
  it('can be typed right into the exercise', () => {
    expect(typedSets(squat, '5@60% 3@75% 1@RPE8')).toEqual(withPlan(squat, [set('5', 'pct', 60), set('3', 'pct', 75), set('1', 'rpe', 8)]));
    expect(typedSets({ ...squat, reps: '5@60%' }, '5@60%')).toEqual({ ...squat, pct: 60 });
    expect(typedSets(squat, '3x8 60 kg')).toEqual({ ...squat, sets: 3, reps: '8', pct: null, kg: 60 });
    // One amount without a number of sets is for all of them.
    expect(typedSets({ ...squat, sets: 4 }, '5@RPE8')).toEqual(withPlan(squat, Array.from({ length: 4 }, () => set('5', 'rpe', 8))));
    expect(typedSets({ ...squat, sets: 20 }, '5 rir 2')!.plan).toHaveLength(12);
    expect(typedSets({ ...squat, sets: 4 }, '1x5@RPE8')!.plan).toHaveLength(1);
    expect(['5', '8-10', '500 m', 'max', 'slow 5@60%'].map((t) => typedSets(squat, t))).toEqual([null, null, null, null, null]);
  });
  it('keeps counting in meters', () => {
    const row: Item = { ...squat, sets: 5, reps: '500 m', pct: null };
    expect(typedSets(row, '4x500', 'm')).toMatchObject({ sets: 4, reps: '500 m' });
    expect(typedSets(row, '500@RPE8 250@RPE9', 'm')!.plan!.map((s) => s.reps)).toEqual(['500 m', '250 m']);
    const found = itemFrom({ id: 'e', name: 'Row', measure: 'distance_time' }, parseLine('row 4x1000@RPE8'));
    expect(found).toMatchObject({ sets: 4, reps: '1000 m', plan: Array.from({ length: 4 }, () => set('1000 m', 'rpe', 8)) });
  });
  it('gives way when an older copy of the app changed the sum of it', () => {
    const { plan: _, ...sum } = wave;
    for (const change of [{ sets: 4 }, { reps: '5' }, { pct: 80 }, { kg: 60 }]) expect(withoutOldPlan({ ...wave, ...change })).toEqual({ ...sum, ...change });
    expect(withoutOldPlan({ ...wave, rest: 60 })).toEqual({ ...wave, rest: 60 });
    // The box for the sets was left empty, with a plan for one.
    const empty = withSame(squat, { sets: null, reps: '5', by: 'rpe', load: 8 });
    expect(withoutOldPlan(empty)).toBe(empty);
    expect(withoutOldPlan(squat)).toBe(squat);
  });
  it('does not count warm-up sets as off the plan', () => {
    const week = (set_no: number) => stateOf({ userId: 'm', joined: '2026-01-01T00:00:00Z', parts: [{ id: 'p', day: '2026-12-28', items: [wave] }], logs: [], sets: [{ part_id: 'p', item_id: 'i', set_no, day: '2026-12-28', kg: 80, planned_kg: 60, done_at: '2026-12-28T10:00:00Z' }], feedback: [], messages: [], reach: { last: '2027-01-10', due: null, plannedTo: null }, unit: 'kg' } as unknown as Week, '2026-12-28').text;
    expect([week(1), week(2)]).toEqual(['On plan', '20 kg over the plan']);
  });
});

describe('results waiting to be sent', async () => {
  process.env.VITE_SUPABASE_URL = 'http://localhost';
  const { Outbox } = await import('../src/lib/outbox.ts');
  const op = (set_no: number, kg: number, kind: Op['kind'] = 'save'): Op => ({ table: 'set_logs', kind, row: { part_id: 'p', user_id: 'u', item_id: 'i', set_no, kg } });
  const store = () => {
    const kept = new Map<string, string>();
    return { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
  };
  const settle = () => new Promise((r) => setTimeout(r, 5));

  it('keeps them without a connection, survives a restart and sends them in order', async () => {
    const disk = store();
    let answer: Result = 'later';
    const sent: unknown[] = [];
    const send = async (o: Op) => (answer === 'sent' && sent.push(o.row.kg), answer);
    const box = new Outbox(disk, 'x', send);
    box.add(op(1, 80));
    box.add(op(2, 80));
    box.add(op(2, 85));
    await settle();
    expect(box.waiting()).toHaveLength(2);
    const again = new Outbox(disk, 'x', send);
    answer = 'sent';
    await again.flush();
    expect(sent).toEqual([80, 85]);
    expect(new Outbox(disk, 'x', send).waiting()).toEqual([]);
  });
  it('keeps a change made while the old one is on its way', async () => {
    const sent: unknown[] = [];
    const box = new Outbox(store(), 'x', async (o) => { await settle(); sent.push(o.row.kg); return 'sent'; });
    box.add(op(1, 80));
    box.add(op(1, 90));
    await new Promise((r) => setTimeout(r, 40));
    expect(sent).toEqual([80, 90]);
    expect(box.waiting()).toEqual([]);
  });
  it('shares the list with other tabs', async () => {
    const disk = store();
    const sent: unknown[] = [];
    let online = false;
    const send = async (o: Op): Promise<Result> => (online ? (sent.push(o.row.kg), 'sent') : 'later');
    const [one, two] = [new Outbox(disk, 'x', send), new Outbox(disk, 'x', send)];
    one.add(op(1, 80));
    await settle();
    two.add(op(2, 85));
    await settle();
    expect(new Outbox(disk, 'x', send).waiting()).toHaveLength(2);
    online = true;
    await one.flush();
    await two.flush();
    expect(sent).toEqual([80, 85]);
  });
  it('tells about what arrived, also when the connection drops after it', async () => {
    const box = new Outbox(store(), 'x', async (o) => (o.row.set_no === 1 ? 'sent' : 'later'));
    const heard: unknown[] = [];
    box.onSent = (o) => void heard.push(o.row.set_no);
    box.onSettled = () => void heard.push('settled');
    box.add(op(1, 80));
    box.add(op(2, 80));
    await settle();
    expect(heard).toEqual([1, 'settled']);
    expect(box.waiting()).toHaveLength(1);
  });
  it('reads again when something arrived during the first read', async () => {
    const { QueryClient, QueryObserver } = await import('@tanstack/react-query');
    const { keepSending } = await import('../src/lib/outbox.ts');
    const client = new QueryClient();
    const server: number[] = [];
    const rows = new QueryObserver(client, { queryKey: ['rows', 'set_logs'], queryFn: async () => { const read = [...server]; await settle(); await settle(); return read; } });
    vi.stubGlobal('addEventListener', () => {}).stubGlobal('removeEventListener', () => {}).stubGlobal('document', { addEventListener() {}, removeEventListener() {} });
    const box = new Outbox(store(), 'x', async (o) => (server.push(Number(o.row.kg)), 'sent'));
    const stop = keepSending(box, client, () => {});
    const leave = rows.subscribe(() => {});
    box.add(op(1, 80));
    await new Promise((r) => setTimeout(r, 60));
    expect(rows.getCurrentResult().data).toEqual([80]);
    leave();
    stop();
    vi.unstubAllGlobals();
  });
  it('sends a comment again with the same id when the answer got lost, so there is one', async () => {
    const { outboxFor } = await import('../src/lib/outbox.ts');
    const [saved, told] = [[] as Record<string, unknown>[], [] as unknown[]];
    let lost = true;
    vi.stubGlobal('localStorage', store()).stubGlobal('fetch', async (url: string | URL, init: RequestInit) => {
      const body = JSON.parse(String(init.body)) as Record<string, unknown>;
      if (String(url).includes('/functions/')) return told.push(body), Response.json({});
      if (saved.some((m) => m.id === body.id)) return Response.json({ code: '23505', message: 'duplicate key' }, { status: 409 });
      saved.push(body);
      // It arrived, but the phone never hears it.
      if (lost) throw new TypeError('Failed to fetch');
      return new Response(null, { status: 201 });
    });
    const box = outboxFor('commenter');
    box.add({ table: 'messages', kind: 'save', row: { id: 'm1', workspace_id: 'w', client_id: 'c', sender_id: 'commenter', body: 'Hard', part_id: 'p', created_at: '2026-12-28T10:00:00Z' } });
    await vi.waitFor(() => expect(saved).toHaveLength(1));
    await settle();
    expect(box.waiting()).toHaveLength(1);
    lost = false;
    await vi.waitFor(async () => { await box.flush(); expect(box.waiting()).toEqual([]); });
    expect(saved).toEqual([{ id: 'm1', workspace_id: 'w', client_id: 'c', sender_id: 'commenter', body: 'Hard', part_id: 'p' }]);
    await vi.waitFor(() => expect(told).toEqual([{ kind: 'message', id: 'm1' }]));
    vi.unstubAllGlobals();
  });
  it('says that things are held up only after a failed try or a long wait, not while they are being sent', async () => {
    vi.useFakeTimers();
    let answer: (r: Result) => void = () => {};
    const box = new Outbox(store(), 'x', () => new Promise<Result>((ok) => { answer = ok; }));
    const reply = async (r: Result) => { answer(r); await vi.advanceTimersByTimeAsync(0); };
    box.add(op(1, 80));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(box.held()).toBe(false);
    await reply('sent');
    box.add(op(2, 80));
    await reply('later');
    expect(box.held()).toBe(true);
    void box.flush();
    expect(box.held()).toBe(true);
    await reply('sent');
    expect(box.held()).toBe(false);
    box.add(op(3, 80));
    await vi.advanceTimersByTimeAsync(5_000);
    expect(box.held()).toBe(true);
    await reply('sent');
    expect(box.held()).toBe(false);
    vi.useRealTimers();
  });
  it('drops what the server refuses and says so', async () => {
    const box = new Outbox(store(), 'x', async () => 'refused');
    let refused = false;
    box.onSettled = (r) => void (refused = r);
    box.add(op(1, 80));
    await settle();
    expect(box.waiting()).toEqual([]);
    expect(refused).toBe(true);
  });
  it('shows them over what the server has', () => {
    const rows = [{ part_id: 'p', user_id: 'u', item_id: 'i', set_no: 1, kg: 70 }];
    expect(apply('set_logs', rows, [op(1, 75), op(2, 80)]).map((r) => r.kg)).toEqual([75, 80]);
    expect(apply('set_logs', rows, [op(1, 0, 'remove')])).toEqual([]);
  });
});
