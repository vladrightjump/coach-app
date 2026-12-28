-- How a section runs: sets (null), for time, AMRAP, EMOM or Tabata, with its numbers.
alter table public.workout_parts add column format jsonb
  check (jsonb_typeof(format) = 'object' and format ? 'type' and format ->> 'type' in ('for_time', 'amrap', 'emom', 'tabata') and pg_column_size(format) <= 500);
grant insert (format), update (format) on public.workout_parts to authenticated;

-- An AMRAP is scored in rounds, and the reps of the round that wasn't finished.
alter table public.workout_parts drop constraint workout_parts_score_check;
alter table public.workout_parts add constraint workout_parts_score_check check (score in ('done', 'time', 'rounds'));
alter table public.part_logs
  add column rounds integer check (rounds between 0 and 1000),
  add column reps integer check (reps between 0 and 10000);

-- The same as before, with the format.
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
  insert into public.workout_parts as old (id, workspace_id, user_id, team_id, day, position, kind, name, note, minutes, score, format, items, own_day)
  select x.id, ws, x.user_id, x.team_id, x.day, x.position, x.kind, x.name, x.note, x.minutes, x.score, nullif(x.format, 'null'), x.items, coalesce(x.own_day, false)
  from jsonb_to_recordset(parts) as x(id uuid, user_id uuid, team_id uuid, day date, position integer, kind text, name text, note text, minutes integer, score text, format jsonb, items jsonb, own_day boolean)
  on conflict (id) do update set day = excluded.day, position = excluded.position, kind = excluded.kind, name = excluded.name,
    note = excluded.note, minutes = excluded.minutes, score = excluded.score, format = excluded.format, items = excluded.items
  where old.workspace_id = ws;
end;
$$;
