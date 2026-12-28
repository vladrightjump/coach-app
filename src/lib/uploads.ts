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
  /** Refused by the server, or not readable any more. It stays until someone tries again or drops it. Gone: cancelled, and only its row still has to be deleted. */
  state: 'waiting' | 'sending' | 'refused' | 'gone';
  /** In bytes. */
  sent: number;
  /** Where the server keeps the unfinished file. */
  url?: string;
  /** False when the phone has no room for it, so it is lost once the app closes. Not known while it is being stored. */
  kept?: boolean;
};
/** What the phone keeps, for all tabs together. The file is stored once. What changes is stored beside it, because a video is large. */
type Shelf = {
  all: (user: string) => Promise<Upload[]>;
  put: (u: Upload) => Promise<void>;
  /** Stores what changed. Does nothing when another tab sent or cancelled it. */
  note: (u: Upload) => Promise<void>;
  /** False once it was sent or cancelled in any tab. */
  has: (id: string) => Promise<boolean>;
  /** Lets go of the file, and remembers that its row has to be deleted. */
  leave: (u: Upload) => Promise<void>;
  drop: (id: string) => Promise<void>;
};
type Server = {
  /** Sends one file. It asks `wanted` before each step. 'gone' when it was cancelled, or when its message isn't there. */
  carry: (u: Upload, tell: (patch: Partial<Upload>) => void, wanted: () => Promise<boolean>) => Promise<Result | 'gone'>;
  /** Deletes its row, or only when it isn't all there. */
  remove: (u: Upload, unfinished?: boolean) => Promise<Result>;
};
const quiet = () => undefined;

export class Uploads {
  private list: Upload[] = [];
  /** Cancelled, with a row that may still be there. */
  private gone: Upload[] = [];
  private listeners = new Set<() => void>();
  private running = false;
  private carrying: string | null = null;
  private readonly ready: Promise<void>;
  private readonly user: string;
  private readonly shelf: Shelf;
  private readonly server: Server;
  /** True while a file has to wait for something else, such as its message. */
  private readonly early: (u: Upload) => boolean;
  /** Called for each file that arrived, before it leaves the list. */
  onSent: (u: Upload) => unknown = () => {};

