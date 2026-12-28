-- What the app does between people: messages, group results, cheers, joining
-- answers, settings, private coach notes and a day changed for one person.

-- Clients see who coaches them, for names in the app. Not other clients.
drop policy "people see themselves, coaches see everyone" on public.members;
create policy "people see themselves and their coaches, coaches see everyone" on public.members
  for select to authenticated
  using (user_id = (select auth.uid()) or private.is_coach(workspace_id) or (role = 'coach' and private.is_member(workspace_id)));

create policy "clients leave" on public.members
  for delete to authenticated using (role = 'client' and user_id = (select auth.uid()));

-- Results are compared with people of the same level.
alter table public.members add column level integer not null default 1 check (level between 1 and 3);
grant update (level) on public.members to authenticated;
create policy "coaches set levels" on public.members
  for update to authenticated using (private.is_coach(workspace_id)) with check (private.is_coach(workspace_id));

-- What the plan asked for when the set was logged. Best lifts change later.
alter table public.set_logs add column planned_kg numeric(6, 2) check (planned_kg between 0 and 1000);

create table public.settings (
  workspace_id uuid not null,
  user_id uuid not null,
  unit text not null default 'kg' check (unit in ('kg', 'lb')),
  hidden boolean not null default false,
  remind boolean not null default false,
  cheer_notes boolean not null default false,
  message_notes boolean not null default false,
  time_zone text not null default 'UTC' check (char_length(time_zone) between 1 and 60),
  primary key (workspace_id, user_id),
  foreign key (workspace_id, user_id) references public.members (workspace_id, user_id) on delete cascade
);

