import type { Part } from './workout.ts';
import { parseYouTube } from './youtube.ts';

/** Something to look at: from the library of the coach, or sent with a message when it has one. */
export type Media = {
  id: string;
  message_id: string | null;
  kind: 'picture' | 'video' | 'link';
  name: string;
  /** Only of a link. */
  url: string | null;
  /** Where the file is. Null for a link. */
  path: string | null;
  type: string | null;
  size: number | null;
  /** How long a video is. */
  seconds: number | null;
  /** False while the file is still on its way. */
  arrived: boolean;
  made_by: string | null;
  created_at: string;
};

/** The most a free Supabase project takes. The bucket has the same limit. */
export const MOST_BYTES = 50 * 1024 * 1024;
/** As many as a section keeps. */
export const MOST_MEDIA = 20;
/** For the `accept` of a file button. */
export const ACCEPT = 'image/*,video/mp4,video/quicktime,video/webm';
const VIDEOS = ['video/mp4', 'video/quicktime', 'video/webm'];

type Picked = Pick<File, 'type' | 'size' | 'name'>;
/** Some phones don't say what a video is, so its name decides then. */
export const typeOf = ({ type, name }: Pick<Picked, 'type' | 'name'>) => type || ({ mov: 'video/quicktime', mp4: 'video/mp4', webm: 'video/webm' }[name.split('.').at(-1)!.toLowerCase()] ?? '');
export function kindOf(file: Pick<Picked, 'type' | 'name'>): 'picture' | 'video' | null {
  const type = typeOf(file);
  return type.startsWith('image/') ? 'picture' : VIDEOS.includes(type) ? 'video' : null;
}
/** Why a file can't be sent, as a code for `explain`. Pictures get smaller first, so their size doesn't matter. */
export function whyNot(file: Picked): 'file_type' | 'file_empty' | 'file_too_large' | null {
  const kind = kindOf(file);
  return !kind ? 'file_type' : !file.size ? 'file_empty' : kind === 'video' && file.size > MOST_BYTES ? 'file_too_large' : null;
}

/** The longest side of a picture, enough for a large screen. */
const LONGEST = 1600;
export function fitIn(width: number, height: number, longest = LONGEST): [number, number] {
  const part = Math.min(1, longest / Math.max(width, height));
  return [Math.max(1, Math.round(width * part)), Math.max(1, Math.round(height * part))];
}

const failed = (code: string) => Object.assign(new Error(code), { code });
/** A smaller copy as JPEG. It also leaves out where the picture was taken, which phones write into it. */
async function smaller(file: Blob): Promise<Blob> {
  const image = await createImageBitmap(file).catch(() => { throw failed('picture_unreadable'); });
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = fitIn(image.width, image.height);
  const pen = canvas.getContext('2d')!;
  // JPEG has no see-through parts. They would turn black.
  pen.fillStyle = '#fff';
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  const made = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.82));
  if (!made) throw failed('picture_unreadable');
  return made;
}

/** How long an MP4 or MOV is, from the file itself. Null when it doesn't say, such as in WebM. */
export async function secondsOf(file: Blob): Promise<number | null> {
  let [at, end] = [0, file.size];
  while (at + 8 <= end) {
    const v = new DataView(await file.slice(at, at + 48).arrayBuffer());
    const type = String.fromCharCode(v.getUint8(4), v.getUint8(5), v.getUint8(6), v.getUint8(7));
    if (type === 'mvhd') {
      const long = v.byteLength >= 40 && v.getUint8(8) === 1;
      if (v.byteLength < 28) return null;
      const [scale, length] = long ? [v.getUint32(28), Number(v.getBigUint64(32))] : [v.getUint32(20), v.getUint32(24)];
      return scale ? Math.round(length / scale) : null;
    }
    const said = v.getUint32(0);
    const size = said === 1 && v.byteLength >= 16 ? Number(v.getBigUint64(8)) : said || end - at;
    if (size < 8) return null;
    // The length is inside this box. All others are skipped.
    if (type === 'moov') [at, end] = [at + 8, Math.min(end, at + size)];
    else at += size;
  }
  return null;
}

