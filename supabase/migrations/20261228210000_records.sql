-- Records with a history, more kinds of score, rankings for all of them, and benchmarks.
-- Only adds things. Older copies of the app keep writing best lifts, tests, times and rounds,
-- and the old group results stay for them.

-- A test or a best that is saved while this runs waits until it is done. Otherwise it would come too late to be copied
-- into the records and too early for the triggers. In a block, because a lock on its own needs a transaction around it.
do $$
begin
  lock table public.set_logs, public.best_lifts in share row exclusive mode;
end;
$$;

-- True when a result fits its kind of score. For check constraints, so it reads no tables.
create function private.fits_score(kind text, v jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(case
    when kind = 'words' then jsonb_typeof(v) = 'string' and char_length(btrim(v #>> '{}')) between 1 and 2000
    when kind = 'rounds' then jsonb_typeof(v) = 'object' and private.fits_score('whole_rounds', v -> 'rounds') and private.fits_score('reps', v -> 'reps')
    when jsonb_typeof(v) = 'number' then case kind
      when 'time' then v::numeric between 1 and 86400
      when 'whole_rounds' then v::numeric between 0 and 1000
      when 'weight' then v::numeric between 0 and 1000
      when 'reps' then v::numeric between 0 and 10000
      when 'calories' then v::numeric between 0 and 10000
      when 'meters' then v::numeric between 0 and 100000
      when 'centimeters' then v::numeric between 0 and 10000
      when 'watts' then v::numeric between 0 and 3000
      when 'cadence' then v::numeric between 0 and 300
      when 'heart_rate' then v::numeric between 20 and 250
      when 'feel' then v::numeric in (1, 2, 3, 4, 5)
    end
  end, false);
$$;
create function private.fits_more(more jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(more) = 'object' and (select count(*) <= 4 and coalesce(bool_and(private.fits_score(e.key, e.value) and e.key <> 'whole_rounds'), true)
    from jsonb_each(case when jsonb_typeof(more) = 'object' then more else '{}' end) e);
$$;

alter table public.workout_parts drop constraint workout_parts_score_check,
  add constraint workout_parts_score_check check (score in ('done', 'time', 'rounds', 'weight', 'reps', 'calories', 'meters', 'centimeters', 'watts', 'cadence', 'heart_rate', 'feel', 'words')),
  -- Null for the usual one: less for a time, more for the rest.
  add column better text check (better in ('more', 'less')),
  -- What else people are asked for. Never ranked.
  add column also text[] not null default '{}' check (cardinality(also) <= 4 and also <@ array['time', 'rounds', 'weight', 'reps', 'calories', 'meters', 'centimeters', 'watts', 'cadence', 'heart_rate', 'feel', 'words']),
  -- The benchmark it was made from: the id of a template, or the name of a ready-made one, such as "Fran".
  add column benchmark text check (char_length(benchmark) between 1 and 80);
create index workout_parts_benchmark on public.workout_parts (workspace_id, benchmark) where benchmark is not null;
grant insert (better, also, benchmark), update (better, also, benchmark) on public.workout_parts to authenticated;

-- Ready-made workouts people already did. Their names came from the app.
update public.workout_parts set benchmark = btrim(name)
where score in ('time', 'rounds') and btrim(name) in ('HYROX race', 'Half HYROX', 'HYROX stations', 'HYROX fitness test', 'Fran', 'Cindy', 'Helen', 'Grace', 'Karen', 'Annie', 'Murph');

-- Times, rounds and their reps stay in their own columns. Any other result says what it counts,
-- so it can still be read after the coach asks for something else.
alter table public.part_logs
  add column score text,
  add column value numeric(9, 2),
  add column words text,
  -- Stopped by the time limit. The rounds and reps say how far they came.
  add column capped boolean not null default false,
  -- The other results, by their kind: {"calories": 212, "heart_rate": 168}.
  add column more jsonb not null default '{}' check (private.fits_more(more)),
  add constraint part_logs_result_check check (case
    when score is null then value is null and words is null
    when score = 'words' then value is null and private.fits_score('words', to_jsonb(words))
    else words is null and score not in ('time', 'rounds', 'whole_rounds') and private.fits_score(score, to_jsonb(value))
  end);

-- The score a coach starts a new section with, when how it runs doesn't bring one.
alter table public.settings
  add column usual_team text check (usual_team in ('time', 'rounds', 'weight', 'reps', 'calories', 'meters', 'centimeters', 'watts', 'cadence', 'heart_rate', 'feel', 'words')),
  add column usual_person text check (usual_person in ('time', 'rounds', 'weight', 'reps', 'calories', 'meters', 'centimeters', 'watts', 'cadence', 'heart_rate', 'feel', 'words'));

-- The same as before, with the score. A phone with an older copy of the app sends a section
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
  insert into public.workout_parts as old (id, workspace_id, user_id, team_id, day, position, kind, name, note, minutes, effort, score, better, also, benchmark, format, items, own_day)
  select x.id, ws, x.user_id, x.team_id, x.day, x.position, x.kind, x.name, x.note, x.minutes, case when e ? 'effort' then x.effort else now.effort end, x.score,
    -- Less or more belongs to the score it was chosen for.
    case when e ? 'better' then x.better when now.score = x.score then now.better end,
    coalesce(case when e ? 'also' then x.also else now.also end, '{}'),
    case when e ? 'benchmark' then x.benchmark else now.benchmark end,
    case when e ? 'format' then nullif(x.format, 'null') else now.format end, x.items, coalesce(x.own_day, false)
  from jsonb_array_elements(parts) e
  cross join lateral jsonb_to_record(e) as x(id uuid, user_id uuid, team_id uuid, day date, position integer, kind text, name text, note text, minutes integer, effort integer, score text, better text, also text[], benchmark text, format jsonb, items jsonb, own_day boolean)
  left join public.workout_parts now on now.id = x.id and now.workspace_id = ws
  on conflict (id) do update set day = excluded.day, position = excluded.position, kind = excluded.kind, name = excluded.name,
    note = excluded.note, minutes = excluded.minutes, effort = excluded.effort, score = excluded.score, better = excluded.better,
    also = excluded.also, benchmark = excluded.benchmark, format = excluded.format, items = excluded.items
  where old.workspace_id = ws;
end;
$$;

-- Everything someone can do best, each result a row. The key says what was measured, as in
-- the tests: "weight|1||" is a 1 rep max and "time|2000 m||" a time over 2000 meters.
create table public.records (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  exercise_id uuid not null,
  key text not null check (char_length(key) <= 80 and split_part(key, '|', 1) in ('weight', 'reps', 'time', 'distance', 'calories', 'hold')),
  -- Kilograms, reps, seconds, meters or calories.
  value numeric(9, 2) not null check (value > 0),
  day date not null,
  -- The test it comes from. It goes away and changes with it. Null when someone typed it in.
  part_id uuid,
  item_id text,
  set_no integer,
  -- True when someone said "this is my best", also when it is less than before. Bests are counted from there on.
  set_best boolean not null default false,
  -- When it was told, also within one save.
  created_at timestamptz not null default clock_timestamp(),
  foreign key (workspace_id, exercise_id) references public.exercises (workspace_id, id) on delete cascade,
  foreign key (part_id, user_id, item_id, set_no) references public.set_logs (part_id, user_id, item_id, set_no) on delete cascade,
  constraint records_one_per_test unique (part_id, user_id, item_id, set_no)
);
create index records_user on public.records (workspace_id, user_id, exercise_id, key);
create index records_person on public.records (user_id);
create index records_exercise on public.records (workspace_id, exercise_id);
alter table public.records enable row level security;
revoke all on public.records from anon, authenticated;
grant select, insert (id, workspace_id, user_id, exercise_id, key, value, day), delete on public.records to authenticated;
create policy "people and their coach read records" on public.records
  for select to authenticated
  using ((user_id = (select auth.uid()) and private.is_member(workspace_id)) or private.is_coach(workspace_id));
create policy "people and their coach add records" on public.records
  for insert to authenticated
  with check (private.has_member(workspace_id, user_id) and (user_id = (select auth.uid()) or private.is_coach(workspace_id)));
create policy "people and their coach delete records" on public.records
  for delete to authenticated
  using ((user_id = (select auth.uid()) and private.is_member(workspace_id)) or private.is_coach(workspace_id));

-- The 1 rep max the history gives: what someone said last, or anything higher since.
create function private.best_of(ws uuid, person uuid, exercise uuid) returns numeric
language sql stable security definer set search_path = '' as $$
  with said as (
    -- Only what fits in best_lifts.
    select r.value, r.set_best, r.created_at, max(r.created_at) filter (where r.set_best) over () as since
    from public.records r
    where r.workspace_id = ws and r.user_id = person and r.exercise_id = exercise and r.key = 'weight|1||' and r.value between 1 and 1000
  )
  select max(value) from said where since is null or created_at >= since;
$$;

-- What was tested, or null when it isn't a test this list knows. A heaviest weight without a number is one rep.
create function private.record_key(test text) returns text
language sql immutable set search_path = '' as $$
  select case when test = 'weight|||' then 'weight|1||' when split_part(test, '|', 1) in ('weight', 'reps', 'time', 'distance', 'calories', 'hold') then test end;
$$;

-- What is there already. The bests are said last, so they stay exactly as they were.
insert into public.records (workspace_id, user_id, exercise_id, key, value, day, part_id, item_id, set_no, created_at)
select s.workspace_id, s.user_id, s.exercise_id, private.record_key(s.test), s.value, s.day, s.part_id, s.item_id, s.set_no, least(s.done_at, now())
from public.set_logs s where s.value is not null and private.record_key(s.test) is not null;
insert into public.records (workspace_id, user_id, exercise_id, key, value, day, set_best)
select b.workspace_id, b.user_id, b.exercise_id, 'weight|1||', b.kg, (b.updated_at at time zone private.coach_zone(b.workspace_id))::date, true
from public.best_lifts b where private.best_of(b.workspace_id, b.user_id, b.exercise_id) is distinct from b.kg;

-- Two phones that save at once wait for each other here, until the first is done. Before anything is counted, and
-- before the best itself is written, so they always wait in the same order.
create function private.one_at_a_time(person uuid, exercise uuid) returns void
language sql volatile set search_path = '' as $$
  select pg_advisory_xact_lock(hashtextextended(person::text || exercise::text, 0));
$$;
create function private.best_coming() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.one_at_a_time(new.user_id, new.exercise_id);
  return new;
end;
$$;
create trigger best_lifts_coming before insert or update of kg on public.best_lifts
  for each row execute function private.best_coming();

-- A best that changed adds a record, also from an older copy of the app. When the history already
-- gives this best, such as after a test, there is nothing to add.
create function private.best_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if private.best_of(new.workspace_id, new.user_id, new.exercise_id) is distinct from new.kg then
    insert into public.records (workspace_id, user_id, exercise_id, key, value, day, set_best)
    values (new.workspace_id, new.user_id, new.exercise_id, 'weight|1||', new.kg, (now() at time zone private.coach_zone(new.workspace_id))::date, true);
  end if;
  return null;
end;
$$;
create trigger best_lifts_changed after insert or update of kg on public.best_lifts
  for each row execute function private.best_changed();

create function private.test_logged() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Sending the same result again doesn't bring back a record that was deleted.
  if tg_op = 'UPDATE' and (new.test, new.value, new.day, new.exercise_id) is not distinct from (old.test, old.value, old.day, old.exercise_id) then
    return null;
  end if;
  if new.value is null or private.record_key(new.test) is null then
    delete from public.records r where r.part_id = new.part_id and r.user_id = new.user_id and r.item_id = new.item_id and r.set_no = new.set_no;
  else
    insert into public.records (workspace_id, user_id, exercise_id, key, value, day, part_id, item_id, set_no)
    values (new.workspace_id, new.user_id, new.exercise_id, private.record_key(new.test), new.value, new.day, new.part_id, new.item_id, new.set_no)
    on conflict on constraint records_one_per_test do update set exercise_id = excluded.exercise_id, key = excluded.key, value = excluded.value, day = excluded.day;
  end if;
  return null;
end;
$$;
create trigger set_logs_tested after insert or update on public.set_logs
  for each row execute function private.test_logged();

-- Percentages in the plan read best_lifts, so it follows the history.
create function private.follow_records(ws uuid, person uuid, exercise uuid) returns void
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
  insert into public.best_lifts as b (workspace_id, user_id, exercise_id, kg)
  select ws, person, exercise, best
  -- Both are gone while an account or a workspace is being deleted.
  where exists (select 1 from auth.users u where u.id = person) and exists (select 1 from public.exercises e where e.workspace_id = ws and e.id = exercise)
  on conflict (workspace_id, user_id, exercise_id) do update set kg = excluded.kg, updated_at = now() where b.kg <> excluded.kg;
end;
$$;
create function private.records_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op <> 'INSERT' and old.key = 'weight|1||' then
    perform private.follow_records(old.workspace_id, old.user_id, old.exercise_id);
  end if;
  -- One that was said comes from best_lifts itself.
  if tg_op <> 'DELETE' and new.key = 'weight|1||' and not new.set_best then
    perform private.follow_records(new.workspace_id, new.user_id, new.exercise_id);
  end if;
  return null;
end;
$$;
create trigger records_changed after insert or update or delete on public.records
  for each row execute function private.records_changed();

-- What a whole section was scored by when it was logged. Null when it was only marked as done, or can't be counted.
create function private.counted(l public.part_logs) returns text
language sql immutable set search_path = '' as $$
  select case when l.seconds is not null then 'time' when l.rounds is not null then case when l.capped then 'time' else 'rounds' end when l.value is not null then l.score end;
$$;

-- Everyone in the same section, best first within each level. The only results of others a client can read.
-- Equal results share a place, and those stopped by the time limit come after everyone who finished.
create function public.ranking(part uuid)
returns table (user_id uuid, name text, level integer, place integer, seconds integer, rounds integer, reps integer, value numeric, capped boolean, before jsonb, cheers integer, cheered boolean)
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
        and private.is_member(x.workspace_id) and (x.team_id is null or private.in_team(x.team_id))))
  )
  select l.user_id, m.name, m.level,
    rank() over (partition by m.level order by
      stopped,
      case when not stopped then p.way * case p.score when 'time' then l.seconds when 'rounds' then l.rounds else l.value end end,
      case when not stopped and p.score = 'rounds' then p.way * coalesce(l.reps, 0) end,
      case when stopped then -l.rounds end, case when stopped then -coalesce(l.reps, 0) end)::integer as place,
    l.seconds, l.rounds, l.reps, l.value, stopped,
    -- The last time they did it in the same group: by the benchmark first, and by the name for the rest.
    (select jsonb_build_object('seconds', b.seconds, 'rounds', b.rounds, 'reps', b.reps, 'value', b.value, 'capped', b.capped and b.seconds is null)
      from public.part_logs b join public.workout_parts q on q.id = b.part_id
      where b.user_id = l.user_id and b.workspace_id = l.workspace_id and b.day < l.day and private.counted(b) = p.score
        and q.user_id is null and q.team_id is not distinct from p.team_id
        and (q.benchmark = p.benchmark or ((q.benchmark is null or p.benchmark is null) and lower(btrim(q.name)) = lower(btrim(p.name))))
      order by q.benchmark is not null and q.benchmark = p.benchmark desc, b.day desc limit 1),
    (select count(*)::integer from public.cheers c where c.part_id = l.part_id and c.user_id = l.user_id and not c.taken_back),
    exists (select 1 from public.cheers c where c.part_id = l.part_id and c.user_id = l.user_id and c.from_id = (select auth.uid()) and not c.taken_back)
  from p
  join public.part_logs l on l.part_id = p.id and private.counted(l) = p.score
  cross join lateral (select l.capped and l.seconds is null) as s(stopped)
  join public.members m on m.workspace_id = l.workspace_id and m.user_id = l.user_id
  left join public.settings t on t.workspace_id = l.workspace_id and t.user_id = l.user_id
  where l.user_id = (select auth.uid()) or not coalesce(t.hidden, false)
  order by m.level, place, m.name;
$$;

-- The same as before, for every result in the ranking. All times are in it too.
create or replace function public.cheer(part uuid, person uuid, "on" boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
begin
  if not exists (select 1 from public.ranking(part) g where g.user_id = person) or person = me then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if "on" then
    insert into public.cheers (workspace_id, part_id, user_id, from_id)
    select p.workspace_id, p.id, person, me from public.workout_parts p where p.id = part
    on conflict (part_id, user_id, from_id) do update set taken_back = false;
  else
    update public.cheers c set taken_back = true where c.part_id = part and c.user_id = person and c.from_id = me;
  end if;
end;
$$;

-- Results of benchmarks and of tests that are one workout, the oldest first: people get their own, coaches get everyone's.
-- It also finds results in deleted sections and in teams someone isn't in any more, because they stay theirs.
-- A section that was made before its benchmark is found by the name. Without a benchmark it is null.
create function public.benchmark_results(ws uuid, person uuid default null)
returns table (user_id uuid, benchmark text, name text, score text, better text, day date, part_id uuid, seconds integer, rounds integer, reps integer, value numeric, capped boolean)
language sql stable security definer set search_path = '' as $$
  with named as (
    select distinct on (lower(btrim(q.name)), q.score) lower(btrim(q.name)) as name, q.score, q.benchmark
    from public.workout_parts q where q.workspace_id = ws and q.benchmark is not null
    order by lower(btrim(q.name)), q.score, q.day desc, q.id
  )
  select l.user_id, coalesce(p.benchmark, n.benchmark), p.name, private.counted(l), p.better, l.day, p.id, l.seconds, l.rounds, l.reps, l.value, l.capped and l.seconds is null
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

revoke all on function private.fits_score(text, jsonb), private.fits_more(jsonb), private.best_of(uuid, uuid, uuid), private.record_key(text), private.one_at_a_time(uuid, uuid), private.best_coming(), private.best_changed(),
  private.test_logged(), private.follow_records(uuid, uuid, uuid), private.records_changed(), private.counted(public.part_logs) from public;
-- The checks on results run as the person who logs.
grant execute on function private.fits_score(text, jsonb), private.fits_more(jsonb) to authenticated;
revoke all on function public.ranking(uuid), public.benchmark_results(uuid, uuid) from public, anon, authenticated;
grant execute on function public.ranking(uuid), public.benchmark_results(uuid, uuid) to authenticated;
