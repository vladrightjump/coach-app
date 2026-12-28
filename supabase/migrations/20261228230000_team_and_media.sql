-- Team chat, pictures and videos, tips for a section, and more coaches.
-- Only adds things. Older copies of the app keep saving sections, messages and invites as before.

-- Pictures, videos and links --------------------------------------------------------------------------------------

-- Without a message it belongs to the library of the coaches. With one it was sent with it, such as a video of a lift.
create table public.media (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  message_id uuid references public.messages (id) on delete cascade,
  kind text not null check (kind in ('picture', 'video', 'link')),
  name text not null default '' check (char_length(name) <= 80),
  url text check (char_length(url) <= 2000 and url ~ '^https://[^[:space:]]+$'),
  type text,
  size integer check (size between 1 and 52428800),
  -- How long a video is.
  seconds integer check (seconds between 0 and 86400),
  -- Where its file is: a folder for each workspace. The database decides it, so nobody can point at the file of someone else.
  path text generated always as (case when kind <> 'link' then workspace_id::text || '/' || id::text end) stored unique,
  -- True once the whole file is there.
  arrived boolean not null default false,
  made_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint media_complete check (case kind
    when 'link' then url is not null and num_nonnulls(type, size, seconds, message_id) = 0
    else url is null and size is not null and type is not null
      and type = any (case kind when 'picture' then array['image/jpeg', 'image/png', 'image/webp'] else array['video/mp4', 'video/quicktime', 'video/webm'] end)
  end),
  constraint media_named check (message_id is not null or btrim(name) <> '')
);
create index media_workspace on public.media (workspace_id, created_at);
create index media_message on public.media (message_id) where message_id is not null;
create index media_made_by on public.media (made_by);

alter table public.workout_parts
  -- How to do it well. Shown apart from the workout.
  add column tips text not null default '' check (char_length(tips) <= 4000),
  -- What to look at, from the library, in this order.
  add column media uuid[] not null default '{}' check (cardinality(media) <= 20);
create index workout_parts_media on public.workout_parts using gin (media);
grant insert (tips, media), update (tips, media) on public.workout_parts to authenticated;

-- A section only keeps what is in the library of its own workspace. So a copy of an old template can't bring back
-- something that was deleted, and a video someone sent with a result can never be shown to others.
create function private.known_media() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.media := array(
    select m.id from unnest(new.media) with ordinality as x(id, n)
    join public.media m on m.id = x.id and m.workspace_id = new.workspace_id and m.message_id is null
    group by m.id order by min(x.n)
  );
  return new;
end;
$$;
create trigger workout_parts_known_media before insert or update of media on public.workout_parts
  for each row when (new.media <> '{}') execute function private.known_media();

-- The sections with something from the library. Only finds them: the rules of the plan then say who sees which.
create function private.parts_with(item uuid) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select p.id from public.workout_parts p where p.media @> array[item];
$$;

alter table public.media enable row level security;
revoke all on public.media from anon, authenticated;
grant select, insert (id, workspace_id, message_id, kind, name, url, type, size, seconds, made_by), update (name), delete on public.media to authenticated;
-- What was sent with a message follows the message, and the library follows the plan.
create policy "people see what is in their plan and their messages, coaches see the library" on public.media
  for select to authenticated using (
    case when message_id is not null then exists (select 1 from public.messages x where x.id = media.message_id)
    else private.is_coach(workspace_id) or exists (select 1 from public.workout_parts p where p.id in (select private.parts_with(media.id))) end
  );
create policy "coaches add to the library, people add to what they wrote" on public.media
  for insert to authenticated with check (
    made_by = (select auth.uid())
    and case when message_id is not null then exists (select 1 from public.messages x where x.id = media.message_id and x.workspace_id = media.workspace_id and x.sender_id = (select auth.uid()))
    else private.is_coach(workspace_id) end
  );
create policy "coaches name what is in the library" on public.media
  for update to authenticated using (message_id is null and private.is_coach(workspace_id)) with check (message_id is null and private.is_coach(workspace_id));
create policy "people delete what they sent, coaches delete everything" on public.media
  for delete to authenticated using (private.is_coach(workspace_id) or (message_id is not null and made_by = (select auth.uid()) and private.is_member(workspace_id)));

