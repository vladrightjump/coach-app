-- Teams: groups of members who share a plan. Someone can be in several.

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  -- Deleted teams are hidden, so the results in their workouts are kept.
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  unique (workspace_id, id)
);

create table public.team_members (
  workspace_id uuid not null,
  team_id uuid not null,
  user_id uuid not null,
  primary key (team_id, user_id),
  foreign key (workspace_id, team_id) references public.teams (workspace_id, id) on delete cascade,
  foreign key (workspace_id, user_id) references public.members (workspace_id, user_id) on delete cascade
);
create index team_members_user on public.team_members (workspace_id, user_id);
create index team_members_team on public.team_members (workspace_id, team_id);

alter table public.workout_parts
  add column team_id uuid,
  add constraint workout_parts_team foreign key (workspace_id, team_id) references public.teams (workspace_id, id) on delete cascade,
  add constraint workout_parts_one_target check (user_id is null or team_id is null);
create index workout_parts_team_id on public.workout_parts (workspace_id, team_id);

-- Security definer, because policies on teams and team_members would otherwise read each other.
create function private.in_team(team uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.team_members m join public.teams t on t.id = m.team_id
    where m.team_id = team and m.user_id = (select auth.uid()) and t.archived_at is null
  );
$$;
revoke all on function private.in_team(uuid) from public;
grant execute on function private.in_team(uuid) to authenticated;

alter table public.teams enable row level security;
alter table public.team_members enable row level security;
revoke all on public.teams, public.team_members from anon, authenticated;
grant select on public.teams, public.team_members to authenticated;
grant insert (id, workspace_id, name) on public.teams to authenticated;
grant update (name, archived_at) on public.teams to authenticated;
grant insert, delete on public.team_members to authenticated;
grant insert (team_id) on public.workout_parts to authenticated;

create policy "people see their teams, coaches see every team" on public.teams
  for select to authenticated using (private.is_coach(workspace_id) or private.in_team(id));
create policy "coaches make teams" on public.teams
  for insert to authenticated with check (private.is_coach(workspace_id));
create policy "coaches change teams" on public.teams
  for update to authenticated using (private.is_coach(workspace_id)) with check (private.is_coach(workspace_id));

create policy "people see their own place, coaches see everyone" on public.team_members
  for select to authenticated using (user_id = (select auth.uid()) or private.is_coach(workspace_id));
create policy "coaches add people to teams" on public.team_members
  for insert to authenticated with check (private.is_coach(workspace_id));
create policy "coaches take people out of teams" on public.team_members
  for delete to authenticated using (private.is_coach(workspace_id));

drop policy "people see their plan, coaches see every plan" on public.workout_parts;
create policy "people see their plan, coaches see every plan" on public.workout_parts
  for select to authenticated
  using (
    private.is_coach(workspace_id)
    or (
      archived_at is null
      and private.is_member(workspace_id)
      and (user_id is null or user_id = (select auth.uid()))
      and (team_id is null or private.in_team(team_id))
    )
  );
