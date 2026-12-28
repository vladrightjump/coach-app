import { useQueryClient } from '@tanstack/react-query';
import { supabase } from './supabase.ts';

/** Signs out here. Clearing the cache keeps one person's data from showing to the next. */
export function useLeave() {
  const client = useQueryClient();
  return async () => {
    await supabase.auth.signOut({ scope: 'local' });
    client.clear();
  };
}