-- After the rules above, so nobody learns about the message of someone else. Two at once wait for each other.
create function private.few_files() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.messages m where m.id = new.message_id for no key update;
  if (select count(*) from public.media m where m.message_id = new.message_id) > 10 then
    raise exception 'too_many_files' using errcode = 'P0001';
  end if;
  return null;
end;
$$;
create trigger media_few_files after insert on public.media
  for each row when (new.message_id is not null) execute function private.few_files();

-- Files whose picture or video is gone. SQL can't remove a file, so the hourly job does it. Nobody can open them meanwhile.
create table private.gone_files (
  path text primary key,
  gone_at timestamptz not null default now(),
  -- When the hourly job last removed it.
  removed_at timestamptz
);
alter table private.gone_files enable row level security;
revoke all on private.gone_files from public, anon, authenticated;

create function private.media_deleted() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.path is not null then
    insert into private.gone_files (path) values (old.path) on conflict do nothing;
  end if;
  if old.message_id is null then
    update public.workout_parts p set media = array_remove(p.media, old.id) where p.media @> array[old.id];
  end if;
  return null;
end;
$$;
create trigger media_deleted after delete on public.media
  for each row execute function private.media_deleted();

create function public.files_to_remove() returns setof text
language sql stable security definer set search_path = '' as $$
  select f.path from private.gone_files f order by f.removed_at nulls first, f.gone_at, f.path limit 1000;
$$;
-- An upload that had started can still arrive after its picture was deleted, but not after a day. So they are asked for
-- again until then, after those that weren't removed yet.
create function public.files_removed(paths text[]) returns void
language sql security definer set search_path = '' as $$
  delete from private.gone_files f where f.path = any (paths) and f.gone_at < now() - interval '2 days';
  update private.gone_files f set removed_at = now() where f.path = any (paths);
$$;

-- Says that the file of something is there. The database looks for itself.
create function public.finish_media(item uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  m public.media;
begin
  select * into m from public.media x where x.id = item and x.made_by = (select auth.uid()) and private.is_member(x.workspace_id);
  if not found then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'media' and o.name = m.path) then
    raise exception 'not_arrived' using errcode = 'P0001';
  end if;
  update public.media x set arrived = true where x.id = item;
end;
$$;

-- Where something from the library is used, for the question before it is deleted. The kind is 'plan' for a section
-- of the plan, and else the one of the template.
create function public.media_uses(item uuid) returns table (id uuid, kind text, name text, day date, user_id uuid, team_id uuid)
language sql stable security definer set search_path = '' as $$
  with m as (select x.id, x.workspace_id from public.media x where x.id = item and private.is_coach(x.workspace_id))
  select p.id, 'plan', p.name, p.day, p.user_id, p.team_id
  from m join public.workout_parts p on p.workspace_id = m.workspace_id and p.media @> array[m.id] and p.archived_at is null
  union all
  select t.id, t.kind, t.name, null, null, null
  from m join public.templates t on t.workspace_id = m.workspace_id and t.archived_at is null
  where exists (select 1 from jsonb_array_elements(t.parts) e where e -> 'media' ? item::text)
  order by 4 desc nulls last, 3, 1;
$$;

-- The files. The bucket itself refuses what is too large or of another type.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', false, 52428800, array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/quicktime', 'video/webm'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
-- Whoever sees the row opens the file. No policy changes or deletes files, so a file that is there stays as it was sent.
create policy "people open the pictures and videos they see" on storage.objects
  for select to authenticated using (bucket_id = 'media' and exists (select 1 from public.media m where m.path = objects.name));
create policy "people send the file of what they added" on storage.objects
  for insert to authenticated with check (bucket_id = 'media' and exists (select 1 from public.media m where m.path = objects.name and m.made_by = (select auth.uid()) and not m.arrived));

-- The same as before, with the tips and the media. A phone with an older copy of the app sends a section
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

