import type { QueryClient } from '@tanstack/react-query';
import type { Prepared } from './media.ts';
import { outboxFor, outcome, type Result } from './outbox.ts';
import { ADDRESS, KEY, supabase } from './supabase.ts';

/** A picture or video on its way. The phone keeps the file until all of it arrived, so it survives a lost signal and a closed app. */
export type Upload = Prepared & {
  id: string;
  user: string;
  workspace_id: string;
  message_id: string | null;
  name: string;
  /** Refused by the server. It stays until someone tries again or drops it. */
  state: 'waiting' | 'sending' | 'refused';
  /** In bytes. */
  sent: number;
  /** Where the server keeps the unfinished file. */
  url?: string;
};
type Shelf = { all: (user: string) => Promise<Upload[]>; put: (u: Upload) => Promise<void>; drop: (id: string) => Promise<void> };
type Carry = (u: Upload, tell: (patch: Partial<Upload>) => void) => Promise<Result>;

export class Uploads {
  private list: Upload[] = [];
  private listeners = new Set<() => void>();
  private running = false;
  private readonly ready: Promise<void>;
  private readonly shelf: Shelf;
  private readonly carry: Carry;
  /** True while a file has to wait for something else, such as its message. */
  private readonly early: (u: Upload) => boolean;
  /** Called for each file that arrived, before it leaves the list. */
  onSent: (u: Upload) => unknown = () => {};

  constructor(user: string, shelf: Shelf, carry: Carry, early: (u: Upload) => boolean = () => false) {
    [this.shelf, this.carry, this.early] = [shelf, carry, early];
    this.ready = shelf.all(user).then((kept) => {
      const known = new Set(this.list.map((u) => u.id));
      this.set([...kept.filter((u) => !known.has(u.id)).map((u) => ({ ...u, state: u.state === 'refused' ? u.state : ('waiting' as const) })), ...this.list]);
    }).catch(() => undefined); // Storage is blocked. It still sends while the app stays open.
  }
  all = () => this.list;
  watch = (tell: () => void) => {
    this.listeners.add(tell);
    return () => this.listeners.delete(tell);
  };
  private set(list: Upload[]) {
    this.list = list;
    this.listeners.forEach((tell) => tell());
  }
  private async change(id: string, patch: Partial<Upload>, keep = true) {
    this.set(this.list.map((u) => (u.id === id ? { ...u, ...patch } : u)));
    const now = this.list.find((u) => u.id === id);
    // Writes that fail are quiet, for the same reason as above.
    if (now && keep) await this.shelf.put(now).catch(() => undefined);
  }
  add(u: Upload) {
    this.set([...this.list, u]);
    void this.change(u.id, {});
    void this.flush();
  }
  retry(id: string) {
    void this.change(id, { state: 'waiting' });
    void this.flush();
  }
  async drop(id: string) {
    this.set(this.list.filter((u) => u.id !== id));
    await this.shelf.drop(id).catch(() => undefined);
  }
  async flush(): Promise<void> {
    await this.ready;
    if (this.running) return;
    this.running = true;
    try {
      for (;;) {
        const u = this.list.find((x) => x.state === 'waiting' && !this.early(x));
        if (!u) return;
        await this.change(u.id, { state: 'sending' }, false);
        const result = await this.carry(u, (patch) => void this.change(u.id, patch, 'url' in patch)).catch((): Result => 'later');
        if (result === 'sent') {
          await Promise.resolve(this.onSent(u)).catch(() => undefined);
          await this.drop(u.id);
        } else await this.change(u.id, { state: result === 'refused' ? 'refused' : 'waiting' });
        if (result === 'later') return;
      }
    } finally {
      this.running = false;
    }
  }
}

/** Supabase takes a file in pieces of exactly this size, apart from the last one. */
const PIECE = 6 * 1024 * 1024;
const START = `${ADDRESS}/storage/v1/upload/resumable`;
const text64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
async function ask(url: string, method: string, headers: Record<string, string>, body?: Blob) {
  // Asked for each piece, because a sign-in can end during a long upload.
  const { data } = await supabase.auth.getSession();
  return fetch(url, { method, body, headers: { apikey: KEY, authorization: `Bearer ${data.session?.access_token ?? KEY}`, 'tus-resumable': '1.0.0', ...headers } });
}
/** How a finished request ended. Another tab that sends the same file, or a piece that isn't stored yet, is worth another try. */
const ended = (status: number): Result => (status === 409 || status === 423 || status === 460 ? 'later' : outcome(status));

