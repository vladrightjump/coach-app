import type { Session } from '@supabase/supabase-js';
import { createContext, use } from 'react';

/** undefined while it loads, null when signed out. */
export const SessionContext = createContext<Session | null | undefined>(undefined);
export const useSession = () => use(SessionContext);
