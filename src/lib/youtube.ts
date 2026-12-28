export type VideoLink = { id: string; start: number };

const ID = /^[A-Za-z0-9_-]{11}$/;
const HOST = /^(www\.|m\.|music\.)?(youtube\.com|youtube-nocookie\.com)$/;

/** Reads "90", "90s" or "1m30s" as seconds. */
function seconds(value: string | null): number {
  if (!value) return 0;
  if (/^\d+$/.test(value)) return Math.min(Number(value), 86_400);
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(value);
  if (!m) return 0;
  return Math.min(Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0), 86_400);
}

/** Finds the video in any link YouTube gives people, or null when it isn't one. */
export function parseYouTube(text: string): VideoLink | null {
  const raw = text.trim();
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  const path = url.pathname.split('/').filter(Boolean);
  let id: string | null | undefined;
  if (host === 'youtu.be' || host === 'www.youtu.be') id = path[0];
  else if (HOST.test(host)) {
    id = ['shorts', 'embed', 'live', 'v'].includes(path[0] ?? '') ? path[1] : path[0] === 'watch' ? url.searchParams.get('v') : null;
  }
  if (!id || !ID.test(id)) return null;
  return { id, start: seconds(url.searchParams.get('t') ?? url.searchParams.get('start')) };
}

export const thumbnail = (id: string) => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
export const embed = (id: string, start: number) =>
  `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1&rel=0${start ? `&start=${start}` : ''}`;
