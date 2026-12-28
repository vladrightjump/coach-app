// Sets a new password for someone who holds a valid new password link.
// Public on purpose: the link's secret is the permission, and the person can't sign in yet.
import { createClient } from 'npm:@supabase/supabase-js@2.121.0';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return reply(405, { error: 'method' });

  const body = await req.json().catch(() => null);
  const token = typeof body?.token === 'string' ? body.token : '';
  const password = typeof body?.password === 'string' ? body.password : '';
  if (!/^[0-9a-f]{64}$/.test(token)) return reply(404, { error: 'link_invalid' });
  if (password.length < 10 || password.length > 72) return reply(400, { error: 'password_invalid' });

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userId, error: lookupError } = await admin.rpc('password_reset_user', { token });
  if (lookupError) {
    console.error('password_reset_user', lookupError.message);
    return reply(500, { error: 'server' });
  }
  if (!userId) return reply(404, { error: 'link_invalid' });

  const { error } = await admin.auth.admin.updateUserById(userId, { password });
  if (error) {
    if (error.code === 'weak_password') return reply(400, { error: 'password_invalid' });
    console.error('updateUserById', error.code, error.message);
    return reply(500, { error: 'server' });
  }
  // Only now, so a refused password doesn't use up the link.
  const { error: finishError } = await admin.rpc('finish_password_reset', { token });
  if (finishError) {
    console.error('finish_password_reset', finishError.message);
    return reply(500, { error: 'server' });
  }
  return reply(200, { ok: true });
});
