-- What the review after the big release found: results stay on their day, only the same workout is compared, a best counts
-- from the day it was said, a newer result stays, and a message to many answers nobody.
-- It deletes nothing, but bests that an older result had raised go down again. Older copies of the app keep working and
-- show their own words when something is refused.

-- The same as before, and a section that someone logged keeps its day.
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
  -- Results have the day of their section, so one that someone logged can't go to another day. The lock lets a result
  -- that is arriving in first, and it is taken before anything changes.
  perform 1 from public.workout_parts p join jsonb_array_elements(parts) e on (e ->> 'id')::uuid = p.id
  where p.workspace_id = ws and p.day <> (e ->> 'day')::date order by p.id for update of p;
  if exists (
    select 1 from public.workout_parts p join jsonb_array_elements(parts) e on (e ->> 'id')::uuid = p.id
    where p.workspace_id = ws and p.day <> (e ->> 'day')::date
      and (exists (select 1 from public.part_logs l where l.part_id = p.id) or exists (select 1 from public.set_logs s where s.part_id = p.id))
  ) then
    raise exception 'already_logged' using errcode = 'P0001', detail = 'moved';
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
  insert into public.workout_parts as old (id, workspace_id, user_id, team_id, also_teams, day, position, kind, name, note, tips, media, minutes, effort, score, better, also, benchmark, format, items, versions, own_day)
  select x.id, ws, x.user_id, x.team_id, coalesce(case when e ? 'also_teams' then x.also_teams else now.also_teams end, '{}'),
    x.day, x.position, x.kind, x.name, x.note,
    coalesce(case when e ? 'tips' then x.tips else now.tips end, ''), coalesce(case when e ? 'media' then x.media else now.media end, '{}'),
    x.minutes, case when e ? 'effort' then x.effort else now.effort end, x.score,
    -- Less or more belongs to the score it was chosen for.
    case when e ? 'better' then x.better when now.score = x.score then now.better end,
    coalesce(case when e ? 'also' then x.also else now.also end, '{}'),
    case when e ? 'benchmark' then x.benchmark else now.benchmark end,
    case when e ? 'format' then nullif(x.format, 'null') else now.format end, x.items, coalesce(case when e ? 'versions' then x.versions else now.versions end, '[]'), coalesce(x.own_day, false)
  from jsonb_array_elements(parts) e
  cross join lateral jsonb_to_record(e) as x(id uuid, user_id uuid, team_id uuid, also_teams uuid[], day date, position integer, kind text, name text, note text, tips text, media uuid[], minutes integer, effort integer, score text, better text, also text[], benchmark text, format jsonb, items jsonb, versions jsonb, own_day boolean)
  left join public.workout_parts now on now.id = x.id and now.workspace_id = ws
  on conflict (id) do update set also_teams = excluded.also_teams, day = excluded.day, position = excluded.position, kind = excluded.kind, name = excluded.name,
    note = excluded.note, tips = excluded.tips, media = excluded.media, minutes = excluded.minutes, effort = excluded.effort, score = excluded.score, better = excluded.better,
    also = excluded.also, benchmark = excluded.benchmark, format = excluded.format, items = excluded.items, versions = excluded.versions
  where old.workspace_id = ws;
end;
$$;

-- The same workout --------------------------------------------------------------------------------------------------

-- The name a coach gave, without capitals. Null for a section that is only called after its kind, because two of those
-- are different workouts. `workName` in the app says the same.
create function private.own_name(kind text, name text) returns text
language sql immutable set search_path = '' as $$
  select nullif(lower(btrim(name)), case kind when 'warm_up' then 'warm-up' when 'easy' then 'core' else kind end);
$$;
revoke all on function private.own_name(text, text) from public;

