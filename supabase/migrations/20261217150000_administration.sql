-- Administration (Prompt 11) : compteurs de la modération, interdiction de valider son propre
-- arbre, photos d'un compte suspendu retirées de la vue publique, fermeture des sessions d'un
-- compte et recherche d'un compte par son adresse.

-- Compteurs de la modération ---------------------------------------------------
-- Les arbres approuvés ont déjà leurs compteurs, publics. Ceux-ci ne regardent que l'équipe :
-- ils ont donc leur propre table.

create table if not exists public.stats_moderation (
  id boolean primary key default true check (id), -- ligne unique
  pending_count bigint not null default 0 check (pending_count >= 0),
  rejected_count bigint not null default 0 check (rejected_count >= 0),
  flagged_count bigint not null default 0 check (flagged_count >= 0),
  users_count bigint not null default 0 check (users_count >= 0)
);

insert into public.stats_moderation (id) values (true) on conflict do nothing;

alter table public.stats_moderation enable row level security;

revoke all on public.stats_moderation from anon, authenticated, service_role;
grant select on public.stats_moderation to authenticated, service_role;

drop policy if exists stats_moderation_select_staff on public.stats_moderation;
create policy stats_moderation_select_staff on public.stats_moderation
  for select to authenticated
  using ((select private.is_staff((select auth.uid()))));

-- Aucune politique d'écriture : seuls les déclencheurs écrivent.

create or replace function private.plantations_count_moderation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  removed text := '';
  added text := '';
begin
  if tg_op <> 'INSERT' then
    removed := old.status::text;
  end if;
  if tg_op <> 'DELETE' then
    added := new.status::text;
  end if;
  if removed = added then
    return null;
  end if;

  -- `stats_global` d'abord, comme partout ailleurs : deux transactions qui touchent aux compteurs
  -- prennent ainsi les verrous dans le même ordre, et ne s'attendent jamais l'une l'autre.
  perform 1 from public.stats_global where id for no key update;

  update public.stats_moderation
     set pending_count = pending_count + (added = 'pending')::integer - (removed = 'pending')::integer,
         rejected_count = rejected_count + (added = 'rejected')::integer - (removed = 'rejected')::integer,
         flagged_count = flagged_count + (added = 'flagged')::integer - (removed = 'flagged')::integer
   where id;
  return null;
end;
$$;

-- Sans « update of status » : une correction par l'auteur remet l'arbre en attente depuis un
-- déclencheur, sans que la requête cite la colonne.
create or replace trigger plantations_count_moderation
  after insert or update or delete on public.plantations
  for each row execute function private.plantations_count_moderation();

create or replace function private.profiles_count_users()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.stats_global where id for no key update;

  update public.stats_moderation
     set users_count = users_count + case when tg_op = 'INSERT' then 1 else -1 end
   where id;
  return null;
end;
$$;

create or replace trigger profiles_count_users
  after insert or delete on public.profiles
  for each row execute function private.profiles_count_users();

/** Recalcule les compteurs de la modération. Appelée par `rebuild_stats`, qui vérifie l'appelant. */
create or replace function private.rebuild_moderation_stats()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.stats_moderation
     set pending_count = (select count(*) from public.plantations where status = 'pending'),
         rejected_count = (select count(*) from public.plantations where status = 'rejected'),
         flagged_count = (select count(*) from public.plantations where status = 'flagged'),
         users_count = (select count(*) from public.profiles)
   where id;
$$;

revoke all on function
  private.plantations_count_moderation(),
  private.profiles_count_users(),
  private.rebuild_moderation_stats()
  from public;

-- La réconciliation recalcule aussi ces compteurs. Le reste est inchangé.
create or replace function public.rebuild_stats()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (
    session_user in ('postgres', 'supabase_admin')
    or coalesce(auth.jwt() ->> 'role', '') = 'service_role'
    or coalesce(private.is_admin(auth.uid()), false)
  ) then
    raise exception 'rebuild_stats est réservée aux administrateurs'
      using errcode = 'insufficient_privilege';
  end if;

  lock table public.plantations in share mode;

  -- Les `where true` sont voulus : l'API refuse les UPDATE et DELETE sans clause WHERE.
  delete from public.stats_by_continent where true;
  insert into public.stats_by_continent
    select continent_code, count(*) from public.plantations
     where status = 'approved' group by continent_code;

  delete from public.stats_by_country where true;
  insert into public.stats_by_country
    select country_code, count(*) from public.plantations
     where status = 'approved' group by country_code;

  delete from public.stats_by_tree_type where true;
  insert into public.stats_by_tree_type
    select tree_type_id, count(*) from public.plantations
     where status = 'approved' group by tree_type_id;

  delete from public.stats_daily where true;
  insert into public.stats_daily
    select planted_on, count(*) from public.plantations
     where status = 'approved' group by planted_on;

  -- Le nombre de planteurs est d'abord aligné sur les profils tels qu'ils sont, même faux : la
  -- correction des profils le fait ensuite bouger par déclencheur, sans passer sous zéro.
  update public.stats_global
     set approved_count = (select count(*) from public.plantations where status = 'approved'),
         planters_count = (select count(*) from public.profiles where approved_trees_count > 0),
         updated_at = now()
   where id;

  update public.profiles p
     set approved_trees_count = actual.n
    from (
      select pr.id, count(pl.id)::integer as n
        from public.profiles pr
        left join public.plantations pl on pl.user_id = pr.id and pl.status = 'approved'
       group by pr.id
    ) actual
   where p.id = actual.id
     and p.approved_trees_count <> actual.n;

  perform private.rebuild_moderation_stats();
