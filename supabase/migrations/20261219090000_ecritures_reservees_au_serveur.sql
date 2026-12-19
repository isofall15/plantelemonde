-- Les décisions sensibles ne s'écrivent plus depuis le navigateur.
--
-- La RLS vérifiait déjà qui avait le droit. Mais une écriture faite directement, avec le jeton
-- d'une personne de l'équipe, n'entrait pas au journal d'audit, ne prévenait personne et ne
-- fermait aucune session. Ces écritures passent maintenant par des fonctions réservées au
-- serveur, qui vérifient les mêmes règles pour la personne annoncée (`p_actor_id`) ; le serveur,
-- lui, a vérifié son identité et inscrit l'action au journal.

-- Modération -------------------------------------------------------------------

-- Ni décision ni suppression par l'équipe depuis le navigateur. Le planteur garde la modification
-- et la suppression de son arbre tant qu'il n'est pas approuvé.
drop policy if exists plantations_update_staff on public.plantations;
drop policy if exists plantations_delete_staff on public.plantations;

create or replace function private.plantations_protect()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  content_changed boolean;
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

  if row(new.status, new.moderation_note, new.correction_requested_at)
     is distinct from row(old.status, old.moderation_note, old.correction_requested_at) then
    raise exception 'une décision de modération passe par le serveur'
      using errcode = 'insufficient_privilege';
  end if;

  content_changed :=
    row(new.tree_type_id, new.other_tree_label, new.country_code, new.city, new.latitude,
        new.longitude, new.location_source, new.accuracy_m, new.planted_on, new.message)
    is distinct from
    row(old.tree_type_id, old.other_tree_label, old.country_code, old.city, old.latitude,
        old.longitude, old.location_source, old.accuracy_m, old.planted_on, old.message);

  if content_changed then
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

-- La règle « on ne valide pas son propre arbre » vaut désormais pour toute écriture qui dit qui
-- approuve, celles du serveur comprises.
create or replace function private.plantations_no_self_approval()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'approved'
     and old.status <> 'approved'
     and new.approved_by = old.user_id
     and not private.has_role(new.approved_by, 'superadmin') then
    raise exception 'on ne valide pas son propre arbre' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

drop trigger if exists plantations_15_no_self_approval on public.plantations;
create trigger plantations_15_no_self_approval
  before update on public.plantations
  for each row execute function private.plantations_no_self_approval();

/** Applique une décision. Rend `false` si la déclaration a changé depuis qu'elle a été lue. */
create or replace function public.moderate_plantation(
  p_id uuid,
  p_actor_id uuid,
  p_status public.plantation_status,
  p_seen_at timestamptz,
  p_note text default null,
  p_correction boolean default false
)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  if not coalesce(private.is_staff(p_actor_id), false) then
    raise exception 'réservé à la modération' using errcode = 'insufficient_privilege';
  end if;

  -- Sans session, l'historique apprend ici qui a décidé.
  perform set_config('plantelemonde.actor_id', p_actor_id::text, true);

  update public.plantations p
     set status = p_status,
         moderation_note = p_note,
         correction_requested_at = case when p_correction then now() end,
         approved_at = case when p_status = 'approved' then coalesce(p.approved_at, now()) end,
         approved_by = case when p_status = 'approved' then p_actor_id end
   where p.id = p_id and p.updated_at = p_seen_at;
  return found;
end;
$$;

/** Supprime une déclaration. Rend `false` si elle a changé depuis qu'elle a été lue. */
create or replace function public.remove_plantation(p_id uuid, p_actor_id uuid, p_seen_at timestamptz)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  if not coalesce(private.is_staff(p_actor_id), false) then
    raise exception 'réservé à la modération' using errcode = 'insufficient_privilege';
  end if;

  delete from public.plantations p where p.id = p_id and p.updated_at = p_seen_at;
  return found;
end;
$$;

