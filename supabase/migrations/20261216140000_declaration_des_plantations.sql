-- Déclaration des plantations par l'API : signalements pour la modération, historique des
-- modifications, limite quotidienne, écritures atomiques du serveur et quota des fichiers
-- déposés hors de l'API.

-- Ce que la modération doit vérifier -------------------------------------------
-- Rempli par le serveur. La colonne n'est dans aucun GRANT d'écriture : le navigateur ne la pose pas.

alter table public.plantations
  add column if not exists review_reasons text[] not null default '{}';

do $$
begin
  alter table public.plantations add constraint plantations_review_reasons_known check (
    review_reasons <@ array['country_mismatch', 'country_unknown', 'photo_location_mismatch']::text[]
  );
exception when duplicate_object then null;
end;
$$;

-- Historique -------------------------------------------------------------------
-- Tenu par déclencheur, quel que soit le code qui écrit : le serveur, la modération ou l'auteur.

create table if not exists public.plantation_history (
  id bigint generated always as identity primary key,
  plantation_id uuid not null references public.plantations (id) on delete cascade,
  -- Sans clé étrangère, comme dans audit_logs : la trace survit au compte de son auteur.
  actor_id uuid,
  -- Les valeurs d'avant la modification, pour les seules colonnes qui ont changé.
  previous jsonb not null check (jsonb_typeof(previous) = 'object' and previous <> '{}'::jsonb),
  created_at timestamptz not null default now()
);

create index if not exists plantation_history_plantation_id_idx
  on public.plantation_history (plantation_id, id desc);

alter table public.plantation_history enable row level security;

revoke all on public.plantation_history from anon, authenticated, service_role;
grant select on public.plantation_history to authenticated, service_role;

drop policy if exists plantation_history_select_staff on public.plantation_history;
create policy plantation_history_select_staff on public.plantation_history
  for select to authenticated
  using ((select private.is_staff((select auth.uid()))));

-- Pas de politique INSERT, UPDATE ni DELETE : seul le déclencheur écrit.

create or replace function private.plantations_history()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  tracked constant text[] := array[
    'tree_type_id', 'other_tree_label', 'country_code', 'city', 'latitude', 'longitude',
    'location_source', 'accuracy_m', 'planted_on', 'message',
    'status', 'moderation_note', 'correction_requested_at', 'primary_photo_id'
  ];
  before_row jsonb := to_jsonb(old);
  after_row jsonb := to_jsonb(new);
  changes jsonb;
begin
  select jsonb_object_agg(field, before_row -> field)
    into changes
    from unnest(tracked) as field
   where before_row -> field is distinct from after_row -> field
     -- La première photo est posée juste après la ligne : ce n'est pas une modification.
     and not (field = 'primary_photo_id' and old.primary_photo_id is null);

  if changes is not null then
    insert into public.plantation_history (plantation_id, actor_id, previous)
    values (
      new.id,
      -- Quand le serveur écrit pour quelqu'un, il n'y a pas de session : la personne est annoncée.
      coalesce(auth.uid(), nullif(current_setting('plantelemonde.actor_id', true), '')::uuid),
      changes
    );
  end if;
  return null;
end;
$$;

revoke all on function private.plantations_history() from public;

create or replace trigger plantations_history
  after update on public.plantations
  for each row execute function private.plantations_history();

-- Limite quotidienne -----------------------------------------------------------
-- Posée en base, parce qu'une déclaration peut aussi être écrite sans passer par l'API. La même
-- valeur est dans src/constants/limits.ts, et un test d'intégration vérifie qu'elles concordent.

create or replace function private.plantations_per_day()
returns integer
language sql
immutable
set search_path = ''
as $$ select 50 $$;

create or replace function private.plantations_daily_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Les déclarations d'une même personne passent une à une : deux envois simultanés ne
  -- franchissent pas la limite ensemble.
  perform pg_advisory_xact_lock(hashtextextended('plantations:' || new.user_id::text, 0));

  if (
    select count(*)
      from public.plantations p
     where p.user_id = new.user_id
       and p.declared_at > now() - interval '24 hours'
  ) >= private.plantations_per_day() then
    raise exception 'limite de déclarations par jour atteinte' using errcode = 'PL429';
  end if;
  return new;
end;
$$;

