-- New password links. A coach makes one for a client and sends it, like an invite.
-- The edge function reset-password sets the password for whoever holds the link.

create table private.password_resets (
  -- One link per person: a new one replaces the old one.
  user_id uuid primary key references auth.users (id) on delete cascade,
  workspace_id uuid not null,
  token_hash bytea not null unique,
  expires_at timestamptz not null default now() + interval '1 day',
  -- Removing someone from the group also ends their link.
  foreign key (workspace_id, user_id) references public.members (workspace_id, user_id) on delete cascade
);
create index password_resets_member on private.password_resets (workspace_id, user_id);
alter table private.password_resets enable row level security;
revoke all on private.password_resets from public, anon, authenticated;

-- For anyone in a group, without asking who wants it. Run it by hand when a coach
-- forgot their own password. Never grant it to a role the app uses.
create function private.new_password_reset(ws uuid, person uuid) returns text
language plpgsql set search_path = '' as $$
declare
  token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  insert into private.password_resets (user_id, workspace_id, token_hash)
  values (person, ws, private.hash_token(token))
  on conflict (user_id) do update
    set workspace_id = excluded.workspace_id, token_hash = excluded.token_hash, expires_at = excluded.expires_at;
  return token;
end;
$$;

-- Makes a link for a client and returns its secret once.
create function public.create_password_reset(ws uuid, person uuid) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_coach(ws)
    or not exists (select 1 from public.members m where m.workspace_id = ws and m.user_id = person and m.role = 'client') then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  -- The password opens every group of an account, so one group's coach can't replace it.
  if exists (select 1 from public.members m where m.user_id = person and m.workspace_id <> ws) then
    raise exception 'in_other_group' using errcode = 'P0001';
  end if;
  return private.new_password_reset(ws, person);
end;
$$;

-- What the page shows before the password is chosen. Needs the secret link.
create function public.password_reset_preview(token text)
returns table (person text, email text)
language sql stable security definer set search_path = '' as $$
  select m.name, u.email::text
  from private.password_resets r
  join public.members m on m.workspace_id = r.workspace_id and m.user_id = r.user_id
  join auth.users u on u.id = r.user_id
  where r.token_hash = private.hash_token(token) and r.expires_at > now();
$$;

-- The two steps of the edge function: whose link it is, then end it and sign every device out.
create function public.password_reset_user(token text) returns uuid
language sql stable security definer set search_path = '' as $$
  select r.user_id from private.password_resets r
  where r.token_hash = private.hash_token(token) and r.expires_at > now();
$$;

create function public.finish_password_reset(token text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  person uuid;
begin
  delete from private.password_resets r where r.token_hash = private.hash_token(token) returning r.user_id into person;
  delete from auth.sessions s where s.user_id = person;
end;
$$;

-- A link made by the coach of one group must not open an account that has joined another since.
create function private.end_password_reset() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from private.password_resets r where r.user_id = new.user_id;
  return new;
end;
$$;
create trigger joining_ends_password_links after insert on public.members
  for each row execute function private.end_password_reset();

revoke all on function private.end_password_reset() from public;
revoke all on function private.new_password_reset(uuid, uuid) from public;
revoke all on function public.create_password_reset(uuid, uuid), public.password_reset_preview(text),
  public.password_reset_user(text), public.finish_password_reset(text) from public, anon, authenticated;
grant execute on function public.create_password_reset(uuid, uuid) to authenticated;
grant execute on function public.password_reset_preview(text) to anon, authenticated;
grant execute on function public.password_reset_user(text), public.finish_password_reset(text) to service_role;
