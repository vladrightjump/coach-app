import { outboxFor } from './outbox.ts';
import { forgetPhone } from './push.ts';
import { supabase } from './supabase.ts';
import { uploadsFor } from './uploads.ts';

/** True while something this person wrote, logged or picked is only on this device, in any tab. */
export async function hasUnsent(user: string): Promise<boolean> {
  const box = outboxFor(user);
  box.reload();
  return box.waiting().length > 0 || (await uploadsFor(user).left()) > 0;
}
/** Signs out here, and deletes what wasn't sent, so nothing of this person stays on the device. */
export async function leave(user: string): Promise<void> {
  outboxFor(user).clear();
  await uploadsFor(user).clear();
  // The next person on this phone shouldn't get their notices.
  await forgetPhone();
  await supabase.auth.signOut({ scope: 'local' });
}