end;
$$;

revoke all on function public.rebuild_stats() from public, anon;
grant execute on function public.rebuild_stats() to authenticated, service_role;

select private.rebuild_moderation_stats();

-- On ne valide pas son propre arbre ---------------------------------------------
-- Vérifié par le service, et ici : une décision peut aussi être écrite avec le jeton d'une personne.
-- Le superadministrateur en est dispensé, sans quoi une équipe d'une seule personne ne pourrait
-- jamais compter ses propres arbres (docs/DECISIONS.md).

create or replace function private.plantations_no_self_approval()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated')
     and new.status = 'approved'
     and old.status <> 'approved'
     and old.user_id = auth.uid()
     and not private.has_role(auth.uid(), 'superadmin') then
    raise exception 'on ne valide pas son propre arbre' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

revoke all on function private.plantations_no_self_approval() from public;

create or replace trigger plantations_15_no_self_approval
  before update of status on public.plantations
  for each row execute function private.plantations_no_self_approval();

-- Vue publique -------------------------------------------------------------------
-- Le chemin d'une photo commence par l'identifiant du compte de son auteur. Pour un compte
-- suspendu, la vue cachait déjà le planteur : elle cache maintenant aussi les chemins. Un arbre
-- dont l'auteur a supprimé son compte garde sa photo, déjà renommée (user_id est alors vide).

create or replace view public.public_plantations
with (security_barrier = true)
as
  select
    pl.id,
    pl.tree_type_id,
    pl.other_tree_label,
    pl.country_code,
    pl.continent_code,
    pl.city,
    -- Position arrondie uniquement. La position exacte n'a pas de colonne dans cette vue.
    pl.public_location,
    extensions.st_y(pl.public_location::extensions.geometry) as public_latitude,
    extensions.st_x(pl.public_location::extensions.geometry) as public_longitude,
    pl.planted_on,
    pl.message,
    pl.declared_at,
    pl.approved_at,
    -- Vide si le compte est suspendu ou supprimé.
    pr.id as planter_id,
    pr.first_name as planter_first_name,
    pr.last_name as planter_last_name,
    pr.avatar_path as planter_avatar_path,
    case when pr.id is not null or pl.user_id is null then ph.thumbnail_path end as photo_thumbnail_path,
    case when pr.id is not null or pl.user_id is null then ph.medium_path end as photo_medium_path,
    ph.dominant_color as photo_dominant_color,
    ph.width as photo_width,
    ph.height as photo_height
  from public.plantations pl
  left join public.profiles pr on pr.id = pl.user_id and pr.status = 'active'
  left join public.plantation_photos ph
    on ph.id = pl.primary_photo_id and ph.plantation_id = pl.id
  where pl.status = 'approved';

revoke all on public.public_plantations from anon, authenticated, service_role;
grant select on public.public_plantations to anon, authenticated, service_role;

-- Comptes ------------------------------------------------------------------------
-- Deux choses que seule la clé Service Role peut demander, après que le serveur a vérifié que la
-- personne qui agit est administratrice.

/** Ferme toutes les sessions d'un compte : à sa prochaine requête, la personne n'est plus connectée. */
create or replace function public.close_user_sessions(p_user_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from auth.sessions where user_id = p_user_id;
$$;

/** Le compte qui porte cette adresse, ou NULL. L'API Auth ne sait pas chercher par adresse. */
create or replace function public.user_id_by_email(p_email text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select u.id from auth.users u where u.email = lower(p_email) and not u.is_sso_user limit 1
$$;

revoke all on function public.close_user_sessions(uuid), public.user_id_by_email(text)
  from public, anon, authenticated;
grant execute on function public.close_user_sessions(uuid), public.user_id_by_email(text)
  to service_role;

-- La liste des comptes se pagine par curseur sur (date d'inscription, id).
create index if not exists profiles_created_at_idx on public.profiles (created_at desc, id desc);
