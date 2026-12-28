import { supabase } from './supabase.ts';

/** Notices on this phone. iPhones allow them only for an app on the home screen. */
const possible = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

export const registerWorker = () => {
  if (possible) void navigator.serviceWorker.register('/sw.js').catch(() => undefined);
};

const bytes = (base64url: string) => Uint8Array.from(atob(base64url.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

export type Allowed = 'on' | 'impossible' | 'blocked' | 'failed';
/** Asks the person, then tells the server where to send notices. Call it from a tap. */
export async function allowNotices(): Promise<Allowed> {
  if (!possible) return 'impossible';
  if (Notification.permission !== 'granted' && (await Notification.requestPermission()) !== 'granted') return 'blocked';
  try {
    const { data, error } = await supabase.functions.invoke<{ key: string }>('notify', { body: { kind: 'key' } });
    if (error || !data) return 'failed';
    const worker = await navigator.serviceWorker.ready;
    const device = (await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(data.key) })).toJSON();
    const saved = await supabase.rpc('save_device', { endpoint: device.endpoint, p256dh: device.keys?.p256dh, auth: device.keys?.auth });
    return saved.error ? 'failed' : 'on';
  } catch {
    return 'failed';
  }
}

export async function forgetPhone(): Promise<void> {
  if (!possible) return;
  try {
    const device = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
    if (!device) return;
    await supabase.from('push_devices').delete().eq('endpoint', device.endpoint);
    await device.unsubscribe();
  } catch {
    // Signing out matters more.
  }
}
export const noticesAllowed = () => possible && Notification.permission === 'granted';
