-- Déclarations de plantation : une ligne = un arbre (docs/DECISIONS.md, D-027).

do $$
begin
  create type public.plantation_status as enum ('pending', 'approved', 'rejected', 'flagged');
exception when duplicate_object then null;
end;
$$;

do $$
begin
  create type public.location_source as enum ('gps', 'manual');
exception when duplicate_object then null;
end;
$$;

create table if not exists public.plantations (
  id uuid primary key default gen_random_uuid(),
  -- Généré par le client avant l'envoi : rejouer un envoi ne crée pas de doublon.
  client_id uuid not null,
  -- Vide après la suppression du compte : l'arbre approuvé reste compté, sans son planteur.
  user_id uuid default auth.uid() references public.profiles (id) on delete set null,
  tree_type_id smallint not null references public.tree_types (id),
  other_tree_label text check (char_length(other_tree_label) between 1 and 80),
  country_code text not null references public.countries (code),
  continent_code text not null references public.continents (code),
  city text check (char_length(city) between 1 and 120),

  -- Position exacte, privée. Latitude et longitude sont les colonnes saisies : une valeur hors
  -- bornes doit être refusée, or un type geography la ramènerait silencieusement dans les bornes.
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  location extensions.geography (Point, 4326) generated always as (
    extensions.st_setsrid(extensions.st_makepoint(longitude, latitude), 4326)::extensions.geography
  ) stored,
  -- Position arrondie, calculée par déclencheur : la seule qui soit montrée au public.
  public_location extensions.geography (Point, 4326) not null,
  location_source public.location_source not null,
  accuracy_m real check (accuracy_m between 0 and 100000),

  planted_on date not null,
  message text check (char_length(message) <= 500),

  status public.plantation_status not null default 'pending',
  moderation_note text check (char_length(moderation_note) <= 1000),
  correction_requested_at timestamptz,
  declared_at timestamptz not null default now(),
  approved_at timestamptz,
  approved_by uuid references public.profiles (id) on delete set null,
  primary_photo_id uuid,
  updated_at timestamptz not null default now(),

  constraint plantations_user_client_unique unique (user_id, client_id),
  -- Les bornes partent de la date de déclaration, pas de « maintenant » : sinon une plantation
  -- ne pourrait plus être modérée un an plus tard, ni une sauvegarde restaurée. Les fuseaux
  -- extrêmes (+14 h et -12 h) évitent de refuser la date du jour à quelqu'un loin de Greenwich.
  constraint plantations_planted_on_not_future
    check (planted_on <= (declared_at at time zone 'Etc/GMT-14')::date),
  constraint plantations_planted_on_not_too_old
    check (planted_on >= (declared_at at time zone 'Etc/GMT+12')::date - 365)
);

-- Les listes se paginent par curseur sur (date de déclaration, id).
create index if not exists plantations_user_id_idx
  on public.plantations (user_id, declared_at desc, id desc);
create index if not exists plantations_status_idx on public.plantations (status);
create index if not exists plantations_status_declared_at_idx
  on public.plantations (status, declared_at desc, id desc);
create index if not exists plantations_declared_at_idx
  on public.plantations (declared_at desc, id desc);
create index if not exists plantations_planted_on_idx on public.plantations (planted_on);
create index if not exists plantations_country_code_idx on public.plantations (country_code);
create index if not exists plantations_continent_code_idx on public.plantations (continent_code);
create index if not exists plantations_tree_type_id_idx on public.plantations (tree_type_id);
create index if not exists plantations_approved_by_idx on public.plantations (approved_by);
create index if not exists plantations_public_location_idx
  on public.plantations using gist (public_location);

-- Protection des colonnes -----------------------------------------------------
-- La RLS choisit les lignes, les GRANT les colonnes atteignables. Ce déclencheur départage ensuite
-- les deux seuls usages permis depuis le navigateur : le propriétaire écrit le contenu, la
-- modération écrit la décision. Le serveur (service_role) n'est pas concerné.
create or replace function private.plantations_protect()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  content_changed boolean;
  decision_changed boolean;
begin
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.status <> 'pending'
       or new.approved_at is not null or new.approved_by is not null
       or new.moderation_note is not null or new.correction_requested_at is not null
       or new.primary_photo_id is not null then
      raise exception 'une déclaration est créée en attente, sans décision de modération'
        using errcode = 'insufficient_privilege';
    end if;
    new.declared_at := now();
    return new;
  end if;

  if new.id is distinct from old.id
     or new.client_id is distinct from old.client_id
     or new.user_id is distinct from old.user_id
     or new.continent_code is distinct from old.continent_code
     or new.public_location::text is distinct from old.public_location::text
     or new.declared_at is distinct from old.declared_at
     or new.approved_at is distinct from old.approved_at
     or new.approved_by is distinct from old.approved_by
     or new.primary_photo_id is distinct from old.primary_photo_id then
    raise exception 'colonne protégée' using errcode = 'insufficient_privilege';
  end if;

  content_changed :=
    row(new.tree_type_id, new.other_tree_label, new.country_code, new.city, new.latitude,
        new.longitude, new.location_source, new.accuracy_m, new.planted_on, new.message)
    is distinct from
    row(old.tree_type_id, old.other_tree_label, old.country_code, old.city, old.latitude,
        old.longitude, old.location_source, old.accuracy_m, old.planted_on, old.message);
  decision_changed :=
    row(new.status, new.moderation_note, new.correction_requested_at)
    is distinct from
    row(old.status, old.moderation_note, old.correction_requested_at);

  if decision_changed then
    if not private.is_staff(actor) then
      raise exception 'la modération est réservée aux modérateurs et aux administrateurs'
        using errcode = 'insufficient_privilege';
    end if;
    if content_changed then
      raise exception 'une décision de modération ne modifie pas la déclaration'
        using errcode = 'insufficient_privilege';
    end if;

    if new.status = 'approved' and old.status <> 'approved' then
      new.approved_at := now();
      new.approved_by := actor;
    elsif new.status <> 'approved' then
      new.approved_at := null;
      new.approved_by := null;
    end if;

  elsif content_changed then
    if old.user_id is distinct from actor
       or not private.is_active_user(actor)
       or old.status = 'approved'
       or (old.status <> 'pending' and old.correction_requested_at is null) then
      raise exception 'cette déclaration ne peut pas être modifiée'
        using errcode = 'insufficient_privilege';
    end if;
    -- Toute modification par le planteur repasse devant la modération.
    new.status := 'pending';
    new.correction_requested_at := null;
  end if;

  return new;
