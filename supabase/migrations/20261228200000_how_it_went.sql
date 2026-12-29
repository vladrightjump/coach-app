-- Seeing how it went: comments on a result, when people see their plan, how far it goes,
-- a fuller profile, notes with titles and labels.
-- Only adds things. Without a rule, a label or new answers everything works as before.

-- When a plan becomes visible: for everyone, for a team or for one person.
create table public.publish_rules (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  team_id uuid,
  user_id uuid,
  mode text not null check (mode in ('at_once', 'days_ahead', 'week')),
  days_ahead integer check (days_ahead between 1 and 60),
  -- From Monday, 1, to Sunday, 7. The week shows up on this day of the week before it.
  weekday integer check (weekday between 1 and 7),
  -- On the clock of the coach.
  hour integer check (hour between 0 and 23),
  foreign key (workspace_id, team_id) references public.teams (workspace_id, id) on delete cascade,
  foreign key (workspace_id, user_id) references public.members (workspace_id, user_id) on delete cascade,
  constraint publish_rules_one_target check (user_id is null or team_id is null),
  constraint publish_rules_complete check (case mode when 'days_ahead' then days_ahead is not null and hour is not null when 'week' then weekday is not null and hour is not null else true end),
  constraint publish_rules_target unique nulls not distinct (workspace_id, team_id, user_id)
);
create index publish_rules_user on public.publish_rules (workspace_id, user_id);
alter table public.publish_rules enable row level security;
revoke all on public.publish_rules from anon, authenticated;
grant select, insert, update, delete on public.publish_rules to authenticated;
create policy "coaches read rules" on public.publish_rules
  for select to authenticated using (private.is_coach(workspace_id));
create policy "coaches make rules" on public.publish_rules
  for insert to authenticated with check (private.is_coach(workspace_id));
create policy "coaches change rules" on public.publish_rules
  for update to authenticated using (private.is_coach(workspace_id)) with check (private.is_coach(workspace_id));
create policy "coaches end rules" on public.publish_rules
  for delete to authenticated using (private.is_coach(workspace_id));

-- Null means visible. Nobody may write it, so only a rule or "show now" sets it.
alter table public.workout_parts add column visible_from timestamptz;