  constructor(user: string, shelf: Shelf, server: Server, early: (u: Upload) => boolean = () => false) {
    [this.user, this.shelf, this.server, this.early] = [user, shelf, server, early];
    this.ready = this.load().catch(quiet); // Storage is blocked. It still sends while the app stays open.
  }
  /** Adds what the phone has and this tab doesn't know yet. */
  private async load() {
    const kept = await this.shelf.all(this.user);
    const known = new Set([...this.list, ...this.gone].map((u) => u.id));
    const fresh = kept.filter((u) => !known.has(u.id)).map((u) => ({ ...u, kept: true, state: u.state === 'sending' ? ('waiting' as const) : u.state }));
    this.gone.push(...fresh.filter((u) => u.state === 'gone'));
    this.set([...fresh.filter((u) => u.state !== 'gone'), ...this.list]);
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
    if (now && keep) await this.shelf.note(now).catch(quiet);
  }
  add(u: Upload) {
    this.set([...this.list, u]);
    void this.shelf.put(u).then(() => true, () => false).then((kept) => this.change(u.id, { kept }, false));
    void this.flush();
  }
  retry(id: string) {
    void this.change(id, { state: 'waiting' });
    void this.flush();
  }
  /** Cancels files for good. Without a signal their rows are deleted later. */
  async drop(...ids: string[]) {
    // The file goes at once, and so does its name.
    const left = this.list.filter((u) => ids.includes(u.id)).map((u) => ({ ...u, state: 'gone' as const, name: '', file: new Blob() }));
    this.gone.push(...left);
    this.set(this.list.filter((u) => !ids.includes(u.id)));
    await Promise.all(left.map((u) => this.shelf.leave(u).catch(quiet)));
    await this.sweep();
  }
  /** How many files of this person aren't sent, in all tabs. */
  async left(): Promise<number> {
    await this.load().catch(quiet);
    return this.list.length;
  }
  async clear() {
    await this.left();
    await this.drop(...this.list.map((u) => u.id));
  }
  private async sweep() {
    await Promise.all(this.gone.map(async (u) => {
      // Its row may only be on its way to the server, so it is deleted once more after that.
      const again = u.id === this.carrying;
      if ((await this.server.remove(u).catch((): Result => 'later')) === 'later' || again) return;
      this.gone = this.gone.filter((g) => g.id !== u.id);
      await this.shelf.drop(u.id).catch(quiet);
    }));
  }
  private async wanted(id: string) {
    const u = this.list.find((x) => x.id === id);
    return Boolean(u) && (!u!.kept || (await this.shelf.has(id).catch(() => true)));
  }
  async flush(): Promise<void> {
    await this.ready;
    if (this.running) return;
    this.running = true;
    try {
      for (;;) {
        if (this.gone.length) await this.sweep();
        const u = this.list.find((x) => x.state === 'waiting' && !this.early(x));
        if (!u) return;
        void this.change(u.id, { state: 'sending' }, false);
        this.carrying = u.id;
        const result = await this.server.carry(u, (patch) => void this.change(u.id, patch, 'url' in patch), () => this.wanted(u.id)).catch((): Result => 'later');
        this.carrying = null;
        if (this.gone.some((g) => g.id === u.id)) continue;
        if (result === 'sent') await Promise.resolve(this.onSent(u)).catch(quiet);
        // Another tab cancelled it or sent it, or nobody has its message. What arrived stays.
        if (result === 'gone') await this.server.remove(u, true).catch(quiet);
        if (result === 'sent' || result === 'gone') {
          this.set(this.list.filter((x) => x.id !== u.id));
          await this.shelf.drop(u.id).catch(quiet);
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
/** The sign-in of this person, or nothing when nobody or someone else is signed in now. */
async function signIn(user: string) {
  // Asked for each step, because a sign-in can end or change during a long upload.
  const { session } = (await supabase.auth.getSession()).data;
  return session?.user.id === user ? session.access_token : undefined;
}
async function ask(user: string, url: string, method: string, headers: Record<string, string>, body?: Blob) {
  const token = await signIn(user);
  if (!token) throw new Error('signed_out'); // Another time.
  return fetch(url, { method, body, headers: { apikey: KEY, authorization: `Bearer ${token}`, 'tus-resumable': '1.0.0', ...headers } });
}
/** How a finished request ended. Another tab that sends the same file, or a piece that isn't stored yet, is worth another try. */
const ended = (status: number): Result => (status === 409 || status === 423 || status === 460 ? 'later' : outcome(status));

/** Takes one file to the server: first its row, then the file in pieces, and then it says that all of it is there. */
const carry: Server['carry'] = async (u, tell, wanted) => {
  const { id, user, workspace_id, message_id, kind, name, type, seconds, size, file } = u;
  /** Why it has to stop here, if it does. */
  const halt = async () => (!(await wanted()) ? 'gone' : (await signIn(user)) ? null : 'later');
  if (!u.url) {
    const before = await halt();
    if (before) return before;
    const { error, status } = await supabase.from('media').insert({ id, workspace_id, message_id, kind, name, type, seconds, size, made_by: user });
    const after = await halt();
    if (after) return after;
    // The server didn't take its message, so nobody would ever see it.
    if (error?.code === '42501' && message_id) return 'gone';
    if (error && error.code !== '23505') return outcome(status);
  }
  const finish = async (): Promise<Result | 'gone'> => {
    const { error, status } = await supabase.rpc('finish_media', { item: id });
    return !error ? 'sent' : ((await halt()) ?? (error.message === 'not_arrived' ? 'later' : outcome(status)));
  };
  let [url, at] = [u.url, 0];
  if (url) {
    const res = await ask(user, url, 'HEAD', {});
    if (res.ok) at = Number(res.headers.get('upload-offset'));
    else if (outcome(res.status) === 'later') return 'later';
    else url = undefined; // The server forgets unfinished files after a day.
  }
  if (!url) {
    const about = Object.entries({ bucketName: 'media', objectName: `${workspace_id}/${id}`, contentType: type, cacheControl: '3600' }).map(([k, v]) => `${k} ${text64(v)}`).join();
    const res = await ask(user, START, 'POST', { 'upload-length': String(size), 'upload-metadata': about, 'x-upsert': 'false' });
    if (!res.ok) {
      // The whole file can already be there, when only the last answer got lost.
      const there = await finish();
      return there === 'sent' || there === 'gone' ? there : outcome(res.status);
    }
    url = new URL(res.headers.get('location')!, START).href;
    tell({ url });
  }
  tell({ sent: at });
  while (at < size) {
    const stop = await halt();
    if (stop) return stop;
    // Read before it is sent, or a file that can't be read any more looks like a lost signal.
    const piece = await file.slice(at, at + PIECE).arrayBuffer().catch(() => null);
    if (!piece) return 'refused';
    const res = await ask(user, url, 'PATCH', { 'upload-offset': String(at), 'content-type': 'application/offset+octet-stream' }, new Blob([piece]));
    const next = Number(res.headers.get('upload-offset'));
    if (!res.ok) return ended(res.status);
    if (!(next > at)) return 'later';
    at = next;
    tell({ sent: at });
  }
  return (await halt()) ?? finish();
};
const remove: Server['remove'] = async (u, unfinished = false) => {
  if (!(await signIn(u.user))) return 'later';
  const row = supabase.from('media').delete().eq('id', u.id);
  const { error, status } = await (unfinished ? row.eq('arrived', false) : row);
  return error ? outcome(status) : 'sent';
};
export const server: Server = { carry, remove };

type Note = Omit<Upload, 'file'>;
/** Keeps the files themselves on the phone. localStorage is too small for them. */
const onPhone = (): Shelf => {
  const open = new Promise<IDBDatabase>((done, fail) => {
    const asked = indexedDB.open('to-send', 1);
    asked.onupgradeneeded = () => {
      asked.result.createObjectStore('files');
      asked.result.createObjectStore('notes', { keyPath: 'id' });
    };
    asked.onsuccess = () => done(asked.result);
    asked.onerror = () => fail(asked.error);
  });
  /** One transaction, so tabs don't write between each other's steps. */
  const run = async <T>(mode: IDBTransactionMode, what: (files: IDBObjectStore, notes: IDBObjectStore) => () => T) => {
    const tx = (await open).transaction(['files', 'notes'], mode);
    const answer = what(tx.objectStore('files'), tx.objectStore('notes'));
    return new Promise<T>((done, fail) => {
      tx.oncomplete = () => done(answer());
      tx.onerror = tx.onabort = () => fail(tx.error);
    });
  };
  const none = () => undefined;
  const noteOf = ({ file: _file, ...note }: Upload): Note => note;
  const isThere = (note: Note | undefined) => Boolean(note) && note!.state !== 'gone';
  return {
    all: (user) => run('readonly', (files, notes) => {
      const [ids, blobs, all] = [files.getAllKeys(), files.getAll(), notes.getAll() as IDBRequest<Note[]>];
      return () => all.result.filter((n) => n.user === user).map((n) => ({ ...n, file: (blobs.result[ids.result.indexOf(n.id)] as Blob | undefined) ?? new Blob() }));
    }),
    put: (u) => run('readwrite', (files, notes) => { files.put(u.file, u.id); notes.put(noteOf(u)); return none; }),
    note: (u) => run('readwrite', (_files, notes) => {
      const now = notes.get(u.id) as IDBRequest<Note | undefined>;
      now.onsuccess = () => { if (isThere(now.result)) notes.put(noteOf(u)); };
      return none;
    }),
    has: (id) => run('readonly', (_files, notes) => { const now = notes.get(id) as IDBRequest<Note | undefined>; return () => isThere(now.result); }),
    leave: (u) => run('readwrite', (files, notes) => { files.delete(u.id); notes.put(noteOf(u)); return none; }),
    drop: (id) => run('readwrite', (files, notes) => { files.delete(id); notes.delete(id); return none; }),
  };
};

const boxes = new Map<string, Uploads>();
export function uploadsFor(userId: string): Uploads {
  let box = boxes.get(userId);
  // The database takes a file only once its message is there.
  if (!box) boxes.set(userId, (box = new Uploads(userId, onPhone(), server, (u) => outboxFor(userId).waiting().some((o) => o.table === 'messages' && o.row.id === u.message_id))));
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