revoke all on function private.plantations_per_day(), private.plantations_daily_limit() from public;

-- Le propriétaire de la base (migrations, reprise de données) n'est pas limité.
create or replace trigger plantations_30_daily_limit
  before insert on public.plantations
  for each row
  when (new.user_id is not null and current_user in ('anon', 'authenticated', 'service_role'))
  execute function private.plantations_daily_limit();

-- Écritures du serveur ---------------------------------------------------------
-- Une déclaration et sa photo s'écrivent dans la même transaction. Ces deux fonctions sont
-- réservées à la clé Service Role : seul le serveur, qui a ré-encodé l'image, peut désigner un
-- fichier comme photo d'une plantation.
--
-- Codes d'erreur, lus par src/services/plantations/errors.ts :
--   PL403 compte inactif, PL404 déclaration introuvable, PL409 état incompatible.

create or replace function public.create_plantation(
  p_id uuid,
  p_user_id uuid,
  p_content jsonb,
  p_photo jsonb,
  p_review_reasons text[]
)
returns table (declaration_id uuid, created boolean)
language plpgsql
set search_path = ''
as $$
declare
  existing uuid;
  photo_id uuid;
begin
  if not private.is_active_user(p_user_id) then
    raise exception 'compte inactif' using errcode = 'PL403';
  end if;

  -- Le même verrou que la limite quotidienne, pris avant de chercher : de deux envois simultanés
  -- du même client_id, le second attend le premier et trouve sa ligne.
  perform pg_advisory_xact_lock(hashtextextended('plantations:' || p_user_id::text, 0));

  select p.id into existing
    from public.plantations p
   where p.user_id = p_user_id
     and p.client_id = (p_content ->> 'client_id')::uuid;
  if existing is not null then
    return query select existing, false;
    return;
  end if;

  insert into public.plantations (
    id, user_id, client_id, tree_type_id, other_tree_label, country_code, city,
    latitude, longitude, location_source, accuracy_m, planted_on, message, review_reasons
  )
  select p_id, p_user_id, c.client_id, c.tree_type_id, c.other_tree_label, c.country_code, c.city,
         c.latitude, c.longitude, c.location_source, c.accuracy_m, c.planted_on, c.message,
         p_review_reasons
    from jsonb_populate_record(null::public.plantations, p_content) c;

  insert into public.plantation_photos (
    plantation_id, storage_path, thumbnail_path, medium_path, dominant_color, width, height, size_bytes
  )
  select p_id, f.storage_path, f.thumbnail_path, f.medium_path, f.dominant_color, f.width, f.height, f.size_bytes
    from jsonb_populate_record(null::public.plantation_photos, p_photo) f
  returning id into photo_id;

  update public.plantations set primary_photo_id = photo_id where id = p_id;

  return query select p_id, true;
end;
$$;

