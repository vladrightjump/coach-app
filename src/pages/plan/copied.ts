import { useSyncExternalStore } from 'react';
import type { Loose } from '../../lib/spread.ts';

type Copied = { ws: string; sections: Loose[] };
/** Only in memory, so it is still there in another week or person, and gone when the app closes. */
let copied: Copied | null = null;
const listeners = new Set<() => void>();
export function setCopied(next: Copied | null) {
  copied = next;
  listeners.forEach((tell) => tell());
}
export function useCopied(ws: string) {
  const now = useSyncExternalStore((tell) => (listeners.add(tell), () => listeners.delete(tell)), () => copied);
  return now?.ws === ws ? now : null;
}