/** Takes one file to the server: first its row, then the file in pieces, and then it says that all of it is there. */
export const carry: Carry = async (u, tell) => {
  const { id, user, workspace_id, message_id, kind, name, type, seconds, size, file } = u;
  if (!u.url) {
    const { error, status } = await supabase.from('media').insert({ id, workspace_id, message_id, kind, name, type, seconds, size, made_by: user });
    if (error && error.code !== '23505') return outcome(status);
  }
  const finish = async (): Promise<Result> => {
    const { error, status } = await supabase.rpc('finish_media', { item: id });
    return !error ? 'sent' : error.message === 'not_arrived' ? 'later' : outcome(status);
  };
  let [url, at] = [u.url, 0];
  if (url) {
    const res = await ask(url, 'HEAD', {});
    if (res.ok) at = Number(res.headers.get('upload-offset'));
    else if (outcome(res.status) === 'later') return 'later';
    else url = undefined; // The server forgets unfinished files after a day.
  }
  if (!url) {
    const about = Object.entries({ bucketName: 'media', objectName: `${workspace_id}/${id}`, contentType: type, cacheControl: '3600' }).map(([k, v]) => `${k} ${text64(v)}`).join();
    const res = await ask(START, 'POST', { 'upload-length': String(size), 'upload-metadata': about, 'x-upsert': 'false' });
    if (!res.ok) {
      // The whole file can already be there, when only the last answer got lost.
      const there = await finish();
      return there === 'sent' ? there : outcome(res.status);
    }
    url = new URL(res.headers.get('location')!, START).href;
    tell({ url });
  }
  tell({ sent: at });
  while (at < size) {
    const res = await ask(url, 'PATCH', { 'upload-offset': String(at), 'content-type': 'application/offset+octet-stream' }, file.slice(at, at + PIECE));
    const next = Number(res.headers.get('upload-offset'));
    if (!res.ok) return ended(res.status);
    if (!(next > at)) return 'later';
    at = next;
    tell({ sent: at });
  }
  return finish();
};

/** Keeps the files themselves on the phone. localStorage is too small for them. */
const onPhone = (): Shelf => {
  const open = new Promise<IDBDatabase>((done, fail) => {
    const asked = indexedDB.open('uploads', 1);
    asked.onupgradeneeded = () => asked.result.createObjectStore('files', { keyPath: 'id' });
    asked.onsuccess = () => done(asked.result);
    asked.onerror = () => fail(asked.error);
  });
  const run = async <T>(mode: IDBTransactionMode, what: (files: IDBObjectStore) => IDBRequest<T>) => {
    const tx = (await open).transaction('files', mode);
    const asked = what(tx.objectStore('files'));
    return new Promise<T>((done, fail) => {
      tx.oncomplete = () => done(asked.result);
      tx.onerror = tx.onabort = () => fail(tx.error);
    });
  };
  return {
    all: async (user) => ((await run('readonly', (f) => f.getAll())) as Upload[]).filter((u) => u.user === user),
    put: async (u) => void (await run('readwrite', (f) => f.put(u))),
    drop: async (id) => void (await run('readwrite', (f) => f.delete(id))),
  };
};

const boxes = new Map<string, Uploads>();
export function uploadsFor(userId: string): Uploads {
  let box = boxes.get(userId);
  // The database takes a file only once its message is there.
  if (!box) boxes.set(userId, (box = new Uploads(userId, onPhone(), carry, (u) => outboxFor(userId).waiting().some((o) => o.table === 'messages' && o.row.id === u.message_id))));
  return box;
}

/** Keeps trying while the app is open. Returns a function that stops it. */
export function keepUploading(userId: string, client: QueryClient): () => void {
  const box = uploadsFor(userId);
  // Waited for, so the file is in the list before it leaves this one.
  box.onSent = () => client.invalidateQueries({ queryKey: ['media'] });
  const go = () => void box.flush();
  go();
  const timer = setInterval(go, 15_000);
  const stop = outboxFor(userId).watch(go);
  addEventListener('online', go);
  document.addEventListener('visibilitychange', go);
  return () => {
    clearInterval(timer);
    stop();
    removeEventListener('online', go);
    document.removeEventListener('visibilitychange', go);
  };
}