-- Modification (p_resubmit faux) ou nouvelle soumission (p_resubmit vrai) par l'auteur. Plus large
-- que ce que la RLS permet au navigateur : une déclaration refusée ne se rouvre que par ici.
create or replace function public.revise_plantation(
  p_id uuid,
  p_user_id uuid,
  p_resubmit boolean,
  p_content jsonb default '{}'::jsonb,
  p_photo jsonb default null,
  p_review_reasons text[] default null,
  p_expected_updated_at timestamptz default null
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  stored public.plantations%rowtype;
  revised public.plantations%rowtype;
  photo_id uuid;
begin
  select * into stored
    from public.plantations p
   where p.id = p_id and p.user_id = p_user_id
     for update;
  if not found then
    raise exception 'déclaration introuvable' using errcode = 'PL404';
  end if;

  if not private.is_active_user(p_user_id) then
    raise exception 'compte inactif' using errcode = 'PL403';
  end if;

  if stored.status = 'approved'
     or (stored.status = 'flagged' and stored.correction_requested_at is null)
     or (p_resubmit and stored.status = 'pending') then
    raise exception 'état incompatible' using errcode = 'PL409';
  end if;
  -- L'appelant a calculé ses contrôles sur la version qu'il a lue.
  if p_expected_updated_at is not null and stored.updated_at <> p_expected_updated_at then
    raise exception 'déclaration modifiée entre-temps' using errcode = 'PL409';
  end if;

  perform set_config('plantelemonde.actor_id', p_user_id::text, true);

  if p_photo is not null then
    insert into public.plantation_photos (
      plantation_id, storage_path, thumbnail_path, medium_path, dominant_color, width, height, size_bytes
    )
    select p_id, f.storage_path, f.thumbnail_path, f.medium_path, f.dominant_color, f.width, f.height, f.size_bytes
      from jsonb_populate_record(null::public.plantation_photos, p_photo) f
    returning id into photo_id;
  end if;

  -- Une clé absente garde la valeur en place, une clé à null la vide. Seules les colonnes de
  -- contenu sont reprises ci-dessous, quoi que contienne p_content.
  revised := jsonb_populate_record(stored, coalesce(p_content, '{}'::jsonb));

  update public.plantations p set
    tree_type_id = revised.tree_type_id,
    other_tree_label = revised.other_tree_label,
    country_code = revised.country_code,
    city = revised.city,
    latitude = revised.latitude,
    longitude = revised.longitude,
    location_source = revised.location_source,
    accuracy_m = revised.accuracy_m,
    planted_on = revised.planted_on,
    message = revised.message,
    review_reasons = coalesce(p_review_reasons, p.review_reasons),
    primary_photo_id = coalesce(photo_id, p.primary_photo_id),
    status = 'pending',
    correction_requested_at = null
  where p.id = p_id;
end;
$$;

revoke all on function
  public.create_plantation(uuid, uuid, jsonb, jsonb, text[]),
  public.revise_plantation(uuid, uuid, boolean, jsonb, jsonb, text[], timestamptz)
  from public, anon, authenticated;
grant execute on function
  public.create_plantation(uuid, uuid, jsonb, jsonb, text[]),
  public.revise_plantation(uuid, uuid, boolean, jsonb, jsonb, text[], timestamptz)
  to service_role;

-- Fichiers déposés hors de l'API -----------------------------------------------
-- L'API dépose avec la clé Service Role. Une personne peut aussi écrire dans son dossier de
-- plantation-pending avec son propre jeton : ces fichiers-là n'appartiennent à aucune photo, ne
-- sont jamais publiés, et sont limités en nombre. Le serveur les retire au bout de 24 heures.

create index if not exists plantation_photos_thumbnail_path_idx
  on public.plantation_photos (thumbnail_path);
create index if not exists plantation_photos_medium_path_idx
  on public.plantation_photos (medium_path);

create or replace function private.has_pending_upload_room()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select count(*) < 20
    from (
      select 1
        from storage.objects o
       where o.bucket_id = 'plantation-pending'
         -- Intervalle plutôt que foldername() : « 0 » suit « / », et l'index sur name sert.
         and o.name collate "C" >= (select auth.uid())::text || '/'
         and o.name collate "C" < (select auth.uid())::text || '0'
         and not exists (select 1 from public.plantation_photos f where f.storage_path = o.name)
         and not exists (select 1 from public.plantation_photos f where f.thumbnail_path = o.name)
         and not exists (select 1 from public.plantation_photos f where f.medium_path = o.name)
       limit 20
    ) unreferenced
$$;

revoke all on function private.has_pending_upload_room() from public;
grant execute on function private.has_pending_upload_room() to authenticated;

drop policy if exists plantation_pending_insert_owner on storage.objects;
create policy plantation_pending_insert_owner on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'plantation-pending'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select private.is_active_user((select auth.uid())))
    and (select private.has_pending_upload_room())
  );

create or replace function public.stale_pending_files(p_user_id uuid, p_limit integer)
returns setof text
language sql
stable
set search_path = ''
as $$
  select o.name
    from storage.objects o
   where o.bucket_id = 'plantation-pending'
     and o.name collate "C" >= p_user_id::text || '/'
     and o.name collate "C" < p_user_id::text || '0'
     and o.created_at < now() - interval '24 hours'
     and not exists (select 1 from public.plantation_photos f where f.storage_path = o.name)
     and not exists (select 1 from public.plantation_photos f where f.thumbnail_path = o.name)
     and not exists (select 1 from public.plantation_photos f where f.medium_path = o.name)
   order by o.name
   limit least(greatest(p_limit, 0), 100)
$$;

revoke all on function public.stale_pending_files(uuid, integer) from public, anon, authenticated;
grant execute on function public.stale_pending_files(uuid, integer) to service_role;
