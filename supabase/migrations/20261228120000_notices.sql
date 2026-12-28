-- Notices on people's phones: a message, a cheer, and a reminder on training days.
-- The edge function notify sends them. A notice never holds what someone wrote.

-- Browsers that agreed to get notices. The address is only accepted when it belongs to
-- a browser maker, so the function can't be sent anywhere else.
create table public.push_devices (
  endpoint text primary key check (
    char_length(endpoint) <= 1000
    and endpoint ~ '^https://(fcm\.googleapis\.com|[a-z0-9.-]+\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com|[a-z0-9.-]+\.push\.services\.mozilla\.com)/'
  ),
  user_id uuid not null references auth.users (id) on delete cascade,
  p256dh text not null check (char_length(p256dh) between 1 and 200),
  auth text not null check (char_length(auth) between 1 and 100),
  created_at timestamptz not null default now()
);
create index push_devices_user on public.push_devices (user_id);
alter table public.push_devices enable row level security;
revoke all on public.push_devices from anon, authenticated;
grant select, delete on public.push_devices to authenticated;
grant select, delete on public.push_devices to service_role;
create policy "people see their devices" on public.push_devices
  for select to authenticated using (user_id = (select auth.uid()));
create policy "people remove their devices" on public.push_devices
  for delete to authenticated using (user_id = (select auth.uid()));

-- Security definer, because a phone can pass from one account to another.
create function public.save_device(endpoint text, p256dh text, auth text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  insert into public.push_devices as d (endpoint, user_id, p256dh, auth)
  values (save_device.endpoint, (select auth.uid()), save_device.p256dh, save_device.auth)
  on conflict on constraint push_devices_pkey do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, created_at = now();
  -- Nobody carries more phones than this, and one person can't fill the list.
  delete from public.push_devices x where x.user_id = (select auth.uid()) and x.endpoint not in (
    select n.endpoint from public.push_devices n where n.user_id = (select auth.uid())
    order by n.created_at desc, n.endpoint = save_device.endpoint desc limit 5
  );
end;
$$;

-- A new password also ends the notices on every phone, in case one was lost.
create or replace function public.finish_password_reset(token text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  person uuid;
begin
  delete from private.password_resets r where r.token_hash = private.hash_token(token) returning r.user_id into person;
  delete from auth.sessions s where s.user_id = person;
  delete from public.push_devices d where d.user_id = person;
end;
$$;

-- The keys that sign notices. The function makes them on its first run, so nobody ever handles them.
create table private.push_keys (
  only_one boolean primary key default true check (only_one),
  keys jsonb not null,
  -- What the hourly job shows to prove who it is.
  job_secret text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
);
alter table private.push_keys enable row level security;
revoke all on private.push_keys from public, anon, authenticated;

create function public.push_keys(fresh jsonb default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if fresh is not null then
    insert into private.push_keys (keys) values (fresh) on conflict do nothing;
  end if;
  return (select k.keys from private.push_keys k);
end;
$$;

create function public.is_job(secret text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.push_keys k where k.job_secret = secret);
$$;

-- Each message and each cheer is told once.
alter table public.messages add column told boolean not null default false;
alter table public.cheers add column told boolean not null default false;

create function public.message_notice(message uuid, sender uuid)
returns table (user_id uuid, title text, path text)
language sql security definer set search_path = '' as $$
  with m as (
    update public.messages x set told = true
    where x.id = message and x.sender_id = sender and not x.told returning x.*
  )
  select p.user_id, w.name || ' wrote to you', case when p.role = 'coach' then '/inbox?who=' || m.client_id else '/messages' end
  from m
  join public.members w on w.workspace_id = m.workspace_id and w.user_id = m.sender_id
  join public.members p on p.workspace_id = m.workspace_id and p.user_id <> m.sender_id and (p.user_id = m.client_id or p.role = 'coach')
  join public.settings s on s.workspace_id = p.workspace_id and s.user_id = p.user_id and s.message_notes;
$$;

create function public.cheer_notice(part uuid, person uuid, sender uuid)
returns table (user_id uuid, title text, path text)
language sql security definer set search_path = '' as $$
  with c as (
    update public.cheers x set told = true
    where x.part_id = part and x.user_id = person and x.from_id = sender and not x.told and not x.taken_back returning x.*
  )
  select c.user_id, w.name || ' cheered your ' || p.name, '/group?part=' || p.id
  from c
  join public.members w on w.workspace_id = c.workspace_id and w.user_id = c.from_id
  join public.workout_parts p on p.id = c.part_id
  join public.settings s on s.workspace_id = c.workspace_id and s.user_id = c.user_id and s.cheer_notes;
$$;

-- People for whom it is 8 in the morning, with something planned today that isn't done.
create function public.due_reminders(at timestamptz default now())
returns table (user_id uuid, title text, path text)
language sql stable security definer set search_path = '' as $$
  select s.user_id, 'Today: ' || string_agg(p.name, ', ' order by p.position, p.id), '/today'
  from public.settings s
  join pg_catalog.pg_timezone_names z on z.name = s.time_zone
  join public.workout_parts p on p.workspace_id = s.workspace_id and p.day = (at at time zone z.name)::date and p.archived_at is null
  where s.remind
    and extract(hour from at at time zone z.name) = 8
    and case
      when p.user_id is not null then p.user_id = s.user_id
      else not exists (select 1 from public.own_days o where o.workspace_id = s.workspace_id and o.user_id = s.user_id and o.day = p.day)
        and (p.team_id is null or exists (
          select 1 from public.team_members t join public.teams g on g.id = t.team_id
          where t.team_id = p.team_id and t.user_id = s.user_id and g.archived_at is null
        ))
      end
    and not exists (select 1 from public.part_logs l where l.part_id = p.id and l.user_id = s.user_id)
  group by s.workspace_id, s.user_id;
$$;

revoke all on function public.save_device(text, text, text), public.push_keys(jsonb), public.is_job(text),
  public.message_notice(uuid, uuid), public.cheer_notice(uuid, uuid, uuid), public.due_reminders(timestamptz) from public, anon, authenticated;
grant execute on function public.save_device(text, text, text) to authenticated;
grant execute on function public.push_keys(jsonb), public.is_job(text),
  public.message_notice(uuid, uuid), public.cheer_notice(uuid, uuid, uuid), public.due_reminders(timestamptz) to service_role;

-- Asks the function every hour. Skipped where the extensions don't exist, such as in the tests.
do $do$
begin
  if exists (select 1 from pg_catalog.pg_available_extensions where name = 'pg_cron')
    and exists (select 1 from pg_catalog.pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_cron;
    create extension if not exists pg_net;
    perform cron.schedule('remind', '0 * * * *', $job$
      select net.http_post(
        url := 'https://eemizaqtpezpvhqvsocj.supabase.co/functions/v1/notify',
        headers := jsonb_build_object('content-type', 'application/json', 'x-job-secret', k.job_secret),
        body := '{"kind":"remind"}'::jsonb
      ) from private.push_keys k
    $job$);
  end if;
end;
$do$;