-- The same as before, with the tips and the media.
create or replace function public.start_program(start uuid, first date) returns date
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
  insert into public.workout_parts (workspace_id, user_id, start_id, day, position, kind, name, note, tips, media, minutes, effort, score, better, also, benchmark, format, items, versions)
  select given.workspace_id, given.user_id, start, first + x."offset",
    -- After what is there that day, in the order of the program.
    (select coalesce(max(p.position), 0) from public.workout_parts p where p.workspace_id = given.workspace_id and p.day = first + x."offset" and p.archived_at is null)
      + row_number() over (partition by x."offset" order by n),
    x.kind, x.name, coalesce(x.note, ''), coalesce(x.tips, ''), coalesce(x.media, '{}'), x.minutes, x.effort, coalesce(x.score, 'done'), x.better, coalesce(x.also, '{}'), x.benchmark, nullif(x.format, 'null'),
    private.fresh_items(coalesce(x.items, '[]')),
    coalesce((select jsonb_agg(case when v ? 'items' then v || jsonb_build_object('items', private.fresh_items(v -> 'items')) else v end order by at) from jsonb_array_elements(x.versions) with ordinality y(v, at)), '[]')
  from jsonb_array_elements(program.parts) with ordinality as e(part, n)
  cross join lateral jsonb_to_record(e.part) as x("offset" integer, kind text, name text, note text, tips text, media uuid[], minutes integer, effort integer, score text, better text, also text[], benchmark text, format jsonb, items jsonb, versions jsonb);
  return first;
end;
$$;

-- Team chat -------------------------------------------------------------------------------------------------------

alter table public.teams add column chat boolean not null default false;
grant update (chat) on public.teams to authenticated;

-- People read a chat from the moment they joined the team. For those who are in one already that is now, when no chat exists yet.
alter table public.team_members add column joined_at timestamptz not null default now();
revoke insert on public.team_members from authenticated;
grant insert (workspace_id, team_id, user_id) on public.team_members to authenticated;

-- What someone did without a signal can arrive after the coach took the section away -------------------------------------

-- True when a section that is gone, or whose team is gone, was in the plan of this person until then, and they could see it.
create function private.was_theirs(part uuid, person uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.workout_parts p
    join public.members m on m.workspace_id = p.workspace_id and m.user_id = person
    left join public.team_members i on i.user_id = person and p.user_id is null and (i.team_id = p.team_id or i.team_id = any (p.also_teams))
    left join public.teams t on t.id = i.team_id and t.workspace_id = p.workspace_id
    -- The first of the two that went away. Someone may have joined after that.
    cross join lateral (select least(p.archived_at, t.archived_at) as at, greatest(m.joined_at, i.joined_at) as since) gone
    where p.id = part and case when p.user_id is not null then p.user_id = person else p.team_id is null or t.id is not null end
      and gone.since <= gone.at and (p.visible_from is null or p.visible_from <= gone.at)
  );
$$;

-- True when someone did a section, has it in their plan and can see it, or had it until it was deleted.
create or replace function private.has_part(part uuid, person uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.part_logs l where l.part_id = part and l.user_id = person)
    or exists (select 1 from public.set_logs s where s.part_id = part and s.user_id = person)
    or exists (select 1 from public.workout_parts p where p.id = part and p.archived_at is null and (p.visible_from is null or p.visible_from <= now()) and private.is_for(p.id, person))
    or private.was_theirs(part, person);
$$;

-- As before in a section they can see, and now in one they had. The section itself stays out of sight.
alter policy "people log their own parts" on public.part_logs
  with check (user_id = (select auth.uid()) and private.is_member(workspace_id)
    and (exists (select 1 from public.workout_parts p where p.id = part_id and p.workspace_id = part_logs.workspace_id) or private.has_part(part_id, (select auth.uid()))));
alter policy "people change their own parts" on public.part_logs
  with check (user_id = (select auth.uid()) and private.is_member(workspace_id)
    and (exists (select 1 from public.workout_parts p where p.id = part_id and p.workspace_id = part_logs.workspace_id) or private.has_part(part_id, (select auth.uid()))));
alter policy "people log their own sets" on public.set_logs
  with check (user_id = (select auth.uid()) and private.is_member(workspace_id)
    and (exists (select 1 from public.workout_parts p where p.id = part_id and p.workspace_id = set_logs.workspace_id) or private.has_part(part_id, (select auth.uid()))));
alter policy "people change their own sets" on public.set_logs
  with check (user_id = (select auth.uid()) and private.is_member(workspace_id)
    and (exists (select 1 from public.workout_parts p where p.id = part_id and p.workspace_id = set_logs.workspace_id) or private.has_part(part_id, (select auth.uid()))));

-- The chat ----------------------------------------------------------------------------------------------------------

