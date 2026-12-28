-- Workspaces, members and invites.
-- Every record belongs to a workspace, so more coaches can join later
-- without seeing each other's clients.

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  created_at timestamptz not null default now()
);

create table public.members (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('coach', 'client')),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  joined_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);
create index members_user on public.members (user_id);

create table public.invites (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  role text not null default 'client' check (role in ('coach', 'client')),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  -- Only the hash is kept. The link itself is shown once, when it is made.
  token_hash bytea not null unique,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days',
  used_at timestamptz,
  used_by uuid references auth.users (id) on delete set null
);
create index invites_workspace on public.invites (workspace_id);
create index invites_created_by on public.invites (created_by);
create index invites_used_by on public.invites (used_by);

-- Security definer, because a policy on members that reads members would loop.
create function private.is_member(ws uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.members m
    where m.workspace_id = ws and m.user_id = (select auth.uid())
  );
$$;

create function private.is_coach(ws uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.members m
    where m.workspace_id = ws and m.user_id = (select auth.uid()) and m.role = 'coach'
  );
$$;

revoke all on function private.is_member(uuid), private.is_coach(uuid) from public;
grant execute on function private.is_member(uuid), private.is_coach(uuid) to authenticated;

alter table public.workspaces enable row level security;
alter table public.members enable row level security;
alter table public.invites enable row level security;

revoke all on public.workspaces, public.members, public.invites from anon, authenticated;
grant select on public.workspaces to authenticated;
grant select, delete on public.members to authenticated;
grant select (id, workspace_id, role, name, created_at, expires_at, used_at) on public.invites to authenticated;
grant delete on public.invites to authenticated;

create policy "members see their workspace" on public.workspaces
  for select to authenticated using (private.is_member(id));

create policy "people see themselves, coaches see everyone" on public.members
  for select to authenticated
  using (user_id = (select auth.uid()) or private.is_coach(workspace_id));

create policy "coaches remove clients" on public.members
  for delete to authenticated
  using (role = 'client' and private.is_coach(workspace_id));

create policy "coaches see invites" on public.invites
  for select to authenticated using (private.is_coach(workspace_id));

create policy "coaches cancel unused invites" on public.invites
  for delete to authenticated
  using (used_at is null and private.is_coach(workspace_id));

create function private.hash_token(token text) returns bytea
language sql immutable set search_path = '' as $$
  select sha256(convert_to(token, 'UTF8'));
$$;

-- Makes a client invite and returns its secret once.
create function public.create_invite(ws uuid, person text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not private.is_coach(ws) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  insert into public.invites (workspace_id, name, token_hash, created_by)
  values (ws, btrim(person), private.hash_token(token), (select auth.uid()));
  return token;
end;
$$;

-- What the join page shows before anyone signs in. Needs the secret link.
create function public.invite_preview(token text)
returns table (workspace_name text, person text, role text)
language sql stable security definer set search_path = '' as $$
  select w.name, i.name, i.role
  from public.invites i join public.workspaces w on w.id = i.workspace_id
  where i.token_hash = private.hash_token(token)
    and i.used_at is null and i.expires_at > now();
$$;

create function public.accept_invite(token text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  inv public.invites;
begin
  if me is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into inv from public.invites i
  where i.token_hash = private.hash_token(token)
    and i.used_at is null and i.expires_at > now()
  for update;
  if not found then
    raise exception 'invite_invalid' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.members m where m.workspace_id = inv.workspace_id and m.user_id = me) then
    raise exception 'already_member' using errcode = 'P0001';
  end if;
  insert into public.members (workspace_id, user_id, role, name)
  values (inv.workspace_id, me, inv.role, inv.name);
  update public.invites set used_at = now(), used_by = me where id = inv.id;
  return inv.workspace_id;
end;
$$;

revoke all on function private.hash_token(text) from public;
revoke all on function public.create_invite(uuid, text), public.invite_preview(text), public.accept_invite(text) from public, anon, authenticated;
grant execute on function public.create_invite(uuid, text), public.accept_invite(text) to authenticated;
grant execute on function public.invite_preview(text) to anon, authenticated, service_role;
