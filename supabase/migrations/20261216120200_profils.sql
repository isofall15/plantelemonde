-- Profils. Le profil est la « fiche planteur » ; l'adresse e-mail reste dans auth.users.
-- Les politiques sont dans la migration suivante : elles ont besoin des rôles.

do $$
begin
  create type public.profile_status as enum ('active', 'suspended');
exception when duplicate_object then null;
end;
$$;

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  first_name text check (char_length(first_name) between 1 and 100),
  last_name text check (char_length(last_name) between 1 and 100),
  country_code text references public.countries (code),
  continent_code text references public.continents (code),
  city text check (char_length(city) between 1 and 120),
  bio text check (char_length(bio) <= 500),
  -- Chemin dans le bucket `avatars`, forcément dans le dossier de la personne.
  avatar_path text check (
    char_length(avatar_path) <= 512
    and starts_with(avatar_path, id::text || '/')
    and avatar_path !~ '(^|/)\.\.(/|$)'
  ),
  locale text not null default 'fr' check (locale ~ '^[a-z]{2}$'),
  status public.profile_status not null default 'active',
  -- Dénormalisé, tenu à jour par le déclencheur des compteurs.
  approved_trees_count integer not null default 0 check (approved_trees_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists profiles_country_code_idx on public.profiles (country_code);
create index if not exists profiles_continent_code_idx on public.profiles (continent_code);

-- Le continent se déduit du pays. Sert aussi aux plantations.
create or replace function private.set_continent_from_country()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.continent_code := (
    select c.continent_code from public.countries c where c.code = new.country_code
  );
  return new;
end;
$$;

-- Les déclencheurs BEFORE s'exécutent dans l'ordre alphabétique de leur nom, d'où les numéros :
-- 10 contrôle ce que le client a envoyé, 20 calcule les colonnes dérivées, 90 date la modification.
create or replace trigger profiles_20_continent
  before insert or update on public.profiles
  for each row execute function private.set_continent_from_country();

create or replace trigger profiles_90_updated_at
  before update on public.profiles
  for each row execute function private.set_updated_at();

alter table public.profiles enable row level security;

revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (first_name, last_name, country_code, city, bio, avatar_path, locale, status)
  on public.profiles to authenticated;
grant select, insert, update, delete on public.profiles to service_role;
