-- The exercise library. Each workspace has its own copy of the starter list,
-- so a coach can rename or change anything without affecting others.

create table public.exercises (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  synonyms text[] not null default '{}' check (cardinality(synonyms) <= 12),
  kind text not null check (kind in ('warm_up', 'strength', 'engine', 'easy')),
  measure text not null check (measure in ('weight_reps', 'reps', 'time', 'distance_time')),
  equipment text not null default '',
  muscles text[] not null default '{}',
  instructions text not null default '' check (char_length(instructions) <= 8000),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  -- Lets videos prove they are in the same workspace as their exercise.
  unique (workspace_id, id)
);
create unique index exercises_name on public.exercises (workspace_id, lower(name)) where archived_at is null;

create table public.exercise_videos (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  exercise_id uuid not null,
  youtube_id text not null check (youtube_id ~ '^[A-Za-z0-9_-]{11}$'),
  title text not null default '' check (char_length(title) <= 300),
  start_seconds integer not null default 0 check (start_seconds between 0 and 86400),
  -- The lowest position is the video a workout uses by default.
  position integer not null default 0,
  -- YouTube asks for stored titles to be refreshed within 30 days.
  checked_at timestamptz not null default now(),
  unavailable boolean not null default false,
  created_at timestamptz not null default now(),
  foreign key (workspace_id, exercise_id) references public.exercises (workspace_id, id) on delete cascade,
  unique (exercise_id, youtube_id)
);
create index exercise_videos_exercise on public.exercise_videos (workspace_id, exercise_id);

alter table public.exercises enable row level security;
alter table public.exercise_videos enable row level security;
revoke all on public.exercises, public.exercise_videos from anon, authenticated;

grant select on public.exercises, public.exercise_videos to authenticated;
grant insert (workspace_id, name, synonyms, kind, measure, equipment, muscles, instructions) on public.exercises to authenticated;
-- workspace_id is left out, so nothing can be moved to another workspace.
grant update (name, synonyms, kind, measure, equipment, muscles, instructions, archived_at) on public.exercises to authenticated;
grant insert (workspace_id, exercise_id, youtube_id, title, start_seconds, position) on public.exercise_videos to authenticated;
grant update (title, start_seconds, position, checked_at, unavailable) on public.exercise_videos to authenticated;
grant delete on public.exercise_videos to authenticated;

create policy "members read exercises" on public.exercises
  for select to authenticated using (private.is_member(workspace_id));
create policy "coaches add exercises" on public.exercises
  for insert to authenticated with check (private.is_coach(workspace_id));
create policy "coaches change exercises" on public.exercises
  for update to authenticated using (private.is_coach(workspace_id)) with check (private.is_coach(workspace_id));

create policy "members read videos" on public.exercise_videos
  for select to authenticated using (private.is_member(workspace_id));
create policy "coaches add videos" on public.exercise_videos
  for insert to authenticated with check (private.is_coach(workspace_id));
create policy "coaches change videos" on public.exercise_videos
  for update to authenticated using (private.is_coach(workspace_id)) with check (private.is_coach(workspace_id));
create policy "coaches remove videos" on public.exercise_videos
  for delete to authenticated using (private.is_coach(workspace_id));

-- The list every new workspace starts with. Only the server reads it.
create table private.starter_exercises (
  name text primary key,
  synonyms text[] not null default '{}',
  kind text not null,
  measure text not null,
  equipment text not null default '',
  muscles text[] not null default '{}',
  instructions text not null default ''
);

create function private.new_workspace(workspace_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare ws uuid;
begin
  insert into public.workspaces (name) values (workspace_name) returning id into ws;
  insert into public.exercises (workspace_id, name, synonyms, kind, measure, equipment, muscles, instructions)
  select ws, s.name, s.synonyms, s.kind, s.measure, s.equipment, s.muscles, s.instructions
  from private.starter_exercises s;
  return ws;
end;
$$;
revoke all on function private.new_workspace(text) from public;
