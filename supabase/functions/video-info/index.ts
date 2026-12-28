// Asks YouTube for the title of each video and whether it can still be played.
// Uses YouTube's public oEmbed address, which needs no API key.
import { createClient } from 'npm:@supabase/supabase-js@2.121.0';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

type Info = { id: string; status: 'ok' | 'unavailable' | 'unknown'; title: string };

async function look(id: string): Promise<Info> {
  try {
    const url = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (res.ok) return { id, status: 'ok', title: String((await res.json()).title ?? '').slice(0, 300) };
    // 400 and 404: no such video. 401 and 403: private, or embedding is off.
    const gone = [400, 401, 403, 404].includes(res.status);
    return { id, status: gone ? 'unavailable' : 'unknown', title: '' };
  } catch {
    return { id, status: 'unknown', title: '' };
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return reply(405, { error: 'method' });

  const authorization = req.headers.get('Authorization') ?? '';
  const client = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: user } = await client.auth.getUser(authorization.replace(/^Bearer /i, ''));
  if (!user.user) return reply(401, { error: 'not_allowed' });
  const { data: coach } = await client.from('members').select('role').eq('user_id', user.user.id).eq('role', 'coach').limit(1);
  if (!coach?.length) return reply(403, { error: 'not_allowed' });

  const body = await req.json().catch(() => null);
  const ids = Array.isArray(body?.ids) ? [...new Set(body.ids)] : [];
  if (!ids.length || ids.length > 25 || !ids.every((x) => typeof x === 'string' && /^[A-Za-z0-9_-]{11}$/.test(x))) {
    return reply(400, { error: 'ids_invalid' });
  }
  return reply(200, { videos: await Promise.all((ids as string[]).map(look)) });
});
