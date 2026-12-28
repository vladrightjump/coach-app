// Sends notices to phones: a message, a comment on a result, a word in a team's chat, a cheer, or a training reminder.
// The hourly job also removes the files of pictures and videos that were deleted, because the database can't.
// The database writes the words. For a comment they name the section, such as "Ana commented on your Back squat", and never what was written.
// Callers prove who they are here: people with their sign-in, the hourly job with its secret.
import { createClient } from 'npm:@supabase/supabase-js@2.121.0';
import webpush from 'npm:web-push@3.6.7';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
type Notice = { user_id: string; title: string; path: string };
type Device = { endpoint: string; user_id: string; p256dh: string; auth: string };

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
async function rpc<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await admin.rpc(name, args);
  if (error) throw new Error(`${name}: ${error.message}`);
  return data as T;
}

/** Made once and kept in the database. If two runs make them together, both use the ones that were saved. */
async function keys() {
  type Keys = { publicKey: string; privateKey: string };
  return (await rpc<Keys | null>('push_keys')) ?? (await rpc<Keys>('push_keys', { fresh: webpush.generateVAPIDKeys() }));
}

async function send(notices: Notice[]) {
  if (!notices.length) return 0;
  const { publicKey, privateKey } = await keys();
  const { data, error } = await admin.from('push_devices').select('endpoint, user_id, p256dh, auth').in('user_id', notices.map((n) => n.user_id));
  if (error) throw new Error(`push_devices: ${error.message}`);
  const results = await Promise.all(
    (data as Device[]).map(async (d) => {
      const { title, path } = notices.find((n) => n.user_id === d.user_id)!;
      try {
        await webpush.sendNotification({ endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.auth } }, JSON.stringify({ title, path }), {
          vapidDetails: { subject: 'https://parkgym.fit', publicKey, privateKey },
          TTL: 12 * 3600,
          timeout: 10_000,
        });
        return 1;
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        // The person removed the app or switched notices off on that phone.
        if (status === 404 || status === 410) await admin.from('push_devices').delete().eq('endpoint', d.endpoint);
        else console.error('push', d.endpoint.slice(0, 40), status ?? String(e));
        return 0;
      }
    }),
  );
  return results.reduce<number>((a, b) => a + b, 0);
}

/** Files stay on the list for two days, for an upload that was still on its way. Removing one again does no harm. */
async function removeFiles() {
  const paths = await rpc<string[]>('files_to_remove');
  if (!paths.length) return;
  const { error } = await admin.storage.from('media').remove(paths);
  if (error) throw new Error(`media: ${error.message}`);
  await rpc('files_removed', { paths });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return reply(405, { error: 'method' });
  const body = await req.json().catch(() => null);
  try {
    if (body?.kind === 'remind') {
      const secret = req.headers.get('x-job-secret');
      if (!secret || !(await rpc<boolean>('is_job', { secret }))) return reply(401, { error: 'not_allowed' });
      // Reminders go out also when the files can't be removed. The next hour tries again.
      await removeFiles().catch((e) => console.error(String(e)));
      return reply(200, { sent: await send(await rpc<Notice[]>('due_reminders')) });
    }
    const token = req.headers.get('authorization')?.replace(/^Bearer /i, '') ?? '';
    const { data } = await admin.auth.getUser(token);
    const sender = data.user?.id;
    if (!sender) return reply(401, { error: 'not_allowed' });
    if (body?.kind === 'key') return reply(200, { key: (await keys()).publicKey });
    if (body?.kind === 'message' && UUID.test(body.id)) return reply(200, { sent: await send(await rpc<Notice[]>('message_notice', { message: body.id, sender })) });
    if (body?.kind === 'team_message' && UUID.test(body.id)) return reply(200, { sent: await send(await rpc<Notice[]>('team_message_notice', { message: body.id, sender })) });
    if (body?.kind === 'cheer' && UUID.test(body.part) && UUID.test(body.person)) {
      return reply(200, { sent: await send(await rpc<Notice[]>('cheer_notice', { part: body.part, person: body.person, sender })) });
    }
    return reply(400, { error: 'kind' });
  } catch (e) {
    console.error(String(e));
    return reply(500, { error: 'server' });
  }
});
