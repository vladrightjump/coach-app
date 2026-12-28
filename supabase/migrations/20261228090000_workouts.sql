-- Workouts, and what people did with them.
-- A day is made of parts. A part is for one person, or for everyone in the
-- workspace when user_id is null.

-- Security definer, because clients can't read other members.
create function private.has_member(ws uuid, person uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members m where m.workspace_id = ws and m.user_id = person);
$$;
revoke all on function private.has_member(uuid, uuid) from public;
grant execute on function private.has_member(uuid, uuid) to authenticated;

create table public.workout_parts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid references auth.users (id) on delete cascade,
  day date not null,
  position integer not null default 0,
  kind text not null check (kind in ('warm_up', 'strength', 'engine', 'easy')),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  note text not null default '' check (char_length(note) <= 4000),
  minutes integer check (minutes between 1 and 600),
  -- What people log for the part as a whole: that it's done, or their time.
  score text not null default 'done' check (score in ('done', 'time')),
  -- The exercises, in order: id, exercise_id, name, sets, reps, pct, kg, rest.
  items jsonb not null default '[]' check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) <= 30 and pg_column_size(items) <= 32000),
  -- Deleted parts are hidden, so the results in them are kept.
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  unique (workspace_id, id)
);
create index workout_parts_day on public.workout_parts (workspace_id, day);
create index workout_parts_user on public.workout_parts (user_id);

create table public.part_logs (
  workspace_id uuid not null,
  part_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  seconds integer check (seconds between 1 and 86400),
  done_at timestamptz not null default now(),
  primary key (part_id, user_id),
  foreign key (workspace_id, part_id) references public.workout_parts (workspace_id, id) on delete cascade
);
create index part_logs_day on public.part_logs (workspace_id, user_id, day);

create table public.set_logs (
  workspace_id uuid not null,
  part_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  item_id text not null check (char_length(item_id) between 1 and 40),
  set_no integer not null check (set_no between 1 and 50),
  exercise_id uuid not null,
  day date not null,
  kg numeric(6, 2) check (kg between 0 and 1000),
  reps integer check (reps between 0 and 10000),
  done_at timestamptz not null default now(),
  primary key (part_id, user_id, item_id, set_no),
  foreign key (workspace_id, part_id) references public.workout_parts (workspace_id, id) on delete cascade,
  foreign key (workspace_id, exercise_id) references public.exercises (workspace_id, id) on delete cascade
);
create index set_logs_day on public.set_logs (workspace_id, user_id, day);
create index set_logs_exercise on public.set_logs (workspace_id, exercise_id);

create table public.feedback (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  feel integer not null check (feel between 1 and 5),
  energy integer not null check (energy between 1 and 5),
  pain text not null default '' check (char_length(pain) <= 80),
  note text not null default '' check (char_length(note) <= 2000),
  sent_at timestamptz not null default now(),
  primary key (workspace_id, user_id, day)
);
create index feedback_user on public.feedback (user_id);

-- The most someone can lift once. Percentages in a workout use it.
create table public.best_lifts (
  workspace_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  exercise_id uuid not null,
  kg numeric(6, 2) not null check (kg between 1 and 1000),
  updated_at timestamptz not null default now(),
  primary key (workspace_id, user_id, exercise_id),
  foreign key (workspace_id, exercise_id) references public.exercises (workspace_id, id) on delete cascade
);
create index best_lifts_exercise on public.best_lifts (workspace_id, exercise_id);
create index best_lifts_user on public.best_lifts (user_id);

alter table public.workout_parts enable row level security;
alter table public.part_logs enable row level security;
alter table public.set_logs enable row level security;
alter table public.feedback enable row level security;
alter table public.best_lifts enable row level security;
revoke all on public.workout_parts, public.part_logs, public.set_logs, public.feedback, public.best_lifts from anon, authenticated;

