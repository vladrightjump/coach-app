-- Programs written by day number, plans that wait for someone who was invited, versions of a section,
-- sections for several teams, and training phases.
-- Only adds things. Older copies of the app keep saving sections, results and invites as before.

-- Everything a section can be for, in one place: one person, a team with the other teams that have it too, or
-- everyone when both are null. That the person is in the group, and when they see it, is checked by who asks.
create function private.reaches(ws uuid, to_user uuid, to_team uuid, also_to uuid[], person uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when to_user is not null then to_user = person
    else to_team is null or exists (
      select 1 from public.team_members m join public.teams t on t.id = m.team_id
      where m.user_id = person and (m.team_id = to_team or m.team_id = any (also_to)) and t.workspace_id = ws and t.archived_at is null)
  end;
$$;

-- For check constraints, so they read no tables.
-- Versions are none, or two or three. The first is the main one: its exercises are those of the section itself.
create function private.fits_versions(v jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select case
    when jsonb_typeof(v) <> 'array' then false
    when jsonb_array_length(v) = 0 then true
    when jsonb_array_length(v) not in (2, 3) or pg_column_size(v) > 128000 then false
    else (
      select coalesce(bool_and(case
          when jsonb_typeof(e) <> 'object' then false
          else coalesce(char_length(e ->> 'id') between 1 and 40 and char_length(e ->> 'name') <= 40 and char_length(e ->> 'about') <= 200
            and case when n = 1 then e ->> 'id' = 'main' and not e ? 'items' when jsonb_typeof(e -> 'items') = 'array' then jsonb_array_length(e -> 'items') <= 30 end, false)
        end) and count(distinct e ->> 'id') = count(*), false)
      from jsonb_array_elements(v) with ordinality x(e, n))
  end;
$$;
-- Up to three words for a day of the week, from Monday, 1: {"1": ["strength"], "3": ["run", "core"]}.
create function private.fits_focus(focus jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(focus) = 'object' and (
    select coalesce(bool_and(d.key in ('1', '2', '3', '4', '5', '6', '7') and case
        when jsonb_typeof(d.value) <> 'array' then false
        when jsonb_array_length(d.value) > 3 then false
        else (select coalesce(bool_and(jsonb_typeof(w) = 'string' and char_length(btrim(w #>> '{}')) between 1 and 24), true) from jsonb_array_elements(d.value) w)
      end), true)
    from jsonb_each(case when jsonb_typeof(focus) = 'object' then focus else '{}' end) d);
$$;

-- A program is a template of its own kind. It can be empty while it is being written.
alter table public.templates
  drop constraint templates_parts_check,
  add constraint templates_parts_check check (jsonb_typeof(parts) = 'array' and jsonb_array_length(parts) <= 2000 and (kind = 'program' or jsonb_array_length(parts) > 0) and pg_column_size(parts) <= 2000000),
  -- Who it is for, such as "Has lifted a year".
  add column level text not null default '' check (char_length(level) <= 200),
  add column days_a_week integer check (days_a_week between 1 and 7),
  add column minutes integer check (minutes between 1 and 600),
  -- Written only for one person who was invited. It goes away with their invite.
  add column personal boolean not null default false,
  -- One more with each change. A change says which count it was made from, so two coaches never write over each other without knowing.
  add column edits integer not null default 0,
  add constraint templates_in_workspace unique (workspace_id, id);
grant insert (level, days_a_week, minutes, personal), update (level, days_a_week, minutes) on public.templates to authenticated;
create function private.count_edit() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.edits := old.edits + 1;
  return new;
end $$;
create trigger templates_edited before update of name, level, length, parts, days_a_week, minutes, tags on public.templates
  for each row execute function private.count_edit();

-- A program that was given to someone. It waits until a first day is picked. From then on it is a copy, with its own name and length.
create table public.program_starts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  user_id uuid not null,
  program_id uuid not null,
  first_day date,
  name text,
  length integer,
  -- The first day that was taken away.
  stopped_on date,
  given_at timestamptz not null default now(),
  foreign key (workspace_id, user_id) references public.members (workspace_id, user_id) on delete cascade,
  foreign key (workspace_id, program_id) references public.templates (workspace_id, id) on delete cascade,
  constraint program_starts_complete check (case when first_day is null then name is null and length is null and stopped_on is null else name is not null and length is not null end)
);
-- Giving it twice, or starting it twice on one day, is one time.
create unique index program_starts_once on public.program_starts (user_id, program_id, first_day) nulls not distinct where stopped_on is null;
create index program_starts_user on public.program_starts (workspace_id, user_id);
create index program_starts_program on public.program_starts (workspace_id, program_id);
alter table public.program_starts enable row level security;
revoke all on public.program_starts from anon, authenticated;
-- The rest goes through the functions below.
grant select, delete on public.program_starts to authenticated;
create policy "people see what they were given, coaches see all" on public.program_starts
  for select to authenticated using ((user_id = (select auth.uid()) and private.is_member(workspace_id)) or private.is_coach(workspace_id));
create policy "coaches take back what hasn't started" on public.program_starts
  for delete to authenticated using (first_day is null and private.is_coach(workspace_id));

alter table public.workout_parts
  -- Nobody may write it, so it always says the truth. The section outlives the start when someone leaves.
  add column start_id uuid references public.program_starts (id) on delete set null,
  -- Other teams that have this section too, with one ranking for all of them.
  add column also_teams uuid[] not null default '{}' check (cardinality(also_teams) <= 50 and (also_teams = '{}' or (team_id is not null and team_id <> all (also_teams)))),
  add column versions jsonb not null default '[]' check (private.fits_versions(versions));
create index workout_parts_start on public.workout_parts (start_id) where start_id is not null;
grant insert (also_teams, versions), update (also_teams, versions) on public.workout_parts to authenticated;

-- Which version someone did, and what it was called, because the coach can take it away later.
alter table public.part_logs
  add column version text not null default 'main' check (char_length(version) between 1 and 40),
  add column version_name text check (char_length(version_name) <= 40);

-- True when a section is in the plan of this person. On a day changed for them, the shared ones aren't.
create or replace function private.is_for(part uuid, person uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.workout_parts p
    where p.id = part and private.reaches(p.workspace_id, p.user_id, p.team_id, p.also_teams, person)
      and (p.user_id is not null or not exists (select 1 from public.own_days o where o.workspace_id = p.workspace_id and o.user_id = person and o.day = p.day))
  );
$$;

grant execute on function private.reaches(uuid, uuid, uuid, uuid[], uuid), private.fits_versions(jsonb), private.fits_focus(jsonb) to authenticated;
alter policy "people see their plan, coaches see every plan" on public.workout_parts
  using (
    private.is_coach(workspace_id)
    or (
      archived_at is null
      and (visible_from is null or visible_from <= now())
      and private.is_member(workspace_id)
      and private.reaches(workspace_id, user_id, team_id, also_teams, (select auth.uid()))
    )
  );

-- The rest reads past the rules of the table, so it checks for itself that a section is visible.
create or replace function private.in_group_part(part uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.workout_parts p
    where p.id = part and p.user_id is null and p.score = 'time' and p.archived_at is null
      and (private.is_coach(p.workspace_id) or (
        (p.visible_from is null or p.visible_from <= now())
        and private.is_member(p.workspace_id) and private.reaches(p.workspace_id, p.user_id, p.team_id, p.also_teams, (select auth.uid()))))
  );
$$;

create or replace function public.due_reminders(at timestamptz default now())
returns table (user_id uuid, title text, path text)
language sql stable security definer set search_path = '' as $$
  select s.user_id, 'Today: ' || string_agg(p.name, ', ' order by p.position, p.id), '/today'
  from public.settings s
  join pg_catalog.pg_timezone_names z on z.name = s.time_zone
  join public.workout_parts p on p.workspace_id = s.workspace_id and p.day = (at at time zone z.name)::date and p.archived_at is null
    and (p.visible_from is null or p.visible_from <= at)
  where s.remind
    and extract(hour from at at time zone z.name) = 8
    and private.is_for(p.id, s.user_id)
    and not exists (select 1 from public.part_logs l where l.part_id = p.id and l.user_id = s.user_id)
  group by s.workspace_id, s.user_id;
$$;

-- The same as before, for sections of several teams too. They show up when the last of the teams may see them.
create function private.visible_from(ws uuid, person uuid, team uuid, also_to uuid[], on_day date) returns timestamptz
language plpgsql stable security definer set search_path = '' as $$
declare
  r public.publish_rules;
  zone text;
  found_some boolean;
  at timestamptz;
begin
  if not exists (select 1 from public.publish_rules x where x.workspace_id = ws) then
    return null;
  end if;
  zone := private.coach_zone(ws);
  if person is not null then
    select * into r from public.publish_rules x where x.workspace_id = ws and x.user_id = person;
    if found then
      return private.shows_at(r, on_day, zone);
    end if;
    select count(*) > 0, max(private.shows_at(x, on_day, zone)) into found_some, at
    from public.publish_rules x
    join public.team_members m on m.team_id = x.team_id and m.user_id = person
    join public.teams t on t.id = x.team_id and t.archived_at is null
    where x.workspace_id = ws;
    if found_some then
      return at;
    end if;
  elsif team is not null then
    -- Each team has its own rule, or else the one for everyone.
    select max(private.shows_at(x, on_day, zone)) into at
    from (select team as id union select t.id from public.teams t where t.id = any (also_to) and t.workspace_id = ws and t.archived_at is null) t
    join public.publish_rules x on x.workspace_id = ws and x.user_id is null
      and (x.team_id = t.id or (x.team_id is null and not exists (select 1 from public.publish_rules y where y.workspace_id = ws and y.team_id = t.id)));
    return at;
  end if;
  select * into r from public.publish_rules x where x.workspace_id = ws and x.user_id is null and x.team_id is null;
  return private.shows_at(r, on_day, zone);
end;
$$;

-- For new sections, and for those that move to another day or get other teams.
create or replace function private.set_visible_from() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- A program shows as a whole from the moment it starts.
  if new.start_id is not null then
    new.visible_from := null;
    return new;
  end if;
  -- Another team never hides what people already see.
  if tg_op = 'UPDATE' and new.day = old.day and (new.also_teams = old.also_teams or old.visible_from is null or old.visible_from <= now()) then
    return new;
  end if;
  new.visible_from := private.visible_from(new.workspace_id, new.user_id, new.team_id, new.also_teams, new.day);
  if new.visible_from > now() and (
    -- People keep what they already did.
    exists (select 1 from public.part_logs l where l.part_id = new.id)
    or exists (select 1 from public.set_logs s where s.part_id = new.id)
    -- They can already see this day, so what is added to it shows too. With several teams, each of them has to see it.
    or not exists (
      select 1 from unnest(array_append(new.also_teams, new.team_id)) as t(id)
      where not exists (
        select 1 from public.workout_parts p
        where p.workspace_id = new.workspace_id and p.day = new.day and p.id <> new.id and p.archived_at is null and p.start_id is null
          and (p.visible_from is null or p.visible_from <= now())
          and p.user_id is not distinct from new.user_id and (p.team_id is not distinct from t.id or t.id = any (p.also_teams))
      )
    )
    -- A day changed for one person replaces the shared one.
    or (new.own_day and exists (
      select 1 from public.workout_parts p
      where p.workspace_id = new.workspace_id and p.day = new.day and p.id <> new.id and p.archived_at is null and p.user_id is null
        and (p.visible_from is null or p.visible_from <= now())
        and private.reaches(p.workspace_id, p.user_id, p.team_id, p.also_teams, new.user_id)
    ))
  ) then
    new.visible_from := null;
  end if;
  return new;
end;
$$;
drop trigger workout_parts_visible_from on public.workout_parts;
create trigger workout_parts_visible_from before insert or update of day, also_teams on public.workout_parts
  for each row execute function private.set_visible_from();

create or replace function private.recount_visible_from(ws uuid, person uuid default null) returns void
language sql security definer set search_path = '' as $$
  update public.workout_parts p set visible_from = private.visible_from(p.workspace_id, p.user_id, p.team_id, p.also_teams, p.day)
  where p.workspace_id = ws and p.visible_from > now() and (person is null or p.user_id = person);
$$;
drop function private.visible_from(uuid, uuid, uuid, date);

-- What a deleted team shares with others goes to the next of them, with the results in it. The deleted one stays among
-- the others, where it doesn't count, so it has its sections again when it is brought back.
create function private.team_archived() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.archived_at is not null then
    update public.workout_parts p set team_id = n.id, also_teams = array_append(array_remove(p.also_teams, n.id), new.id)
    from public.workout_parts q
    cross join lateral (
      select t.id from unnest(q.also_teams) with ordinality x(id, at) join public.teams t on t.id = x.id
      where t.workspace_id = q.workspace_id and t.archived_at is null order by x.at limit 1
    ) n
    where q.workspace_id = new.workspace_id and q.team_id = new.id and q.also_teams <> '{}' and p.id = q.id;
  end if;
  -- Its rule for when people see their plan ends, or counts again.
  perform private.recount_visible_from(new.workspace_id);
  return null;
end;
$$;
create trigger teams_archived after update of archived_at on public.teams
  for each row when ((old.archived_at is null) <> (new.archived_at is null)) execute function private.team_archived();

-- The same as before, for sections of several teams too, and fast with a whole year of plans: what is for one person is
-- found by the person, and the rule for who a section is for is asked once for each group of teams, not for each section.
create or replace function public.plan_reach(ws uuid) returns table (user_id uuid, last_day date, due_on date, planned_to date)
language sql stable security definer set search_path = '' as $$
  with own as (
    select p.user_id, max(p.day) as day from public.workout_parts p
    where p.workspace_id = ws and p.user_id is not null and p.archived_at is null group by p.user_id
  ), shared as materialized (
    select distinct p.team_id, p.also_teams, p.day from public.workout_parts p
    where p.workspace_id = ws and p.user_id is null and p.archived_at is null
  ), groups as materialized (
    select m.user_id, g.team_id, g.also_teams
    from public.members m join (select distinct s.team_id, s.also_teams from shared s) g on private.reaches(ws, null, g.team_id, g.also_teams, m.user_id)
    where m.workspace_id = ws and m.role = 'client'
  ), together as (
    select g.user_id, max(s.day) as day
    from groups g join shared s on s.also_teams = g.also_teams and s.team_id is not distinct from g.team_id
    where not exists (select 1 from public.own_days o where o.workspace_id = ws and o.user_id = g.user_id and o.day = s.day)
    group by g.user_id
  )
  select m.user_id, greatest(a.day, t.day), n.due_on, n.planned_to
  from public.members m
  left join own a on a.user_id = m.user_id
  left join together t on t.user_id = m.user_id
  left join public.coach_notes n on n.workspace_id = m.workspace_id and n.user_id = m.user_id
  where m.workspace_id = ws and m.role = 'client' and (select private.is_coach(ws));
$$;

-- The same as before, with the other teams and the versions. A phone with an older copy of the app sends a section
-- without the new columns, and then they stay as they are.
create or replace function public.save_day(ws uuid, parts jsonb, hide uuid[] default '{}', show uuid[] default '{}',
  person uuid default null, on_day date default null, own text default null) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if not private.is_coach(ws) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  -- What someone already did would disappear from their day.
  if own is not null and exists (
    select 1 from public.workout_parts p
    where p.workspace_id = ws and p.day = on_day and p.archived_at is null
      and case own
        when 'on' then p.user_id is null and not exists (select 1 from public.own_days o where o.workspace_id = ws and o.user_id = person and o.day = on_day)
        else p.user_id = person and p.own_day
      end
      and (exists (select 1 from public.part_logs l where l.part_id = p.id and l.user_id = person)
        or exists (select 1 from public.set_logs s where s.part_id = p.id and s.user_id = person))
  ) then
    raise exception 'already_logged' using errcode = 'P0001';
  end if;
  if own = 'on' then
    insert into public.own_days (workspace_id, user_id, day) values (ws, person, on_day) on conflict do nothing;
  elsif own = 'off' then
    update public.workout_parts set archived_at = now()
    where workspace_id = ws and user_id = person and day = on_day and own_day and archived_at is null;
    delete from public.own_days where workspace_id = ws and user_id = person and day = on_day;
  end if;
  update public.workout_parts set archived_at = now() where workspace_id = ws and id = any (hide);
  update public.workout_parts set archived_at = null where workspace_id = ws and id = any (show);
  insert into public.workout_parts as old (id, workspace_id, user_id, team_id, also_teams, day, position, kind, name, note, minutes, effort, score, better, also, benchmark, format, items, versions, own_day)
  select x.id, ws, x.user_id, x.team_id, coalesce(case when e ? 'also_teams' then x.also_teams else now.also_teams end, '{}'),
    x.day, x.position, x.kind, x.name, x.note, x.minutes, case when e ? 'effort' then x.effort else now.effort end, x.score,
    -- Less or more belongs to the score it was chosen for.
    case when e ? 'better' then x.better when now.score = x.score then now.better end,
    coalesce(case when e ? 'also' then x.also else now.also end, '{}'),
    case when e ? 'benchmark' then x.benchmark else now.benchmark end,
    case when e ? 'format' then nullif(x.format, 'null') else now.format end, x.items, coalesce(case when e ? 'versions' then x.versions else now.versions end, '[]'), coalesce(x.own_day, false)
  from jsonb_array_elements(parts) e
  cross join lateral jsonb_to_record(e) as x(id uuid, user_id uuid, team_id uuid, also_teams uuid[], day date, position integer, kind text, name text, note text, minutes integer, effort integer, score text, better text, also text[], benchmark text, format jsonb, items jsonb, versions jsonb, own_day boolean)
  left join public.workout_parts now on now.id = x.id and now.workspace_id = ws
  on conflict (id) do update set also_teams = excluded.also_teams, day = excluded.day, position = excluded.position, kind = excluded.kind, name = excluded.name,
    note = excluded.note, minutes = excluded.minutes, effort = excluded.effort, score = excluded.score, better = excluded.better,
    also = excluded.also, benchmark = excluded.benchmark, format = excluded.format, items = excluded.items, versions = excluded.versions
  where old.workspace_id = ws;
end;
$$;

-- Programs --------------------------------------------------------------------------------------------------------

-- What was given to one person, or to everyone for a coach. Clients can't read a program, so this says what it is
-- and never what is in it. Before the start it is as the program is now, and after it as it was then.
create function public.programs_of(ws uuid, person uuid default null)
returns table (id uuid, user_id uuid, program_id uuid, name text, level text, length integer, days_a_week integer, minutes integer, sections integer, first_day date, stopped_on date, given_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select s.id, s.user_id, s.program_id, coalesce(s.name, t.name), t.level, coalesce(s.length, t.length), t.days_a_week, t.minutes, jsonb_array_length(t.parts), s.first_day, s.stopped_on, s.given_at
  from public.program_starts s join public.templates t on t.id = s.program_id
  where s.workspace_id = ws and (person is null or s.user_id = person)
    and ((s.user_id = (select auth.uid()) and private.is_member(ws)) or private.is_coach(ws))
  order by s.given_at, s.id;
$$;

create function private.fresh_items(items jsonb) returns jsonb
language sql volatile set search_path = '' as $$
  select coalesce(jsonb_agg(i || jsonb_build_object('id', gen_random_uuid()) order by n), '[]') from jsonb_array_elements(items) with ordinality x(i, n);
$$;

-- Copies the days of a program into the plan of the person it was given to. Returns its first day, which is the one
-- picked first when two phones start it.
create function public.start_program(start uuid, first date) returns date
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  given public.program_starts;
  program public.templates;
  by_coach boolean;
begin
  select * into given from public.program_starts s where s.id = start for update;
  by_coach := private.is_coach(given.workspace_id);
  if not by_coach and not coalesce(given.user_id = me and private.is_member(given.workspace_id), false) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if given.first_day is not null then
    return given.first_day;
  end if;
  -- Today can still be yesterday somewhere. Only a coach writes into the past.
  if first is null or not isfinite(first) or (not by_coach and first < (now() at time zone 'Etc/GMT+12')::date) then
    raise exception 'day_passed' using errcode = 'P0001';
  end if;
  select * into program from public.templates t where t.id = given.program_id;
  if jsonb_array_length(program.parts) = 0 then
    raise exception 'program_empty' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.program_starts s where s.user_id = given.user_id and s.program_id = given.program_id and s.first_day = first and s.stopped_on is null) then
    raise exception 'already_started' using errcode = 'P0001';
  end if;
  update public.program_starts s set first_day = first, name = program.name, length = program.length where s.id = start;
  insert into public.workout_parts (workspace_id, user_id, start_id, day, position, kind, name, note, minutes, effort, score, better, also, benchmark, format, items, versions)
  select given.workspace_id, given.user_id, start, first + x."offset",
    -- After what is there that day, in the order of the program.
    (select coalesce(max(p.position), 0) from public.workout_parts p where p.workspace_id = given.workspace_id and p.day = first + x."offset" and p.archived_at is null)
      + row_number() over (partition by x."offset" order by n),
    x.kind, x.name, coalesce(x.note, ''), x.minutes, x.effort, coalesce(x.score, 'done'), x.better, coalesce(x.also, '{}'), x.benchmark, nullif(x.format, 'null'),
    private.fresh_items(coalesce(x.items, '[]')),
    coalesce((select jsonb_agg(case when v ? 'items' then v || jsonb_build_object('items', private.fresh_items(v -> 'items')) else v end order by at) from jsonb_array_elements(x.versions) with ordinality y(v, at)), '[]')
  from jsonb_array_elements(program.parts) with ordinality as e(part, n)
  cross join lateral jsonb_to_record(e.part) as x("offset" integer, kind text, name text, note text, minutes integer, effort integer, score text, better text, also text[], benchmark text, format jsonb, items jsonb, versions jsonb);
  return first;
end;
$$;

-- Gives a program to people. They pick the first day, or the coach does and it starts for all of them.
-- Sending it twice gives it once. Returns the start of each.
create function public.give_program(ws uuid, program uuid, people uuid[], first date default null) returns table (person uuid, start uuid)
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_coach(ws) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  -- One at a time, so the second of two taps finds what the first one did.
  perform 1 from public.templates t where t.id = program and t.workspace_id = ws and t.kind = 'program' for no key update;
  if not found then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  foreach person in array people loop
    -- The one that waits first. When they are starting it at this moment, this waits for them, and then it is the one they started.
    select s.id into start from public.program_starts s where s.user_id = person and s.program_id = program and s.first_day is null;
    select s.id into start from public.program_starts s where s.id = start for update;
    if first is not null and exists (select 1 from public.program_starts s where s.user_id = person and s.program_id = program and s.first_day = first and s.stopped_on is null) then
      select s.id into start from public.program_starts s where s.user_id = person and s.program_id = program and s.first_day = first and s.stopped_on is null;
    else
      if start is null then
        insert into public.program_starts (workspace_id, user_id, program_id) values (ws, person, program) returning id into start;
      end if;
      if first is not null then
        perform public.start_program(start, first);
      end if;
    end if;
    return next;
  end loop;
end;
$$;

-- Takes away what is ahead, from a day on. What someone logged stays, and so do the days before.
create function public.stop_program(start uuid, from_day date) returns void
language plpgsql security definer set search_path = '' as $$
declare
  given public.program_starts;
begin
  select * into given from public.program_starts s where s.id = start for update;
  if not private.is_coach(given.workspace_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if given.first_day is null or given.stopped_on is not null then
    return;
  end if;
  update public.program_starts s set stopped_on = from_day where s.id = start;
  update public.workout_parts p set archived_at = now()
  where p.start_id = start and p.day >= from_day and p.archived_at is null
    and not exists (select 1 from public.part_logs l where l.part_id = p.id)
    and not exists (select 1 from public.set_logs l where l.part_id = p.id);
end;
$$;

-- A plan before someone joins -------------------------------------------------------------------------------------

alter table public.invites
  add column program_id uuid,
  add constraint invites_program foreign key (workspace_id, program_id) references public.templates (workspace_id, id) on delete set null (program_id);
create index invites_program_id on public.invites (workspace_id, program_id);
grant select (program_id), update (program_id) on public.invites to authenticated;
create policy "coaches change the plan of an unused invite" on public.invites
  for update to authenticated using (used_at is null and private.is_coach(workspace_id))
  with check (private.is_coach(workspace_id) and (program_id is null or exists (select 1 from public.templates t where t.id = program_id and t.workspace_id = invites.workspace_id and t.kind = 'program')));

-- A plan written only for an invited person goes away with the last invite that carries it. It is hidden, not deleted.
create function private.plan_withdrawn() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.templates t set archived_at = now()
  where t.id = old.program_id and t.personal and t.archived_at is null and old.used_at is null
    and not exists (select 1 from public.invites i where i.program_id = t.id)
    and not exists (select 1 from public.program_starts s where s.program_id = t.id);
  return null;
end;
$$;
create trigger invites_plan_withdrawn after delete or update of program_id on public.invites
  for each row execute function private.plan_withdrawn();

-- Older copies of the app call it without a program.
drop function public.create_invite(uuid, text);
create function public.create_invite(ws uuid, person text, program uuid default null) returns text
language plpgsql security definer set search_path = '' as $$
declare
  token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not private.is_coach(ws) or (program is not null and not exists (select 1 from public.templates t where t.id = program and t.workspace_id = ws and t.kind = 'program')) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  insert into public.invites (workspace_id, name, token_hash, created_by, program_id)
  values (ws, btrim(person), private.hash_token(token), (select auth.uid()), program);
  return token;
end;
$$;

-- A new link for the same invite, with the plan it carries. The old link stops working.
create function public.renew_invite(invite uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  update public.invites i set token_hash = private.hash_token(token), expires_at = now() + interval '14 days'
  where i.id = invite and i.used_at is null and private.is_coach(i.workspace_id);
  if not found then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return token;
end;
$$;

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
  insert into public.members (workspace_id, user_id, role, name)
  values (inv.workspace_id, me, inv.role, inv.name);
  -- The plan that was waiting for them. They pick its first day.
  if inv.program_id is not null then
    insert into public.program_starts (workspace_id, user_id, program_id) values (inv.workspace_id, me, inv.program_id);
  end if;
  update public.invites set used_at = now(), used_by = me where id = inv.id;
  return inv.workspace_id;
end;
$$;

-- Rankings per version and for several teams ----------------------------------------------------------------------

-- True when the person who asks may see that someone did this section: their own, or one they have in their plan too. Coaches see all.
create function private.shows_result(p public.workout_parts, person uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select person = (select auth.uid()) or private.is_coach(p.workspace_id)
    or ((p.visible_from is null or p.visible_from <= now()) and private.reaches(p.workspace_id, p.user_id, p.team_id, p.also_teams, (select auth.uid())));
$$;

-- For older copies of the app, which only show the main version.
create or replace function public.group_results(part uuid)
returns table (user_id uuid, name text, level integer, seconds integer, better_by integer, cheers integer, cheered boolean)
language sql stable security definer set search_path = '' as $$
  select l.user_id, m.name, m.level, l.seconds,
    (select b.seconds from public.part_logs b join public.workout_parts q on q.id = b.part_id
      where b.user_id = l.user_id and b.workspace_id = l.workspace_id and b.day < l.day and b.seconds is not null and b.version = 'main'
        and q.user_id is null and q.team_id is not distinct from p.team_id and private.shows_result(q, l.user_id)
        and lower(btrim(q.name)) = lower(btrim(p.name))
      order by b.day desc limit 1) - l.seconds,
    (select count(*)::integer from public.cheers c where c.part_id = l.part_id and c.user_id = l.user_id and not c.taken_back),
    exists (select 1 from public.cheers c where c.part_id = l.part_id and c.user_id = l.user_id and c.from_id = (select auth.uid()) and not c.taken_back)
  from public.part_logs l
  join public.workout_parts p on p.id = l.part_id
  join public.members m on m.workspace_id = l.workspace_id and m.user_id = l.user_id
  left join public.settings s on s.workspace_id = l.workspace_id and s.user_id = l.user_id
  where l.part_id = part and l.seconds is not null and l.version = 'main'
    and private.in_group_part(part)
    and (l.user_id = (select auth.uid()) or not coalesce(s.hidden, false))
  order by l.seconds, m.name;
$$;

-- Everyone in the same section, best first within each version and level. The only results of others a client can read.
-- Equal results share a place, and those stopped by the time limit come after everyone who finished.
drop function public.ranking(uuid);
create function public.ranking(part uuid)
returns table (user_id uuid, name text, level integer, place integer, seconds integer, rounds integer, reps integer, value numeric, capped boolean, before jsonb, cheers integer, cheered boolean, version text, version_name text)
language sql stable security definer set search_path = '' as $$
  with p as (
    select x.*, case coalesce(x.better, case when x.score = 'time' then 'less' else 'more' end) when 'less' then 1 else -1 end as way
    from public.workout_parts x
    where x.id = part and x.user_id is null and x.archived_at is null
      -- Words, faces, heart rate and a tick can't be compared.
      and x.score in ('time', 'rounds', 'weight', 'reps', 'calories', 'meters', 'centimeters', 'watts', 'cadence')
      -- It reads past the rules of the table, so it checks for itself who may see the section.
      and (private.is_coach(x.workspace_id) or (
        (x.visible_from is null or x.visible_from <= now())
        and private.is_member(x.workspace_id) and private.reaches(x.workspace_id, x.user_id, x.team_id, x.also_teams, (select auth.uid()))))
  )
  select l.user_id, m.name, m.level,
    rank() over (partition by l.version, m.level order by
      stopped,
      case when not stopped then p.way * case p.score when 'time' then l.seconds when 'rounds' then l.rounds else l.value end end,
      case when not stopped and p.score = 'rounds' then p.way * coalesce(l.reps, 0) end,
      case when stopped then -l.rounds end, case when stopped then -coalesce(l.reps, 0) end)::integer as place,
    l.seconds, l.rounds, l.reps, l.value, stopped,
    -- The last time they did the same version in one of the same groups, if the one who asks has that section too: by the benchmark first, and by the name for the rest.
    (select jsonb_build_object('seconds', b.seconds, 'rounds', b.rounds, 'reps', b.reps, 'value', b.value, 'capped', b.capped and b.seconds is null)
      from public.part_logs b join public.workout_parts q on q.id = b.part_id
      where b.user_id = l.user_id and b.workspace_id = l.workspace_id and b.day < l.day and private.counted(b) = p.score
        and (b.version = l.version or lower(btrim(b.version_name)) = lower(btrim(l.version_name)))
        and q.user_id is null and (q.team_id is not distinct from p.team_id or array_append(q.also_teams, q.team_id) && array_append(p.also_teams, p.team_id))
        and private.shows_result(q, l.user_id)
        and (q.benchmark = p.benchmark or ((q.benchmark is null or p.benchmark is null) and lower(btrim(q.name)) = lower(btrim(p.name))))
      order by q.benchmark is not null and q.benchmark = p.benchmark desc, b.day desc limit 1),
    (select count(*)::integer from public.cheers c where c.part_id = l.part_id and c.user_id = l.user_id and not c.taken_back),
    exists (select 1 from public.cheers c where c.part_id = l.part_id and c.user_id = l.user_id and c.from_id = (select auth.uid()) and not c.taken_back),
    l.version, l.version_name
  from p
  join public.part_logs l on l.part_id = p.id and private.counted(l) = p.score
  cross join lateral (select l.capped and l.seconds is null) as s(stopped)
  join public.members m on m.workspace_id = l.workspace_id and m.user_id = l.user_id
  left join public.settings t on t.workspace_id = l.workspace_id and t.user_id = l.user_id
  where l.user_id = (select auth.uid()) or not coalesce(t.hidden, false)
  order by l.version, m.level, place, m.name;
$$;

-- The same as before, and it says which version each result is of, because they can't be compared.
drop function public.benchmark_results(uuid, uuid);
create function public.benchmark_results(ws uuid, person uuid default null)
returns table (user_id uuid, benchmark text, name text, score text, better text, day date, part_id uuid, seconds integer, rounds integer, reps integer, value numeric, capped boolean, version text, version_name text)
language sql stable security definer set search_path = '' as $$
  with named as (
    select distinct on (lower(btrim(q.name)), q.score) lower(btrim(q.name)) as name, q.score, q.benchmark
    from public.workout_parts q where q.workspace_id = ws and q.benchmark is not null
    order by lower(btrim(q.name)), q.score, q.day desc, q.id
  )
  select l.user_id, coalesce(p.benchmark, n.benchmark), p.name, private.counted(l), p.better, l.day, p.id, l.seconds, l.rounds, l.reps, l.value, l.capped and l.seconds is null, l.version, l.version_name
  from public.part_logs l
  join public.workout_parts p on p.id = l.part_id
  join public.members m on m.workspace_id = l.workspace_id and m.user_id = l.user_id
  left join named n on p.benchmark is null and n.name = lower(btrim(p.name)) and n.score = p.score
  where l.workspace_id = ws and private.counted(l) = p.score
    and (person is null or l.user_id = person)
    and ((l.user_id = (select auth.uid()) and private.is_member(ws)) or private.is_coach(ws))
    and (p.benchmark is not null or n.benchmark is not null or p.kind = 'test')
  order by l.day, l.done_at, l.part_id, l.user_id;
$$;

-- Training phases -------------------------------------------------------------------------------------------------

-- What some weeks are for, such as "Build". Only coaches read the table, because it holds the load they aim for.
create table public.phases (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  team_id uuid,
  user_id uuid,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  first_day date not null check (isfinite(first_day)),
  last_day date not null check (isfinite(last_day)),
  -- Effort times minutes, for a whole week.
  weekly_load integer check (weekly_load between 1 and 100000),
  focus jsonb not null default '{}' check (private.fits_focus(focus)),
  foreign key (workspace_id, team_id) references public.teams (workspace_id, id) on delete cascade,
  foreign key (workspace_id, user_id) references public.members (workspace_id, user_id) on delete cascade,
  constraint phases_one_target check (num_nonnulls(team_id, user_id) = 1),
  constraint phases_in_order check (first_day <= last_day)
);
create index phases_user on public.phases (workspace_id, user_id);
create index phases_team on public.phases (workspace_id, team_id);
alter table public.phases enable row level security;
revoke all on public.phases from anon, authenticated;
grant select, insert, update, delete on public.phases to authenticated;
create policy "coaches read phases" on public.phases
  for select to authenticated using (private.is_coach(workspace_id));
create policy "coaches make phases" on public.phases
  for insert to authenticated with check (private.is_coach(workspace_id));
create policy "coaches change phases" on public.phases
  for update to authenticated using (private.is_coach(workspace_id)) with check (private.is_coach(workspace_id));
create policy "coaches delete phases" on public.phases
  for delete to authenticated using (private.is_coach(workspace_id));

-- One phase at a time for a person or a team. The lock makes two saves at the same moment wait for each other.
create function private.no_overlap() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(coalesce(new.team_id, new.user_id)::text, 0));
  if exists (
    select 1 from public.phases p
    where p.workspace_id = new.workspace_id and p.id <> new.id and p.team_id is not distinct from new.team_id and p.user_id is not distinct from new.user_id
      and p.first_day <= new.last_day and p.last_day >= new.first_day
  ) then
    raise exception 'phase_overlaps' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger phases_no_overlap before insert or update on public.phases
  for each row execute function private.no_overlap();

-- The phases of the person who asks, their own and those of their teams, without the load.
create function public.own_phases(ws uuid) returns table (id uuid, team_id uuid, user_id uuid, name text, first_day date, last_day date, focus jsonb)
language sql stable security definer set search_path = '' as $$
  select p.id, p.team_id, p.user_id, p.name, p.first_day, p.last_day, p.focus
  from public.phases p
  where p.workspace_id = ws and private.is_member(ws) and private.reaches(ws, p.user_id, p.team_id, '{}', (select auth.uid()))
  order by p.first_day, p.id;
$$;

revoke all on function private.reaches(uuid, uuid, uuid, uuid[], uuid), private.fits_versions(jsonb), private.fits_focus(jsonb),
  private.visible_from(uuid, uuid, uuid, uuid[], date), private.team_archived(), private.shows_result(public.workout_parts, uuid), private.fresh_items(jsonb), private.plan_withdrawn(), private.no_overlap(), private.count_edit() from public;
revoke all on function public.programs_of(uuid, uuid), public.start_program(uuid, date), public.give_program(uuid, uuid, uuid[], date), public.stop_program(uuid, date),
  public.create_invite(uuid, text, uuid), public.renew_invite(uuid), public.ranking(uuid), public.benchmark_results(uuid, uuid), public.own_phases(uuid) from public, anon, authenticated;
grant execute on function public.programs_of(uuid, uuid), public.start_program(uuid, date), public.give_program(uuid, uuid, uuid[], date), public.stop_program(uuid, date),
  public.create_invite(uuid, text, uuid), public.renew_invite(uuid), public.ranking(uuid), public.benchmark_results(uuid, uuid), public.own_phases(uuid) to authenticated;
