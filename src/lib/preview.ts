import { useEffect, useState } from 'react';
import { fitIn, kindOf, secondsOf, whyNot } from './media.ts';

/** A small copy of a picture as a data: address. The app doesn't allow blob: ones. */
export async function previewOf(file: Blob): Promise<string> {
  const image = await createImageBitmap(file).catch(() => { throw Object.assign(new Error('picture_unreadable'), { code: 'picture_unreadable' }); });
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = fitIn(image.width, image.height, 240);
  const pen = canvas.getContext('2d')!;
  pen.fillStyle = '#fff'; // As in the copy that is sent.
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return canvas.toDataURL('image/jpeg', 0.7);
}
/** Shows a picture that is on its way. Null until it is ready, and for a video. */
export function usePreview({ kind, file }: { kind: 'picture' | 'video'; file: Blob }): string | null {
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(() => {
    let gone = false;
    if (kind === 'picture') void previewOf(file).then((p) => { if (!gone) setPreview(p); }, () => undefined);
    return () => { gone = true; };
  }, [kind, file]);
  return preview;
}

export type Picked = { file: File; kind: 'picture' | 'video'; preview: string | null; seconds: number | null };
/** Looks at a file someone picked. Throws an error that `explain` has words for when it can't be sent, before anything is. */
export async function look(file: File): Promise<Picked> {
  const wrong = whyNot(file);
  if (wrong) throw Object.assign(new Error(wrong), { code: wrong });
  const kind = kindOf(file)!;
  return { file, kind, preview: kind === 'picture' ? await previewOf(file) : null, seconds: kind === 'video' ? await secondsOf(file).catch(() => null) : null };
}