end;
$$;

-- Colonnes dérivées, pour toutes les écritures, serveur compris.
create or replace function private.plantations_derive()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  other boolean;
begin
  -- Vérifié ici aussi : la conversion en geography, juste après, doit recevoir des valeurs saines.
  if not coalesce(new.latitude between -90 and 90 and new.longitude between -180 and 180, false) then
    raise exception 'coordonnées hors bornes' using errcode = 'check_violation';
  end if;

  -- Grille de 0,01 degré, environ 1,1 km. Déterministe : le même point donne toujours la même
  -- position publique, on ne peut donc pas retrouver le point exact en moyennant des lectures.
  new.public_location := extensions.st_snaptogrid(
    extensions.st_setsrid(extensions.st_makepoint(new.longitude, new.latitude), 4326), 0.01
  )::extensions.geography;

  new.continent_code := (
    select c.continent_code from public.countries c where c.code = new.country_code
  );

  select t.is_other into other from public.tree_types t where t.id = new.tree_type_id;
  if other and new.other_tree_label is null then
    raise exception 'le type « Autre » demande un libellé' using errcode = 'check_violation';
  elsif other is false then
    new.other_tree_label := null;
  end if;

  return new;
end;
$$;

revoke all on function private.plantations_protect(), private.plantations_derive() from public;

create or replace trigger plantations_10_protect
  before insert or update on public.plantations
  for each row execute function private.plantations_protect();

create or replace trigger plantations_20_derive
  before insert or update on public.plantations
  for each row execute function private.plantations_derive();

create or replace trigger plantations_90_updated_at
  before update on public.plantations
  for each row execute function private.set_updated_at();

-- Rôle planteur, à la première plantation approuvée ---------------------------
create or replace function private.plantations_grant_planter()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.user_roles (user_id, role)
  values (new.user_id, 'planter')
  on conflict do nothing;
  return null;
end;
$$;

revoke all on function private.plantations_grant_planter() from public;

create or replace trigger plantations_grant_planter
  after insert or update of status on public.plantations
  for each row
  when (new.status = 'approved' and new.user_id is not null)
  execute function private.plantations_grant_planter();

-- Droits et politiques ---------------------------------------------------------

alter table public.plantations enable row level security;

revoke all on public.plantations from anon, authenticated;
grant select, delete on public.plantations to authenticated;
grant insert (client_id, user_id, tree_type_id, other_tree_label, country_code, city, latitude,
              longitude, location_source, accuracy_m, planted_on, message)
  on public.plantations to authenticated;
grant update (tree_type_id, other_tree_label, country_code, city, latitude, longitude,
              location_source, accuracy_m, planted_on, message,
              status, moderation_note, correction_requested_at)
  on public.plantations to authenticated;
grant select, insert, update, delete on public.plantations to service_role;

drop policy if exists plantations_select_owner on public.plantations;
create policy plantations_select_owner on public.plantations
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists plantations_select_staff on public.plantations;
create policy plantations_select_staff on public.plantations
  for select to authenticated
  using ((select private.is_staff((select auth.uid()))));

drop policy if exists plantations_insert_owner on public.plantations;
create policy plantations_insert_owner on public.plantations
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and status = 'pending'
    and (select private.is_active_user((select auth.uid())))
  );

drop policy if exists plantations_update_owner on public.plantations;
create policy plantations_update_owner on public.plantations
  for update to authenticated
  using (
    user_id = (select auth.uid())
    and status <> 'approved'
    and (status = 'pending' or correction_requested_at is not null)
    and (select private.is_active_user((select auth.uid())))
  )
  with check (user_id = (select auth.uid()) and status = 'pending');

drop policy if exists plantations_update_staff on public.plantations;
create policy plantations_update_staff on public.plantations
  for update to authenticated
  using ((select private.is_staff((select auth.uid()))))
  with check ((select private.is_staff((select auth.uid()))));

drop policy if exists plantations_delete_owner on public.plantations;
create policy plantations_delete_owner on public.plantations
  for delete to authenticated
  using (
    user_id = (select auth.uid())
    and status <> 'approved'
    and (select private.is_active_user((select auth.uid())))
  );

drop policy if exists plantations_delete_staff on public.plantations;
create policy plantations_delete_staff on public.plantations
  for delete to authenticated
  using ((select private.is_staff((select auth.uid()))));
