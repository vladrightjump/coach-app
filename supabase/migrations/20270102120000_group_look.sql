-- A group has its own name and icon on the phones of its people. Nothing changes for a group until a coach saves them.

-- Both are set together: the color the coach picked, and the folder of the pictures that were drawn with it.
alter table public.workspaces
  add column color text check (color in ('yellow', 'blue', 'peach', 'green', 'purple', 'pink')),
  add column icon uuid,
  add constraint workspaces_look check ((color is null) = (icon is null));

create function public.save_look(ws uuid, called text, tint text, picture uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_coach(ws) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  update public.workspaces set name = btrim(called), color = tint, icon = picture where id = ws;
end;
$$;
revoke all on function public.save_look(uuid, text, text, uuid) from public, anon;
grant execute on function public.save_look(uuid, text, text, uuid) to authenticated;

-- The same as before, with the icon, so the page of an invite can show it. It is null when the group has none.
drop function public.invite_preview(text);
create function public.invite_preview(token text)
returns table (workspace_name text, person text, role text, icon text)
language sql stable security definer set search_path = '' as $$
  select w.name, i.name, i.role, w.id || '/' || w.icon
  from public.invites i join public.workspaces w on w.id = i.workspace_id
  where i.token_hash = private.hash_token(token)
    and i.used_at is null and i.expires_at > now();
$$;
revoke all on function public.invite_preview(text) from public;
grant execute on function public.invite_preview(text) to anon, authenticated, service_role;

-- The files. A phone reads them without signing in, so the bucket is public. The app's own address serves them too (see
-- vercel.json), so nothing but pictures and the file with the name may ever be in it.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('phone', 'phone', true, 204800, array['image/png', 'application/manifest+json'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- '<group>/app.webmanifest' has the name, and '<group>/<icon>/<size>.png' are the pictures. Only coaches of that group write them.
create function private.is_phone_file(file text) returns boolean
language sql stable security definer set search_path = '' as $$
  select file ~ '^[0-9a-f-]{36}/(app\.webmanifest|[0-9a-f-]{36}/(180|192|512)\.png)$'
    and exists (select 1 from public.members m where m.user_id = (select auth.uid()) and m.role = 'coach' and m.workspace_id::text = split_part(file, '/', 1));
$$;
revoke all on function private.is_phone_file(text) from public;
grant execute on function private.is_phone_file(text) to authenticated;
create policy "coaches see the files of their group's look" on storage.objects
  for select to authenticated using (bucket_id = 'phone' and private.is_phone_file(name));
create policy "coaches add the files of their group's look" on storage.objects
  for insert to authenticated with check (bucket_id = 'phone' and private.is_phone_file(name));
-- Pictures stay as they were sent, because installed apps point at them. Only the file with the name is written again.
create policy "coaches change the name file of their group" on storage.objects
  for update to authenticated using (bucket_id = 'phone' and name like '%/app.webmanifest' and private.is_phone_file(name))
  with check (bucket_id = 'phone' and name like '%/app.webmanifest' and private.is_phone_file(name));
