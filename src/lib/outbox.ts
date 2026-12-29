import type { QueryClient } from '@tanstack/react-query';
import { isWaiting } from './records.ts';
import { supabase } from './supabase.ts';

/**
 * Results people log. Gyms often have no signal, so each one is first kept on
 * the phone, shown at once, and sent when there is a connection.
 */
export const KEYS = {
  set_logs: ['part_id', 'user_id', 'item_id', 'set_no'],
  part_logs: ['part_id', 'user_id'],
  feedback: ['workspace_id', 'user_id', 'day'],
  best_lifts: ['workspace_id', 'user_id', 'exercise_id'],
  intake: ['workspace_id', 'user_id'],
  messages: ['id'],
  team_messages: ['id'],
  records: ['id'],
} as const;
export type Table = keyof typeof KEYS;
export type Row = Record<string, unknown>;
export type Op = { table: Table; kind: 'save' | 'remove'; row: Row };

const keyOf = (table: Table, row: Row) => KEYS[table].map((k) => String(row[k])).join('|');
export const isSameRow = (table: Table, a: Row, b: Row) => keyOf(table, a) === keyOf(table, b);
const same = (a: Op, b: Op) => a.table === b.table && isSameRow(a.table, a.row, b.row);

/** Rows as they will be once the ops have reached the server. */
export function apply<T extends Row>(table: Table, rows: T[], ops: Op[], fits: (row: Row) => boolean = () => true): T[] {
  let out = rows;
  for (const op of ops) {
    if (op.table !== table || !fits(op.row)) continue;
    out = out.filter((r) => keyOf(table, r) !== keyOf(table, op.row));
    if (op.kind === 'save') out.push(op.row as T);
  }
  return out;
}

export type Result = 'sent' | 'later' | 'refused';
type Send = (op: Op) => Promise<Result>;
type Store = Pick<Storage, 'getItem' | 'setItem'>;
/** An answer that takes longer than this counts as no connection. */
const LONG = 3_000;

export class Outbox {
  private ops: Op[] = [];
  private listeners = new Set<() => void>();
  private running = false;
  /** Storage refused the last write, so only this tab knows the newest list. */
  private full = false;
  /** The last try failed, or still has no answer after a while. */
  private stuck = false;
  private readonly store: Store;
  private readonly name: string;
  private readonly send: Send;
  /** Called for each thing that arrived, before it leaves the list. */
  onSent: (op: Op) => void = () => {};
  /** Called when nothing more can be sent for now, with true when the server refused something, and with everything it answered. */
  onSettled: (refused: boolean, answered: Op[]) => void = () => {};

  constructor(store: Store, name: string, send: Send) {
    this.store = store;
    this.name = name;
    this.send = send;
    this.ops = this.saved() ?? [];
  }
  private saved(): Op[] | null {
    try {
      const saved: unknown = JSON.parse(this.store.getItem(this.name) ?? '[]');
      return Array.isArray(saved) ? (saved as Op[]) : [];
    } catch {
      return null; // Storage is blocked.
    }
  }
  /** Another tab can add and send too, so what is stored counts, not what this tab remembers. */
  reload = () => {
    const now = JSON.stringify(this.ops);
    const saved = this.full ? null : this.saved();
    if (!saved || JSON.stringify(saved) === now) return;
    this.ops = saved;
    this.listeners.forEach((tell) => tell());
  };
  waiting = () => this.ops;
  /** Whether something can't get through. Just being on its way doesn't count. */
  held = () => this.stuck && this.ops.length > 0;
  private stick(stuck: boolean) {
    if (stuck === this.stuck) return;
    this.stuck = stuck;
    this.listeners.forEach((tell) => tell());
  }
  watch = (tell: () => void) => {
    this.listeners.add(tell);
    return () => this.listeners.delete(tell);
  };
  private set(ops: Op[]) {
    this.ops = ops;
    try {
      this.store.setItem(this.name, JSON.stringify(ops));
      this.full = false;
    } catch {
      this.full = true;
      // Storage is full or blocked. It still sends while the app stays open.
    }
    this.listeners.forEach((tell) => tell());
  }
  add(op: Op) {
    this.reload();
    if (!this.ops.length) this.stuck = false;
    this.set([...this.ops.filter((o) => !same(o, op)), op]);
    void this.flush();
  }
  clear() {
    this.set([]);
  }
  async flush(): Promise<void> {
    this.reload();
    if (this.running || !this.ops.length) return;
    this.running = true;
    let refused = false;
    const answered: Op[] = [];
    try {
      while (this.ops[0]) {
        const op = this.ops[0];
        const slow = setTimeout(() => this.stick(true), LONG);
        const result = await this.send(op).catch((): Result => 'later');
        clearTimeout(slow);
        this.stick(result === 'later');
        if (result === 'later') break;
        answered.push(op);
        refused ||= result === 'refused';
        if (result === 'sent') this.onSent(op);
        const done = JSON.stringify(op);
        this.reload();
        // A newer change to the same row may have replaced it meanwhile. That one stays.
        this.set(this.ops.filter((o) => JSON.stringify(o) !== done));
      }
      if (answered.length) this.onSettled(refused, answered);
    } finally {
      this.running = false;
    }
  }
}

