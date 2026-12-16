-- Buckets et politiques de stockage. Cycle de vie des photos : docs/ARCHITECTURE.md.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('plantation-pending', 'plantation-pending', false, 2097152,
   array['image/jpeg', 'image/png', 'image/webp', 'image/avif']),
  ('plantation-public', 'plantation-public', true, 2097152, array['image/webp']),
  ('avatars', 'avatars', true, 524288, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- plantation-pending : privé. L'auteur dépose et relit, la modération relit.
-- Ni UPDATE ni DELETE pour l'auteur : une photo déjà contrôlée ne doit pas pouvoir être
-- remplacée avant son approbation. Le serveur fait le ménage.

drop policy if exists plantation_pending_select_owner on storage.objects;
create policy plantation_pending_select_owner on storage.objects
  for select to authenticated
  using (
    bucket_id = 'plantation-pending'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists plantation_pending_select_staff on storage.objects;
create policy plantation_pending_select_staff on storage.objects
  for select to authenticated
  using (
    bucket_id = 'plantation-pending'
    and (select private.is_staff((select auth.uid())))
  );

drop policy if exists plantation_pending_insert_owner on storage.objects;
create policy plantation_pending_insert_owner on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'plantation-pending'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select private.is_active_user((select auth.uid())))
  );

-- plantation-public : aucune politique. La lecture passe par l'adresse publique du bucket,
-- l'écriture par le serveur seul, au moment de l'approbation.

-- avatars : lecture par l'adresse publique du bucket ; chacun gère son propre dossier. La
-- politique SELECT ne sert qu'à l'auteur, pour remplacer ou supprimer : personne ne liste
-- les fichiers d'autrui.

drop policy if exists avatars_select_owner on storage.objects;
create policy avatars_select_owner on storage.objects
  for select to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists avatars_insert_owner on storage.objects;
create policy avatars_insert_owner on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select private.is_active_user((select auth.uid())))
  );

drop policy if exists avatars_update_owner on storage.objects;
create policy avatars_update_owner on storage.objects
  for update to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select private.is_active_user((select auth.uid())))
  )
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists avatars_delete_owner on storage.objects;
create policy avatars_delete_owner on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
