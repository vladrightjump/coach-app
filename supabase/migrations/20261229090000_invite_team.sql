-- An invite can say which team a client comes into. Without one they train 1:1.
-- Only adds things. Older copies of the app keep making invites as before.

alter table public.invites
  add column team_id uuid,
  add constraint invites_team foreign key (workspace_id, team_id) references public.teams (workspace_id, id) on delete set null (team_id),
  add constraint invites_team_for_clients check (role = 'client' or team_id is null);
create index invites_team_id on public.invites (workspace_id, team_id);
-- The rule for changing the plan of an unused invite covers this column too. The reference keeps the team in the same group.
grant select (team_id), update (team_id) on public.invites to authenticated;

-- The same as before, with a team. Older copies of the app call it without one.
drop function public.create_invite(uuid, text, uuid, text);
create function public.create_invite(ws uuid, person text, program uuid default null, role text default 'client', team uuid default null) returns text
language plpgsql security definer set search_path = '' as $$
declare
  token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not private.is_coach(ws)
    or (program is not null and not exists (select 1 from public.templates t where t.id = program and t.workspace_id = ws and t.kind = 'program'))
    or (team is not null and not exists (select 1 from public.teams t where t.id = team and t.workspace_id = ws and t.archived_at is null)) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  insert into public.invites (workspace_id, name, token_hash, created_by, program_id, role, team_id)
  values (ws, btrim(person), private.hash_token(token), (select auth.uid()), program, create_invite.role, team);
  return token;
end;
$$;

-- The same as before, and it puts them in the team. A team that was deleted meanwhile is left out, so they train 1:1.
create or replace function public.accept_invite(token text) returns uuid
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
  if inv.created_by = me then
    raise exception 'invite_invalid' using errcode = 'P0001';
  end if;
  insert into public.members (workspace_id, user_id, role, name)
  values (inv.workspace_id, me, inv.role, inv.name);
  insert into public.team_members (workspace_id, team_id, user_id)
  select t.workspace_id, t.id, me from public.teams t
  where t.id = inv.team_id and t.workspace_id = inv.workspace_id and t.archived_at is null;
  -- The plan that was waiting for them. They pick its first day.
  if inv.program_id is not null then
    insert into public.program_starts (workspace_id, user_id, program_id) values (inv.workspace_id, me, inv.program_id);
  end if;
  update public.invites set used_at = now(), used_by = me where id = inv.id;
  return inv.workspace_id;
end;
$$;

revoke all on function public.create_invite(uuid, text, uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.create_invite(uuid, text, uuid, text, uuid) to authenticated;