-- The clock of the first coach who has one. A name nobody knows must not stop a plan from being saved.
create function private.coach_zone(ws uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  zone text;
begin
  select s.time_zone into zone from public.settings s
  join public.members m on m.workspace_id = s.workspace_id and m.user_id = s.user_id
  where s.workspace_id = ws and m.role = 'coach' order by m.joined_at, m.user_id limit 1;
  perform now() at time zone zone;
  return coalesce(zone, 'UTC');
exception when invalid_parameter_value then
  return 'UTC';
end;
$$;

-- The hour is put on the calendar first and on the clock after, so it stays right when summer time starts or ends.
create function private.shows_at(r public.publish_rules, on_day date, zone text) returns timestamptz
language sql stable set search_path = '' as $$
  select case r.mode
    when 'days_ahead' then (on_day - r.days_ahead + make_time(r.hour, 0, 0)) at time zone zone
    when 'week' then (date_trunc('week', on_day::timestamp)::date - 8 + r.weekday + make_time(r.hour, 0, 0)) at time zone zone
  end;
$$;

-- The most personal rule wins. With several teams it is the one that shows last, so nothing slips out early.
create function private.visible_from(ws uuid, person uuid, team uuid, on_day date) returns timestamptz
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
    select * into r from public.publish_rules x where x.workspace_id = ws and x.team_id = team;
    if found then
      return private.shows_at(r, on_day, zone);
    end if;
  end if;
  select * into r from public.publish_rules x where x.workspace_id = ws and x.user_id is null and x.team_id is null;
  return private.shows_at(r, on_day, zone);
end;
$$;

-- For new sections, and for those that move to another day.
create function private.set_visible_from() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.day = old.day then
    return new;
  end if;
  new.visible_from := private.visible_from(new.workspace_id, new.user_id, new.team_id, new.day);
  if new.visible_from > now() and (
    -- People keep what they already did.
    exists (select 1 from public.part_logs l where l.part_id = new.id)
    or exists (select 1 from public.set_logs s where s.part_id = new.id)
    -- They can already see this day, so what is added to it shows too. A day changed for one person replaces the shared one.
    or exists (
      select 1 from public.workout_parts p
      where p.workspace_id = new.workspace_id and p.day = new.day and p.id <> new.id and p.archived_at is null
        and (p.visible_from is null or p.visible_from <= now())
        and ((p.user_id is not distinct from new.user_id and p.team_id is not distinct from new.team_id)
          or (new.own_day and p.user_id is null and (p.team_id is null or exists (
            select 1 from public.team_members m where m.team_id = p.team_id and m.user_id = new.user_id))))
    )
  ) then
    new.visible_from := null;
  end if;
  return new;
end;
$$;
create trigger workout_parts_visible_from before insert or update of day on public.workout_parts
  for each row execute function private.set_visible_from();

-- After a rule changed: only what is still hidden moves, so nothing people have seen goes away. With a person, only what is for them alone.
create function private.recount_visible_from(ws uuid, person uuid default null) returns void
language sql security definer set search_path = '' as $$
  update public.workout_parts p set visible_from = private.visible_from(p.workspace_id, p.user_id, p.team_id, p.day)
  where p.workspace_id = ws and p.visible_from > now() and (person is null or p.user_id = person);
$$;
create function private.rule_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.recount_visible_from(case when tg_op = 'DELETE' then old.workspace_id else new.workspace_id end);
  return null;
end;
$$;
create trigger publish_rules_changed after insert or update or delete on public.publish_rules
  for each row execute function private.rule_changed();
-- The rules of someone's teams count for what is for them alone.
create function private.team_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    perform private.recount_visible_from(old.workspace_id, old.user_id);
  else
    perform private.recount_visible_from(new.workspace_id, new.user_id);
  end if;
  return null;
end;
$$;
create trigger team_members_changed after insert or delete on public.team_members
  for each row execute function private.team_changed();
create function private.zone_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (tg_op = 'INSERT' or new.time_zone <> old.time_zone)
    and exists (select 1 from public.members m where m.workspace_id = new.workspace_id and m.user_id = new.user_id and m.role = 'coach') then
    perform private.recount_visible_from(new.workspace_id);
  end if;
  return null;
end;
$$;
create trigger settings_zone_changed after insert or update of time_zone on public.settings
  for each row execute function private.zone_changed();

-- "Show it now".
create function public.show_parts(ws uuid, parts uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_coach(ws) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  update public.workout_parts p set visible_from = now() where p.workspace_id = ws and p.id = any (parts) and p.visible_from > now();
end;
$$;

-- True when a section is in the plan of this person. On a day changed for them, the shared ones aren't.
create function private.is_for(part uuid, person uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.workout_parts p
    where p.id = part and case
      when p.user_id is not null then p.user_id = person
      else not exists (select 1 from public.own_days o where o.workspace_id = p.workspace_id and o.user_id = person and o.day = p.day)
        and (p.team_id is null or exists (
          select 1 from public.team_members m join public.teams t on t.id = m.team_id
          where m.team_id = p.team_id and m.user_id = person and t.archived_at is null))
      end
  );
$$;

-- When the next hidden section between two days shows up for the one who asks. Nothing else about it.
create function public.next_plan(ws uuid, first date, last date) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select min(p.visible_from) from public.workout_parts p
  where p.workspace_id = ws and p.day between first and last and p.archived_at is null and p.visible_from > now()
    and private.is_member(ws) and private.is_for(p.id, (select auth.uid()));
$$;

alter policy "people see their plan, coaches see every plan" on public.workout_parts
  using (
    private.is_coach(workspace_id)
    or (
      archived_at is null
      and (visible_from is null or visible_from <= now())
      and private.is_member(workspace_id)
      and (user_id is null or user_id = (select auth.uid()))
      and (team_id is null or private.in_team(team_id))
    )
  );

-- The next three read past the rules of the table, so they check for themselves that a section is visible.
create or replace function private.in_group_part(part uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.workout_parts p
    where p.id = part and p.user_id is null and p.score = 'time' and p.archived_at is null
      and (private.is_coach(p.workspace_id) or (
        (p.visible_from is null or p.visible_from <= now())
        and private.is_member(p.workspace_id) and (p.team_id is null or private.in_team(p.team_id))))
  );
$$;

create or replace function public.cheer_notice(part uuid, person uuid, sender uuid)
returns table (user_id uuid, title text, path text)
language sql security definer set search_path = '' as $$
  with c as (
    update public.cheers x set told = true
    where x.part_id = part and x.user_id = person and x.from_id = sender and not x.told and not x.taken_back returning x.*
  )
  select c.user_id, w.name || ' cheered your ' || p.name, '/group?part=' || p.id
  from c
  join public.members w on w.workspace_id = c.workspace_id and w.user_id = c.from_id
  join public.workout_parts p on p.id = c.part_id and (p.visible_from is null or p.visible_from <= now())
  join public.settings s on s.workspace_id = c.workspace_id and s.user_id = c.user_id and s.cheer_notes;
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
    and case
      when p.user_id is not null then p.user_id = s.user_id
      else not exists (select 1 from public.own_days o where o.workspace_id = s.workspace_id and o.user_id = s.user_id and o.day = p.day)
        and (p.team_id is null or exists (
          select 1 from public.team_members t join public.teams g on g.id = t.team_id
          where t.team_id = p.team_id and t.user_id = s.user_id and g.archived_at is null
        ))
      end
    and not exists (select 1 from public.part_logs l where l.part_id = p.id and l.user_id = s.user_id)
  group by s.workspace_id, s.user_id;
$$;

-- A comment on a result is a message that says which section it is about. It outlives the section.
alter table public.messages
  add column part_id uuid,
  add constraint messages_part foreign key (workspace_id, part_id) references public.workout_parts (workspace_id, id) on delete set null (part_id);
create index messages_part_id on public.messages (workspace_id, part_id);
grant insert (part_id) on public.messages to authenticated;

-- True when someone did a section, or has it in their plan and can see it. Deleted ones count,
-- because an answer written without a signal can arrive after that.
create function private.has_part(part uuid, person uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.part_logs l where l.part_id = part and l.user_id = person)
    or exists (select 1 from public.set_logs s where s.part_id = part and s.user_id = person)
    or exists (select 1 from public.workout_parts p where p.id = part and (p.visible_from is null or p.visible_from <= now()) and private.is_for(p.id, person));
$$;

alter policy "a client and their coaches write messages" on public.messages
  with check (sender_id = (select auth.uid()) and ((client_id = (select auth.uid()) and private.is_member(workspace_id)) or private.is_coach(workspace_id))
    and (part_id is null or private.has_part(part_id, client_id)));

-- Coaches hear about what the client writes, not about each other's answers.
create or replace function public.message_notice(message uuid, sender uuid)
returns table (user_id uuid, title text, path text)
language sql security definer set search_path = '' as $$
  with m as (
    update public.messages x set told = true
    where x.id = message and x.sender_id = sender and not x.told returning x.*
  )
  select p.user_id,
    w.name || case when s.name is null then ' wrote to you' when p.user_id = m.client_id then ' commented on your ' || s.name else ' commented on ' || s.name end,
    case when p.role = 'coach' then '/inbox?who=' || m.client_id else '/messages?open=coach' end
  from m
  join public.members w on w.workspace_id = m.workspace_id and w.user_id = m.sender_id
  join public.members p on p.workspace_id = m.workspace_id and p.user_id <> m.sender_id and (p.user_id = m.client_id or (p.role = 'coach' and m.sender_id = m.client_id))
  join public.settings n on n.workspace_id = p.workspace_id and n.user_id = p.user_id and n.message_notes
  left join public.workout_parts s on s.id = m.part_id;
$$;

-- More about a person. The rules of the answers apply: only they and their coaches read it.
alter table public.intake
  add column goal_day date,
  -- A list of places, each with its things: [{"place": "At home", "things": "Dumbbells"}].
  add column equipment jsonb not null default '[]' check (jsonb_typeof(equipment) = 'array' and jsonb_array_length(equipment) <= 10 and pg_column_size(equipment) <= 8000),
  -- When they can train: '1am' is Monday morning, '1pm' Monday afternoon, and '1' Monday at any time.
  add column slots text[] not null default '{}' check (cardinality(slots) <= 14 and slots <@ array['1', '1am', '1pm', '2', '2am', '2pm', '3', '3am', '3pm', '4', '4am', '4pm', '5', '5am', '5pm', '6', '6am', '6pm', '7', '7am', '7pm']);
update public.intake set slots = array(select d::text from unnest(days) d order by d) where days <> '{}';

-- Older copies of the app write only the days, newer ones only the slots. Each fills in the other.
create function private.days_and_slots() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (tg_op = 'INSERT' and new.slots <> '{}') or (tg_op = 'UPDATE' and new.slots is distinct from old.slots) then
    new.days := array(select distinct left(s, 1)::integer from unnest(new.slots) s order by 1);
  elsif tg_op = 'INSERT' or new.days is distinct from old.days then
    new.slots := array(
      select s from unnest(new.slots) s where left(s, 1)::integer = any (new.days)
      union
      select d::text from unnest(new.days) d where not exists (select 1 from unnest(new.slots) s where left(s, 1) = d::text)
      order by 1
    );
  end if;
  return new;
end;
$$;
create trigger intake_days_and_slots before insert or update of days, slots on public.intake
  for each row execute function private.days_and_slots();

-- The day someone's next plan is due, set by hand, and how far their plan went at that moment.
-- Once the plan goes further than both, the day doesn't count any more.
alter table public.coach_notes add column due_on date, add column planned_to date;

-- How far the plan of each client goes, for coaches.
create function public.plan_reach(ws uuid) returns table (user_id uuid, last_day date, due_on date, planned_to date)
language sql stable security invoker set search_path = '' as $$
  select m.user_id, l.day, n.due_on, n.planned_to
  from public.members m
  left join lateral (
    select p.day from public.workout_parts p
    where p.workspace_id = ws and p.archived_at is null and private.is_for(p.id, m.user_id)
    order by p.day desc limit 1
  ) l on true
  left join public.coach_notes n on n.workspace_id = m.workspace_id and n.user_id = m.user_id
  where m.workspace_id = ws and m.role = 'client' and private.is_coach(ws);
$$;

-- Further notes about a person. The first one stays in coach_notes, where older copies of the app write it.
create table public.titled_notes (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  user_id uuid not null,
  title text not null default '' check (char_length(title) <= 80),
  note text not null default '' check (char_length(note) <= 4000),
  created_at timestamptz not null default now(),
  foreign key (workspace_id, user_id) references public.members (workspace_id, user_id) on delete cascade
);
create index titled_notes_user on public.titled_notes (workspace_id, user_id);

-- Words a coach puts on people, to find them and to plan for them together.
create table public.labels (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  unique (workspace_id, id)
);
create unique index labels_name on public.labels (workspace_id, lower(btrim(name)));
create table public.label_people (
  workspace_id uuid not null,
  label_id uuid not null,
  user_id uuid not null,
  primary key (label_id, user_id),
  foreign key (workspace_id, label_id) references public.labels (workspace_id, id) on delete cascade,
  foreign key (workspace_id, user_id) references public.members (workspace_id, user_id) on delete cascade
);
create index label_people_label on public.label_people (workspace_id, label_id);
create index label_people_user on public.label_people (workspace_id, user_id);

alter table public.titled_notes enable row level security;
alter table public.labels enable row level security;
alter table public.label_people enable row level security;
revoke all on public.titled_notes, public.labels, public.label_people from anon, authenticated;
grant select, insert (id, workspace_id, user_id, title, note), update (title, note), delete on public.titled_notes to authenticated;
grant select, insert (id, workspace_id, name), update (name), delete on public.labels to authenticated;
grant select, insert, delete on public.label_people to authenticated;

create policy "coaches read titled notes" on public.titled_notes
  for select to authenticated using (private.is_coach(workspace_id));
create policy "coaches add titled notes" on public.titled_notes
  for insert to authenticated with check (private.is_coach(workspace_id));
create policy "coaches change titled notes" on public.titled_notes
  for update to authenticated using (private.is_coach(workspace_id)) with check (private.is_coach(workspace_id));
create policy "coaches delete titled notes" on public.titled_notes
  for delete to authenticated using (private.is_coach(workspace_id));
create policy "coaches read labels" on public.labels
  for select to authenticated using (private.is_coach(workspace_id));
create policy "coaches make labels" on public.labels
  for insert to authenticated with check (private.is_coach(workspace_id));
create policy "coaches change labels" on public.labels
  for update to authenticated using (private.is_coach(workspace_id)) with check (private.is_coach(workspace_id));
create policy "coaches delete labels" on public.labels
  for delete to authenticated using (private.is_coach(workspace_id));
create policy "coaches see who has a label" on public.label_people
  for select to authenticated using (private.is_coach(workspace_id));
create policy "coaches give labels" on public.label_people
  for insert to authenticated with check (private.is_coach(workspace_id));
create policy "coaches take labels off" on public.label_people
  for delete to authenticated using (private.is_coach(workspace_id));

revoke all on function private.coach_zone(uuid), private.shows_at(public.publish_rules, date, text), private.visible_from(uuid, uuid, uuid, date),
  private.set_visible_from(), private.recount_visible_from(uuid, uuid), private.rule_changed(), private.team_changed(), private.zone_changed(), private.days_and_slots(),
  private.is_for(uuid, uuid), private.has_part(uuid, uuid) from public;
grant execute on function private.is_for(uuid, uuid), private.has_part(uuid, uuid) to authenticated;
revoke all on function public.show_parts(uuid, uuid[]), public.next_plan(uuid, date, date), public.plan_reach(uuid) from public, anon, authenticated;
grant execute on function public.show_parts(uuid, uuid[]), public.next_plan(uuid, date, date), public.plan_reach(uuid) to authenticated;
