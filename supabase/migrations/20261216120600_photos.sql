-- Photos des plantations. Les lignes sont écrites par le serveur seul, après ré-encodage de
-- l'image : c'est ce qui garantit qu'une photo publiée n'a plus ses métadonnées de localisation.

create table if not exists public.plantation_photos (
  id uuid primary key default gen_random_uuid(),
  plantation_id uuid not null references public.plantations (id) on delete cascade,
  storage_path text not null unique check (
    char_length(storage_path) between 1 and 512 and storage_path !~ '(^|/)\.\.(/|$)'
  ),
  -- Variantes WebP : miniature de 480 px de large, moyenne de 960 px.
  thumbnail_path text not null check (
    char_length(thumbnail_path) between 1 and 512 and thumbnail_path !~ '(^|/)\.\.(/|$)'
  ),
  medium_path text not null check (
    char_length(medium_path) between 1 and 512 and medium_path !~ '(^|/)\.\.(/|$)'
  ),
  dominant_color text check (dominant_color ~ '^#[0-9a-f]{6}$'),
  width integer not null check (width between 1 and 10000),
  height integer not null check (height between 1 and 10000),
  size_bytes integer not null check (size_bytes between 1 and 5242880),
  created_at timestamptz not null default now(),
  constraint plantation_photos_plantation_id_id_unique unique (plantation_id, id)
);

-- La photo principale doit être une photo de cette plantation-là.
do $$
begin
  alter table public.plantations
    add constraint plantations_primary_photo_fk
    foreign key (id, primary_photo_id)
    references public.plantation_photos (plantation_id, id)
    on delete set null (primary_photo_id);
exception when duplicate_object then null;
end;
$$;

create index if not exists plantations_primary_photo_id_idx on public.plantations (primary_photo_id);

alter table public.plantation_photos enable row level security;

revoke all on public.plantation_photos from anon, authenticated;
grant select on public.plantation_photos to authenticated;
grant select, insert, update, delete on public.plantation_photos to service_role;

drop policy if exists plantation_photos_select_owner on public.plantation_photos;
create policy plantation_photos_select_owner on public.plantation_photos
  for select to authenticated
  using (
    exists (
      select 1 from public.plantations p
       where p.id = plantation_id and p.user_id = (select auth.uid())
    )
  );

drop policy if exists plantation_photos_select_staff on public.plantation_photos;
create policy plantation_photos_select_staff on public.plantation_photos
  for select to authenticated
  using ((select private.is_staff((select auth.uid()))));

-- Pas de politique INSERT, UPDATE ni DELETE : réservé au serveur.
