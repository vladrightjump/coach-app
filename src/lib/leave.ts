import { useQueryClient } from '@tanstack/react-query';
import { forgetPhone } from './push.ts';
import { supabase } from './supabase.ts';

/** Signs out here. Clearing the cache keeps one person's data from showing to the next. */
export function useLeave() {
  const client = useQueryClient();
  return async () => {
    // The next person on this phone shouldn't get their notices.
    await forgetPhone();
    await supabase.auth.signOut({ scope: 'local' });
    client.clear();
  };
}