-- One conversation per client, shared by the coaches of the group.
create table public.messages (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  client_id uuid not null,
  sender_id uuid not null references auth.users (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now(),
  foreign key (workspace_id, client_id) references public.members (workspace_id, user_id) on delete cascade
);
create index messages_talk on public.messages (workspace_id, client_id, created_at);
create index messages_sender on public.messages (sender_id);

create table public.message_reads (
  workspace_id uuid not null,
  client_id uuid not null,
  user_id uuid not null,
  read_at timestamptz not null default now(),
  primary key (workspace_id, client_id, user_id),
  foreign key (workspace_id, client_id) references public.members (workspace_id, user_id) on delete cascade,
  foreign key (workspace_id, user_id) references public.members (workspace_id, user_id) on delete cascade
);
create index message_reads_user on public.message_reads (workspace_id, user_id);

-- The questions after joining. An empty row means they were skipped.
create table public.intake (
  workspace_id uuid not null,
  user_id uuid not null,
  goal text not null default '' check (char_length(goal) <= 200),
  days integer[] not null default '{}' check (cardinality(days) <= 7 and days <@ array[1, 2, 3, 4, 5, 6, 7]),
  hurts text not null default '' check (char_length(hurts) <= 200),
  sent_at timestamptz not null default now(),
  primary key (workspace_id, user_id),
  foreign key (workspace_id, user_id) references public.members (workspace_id, user_id) on delete cascade
);

-- Only coaches see these.
create table public.coach_notes (
  workspace_id uuid not null,
  user_id uuid not null,
  note text not null default '' check (char_length(note) <= 4000),
  updated_at timestamptz not null default now(),
  primary key (workspace_id, user_id),
  foreign key (workspace_id, user_id) references public.members (workspace_id, user_id) on delete cascade
);

-- A day that one person does differently: their own parts replace the shared ones.
create table public.own_days (
  workspace_id uuid not null,
  user_id uuid not null,
  day date not null,
  primary key (workspace_id, user_id, day),
  foreign key (workspace_id, user_id) references public.members (workspace_id, user_id) on delete cascade
);
alter table public.workout_parts add column own_day boolean not null default false;
grant insert (id, own_day) on public.workout_parts to authenticated;

create table public.cheers (
  workspace_id uuid not null,
  part_id uuid not null,
  user_id uuid not null,
  from_id uuid not null,
  -- Kept when it's taken back, so tapping on and off sends one notice and not ten.
  taken_back boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (part_id, user_id, from_id),
  foreign key (part_id, user_id) references public.part_logs (part_id, user_id) on delete cascade,
  foreign key (workspace_id, user_id) references public.members (workspace_id, user_id) on delete cascade,
  foreign key (workspace_id, from_id) references public.members (workspace_id, user_id) on delete cascade,
  check (user_id <> from_id)
);
create index cheers_user on public.cheers (workspace_id, user_id);
create index cheers_from on public.cheers (workspace_id, from_id);

alter table public.settings enable row level security;
alter table public.messages enable row level security;
alter table public.message_reads enable row level security;
alter table public.intake enable row level security;
alter table public.coach_notes enable row level security;
alter table public.own_days enable row level security;
alter table public.cheers enable row level security;
revoke all on public.settings, public.messages, public.message_reads, public.intake, public.coach_notes, public.own_days, public.cheers from anon, authenticated;

grant select, insert, update on public.settings, public.intake, public.coach_notes, public.message_reads to authenticated;
-- No created_at, so nobody can write a message into the past.
grant select, insert (id, workspace_id, client_id, sender_id, body) on public.messages to authenticated;
grant select, insert, delete on public.own_days to authenticated;

create policy "people read their settings" on public.settings
  for select to authenticated using (user_id = (select auth.uid()) and private.is_member(workspace_id));
create policy "people add their settings" on public.settings
  for insert to authenticated with check (user_id = (select auth.uid()) and private.is_member(workspace_id));
create policy "people change their settings" on public.settings
  for update to authenticated using (user_id = (select auth.uid()) and private.is_member(workspace_id))
  with check (user_id = (select auth.uid()) and private.is_member(workspace_id));

create policy "a client and their coaches read messages" on public.messages
  for select to authenticated using ((client_id = (select auth.uid()) and private.is_member(workspace_id)) or private.is_coach(workspace_id));
create policy "a client and their coaches write messages" on public.messages
  for insert to authenticated
  with check (sender_id = (select auth.uid()) and ((client_id = (select auth.uid()) and private.is_member(workspace_id)) or private.is_coach(workspace_id)));

create policy "people see what they read" on public.message_reads
  for select to authenticated using (user_id = (select auth.uid()) and private.is_member(workspace_id));
create policy "people mark messages read" on public.message_reads
  for insert to authenticated
  with check (user_id = (select auth.uid()) and ((client_id = (select auth.uid()) and private.is_member(workspace_id)) or private.is_coach(workspace_id)));
create policy "people mark messages read again" on public.message_reads
  for update to authenticated using (user_id = (select auth.uid()) and private.is_member(workspace_id))
  with check (user_id = (select auth.uid()) and ((client_id = (select auth.uid()) and private.is_member(workspace_id)) or private.is_coach(workspace_id)));

create policy "people and their coach read answers" on public.intake
  for select to authenticated using ((user_id = (select auth.uid()) and private.is_member(workspace_id)) or private.is_coach(workspace_id));
create policy "people answer" on public.intake
  for insert to authenticated with check (user_id = (select auth.uid()) and private.is_member(workspace_id));
create policy "people change their answers" on public.intake
  for update to authenticated using (user_id = (select auth.uid()) and private.is_member(workspace_id))
  with check (user_id = (select auth.uid()) and private.is_member(workspace_id));

create policy "coaches read notes" on public.coach_notes
  for select to authenticated using (private.is_coach(workspace_id));
create policy "coaches add notes" on public.coach_notes
  for insert to authenticated with check (private.is_coach(workspace_id));
create policy "coaches change notes" on public.coach_notes
  for update to authenticated using (private.is_coach(workspace_id)) with check (private.is_coach(workspace_id));

create policy "people see their own days, coaches see all" on public.own_days
  for select to authenticated using ((user_id = (select auth.uid()) and private.is_member(workspace_id)) or private.is_coach(workspace_id));
create policy "coaches make own days" on public.own_days
  for insert to authenticated with check (private.is_coach(workspace_id));
create policy "coaches end own days" on public.own_days
  for delete to authenticated using (private.is_coach(workspace_id));

-- Saves everything a coach changed on a day at once, or nothing. Parts come with their id,
-- so sending the same change twice does no harm. With own = 'on' the shared parts of the day
-- stop counting for this person, and with 'off' they count again.
create function public.save_day(ws uuid, parts jsonb, hide uuid[] default '{}', show uuid[] default '{}',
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
  insert into public.workout_parts as old (id, workspace_id, user_id, team_id, day, position, kind, name, note, minutes, score, items, own_day)
  select x.id, ws, x.user_id, x.team_id, x.day, x.position, x.kind, x.name, x.note, x.minutes, x.score, x.items, coalesce(x.own_day, false)
  from jsonb_to_recordset(parts) as x(id uuid, user_id uuid, team_id uuid, day date, position integer, kind text, name text, note text, minutes integer, score text, items jsonb, own_day boolean)
  on conflict (id) do update set day = excluded.day, position = excluded.position, kind = excluded.kind, name = excluded.name,
    note = excluded.note, minutes = excluded.minutes, score = excluded.score, items = excluded.items
  where old.workspace_id = ws;
end;
$$;

-- True when the person asking can see this shared, timed part. Results of a part
-- for one person are nobody else's business.
create function private.in_group_part(part uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.workout_parts p
    where p.id = part and p.user_id is null and p.score = 'time' and p.archived_at is null
      and (private.is_coach(p.workspace_id) or (private.is_member(p.workspace_id) and (p.team_id is null or private.in_team(p.team_id))))
  );
$$;

-- Times of the people in the same part. The only results of others a client can read.
create function public.group_results(part uuid)
returns table (user_id uuid, name text, level integer, seconds integer, better_by integer, cheers integer, cheered boolean)
language sql stable security definer set search_path = '' as $$
  select l.user_id, m.name, m.level, l.seconds,
    (select b.seconds from public.part_logs b join public.workout_parts q on q.id = b.part_id
      where b.user_id = l.user_id and b.workspace_id = l.workspace_id and b.day < l.day and b.seconds is not null
        and q.user_id is null and q.team_id is not distinct from p.team_id
        and lower(btrim(q.name)) = lower(btrim(p.name))
      order by b.day desc limit 1) - l.seconds,
    (select count(*)::integer from public.cheers c where c.part_id = l.part_id and c.user_id = l.user_id and not c.taken_back),
    exists (select 1 from public.cheers c where c.part_id = l.part_id and c.user_id = l.user_id and c.from_id = (select auth.uid()) and not c.taken_back)
  from public.part_logs l
  join public.workout_parts p on p.id = l.part_id
  join public.members m on m.workspace_id = l.workspace_id and m.user_id = l.user_id
  left join public.settings s on s.workspace_id = l.workspace_id and s.user_id = l.user_id
  where l.part_id = part and l.seconds is not null
    and private.in_group_part(part)
    and (l.user_id = (select auth.uid()) or not coalesce(s.hidden, false))
  order by l.seconds, m.name;
$$;

create function public.cheer(part uuid, person uuid, "on" boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
begin
  if not exists (select 1 from public.group_results(part) g where g.user_id = person) or person = me then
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

revoke all on function private.in_group_part(uuid) from public;
revoke all on function public.save_day(uuid, jsonb, uuid[], uuid[], uuid, date, text),
  public.group_results(uuid), public.cheer(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.save_day(uuid, jsonb, uuid[], uuid[], uuid, date, text),
  public.group_results(uuid), public.cheer(uuid, uuid, boolean) to authenticated;