-- Apart from the talks between a client and their coaches, so the rules that keep those private don't change.
create table public.team_messages (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  team_id uuid not null,
  sender_id uuid not null,
  -- Clients can't read who else is in the group, so a message brings the name with it.
  sender_name text not null,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now(),
  told boolean not null default false,
  foreign key (workspace_id, team_id) references public.teams (workspace_id, id) on delete cascade,
  -- What someone wrote goes away when they leave the group.
  foreign key (workspace_id, sender_id) references public.members (workspace_id, user_id) on delete cascade
);
create index team_messages_team on public.team_messages (workspace_id, team_id, created_at);
create index team_messages_sender on public.team_messages (workspace_id, sender_id);

create table public.team_reads (
  workspace_id uuid not null,
  team_id uuid not null,
  user_id uuid not null,
  read_at timestamptz not null default now(),
  primary key (team_id, user_id),
  foreign key (workspace_id, team_id) references public.teams (workspace_id, id) on delete cascade,
  foreign key (workspace_id, user_id) references public.members (workspace_id, user_id) on delete cascade
);
create index team_reads_team on public.team_reads (workspace_id, team_id);
create index team_reads_user on public.team_reads (workspace_id, user_id);

alter table public.settings add column team_notes boolean not null default false;

create function private.sign_team_message() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  select m.name into new.sender_name from public.members m where m.workspace_id = new.workspace_id and m.user_id = new.sender_id;
  return new;
end;
$$;
create trigger team_messages_signed before insert on public.team_messages
  for each row execute function private.sign_team_message();

-- Since when the person who asks is in a team. Nothing when they aren't, or when the team was deleted.
create function private.team_since(team uuid) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select m.joined_at from public.team_members m join public.teams t on t.id = m.team_id
  where m.team_id = team and m.user_id = (select auth.uid()) and t.archived_at is null;
$$;

alter table public.team_messages enable row level security;
alter table public.team_reads enable row level security;
revoke all on public.team_messages, public.team_reads from anon, authenticated;
grant select, insert (id, workspace_id, team_id, sender_id, body), delete on public.team_messages to authenticated;
grant select, insert, update on public.team_reads to authenticated;
create policy "a team and the coaches read its chat" on public.team_messages
  for select to authenticated using (private.is_coach(workspace_id) or created_at >= private.team_since(team_id));
create policy "a team and the coaches write while its chat is on" on public.team_messages
  for insert to authenticated with check (
    sender_id = (select auth.uid()) and (private.is_coach(workspace_id) or private.in_team(team_id))
    and exists (select 1 from public.teams t where t.id = team_id and t.chat and t.archived_at is null)
  );
create policy "people delete what they wrote, coaches delete everything" on public.team_messages
  for delete to authenticated using (private.is_coach(workspace_id) or (sender_id = (select auth.uid()) and private.in_team(team_id)));

create policy "people see what they read in a chat" on public.team_reads
  for select to authenticated using (user_id = (select auth.uid()) and (private.is_coach(workspace_id) or private.in_team(team_id)));
create policy "people mark a chat read" on public.team_reads
  for insert to authenticated with check (user_id = (select auth.uid()) and (private.is_coach(workspace_id) or private.in_team(team_id)));
create policy "people mark a chat read again" on public.team_reads
  for update to authenticated using (user_id = (select auth.uid()) and (private.is_coach(workspace_id) or private.in_team(team_id)))
  with check (user_id = (select auth.uid()) and (private.is_coach(workspace_id) or private.in_team(team_id)));

-- How many people are in each team with a chat, for its members. Not who they are. Without the coaches, who are in
-- every chat: the app names them beside the number.
create function public.team_sizes(ws uuid) returns table (team_id uuid, people integer)
language sql stable security definer set search_path = '' as $$
  select t.id, count(p.user_id)::integer from public.teams t
  left join public.team_members m on m.team_id = t.id
  left join public.members p on p.workspace_id = m.workspace_id and p.user_id = m.user_id and p.role = 'client'
  where t.workspace_id = ws and t.chat and t.archived_at is null and (private.is_coach(ws) or private.in_team(t.id))
  group by t.id;
$$;

-- Told once, to everyone in the chat who asked for it. It never says what was written.
create function public.team_message_notice(message uuid, sender uuid)
returns table (user_id uuid, title text, path text)
language sql security definer set search_path = '' as $$
  with m as (
    update public.team_messages x set told = true
    where x.id = message and x.sender_id = sender and not x.told returning x.*
  )
  select p.user_id, m.sender_name || ' wrote in ' || t.name, case when p.role = 'coach' then '/inbox?team=' else '/messages?team=' end || t.id
  from m
  join public.teams t on t.id = m.team_id and t.archived_at is null
  join public.members p on p.workspace_id = m.workspace_id and p.user_id <> m.sender_id
    and (p.role = 'coach' or exists (select 1 from public.team_members i where i.team_id = m.team_id and i.user_id = p.user_id))
  join public.settings n on n.workspace_id = p.workspace_id and n.user_id = p.user_id and n.team_notes;
