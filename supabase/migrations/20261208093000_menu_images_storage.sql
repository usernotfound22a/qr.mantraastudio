-- Public bucket for cafe menu item photos.
-- Owners can upload under their own cafe id; everyone can read public URLs.
-- Mirror of sql/002_menu_images_storage.sql so `supabase db push` provisions it too.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'menu-images',
  'menu-images',
  true,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "menu images are publicly readable" on storage.objects;
create policy "menu images are publicly readable"
on storage.objects for select
to anon, authenticated
using (bucket_id = 'menu-images');

drop policy if exists "cafe owners upload menu images" on storage.objects;
create policy "cafe owners upload menu images"
on storage.objects for insert
to authenticated
with check (
  bucket_id = 'menu-images'
  and exists (
    select 1
    from public.cafes c
    where c.id::text = (storage.foldername(storage.objects.name))[1]
      and private.is_tenant_owner(c.tenant_id)
  )
);

drop policy if exists "cafe owners delete menu images" on storage.objects;
create policy "cafe owners delete menu images"
on storage.objects for delete
to authenticated
using (
  bucket_id = 'menu-images'
  and exists (
    select 1
    from public.cafes c
    where c.id::text = (storage.foldername(storage.objects.name))[1]
      and private.is_tenant_owner(c.tenant_id)
  )
);