export type Prepared = { kind: 'picture' | 'video'; file: Blob; type: string; size: number; seconds: number | null };
/** Checks a file someone picked and makes a picture smaller. Throws an error that `explain` has words for. */
export async function prepare(file: File): Promise<Prepared> {
  const wrong = whyNot(file);
  if (wrong) throw failed(wrong);
  if (kindOf(file) === 'video') return { kind: 'video', file, type: typeOf(file), size: file.size, seconds: await secondsOf(file).catch(() => null) };
  const picture = await smaller(file);
  return { kind: 'picture', file: picture, type: 'image/jpeg', size: picture.size, seconds: null };
}

/** True for the person who sent it, when its file should have been there long ago. Ask only when this device isn't sending it. */
export const isLost = (m: Pick<Media, 'arrived' | 'made_by' | 'created_at'>, me: string, now = Date.now()) => !m.arrived && m.made_by === me && now - Date.parse(m.created_at) > 60 * 60_000;

const MB = 1_000_000;
/** "0:24". */
export const lengthText = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
export const sizeText = (bytes: number) => (bytes < MB ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${Math.round(bytes / MB)} MB`);
/** "18 of 30 MB". */
export const sentText = ({ sent, size }: { sent: number; size: number }) => (size < MB ? sizeText(size) : `${Math.round(sent / MB)} of ${sizeText(size)}`);

/** The video behind a link to YouTube, which plays in the app. Other links open in a new tab. */
export const youtubeOf = ({ kind, url }: Pick<Media, 'kind' | 'url'>) => (kind === 'link' && url ? parseYouTube(url) : null);
/** "Video, 0:24", "Picture", "YouTube" or the site of a link. */
export function aboutMedia(m: Pick<Media, 'kind' | 'url' | 'seconds'>): string {
  if (m.kind === 'picture') return 'Picture';
  if (m.kind === 'video') return m.seconds ? `Video, ${lengthText(m.seconds)}` : 'Video';
  return youtubeOf(m) ? 'YouTube' : m.url && URL.canParse(m.url) ? new URL(m.url).hostname.replace(/^www\./, '') : 'Link';
}
export const nameOfMedia = ({ name, kind }: Pick<Media, 'name' | 'kind'>) => name || { picture: 'Picture', video: 'Video', link: 'Link' }[kind];

/** What a file is called in the library until someone gives it a name. */
export const nameFrom = (file: string) => file.replace(/\.[a-z\d]{1,5}$/i, '').replace(/[_\s]+/g, ' ').trim().slice(0, 80) || 'No name';
export const KINDS = [{ id: 'video', name: 'Videos' }, { id: 'picture', name: 'Pictures' }, { id: 'link', name: 'Links' }] as const satisfies { id: Media['kind']; name: string }[];
/** Of one kind, or of all of them, where every word is in the name. */
export function findMedia(all: Media[], { text, kind }: { text: string; kind: Media['kind'] | null }): Media[] {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  return all.filter((m) => (!kind || m.kind === kind) && words.every((w) => `${m.name} ${aboutMedia(m)}`.toLowerCase().includes(w)));
}

/** What a section shows, in its order. What was deleted meanwhile is left out. */
export const mediaIn = ({ media }: Pick<Part, 'media'>, all: Map<string, Media> | undefined): Media[] => (media ?? []).flatMap((id) => all?.get(id) ?? []);
/** The address that saves a file instead of showing it, for a video this browser can't play. */
export const downloadOf = (address: string, { name, type }: Pick<Media, 'name' | 'type'>) =>
  `${address}&download=${encodeURIComponent(`${name || 'Video'}.${{ 'video/quicktime': 'mov', 'video/mp4': 'mp4', 'video/webm': 'webm' }[type ?? ''] ?? 'jpg'}`)}`;