$$;

-- More coaches ----------------------------------------------------------------------------------------------------

-- Nobody can remove this one.
alter table public.workspaces add column first_coach uuid references auth.users (id) on delete set null;
create index workspaces_first_coach on public.workspaces (first_coach);
update public.workspaces w set first_coach = (select m.user_id from public.members m where m.workspace_id = w.id and m.role = 'coach' order by m.joined_at, m.user_id limit 1);

create function private.coach_came() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.workspaces w set first_coach = new.user_id where w.id = new.workspace_id and w.first_coach is null;
  return null;
end;
$$;
create trigger members_coach_came after insert on public.members
  for each row when (new.role = 'coach') execute function private.coach_came();

create policy "coaches remove other coaches, never the first" on public.members
  for delete to authenticated
  using (role = 'coach' and private.is_coach(workspace_id) and exists (select 1 from public.workspaces w where w.id = members.workspace_id and w.first_coach <> members.user_id));

-- A coach who was removed can't come back with a link they made for a coach before, or into an account they made a new
-- password link for. Nobody knows who made those links, so all of the group end. When the first coach leaves with
-- their account, the one who is there longest takes that place.
create function private.coach_left() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.invites i where i.workspace_id = old.workspace_id and i.created_by = old.user_id and i.role = 'coach' and i.used_at is null;
  delete from private.password_resets r where r.workspace_id = old.workspace_id;
  update public.workspaces w set first_coach = (select m.user_id from public.members m where m.workspace_id = w.id and m.role = 'coach' order by m.joined_at, m.user_id limit 1)
  where w.id = old.workspace_id and (w.first_coach is null or w.first_coach = old.user_id);
  return null;
end;
$$;
create trigger members_coach_left after delete on public.members
  for each row when (old.role = 'coach') execute function private.coach_left();

-- A program is given to clients.
alter table public.invites add constraint invites_program_for_clients check (role = 'client' or program_id is null);

-- The same as before, for a coach too. Older copies of the app call it without a role.
drop function public.create_invite(uuid, text, uuid);
create function public.create_invite(ws uuid, person text, program uuid default null, role text default 'client') returns text
language plpgsql security definer set search_path = '' as $$
declare
  token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not private.is_coach(ws) or (program is not null and not exists (select 1 from public.templates t where t.id = program and t.workspace_id = ws and t.kind = 'program')) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  insert into public.invites (workspace_id, name, token_hash, created_by, program_id, role)
  values (ws, btrim(person), private.hash_token(token), (select auth.uid()), program, create_invite.role);
  return token;
end;
$$;

-- The same as before. The link now belongs to whoever made it last.
create or replace function public.renew_invite(invite uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  update public.invites i set token_hash = private.hash_token(token), expires_at = now() + interval '14 days', created_by = (select auth.uid())
  where i.id = invite and i.used_at is null and private.is_coach(i.workspace_id);
  if not found then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return token;
end;
$$;

-- The same as before, but nobody comes in with a link they made for someone else, such as a coach who was removed.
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
  if inv.created_by = me then
    raise exception 'invite_invalid' using errcode = 'P0001';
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

revoke all on function private.known_media(), private.few_files(), private.was_theirs(uuid, uuid), private.parts_with(uuid), private.media_deleted(), private.sign_team_message(), private.team_since(uuid),
  private.coach_came(), private.coach_left() from public;
grant execute on function private.parts_with(uuid), private.team_since(uuid) to authenticated;
revoke all on function public.files_to_remove(), public.files_removed(text[]), public.finish_media(uuid), public.media_uses(uuid), public.team_sizes(uuid),
  public.team_message_notice(uuid, uuid), public.create_invite(uuid, text, uuid, text) from public, anon, authenticated;
grant execute on function public.finish_media(uuid), public.media_uses(uuid), public.team_sizes(uuid), public.create_invite(uuid, text, uuid, text) to authenticated;
grant execute on function public.files_to_remove(), public.files_removed(text[]), public.team_message_notice(uuid, uuid) to service_role;
