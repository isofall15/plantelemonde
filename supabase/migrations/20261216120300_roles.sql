-- Rôles, fonctions de contrôle, politiques de user_roles et de profiles.
-- Les rôles ne vivent qu'ici : jamais dans profiles, jamais dans des métadonnées.

do $$
begin
  create type public.app_role as enum ('user', 'planter', 'seller', 'moderator', 'admin', 'superadmin');
exception when duplicate_object then null;
end;
$$;

create table if not exists public.user_roles (
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.app_role not null,
  -- Vide quand le rôle est donné par la base elle-même (inscription, première approbation).
  assigned_by uuid references public.profiles (id) on delete set null,
  assigned_at timestamptz not null default now(),
  primary key (user_id, role)
);

create index if not exists user_roles_assigned_by_idx on public.user_roles (assigned_by);

alter table public.user_roles enable row level security;

revoke all on public.user_roles from anon, authenticated;
grant select, delete on public.user_roles to authenticated;
grant insert (user_id, role, assigned_by) on public.user_roles to authenticated;
grant select, insert, update, delete on public.user_roles to service_role;

-- SECURITY DEFINER : ces fonctions lisent user_roles et profiles sans repasser par leurs propres
-- politiques, qui les appellent. Elles lisent la base à chaque requête : une suspension ou un
-- retrait de rôle prend effet aussitôt, sans attendre l'expiration du jeton.

/** La personne porte-t-elle ce rôle, compte suspendu ou non ? Sert à protéger une cible. */
create or replace function private.holds_role(p_user_id uuid, p_role public.app_role)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.user_roles ur where ur.user_id = p_user_id and ur.role = p_role
  );
$$;

create or replace function private.is_active_user(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p where p.id = p_user_id and p.status = 'active'
  );
$$;

/** La personne peut-elle agir avec ce rôle ? Faux dès que son compte est suspendu. */
create or replace function private.has_role(p_user_id uuid, p_role public.app_role)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.user_roles ur
      join public.profiles p on p.id = ur.user_id
     where ur.user_id = p_user_id
       and ur.role = p_role
       and p.status = 'active'
  );
$$;

create or replace function private.is_staff(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.user_roles ur
      join public.profiles p on p.id = ur.user_id
     where ur.user_id = p_user_id
       and ur.role in ('moderator', 'admin', 'superadmin')
       and p.status = 'active'
  );
$$;

create or replace function private.is_admin(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.user_roles ur
      join public.profiles p on p.id = ur.user_id
     where ur.user_id = p_user_id
       and ur.role in ('admin', 'superadmin')
       and p.status = 'active'
  );
$$;

revoke all on function
  private.holds_role(uuid, public.app_role),
  private.is_active_user(uuid),
  private.has_role(uuid, public.app_role),
  private.is_staff(uuid),
  private.is_admin(uuid)
  from public;
grant execute on function
  private.holds_role(uuid, public.app_role),
  private.is_active_user(uuid),
  private.has_role(uuid, public.app_role),
  private.is_staff(uuid),
  private.is_admin(uuid)
  to authenticated, service_role;

-- user_roles -----------------------------------------------------------------
-- `(select …)` autour des appels : Postgres les évalue une fois par requête, pas une fois par ligne.

drop policy if exists user_roles_select_own on public.user_roles;
create policy user_roles_select_own on public.user_roles
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists user_roles_select_admin on public.user_roles;
create policy user_roles_select_admin on public.user_roles
  for select to authenticated
  using ((select private.is_admin((select auth.uid()))));

drop policy if exists user_roles_insert_admin on public.user_roles;
create policy user_roles_insert_admin on public.user_roles
  for insert to authenticated
  with check (
    (select private.is_admin((select auth.uid())))
    and assigned_by = (select auth.uid())
    and (
      role not in ('admin', 'superadmin')
      or (select private.has_role((select auth.uid()), 'superadmin'))
    )
  );

-- Pas de politique UPDATE : un rôle s'ajoute ou se retire, il ne se transforme pas.

drop policy if exists user_roles_delete_admin on public.user_roles;
create policy user_roles_delete_admin on public.user_roles
  for delete to authenticated
  using (
    (select private.is_admin((select auth.uid())))
    and (
      (select private.has_role((select auth.uid()), 'superadmin'))
      or (role not in ('admin', 'superadmin') and not private.holds_role(user_id, 'superadmin'))
    )
  );

-- profiles -------------------------------------------------------------------

-- La RLS choisit les lignes ; ce déclencheur choisit les colonnes. Il ne s'applique qu'aux
-- requêtes venues du navigateur : le serveur et les déclencheurs de la base ne sont pas concernés.
create or replace function private.profiles_protect()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
begin
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;

  if new.status is distinct from old.status then
    if not private.is_admin(actor) then
      raise exception 'le statut d''un compte est réservé aux administrateurs'
        using errcode = 'insufficient_privilege';
    end if;
    if new.status = 'suspended' and private.holds_role(old.id, 'superadmin') then
      raise exception 'un superadministrateur ne peut pas être suspendu'
        using errcode = 'insufficient_privilege';
    end if;
    -- Même règle que pour le retrait du rôle : sans elle, suspendre un collègue reviendrait
    -- à lui retirer `admin`.
    if (private.holds_role(old.id, 'admin') or private.holds_role(old.id, 'superadmin'))
       and not private.has_role(actor, 'superadmin') then
      raise exception 'le statut d''un administrateur est réservé aux superadministrateurs'
        using errcode = 'insufficient_privilege';
    end if;
  end if;

  if old.id is distinct from actor
     and row(new.first_name, new.last_name, new.country_code, new.city, new.bio, new.avatar_path, new.locale)
         is distinct from
         row(old.first_name, old.last_name, old.country_code, old.city, old.bio, old.avatar_path, old.locale)
  then
    raise exception 'on ne modifie que son propre profil'
      using errcode = 'insufficient_privilege';
  end if;

  return new;
end;
$$;

create or replace trigger profiles_10_protect
  before update on public.profiles
  for each row execute function private.profiles_protect();

drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles
  for select to authenticated
  using (id = (select auth.uid()));

drop policy if exists profiles_select_staff on public.profiles;
create policy profiles_select_staff on public.profiles
  for select to authenticated
  using ((select private.is_staff((select auth.uid()))));

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = (select auth.uid()) and (select private.is_active_user((select auth.uid()))))
  with check (id = (select auth.uid()));

drop policy if exists profiles_update_admin on public.profiles;
create policy profiles_update_admin on public.profiles
  for update to authenticated
  using ((select private.is_admin((select auth.uid()))))
  with check ((select private.is_admin((select auth.uid()))));

-- Pas de politique INSERT (le déclencheur d'inscription s'en charge) ni DELETE (la suppression
-- du compte dans auth.users supprime le profil en cascade).
