-- Private bucket for NEXORA user uploads. Apply after enabling Supabase Storage.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('nexora-projects', 'nexora-projects', false, 10485760,
  array['image/png','image/jpeg','image/webp','application/json'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "NEXORA users upload own files" on storage.objects;
create policy "NEXORA users upload own files" on storage.objects
for insert to authenticated
with check (bucket_id = 'nexora-projects' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "NEXORA users read own files" on storage.objects;
create policy "NEXORA users read own files" on storage.objects
for select to authenticated
using (bucket_id = 'nexora-projects' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "NEXORA users update own files" on storage.objects;
create policy "NEXORA users update own files" on storage.objects
for update to authenticated
using (bucket_id = 'nexora-projects' and (storage.foldername(name))[1] = (select auth.uid())::text)
with check (bucket_id = 'nexora-projects' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "NEXORA users delete own files" on storage.objects;
create policy "NEXORA users delete own files" on storage.objects
for delete to authenticated
using (bucket_id = 'nexora-projects' and (storage.foldername(name))[1] = (select auth.uid())::text);
