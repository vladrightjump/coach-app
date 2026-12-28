-- Writing plans faster: a load for each set, templates, and how hard a section should feel.

-- 30 exercises with 12 sets each don't fit in the old limit.
do $$
declare
  old text;
begin
  select conname into strict old from pg_constraint
  where conrelid = 'public.workout_parts'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%pg_column_size(items)%';
  execute format('alter table public.workout_parts drop constraint %I', old);
end;
$$;
alter table public.workout_parts add constraint workout_parts_items_check
  check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) <= 30 and pg_column_size(items) <= 64000);

-- From 1 to 10. Times the minutes it gives the load of a section.
alter table public.workout_parts add column effort integer check (effort between 1 and 10);
grant insert (effort), update (effort) on public.workout_parts to authenticated;

-- For plans that ask for a part of it. The rules of the answers apply: only the person and their coaches read it.
alter table public.intake add column body_kg numeric(5, 2) check (body_kg between 20 and 400);

-- Sections a coach saved to use again. Each one says how many days after the first it comes.
create table public.templates (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  kind text not null check (kind in ('section', 'day', 'week', 'program', 'benchmark')),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  -- In days.
  length integer not null default 1 check (length between 1 and 400),
  parts jsonb not null check (jsonb_typeof(parts) = 'array' and jsonb_array_length(parts) between 1 and 2000 and pg_column_size(parts) <= 2000000),
  -- Words the coach picked to find it again, such as Strength or HYROX.
  tags text[] not null default '{}' check (cardinality(tags) <= 10 and char_length(array_to_string(tags, '', '')) <= 300),
  archived_at timestamptz,
  created_at timestamptz not null default now()
);
create index templates_workspace on public.templates (workspace_id);
alter table public.templates enable row level security;
revoke all on public.templates from anon, authenticated;
grant select, insert (id, workspace_id, kind, name, length, parts, tags), update (name, length, parts, tags, archived_at) on public.templates to authenticated;
create policy "coaches read templates" on public.templates
  for select to authenticated using (private.is_coach(workspace_id));
create policy "coaches save templates" on public.templates
  for insert to authenticated with check (private.is_coach(workspace_id));
create policy "coaches change templates" on public.templates
  for update to authenticated using (private.is_coach(workspace_id)) with check (private.is_coach(workspace_id));

-- The same as before, with the effort. Older copies of the app don't send it, or how the section runs, and then those stay as they are.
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
  insert into public.workout_parts as old (id, workspace_id, user_id, team_id, day, position, kind, name, note, minutes, effort, score, format, items, own_day)
  select x.id, ws, x.user_id, x.team_id, x.day, x.position, x.kind, x.name, x.note, x.minutes, x.effort, x.score, nullif(x.format, 'null'), x.items, coalesce(x.own_day, false)
  from jsonb_to_recordset(parts) as x(id uuid, user_id uuid, team_id uuid, day date, position integer, kind text, name text, note text, minutes integer, effort integer, score text, format jsonb, items jsonb, own_day boolean)
  on conflict (id) do update set day = excluded.day, position = excluded.position, kind = excluded.kind, name = excluded.name,
    note = excluded.note, minutes = excluded.minutes, score = excluded.score, items = excluded.items,
    format = case when exists (select 1 from jsonb_array_elements(save_day.parts) p where (p ->> 'id')::uuid = old.id and p ? 'format') then excluded.format else old.format end,
    effort = case when exists (select 1 from jsonb_array_elements(save_day.parts) p where (p ->> 'id')::uuid = old.id and p ? 'effort') then excluded.effort else old.effort end
  where old.workspace_id = ws;
end;
$$;
