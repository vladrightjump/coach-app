import { useSyncExternalStore } from 'react';

const narrow = matchMedia('(max-width: 900px)');
const watch = (tell: () => void) => {
  narrow.addEventListener('change', tell);
  return () => narrow.removeEventListener('change', tell);
};
/** True where the app uses the phone layout. Same width as in app.css. */
export const usePhone = () => useSyncExternalStore(watch, () => narrow.matches);
export const isPhone = () => narrow.matches;
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Chrome's offer to install the app. It comes once, soon after the page loads. */
type Offer = Event & { prompt: () => Promise<{ outcome: 'accepted' | 'dismissed' }> };
let offer: Offer | null = null;
const listeners = new Set<() => void>();
const setOffer = (next: Offer | null) => {
  offer = next;
  listeners.forEach((tell) => tell());
};
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  setOffer(e as Offer);
});
addEventListener('appinstalled', () => setOffer(null));

export const installed = matchMedia('(display-mode: standalone)').matches || ('standalone' in navigator && navigator.standalone === true);
export const apple = /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/** How this device can put the app on its home screen, or null when it can't or already did. */
export function useInstall(): { how: 'button'; install: () => Promise<void> } | { how: 'share' } | null {
  const current = useSyncExternalStore((tell) => (listeners.add(tell), () => listeners.delete(tell)), () => offer);
  if (installed) return null;
  if (current) {
    return {
      how: 'button',
      install: async () => {
        await current.prompt();
        setOffer(null); // It can be used only once.
      },
    };
  }
  return apple ? { how: 'share' } : null;
}
