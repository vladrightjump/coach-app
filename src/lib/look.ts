import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { must } from './data.ts';
import { apple, installed } from './device.ts';
import { letters } from './letters.ts';
import { supabase } from './supabase.ts';
import type { Color, Me } from './types.ts';

/** The colors of the cards, under the names a coach sees. */
export const COLORS: { id: Color; name: string; card: string }[] = [
  { id: 'yellow', name: 'Yellow', card: '--card-warm-up' },
  { id: 'blue', name: 'Blue', card: '--card-strength' },
  { id: 'peach', name: 'Peach', card: '--card-engine' },
  { id: 'green', name: 'Green', card: '--card-easy' },
  { id: 'purple', name: 'Purple', card: '--card-cooldown' },
  { id: 'pink', name: 'Pink', card: '--card-test' },
];

/** What the phone shows under the icon. `icon` is the folder of its pictures: the group, then the picture. */
type Look = { name: string; icon: string };
export const pictureOf = (icon: string) => `/phone/${icon}/180.png`;

/** Draws the icon. Phones cut the corners themselves, some to a circle, so the letters stay well inside. */
export async function paint(canvas: HTMLCanvasElement, size: number, name: string, color: Color) {
  const words = letters(name);
  const font = `700 ${size * (words.length > 1 ? 0.42 : 0.54)}px 'Onest Variable', sans-serif`;
  await document.fonts.load(font, words).catch(() => undefined);
  canvas.width = canvas.height = size;
  const pen = canvas.getContext('2d')!;
  const tokens = getComputedStyle(document.documentElement);
  pen.fillStyle = tokens.getPropertyValue(COLORS.find((c) => c.id === color)!.card);
  pen.fillRect(0, 0, size, size);
  pen.fillStyle = tokens.getPropertyValue('--on-card');
  pen.font = font;
  // In the middle by what is drawn, because letters have different room around them.
  const box = pen.measureText(words);
  pen.fillText(words, (size - box.actualBoundingBoxRight + box.actualBoundingBoxLeft) / 2, (size + box.actualBoundingBoxAscent - box.actualBoundingBoxDescent) / 2);
}
async function picture(size: number, name: string, color: Color): Promise<ArrayBuffer> {
  const canvas = document.createElement('canvas');
  await paint(canvas, size, name, color);
  const file = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
  if (!file) throw new Error('The icon could not be drawn');
  return file.arrayBuffer();
}

/** What public/manifest.webmanifest says, for one group. The id is the same, so an app that is already there becomes this one. */
const manifest = ({ name, icon }: Look) => JSON.stringify({
  name, short_name: name, id: '/', start_url: '/', display: 'standalone', background_color: '#ffffff', theme_color: '#ffffff',
  icons: [
    { src: `/phone/${icon}/192.png`, sizes: '192x192', type: 'image/png' },
    { src: `/phone/${icon}/512.png`, sizes: '512x512', type: 'image/png' },
    { src: `/phone/${icon}/512.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
});

/** Keeps the look for public/phone.js, which gives it to the page, and for the notices of public/sw.js. True when it is new. */
function wear(look: Look | null): boolean {
  const next = look && JSON.stringify(look);
  if (localStorage.getItem('look') === next) return false;
  if (next) localStorage.setItem('look', next);
  else localStorage.removeItem('look');
  dispatchEvent(new Event('look'));
  if ('caches' in window) void caches.open('look').then<unknown>((kept) => (look ? kept.put('/look-icon', new Response(`/phone/${look.icon}/192.png`)) : kept.delete('/look-icon'))).catch(() => undefined);
  return true;
}

let first = true;
/** Gives the browser the name and the icon of the group. Undefined while nobody knows them yet. */
export function useLook(look: Look | null | undefined) {
  const { name, icon } = look ?? {};
  const known = look !== undefined;
  useEffect(() => {
    if (!known) return;
    const isNew = wear(name !== undefined && icon !== undefined ? { name, icon } : null);
    // An iPhone may read them only while a page loads. Later on a reload would take away what someone is typing.
    if (isNew && first && apple && !installed) location.reload();
    first = false;
  }, [known, name, icon]);
}

/** Draws the icon in every size, sends the files, and then tells the database, so nobody gets a look that isn't all there. */
export function useSaveLook(me: Me) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ name, color }: { name: string; color: Color }) => {
      const id = crypto.randomUUID();
      const icon = `${me.workspaceId}/${id}`;
      const files = supabase.storage.from('phone');
      await Promise.all([180, 192, 512].map(async (size) => must(await files.upload(`${icon}/${size}.png`, await picture(size, name, color), { contentType: 'image/png', cacheControl: '31536000' }))));
      must(await files.upload(`${me.workspaceId}/app.webmanifest`, manifest({ name, icon }), { contentType: 'application/manifest+json', cacheControl: '60', upsert: true }));
      const { error } = await supabase.rpc('save_look', { ws: me.workspaceId, called: name, tint: color, picture: id });
      if (error) throw error;
      return { name, color, icon };
    },
    onSuccess: ({ name, color, icon }) => {
      wear({ name, icon });
      client.setQueryData<Me>(['me', me.userId], (old) => old && { ...old, workspace: name, look: { color, icon } });
    },
  });
}