/** Asks the server to tell the other person's phone. The thing itself is already saved, so a failure stays quiet. */
export const notify = (body: Record<string, string>) => void supabase.functions.invoke('notify', { body }).catch(() => undefined);

async function send(op: Op): Promise<Result> {
  const table = supabase.from(op.table);
  if (op.table === 'records' && op.kind === 'save') {
    // Records are added or deleted, never changed. The server says when it was told.
    const { created_at: _, set_best: _by, part_id: _part, item_id: _item, set_no: _set, ...row } = op.row;
    const { error, status } = await table.insert(row);
    return error && error.code !== '23505' ? outcome(status) : 'sent';
  }
  if ((op.table === 'messages' || op.table === 'team_messages') && op.kind === 'save') {
    // The server sets the time and the name. An answer that got lost means the message is already there.
    const { created_at: _, sender_name: _name, ...row } = op.row;
    const { error, status } = await table.insert(row);
    if (error && error.code !== '23505') return outcome(status);
    notify({ kind: op.table === 'messages' ? 'message' : 'team_message', id: String(row.id) });
    return 'sent';
  }
  const res =
    op.kind === 'save'
      ? await table.upsert(op.row, { onConflict: KEYS[op.table].join(',') })
      // The record of a test that had to wait too got its id from the database meanwhile.
      : await table.delete().match(Object.fromEntries((op.table === 'records' && isWaiting(String(op.row.id)) ? KEYS.set_logs : KEYS[op.table]).map((k) => [k, op.row[k]])));
  return res.error ? outcome(res.status) : 'sent';
}
/** No answer, a server problem, an expired sign-in or too many requests: worth another try. */
export const outcome = (status: number): Result => (status === 0 || status >= 500 || status === 401 || status === 429 ? 'later' : 'refused');

const boxes = new Map<string, Outbox>();
/** One per person, so one phone can hold two accounts without mixing them up. */
export function outboxFor(userId: string): Outbox {
  let box = boxes.get(userId);
  if (!box) boxes.set(userId, (box = new Outbox(localStorage, `outbox:${userId}`, send)));
  return box;
}

/** What else the database changes, or counts, from what is in a table. */
const FOLLOWS: Partial<Record<Table, string[]>> = {
  part_logs: ['rows benchmarks', 'group', 'last-time', 'last-versions'],
  records: ['rows best_lifts'],
  best_lifts: ['rows records'],
};
const TESTED = ['rows records', 'rows best_lifts'];
/** True when a list with this key can be different now that this arrived. Lists of other days and people stay, because a year of sets takes long to read. */
export function touches({ table, row }: Op, [kind, name, , user, from, to]: readonly unknown[]): boolean {
  if (kind === 'rows' && name === table) {
    if (typeof user !== 'string' && user) return true; // One talk.
    return (!user || !row.user_id || user === row.user_id) && (!from || !row.day || String(row.day) >= String(from)) && (!to || !row.day || String(row.day) <= String(to));
  }
  return [...(FOLLOWS[table] ?? []), ...(table === 'set_logs' && row.test ? TESTED : [])].includes(kind === 'rows' ? `rows ${String(name)}` : String(kind));
}

/** Keeps trying while the app is open. Returns a function that stops it. */
export function keepSending(box: Outbox, client: QueryClient, onRefused: () => void): () => void {
  box.onSettled = (refused, answered) => {
    const lists = { predicate: ({ queryKey }: { queryKey: readonly unknown[] }) => answered.some((op) => touches(op, queryKey)) };
    // A first read that is still on its way may have missed what was just sent, and isn't read again by itself.
    void client.cancelQueries(lists).then(() => client.invalidateQueries(lists));
    if (!refused) return;
    onRefused();
    // They may not be in the group any more.
    void client.invalidateQueries({ queryKey: ['me'] });
  };
  // Shown from here on, so a message or a body weight doesn't blink away until it is read again.
  box.onSent = ({ table, kind, row }) => {
    if (table === 'intake') client.setQueryData(['body', row.workspace_id, row.user_id], row.body_kg);
    if ((table !== 'messages' && table !== 'team_messages') || kind !== 'save') return;
    client.setQueryData<Row[]>(['rows', table, row.workspace_id], (old) => (!old || old.some((m) => m.id === row.id) ? old : [...old, row]));
  };
  const other = () => box.reload();
  addEventListener('storage', other);
  const go = () => void box.flush();
  go();
  const timer = setInterval(go, 15_000);
  addEventListener('online', go);
  document.addEventListener('visibilitychange', go);
  return () => {
    clearInterval(timer);
    removeEventListener('storage', other);
    removeEventListener('online', go);
    document.removeEventListener('visibilitychange', go);
  };
}