-- The same as before, by the name a coach gave.
create or replace function public.group_results(part uuid)
returns table (user_id uuid, name text, level integer, seconds integer, better_by integer, cheers integer, cheered boolean)
language sql stable security definer set search_path = '' as $$
  select l.user_id, m.name, m.level, l.seconds,
    (select b.seconds from public.part_logs b join public.workout_parts q on q.id = b.part_id
      where b.user_id = l.user_id and b.workspace_id = l.workspace_id and b.day < l.day and b.seconds is not null and b.version = 'main'
        and q.user_id is null and q.team_id is not distinct from p.team_id and private.shows_result(q, l.user_id)
        and private.own_name(q.kind, q.name) = private.own_name(p.kind, p.name)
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

create or replace function public.ranking(part uuid)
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
        and (q.benchmark = p.benchmark or ((q.benchmark is null or p.benchmark is null) and private.own_name(q.kind, q.name) = private.own_name(p.kind, p.name)))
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

create or replace function public.benchmark_results(ws uuid, person uuid default null)
returns table (user_id uuid, benchmark text, name text, score text, better text, day date, part_id uuid, seconds integer, rounds integer, reps integer, value numeric, capped boolean, version text, version_name text)
language sql stable security definer set search_path = '' as $$
  with named as (
    select distinct on (private.own_name(q.kind, q.name), q.score) private.own_name(q.kind, q.name) as name, q.score, q.benchmark
    from public.workout_parts q where q.workspace_id = ws and q.benchmark is not null
    order by private.own_name(q.kind, q.name), q.score, q.day desc, q.id
  )
  select l.user_id, coalesce(p.benchmark, n.benchmark), p.name, private.counted(l), p.better, l.day, p.id, l.seconds, l.rounds, l.reps, l.value, l.capped and l.seconds is null, l.version, l.version_name
  from public.part_logs l
  join public.workout_parts p on p.id = l.part_id
  join public.members m on m.workspace_id = l.workspace_id and m.user_id = l.user_id
  left join named n on p.benchmark is null and n.name = private.own_name(p.kind, p.name) and n.score = p.score
  where l.workspace_id = ws and private.counted(l) = p.score
    and (person is null or l.user_id = person)
    and ((l.user_id = (select auth.uid()) and private.is_member(ws)) or private.is_coach(ws))
    and (p.benchmark is not null or n.benchmark is not null or p.kind = 'test')
  order by l.day, l.done_at, l.part_id, l.user_id;
$$;

-- Bests -------------------------------------------------------------------------------------------------------------

-- The 1 rep max the history gives: what someone said last, or anything higher since. A result that was told later but is
-- from a day before that doesn't count.
create or replace function private.best_of(ws uuid, person uuid, exercise uuid) returns numeric
language sql stable security definer set search_path = '' as $$
  with lifts as (
    -- Only what fits in best_lifts.
    select r.value, r.set_best, r.day, r.created_at from public.records r
    where r.workspace_id = ws and r.user_id = person and r.exercise_id = exercise and r.key = 'weight|1||' and r.value between 1 and 1000
  ), said as (
    select l.day, l.created_at from lifts l where l.set_best order by l.created_at desc limit 1
  )
  select max(l.value) from lifts l left join said s on true where s.day is null or (l.created_at >= s.created_at and l.day >= s.day);
$$;

-- The same as before, but the time of a best stays the one when someone said it, so a newer one can be told from an older one.
create or replace function private.follow_records(ws uuid, person uuid, exercise uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  best numeric;
begin
  perform private.one_at_a_time(person, exercise);
  best := private.best_of(ws, person, exercise);
  if best is null then
    delete from public.best_lifts b where b.workspace_id = ws and b.user_id = person and b.exercise_id = exercise;
    return;
  end if;
  insert into public.best_lifts as b (workspace_id, user_id, exercise_id, kg, updated_at)
  select ws, person, exercise, best, to_timestamp(0)
  -- Both are gone while an account or a workspace is being deleted.
  where exists (select 1 from auth.users u where u.id = person) and exists (select 1 from public.exercises e where e.workspace_id = ws and e.id = exercise)
  on conflict (workspace_id, user_id, exercise_id) do update set kg = excluded.kg where b.kg <> excluded.kg;
end;
$$;

-- The same as before. One that was said without a signal has the day it was said, not the day it arrived.
create or replace function private.best_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if private.best_of(new.workspace_id, new.user_id, new.exercise_id) is distinct from new.kg then
    insert into public.records (workspace_id, user_id, exercise_id, key, value, day, set_best)
    values (new.workspace_id, new.user_id, new.exercise_id, 'weight|1||', new.kg,
      (case when tg_op = 'UPDATE' and new.updated_at = old.updated_at then now() else new.updated_at end at time zone private.coach_zone(new.workspace_id))::date, true);
  end if;
  return null;
end;
$$;

-- Bests that a result from an older day raised go back to what was said.
do $$
declare
  b public.best_lifts;
begin
  for b in select * from public.best_lifts x where private.best_of(x.workspace_id, x.user_id, x.exercise_id) is distinct from x.kg loop
    perform private.follow_records(b.workspace_id, b.user_id, b.exercise_id);
  end loop;
end;
$$;

-- Two phones ----------------------------------------------------------------------------------------------------------

-- What was logged without a signal can arrive after someone corrected it on another phone. Then the newer one stays.
-- The time comes from the phone. A clock that is fast counts as now, or nothing could be corrected until then. The app
-- makes sure that a correction is later than what it corrects, also when its clock is slow.
create function private.newer_stays() returns trigger
language plpgsql set search_path = '' as $$
declare
  at timestamptz := clock_timestamp();
begin
  if tg_table_name = 'feedback' then
    new.sent_at := least(new.sent_at, at);
    if tg_op = 'UPDATE' and old.sent_at <= at and new.sent_at < old.sent_at then return null; end if;
  elsif tg_table_name = 'best_lifts' then
    new.updated_at := least(new.updated_at, at);
    if tg_op = 'UPDATE' and old.updated_at <= at and new.updated_at < old.updated_at then return null; end if;
  else
    new.done_at := least(new.done_at, at);
    if tg_op = 'UPDATE' and old.done_at <= at and new.done_at < old.done_at then return null; end if;
  end if;
  return new;
end;
$$;
revoke all on function private.newer_stays() from public;
create trigger part_logs_newer_stays before insert or update on public.part_logs for each row execute function private.newer_stays();
create trigger set_logs_newer_stays before insert or update on public.set_logs for each row execute function private.newer_stays();
create trigger feedback_newer_stays before insert or update on public.feedback for each row execute function private.newer_stays();
-- After best_lifts_coming, which waits for another phone that saves at the same moment.
create trigger best_lifts_newer_stays before insert or update on public.best_lifts for each row execute function private.newer_stays();

-- Messages ------------------------------------------------------------------------------------------------------------

-- True for the same words to several people. They answer nobody's question.
alter table public.messages add column to_many boolean not null default false;
grant insert (to_many) on public.messages to authenticated;

-- Someone who was removed ----------------------------------------------------------------------------------------------

-- Their results stay with the sections they are in. The rest of their own plan goes away from today on. Otherwise half of
-- a program, or of a day that was different for them, is there when they come back.
create function private.member_left() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.workout_parts p set archived_at = now()
  where p.workspace_id = old.workspace_id and p.user_id = old.user_id and p.archived_at is null
    and p.day >= (now() at time zone private.coach_zone(old.workspace_id))::date
    and not exists (select 1 from public.part_logs l where l.part_id = p.id)
    and not exists (select 1 from public.set_logs s where s.part_id = p.id);
  return null;
end;
$$;
revoke all on function private.member_left() from public;
create trigger members_left after delete on public.members
  for each row execute function private.member_left();

-- When clients see plans ------------------------------------------------------------------------------------------------

-- Zero is the day itself.
alter table public.publish_rules drop constraint publish_rules_days_ahead_check,
  add constraint publish_rules_days_ahead_check check (days_ahead between 0 and 60);
