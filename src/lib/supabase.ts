import { createClient } from '@supabase/supabase-js';

export const ADDRESS: string = import.meta.env.VITE_SUPABASE_URL;
export const KEY: string = import.meta.env.VITE_SUPABASE_KEY;
export const supabase = createClient(ADDRESS, KEY);