grant select on public.workout_parts to authenticated;
grant insert (workspace_id, user_id, day, position, kind, name, note, minutes, score, items) on public.workout_parts to authenticated;
-- workspace_id and user_id are left out, so results can't end up under someone else's plan.
grant update (day, position, kind, name, note, minutes, score, items, archived_at) on public.workout_parts to authenticated;
grant select, insert, update, delete on public.part_logs, public.set_logs to authenticated;
grant select, insert, update on public.feedback, public.best_lifts to authenticated;

create policy "people see their plan, coaches see every plan" on public.workout_parts
  for select to authenticated
  using (
    private.is_coach(workspace_id)
    or (archived_at is null and (user_id is null or user_id = (select auth.uid())) and private.is_member(workspace_id))
  );
create policy "coaches write plans for their members" on public.workout_parts
  for insert to authenticated
  with check (private.is_coach(workspace_id) and (user_id is null or private.has_member(workspace_id, user_id)));
create policy "coaches change plans" on public.workout_parts
  for update to authenticated using (private.is_coach(workspace_id)) with check (private.is_coach(workspace_id));

-- People write only their own results, and only in parts they can see: the
-- inner select goes through the policy on workout_parts.
create policy "people and their coach read results" on public.part_logs
  for select to authenticated
  using ((user_id = (select auth.uid()) and private.is_member(workspace_id)) or private.is_coach(workspace_id));
create policy "people log their own parts" on public.part_logs
  for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (select 1 from public.workout_parts p where p.id = part_id and p.workspace_id = part_logs.workspace_id));
create policy "people change their own parts" on public.part_logs
  for update to authenticated
  using (user_id = (select auth.uid()) and private.is_member(workspace_id))
  with check (user_id = (select auth.uid()) and exists (select 1 from public.workout_parts p where p.id = part_id and p.workspace_id = part_logs.workspace_id));
create policy "people undo their own parts" on public.part_logs
  for delete to authenticated using (user_id = (select auth.uid()) and private.is_member(workspace_id));

create policy "people and their coach read sets" on public.set_logs
  for select to authenticated
  using ((user_id = (select auth.uid()) and private.is_member(workspace_id)) or private.is_coach(workspace_id));
create policy "people log their own sets" on public.set_logs
  for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (select 1 from public.workout_parts p where p.id = part_id and p.workspace_id = set_logs.workspace_id));
create policy "people change their own sets" on public.set_logs
  for update to authenticated
  using (user_id = (select auth.uid()) and private.is_member(workspace_id))
  with check (user_id = (select auth.uid()) and exists (select 1 from public.workout_parts p where p.id = part_id and p.workspace_id = set_logs.workspace_id));
create policy "people undo their own sets" on public.set_logs
  for delete to authenticated using (user_id = (select auth.uid()) and private.is_member(workspace_id));

create policy "people and their coach read feedback" on public.feedback
  for select to authenticated
  using ((user_id = (select auth.uid()) and private.is_member(workspace_id)) or private.is_coach(workspace_id));
create policy "people send feedback" on public.feedback
  for insert to authenticated with check (user_id = (select auth.uid()) and private.is_member(workspace_id));
create policy "people change their feedback" on public.feedback
  for update to authenticated
  using (user_id = (select auth.uid()) and private.is_member(workspace_id))
  with check (user_id = (select auth.uid()) and private.is_member(workspace_id));

create policy "people and their coach read best lifts" on public.best_lifts
  for select to authenticated
  using ((user_id = (select auth.uid()) and private.is_member(workspace_id)) or private.is_coach(workspace_id));
create policy "people and their coach set best lifts" on public.best_lifts
  for insert to authenticated
  with check (private.has_member(workspace_id, user_id) and (user_id = (select auth.uid()) or private.is_coach(workspace_id)));
create policy "people and their coach change best lifts" on public.best_lifts
  for update to authenticated
  using ((user_id = (select auth.uid()) and private.is_member(workspace_id)) or private.is_coach(workspace_id))
  with check (private.has_member(workspace_id, user_id) and (user_id = (select auth.uid()) or private.is_coach(workspace_id)));