-- Comptes et rôles -------------------------------------------------------------

drop policy if exists profiles_update_admin on public.profiles;
drop policy if exists user_roles_insert_admin on public.user_roles;
drop policy if exists user_roles_delete_admin on public.user_roles;
revoke insert, update, delete on public.user_roles from authenticated;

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
    raise exception 'le statut d''un compte se change par le serveur'
      using errcode = 'insufficient_privilege';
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

/** Suspend ou réactive un compte. Rend `false` si le compte n'était pas dans l'état de départ. */
create or replace function public.set_account_status(
  p_actor_id uuid,
  p_id uuid,
  p_from public.profile_status,
  p_to public.profile_status
)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  if not coalesce(private.is_admin(p_actor_id), false) then
    raise exception 'réservé aux administrateurs' using errcode = 'insufficient_privilege';
  end if;
  if p_to = 'suspended' and private.holds_role(p_id, 'superadmin') then
    raise exception 'un superadministrateur ne peut pas être suspendu' using errcode = 'insufficient_privilege';
  end if;
  -- Sans cette règle, suspendre un collègue reviendrait à lui retirer `admin`.
  if (private.holds_role(p_id, 'admin') or private.holds_role(p_id, 'superadmin'))
     and not private.has_role(p_actor_id, 'superadmin') then
    raise exception 'le statut d''un administrateur est réservé aux superadministrateurs'
      using errcode = 'insufficient_privilege';
  end if;

  update public.profiles set status = p_to where id = p_id and status = p_from;
  return found;
end;
$$;

create or replace function public.grant_role(p_actor_id uuid, p_user_id uuid, p_role public.app_role)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if not coalesce(private.is_admin(p_actor_id), false)
     or (p_role in ('admin', 'superadmin') and not private.has_role(p_actor_id, 'superadmin')) then
    raise exception 'ce rôle ne peut pas être donné par ce compte' using errcode = 'insufficient_privilege';
  end if;

  insert into public.user_roles (user_id, role, assigned_by) values (p_user_id, p_role, p_actor_id);
end;
$$;

/** Retire un rôle. Rend `false` si le compte ne le portait pas. */
create or replace function public.revoke_role(p_actor_id uuid, p_user_id uuid, p_role public.app_role)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  if not coalesce(private.is_admin(p_actor_id), false)
     or (not private.has_role(p_actor_id, 'superadmin')
         and (p_role in ('admin', 'superadmin') or private.holds_role(p_user_id, 'superadmin'))) then
    raise exception 'ce rôle ne peut pas être retiré par ce compte' using errcode = 'insufficient_privilege';
  end if;

  -- Deux retraits simultanés ne doivent pas pouvoir laisser le site sans superadministrateur.
  if p_role = 'superadmin' then
    perform 1 from public.user_roles where role = 'superadmin' for update;
    if (select count(*) from public.user_roles where role = 'superadmin') < 2 then
      raise exception 'dernier superadministrateur' using errcode = 'PL409';
    end if;
  end if;

  delete from public.user_roles where user_id = p_user_id and role = p_role;
  return found;
end;
$$;

revoke all on function
  public.moderate_plantation(uuid, uuid, public.plantation_status, timestamptz, text, boolean),
  public.remove_plantation(uuid, uuid, timestamptz),
  public.set_account_status(uuid, uuid, public.profile_status, public.profile_status),
  public.grant_role(uuid, uuid, public.app_role),
  public.revoke_role(uuid, uuid, public.app_role)
  from public, anon, authenticated;
grant execute on function
  public.moderate_plantation(uuid, uuid, public.plantation_status, timestamptz, text, boolean),
  public.remove_plantation(uuid, uuid, timestamptz),
  public.set_account_status(uuid, uuid, public.profile_status, public.profile_status),
  public.grant_role(uuid, uuid, public.app_role),
  public.revoke_role(uuid, uuid, public.app_role)
  to service_role;
