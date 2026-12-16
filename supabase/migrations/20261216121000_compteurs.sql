-- Compteurs agrégés des arbres approuvés. Ils sont tenus à jour par déclencheur, dans la même
-- transaction que la plantation : une page de statistiques ne compte jamais de lignes.

create table if not exists public.stats_global (
  id boolean primary key default true check (id), -- ligne unique
  approved_count bigint not null default 0 check (approved_count >= 0),
  -- Personnes ayant au moins un arbre approuvé.
  planters_count bigint not null default 0 check (planters_count >= 0),
  updated_at timestamptz not null default now()
);

insert into public.stats_global (id) values (true) on conflict do nothing;

create table if not exists public.stats_by_continent (
  continent_code text primary key references public.continents (code),
  approved_count bigint not null default 0 check (approved_count >= 0)
);

create table if not exists public.stats_by_country (
  country_code text primary key references public.countries (code),
  approved_count bigint not null default 0 check (approved_count >= 0)
);

create table if not exists public.stats_by_tree_type (
  tree_type_id smallint primary key references public.tree_types (id),
  approved_count bigint not null default 0 check (approved_count >= 0)
);

create table if not exists public.stats_daily (
  day date primary key, -- jour de plantation
  approved_count bigint not null default 0 check (approved_count >= 0)
);

alter table public.stats_global enable row level security;
alter table public.stats_by_continent enable row level security;
alter table public.stats_by_country enable row level security;
alter table public.stats_by_tree_type enable row level security;
alter table public.stats_daily enable row level security;

revoke all on public.stats_global, public.stats_by_continent, public.stats_by_country,
  public.stats_by_tree_type, public.stats_daily from anon, authenticated, service_role;
grant select on public.stats_global, public.stats_by_continent, public.stats_by_country,
  public.stats_by_tree_type, public.stats_daily to anon, authenticated, service_role;

-- Lecture seule pour tous. Aucune politique d'écriture : seuls les déclencheurs écrivent.
drop policy if exists stats_global_select_public on public.stats_global;
create policy stats_global_select_public on public.stats_global
  for select to anon, authenticated using (true);

drop policy if exists stats_by_continent_select_public on public.stats_by_continent;
create policy stats_by_continent_select_public on public.stats_by_continent
  for select to anon, authenticated using (true);

drop policy if exists stats_by_country_select_public on public.stats_by_country;
create policy stats_by_country_select_public on public.stats_by_country
  for select to anon, authenticated using (true);

drop policy if exists stats_by_tree_type_select_public on public.stats_by_tree_type;
create policy stats_by_tree_type_select_public on public.stats_by_tree_type
  for select to anon, authenticated using (true);

drop policy if exists stats_daily_select_public on public.stats_daily;
create policy stats_daily_select_public on public.stats_daily
  for select to anon, authenticated using (true);

-- Déclencheurs ----------------------------------------------------------------

/** Ajoute `delta` (+1 ou -1) à chacun des compteurs auxquels un arbre approuvé contribue. */
create or replace function private.add_to_counters(tree public.plantations, delta integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if delta > 0 then
    insert into public.stats_by_continent as s values (tree.continent_code, delta)
      on conflict (continent_code) do update set approved_count = s.approved_count + delta;
    insert into public.stats_by_country as s values (tree.country_code, delta)
      on conflict (country_code) do update set approved_count = s.approved_count + delta;
    insert into public.stats_by_tree_type as s values (tree.tree_type_id, delta)
      on conflict (tree_type_id) do update set approved_count = s.approved_count + delta;
    insert into public.stats_daily as s values (tree.planted_on, delta)
      on conflict (day) do update set approved_count = s.approved_count + delta;
  else
    -- UPDATE et non « insert … on conflict » : la ligne proposée aurait un compteur négatif.
    update public.stats_by_continent set approved_count = approved_count + delta
      where continent_code = tree.continent_code;
    update public.stats_by_country set approved_count = approved_count + delta
      where country_code = tree.country_code;
    update public.stats_by_tree_type set approved_count = approved_count + delta
      where tree_type_id = tree.tree_type_id;
    update public.stats_daily set approved_count = approved_count + delta
      where day = tree.planted_on;
  end if;

  if tree.user_id is not null then
    update public.profiles set approved_trees_count = approved_trees_count + delta
      where id = tree.user_id;
  end if;
end;
$$;

create or replace function private.plantations_count()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  was_counted boolean := false;
  is_counted boolean := false;
begin
  if tg_op <> 'INSERT' then
    was_counted := old.status = 'approved';
  end if;
  if tg_op <> 'DELETE' then
    is_counted := new.status = 'approved';
  end if;

  -- Seules comptent les transitions vers ou depuis `approved`, et les changements de pays,
  -- d'espèce, de date ou de planteur d'un arbre déjà approuvé.
  if not was_counted and not is_counted then
    return null;
  end if;
  if was_counted and is_counted
     and row(old.user_id, old.country_code, old.continent_code, old.tree_type_id, old.planted_on)
         is not distinct from
         row(new.user_id, new.country_code, new.continent_code, new.tree_type_id, new.planted_on)
  then
    return null;
  end if;

  -- La ligne unique est prise en premier, même quand le total ne bouge pas : toutes les
  -- transactions qui touchent aux compteurs passent ainsi dans le même ordre.
  update public.stats_global
     set approved_count = approved_count + is_counted::integer - was_counted::integer,
         updated_at = now()
   where id;

  if was_counted then
    perform private.add_to_counters(old, -1);
  end if;
  if is_counted then
    perform private.add_to_counters(new, 1);
  end if;
  return null;
end;
$$;

create or replace trigger plantations_count
  after insert or update or delete on public.plantations
  for each row execute function private.plantations_count();

/** Le nombre de planteurs suit les profils qui passent de zéro à un arbre approuvé, et l'inverse. */
create or replace function private.profiles_count_planters()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  delta integer;
begin
  if tg_op = 'DELETE' then
    delta := -(old.approved_trees_count > 0)::integer;
  else
    delta := (new.approved_trees_count > 0)::integer - (old.approved_trees_count > 0)::integer;
  end if;

  if delta <> 0 then
    update public.stats_global
       set planters_count = planters_count + delta, updated_at = now()
     where id;
  end if;
  return null;
end;
$$;

create or replace trigger profiles_count_planters
  after update of approved_trees_count or delete on public.profiles
  for each row execute function private.profiles_count_planters();

revoke all on function
  private.add_to_counters(public.plantations, integer),
  private.plantations_count(),
  private.profiles_count_planters()
  from public;

-- Réconciliation --------------------------------------------------------------

/**
 * Recalcule tous les compteurs depuis la table plantations. Réservée aux administrateurs, au
 * serveur, et au propriétaire de la base (éditeur SQL). Bloque les écritures le temps du calcul.
 */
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
end;
$$;

revoke all on function public.rebuild_stats() from public, anon;
grant execute on function public.rebuild_stats() to authenticated, service_role;
