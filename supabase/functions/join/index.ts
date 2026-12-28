// Creates an account for someone who holds a valid invite link.
// Public on purpose: the invite's secret is the permission. The person then
// signs in and calls accept_invite, which gives them their role.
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
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body?.password === 'string' ? body.password : '';
  if (!/^[0-9a-f]{64}$/.test(token)) return reply(404, { error: 'invite_invalid' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return reply(400, { error: 'email_invalid' });
  if (password.length < 10 || password.length > 72) return reply(400, { error: 'password_invalid' });

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: invite, error: inviteError } = await admin.rpc('invite_preview', { token }).maybeSingle();
  if (inviteError) {
    console.error('invite_preview', inviteError.message);
    return reply(500, { error: 'server' });
  }
  if (!invite) return reply(404, { error: 'invite_invalid' });

  const { error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) {
    if (error.code === 'email_exists') return reply(409, { error: 'email_exists' });
    if (error.code === 'weak_password') return reply(400, { error: 'password_invalid' });
    console.error('createUser', error.code, error.message);
    return reply(500, { error: 'server' });
  }
  return reply(200, { ok: true });
});
