-- Statistiques officielles. Ces fonctions ne lisent que les compteurs agrégés et les référentiels,
-- jamais les déclarations : leur coût ne dépend pas du nombre d'arbres plantés.
--
-- Elles s'exécutent avec les droits de l'appelant (`security invoker`). Un visiteur n'a aucun droit
-- sur `plantations` : même par erreur, elles ne pourraient pas la lire.
--
-- `p_today` fixe le jour de référence des périodes. Sans lui, c'est le jour courant en UTC.

/** Les quatre chiffres clés. `week` : arbres plantés depuis lundi, jusqu'au dimanche compris. */
create or replace function public.statistics_summary(p_today date default null)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with reference as (
    select date_trunc('week', coalesce(p_today, (now() at time zone 'UTC')::date)::timestamp)::date as monday
  )
  select jsonb_build_object(
    'trees', g.approved_count,
    'planters', g.planters_count,
    'week', (
      select coalesce(sum(d.approved_count), 0)::bigint
        from public.stats_daily d, reference r
       where d.day between r.monday and r.monday + 6
    ),
    'countries', (select count(*) from public.stats_by_country c where c.approved_count > 0)
  )
  from public.stats_global g
  where g.id
$$;

/**
 * Tout ce qu'affiche la page des statistiques, en un appel : chiffres clés, continents, les huit
 * espèces les plus plantées, les dix premiers pays, et les arbres par jour (30), par semaine (12)
 * et par mois (12), la période en cours comprise.
 */
create or replace function public.statistics_overview(p_today date default null)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with reference as (
    select coalesce(p_today, (now() at time zone 'UTC')::date)::timestamp as today
  ),
  buckets as (
    select 'day' as period, step::date as first_day, step::date as last_day
      from reference r,
           generate_series(r.today - interval '29 days', r.today, interval '1 day') as step
    union all
    select 'week', step::date, step::date + 6
      from reference r,
           generate_series(date_trunc('week', r.today) - interval '11 weeks',
                           date_trunc('week', r.today), interval '1 week') as step
    union all
    select 'month', step::date, (step + interval '1 month')::date - 1
      from reference r,
           generate_series(date_trunc('month', r.today) - interval '11 months',
                           date_trunc('month', r.today), interval '1 month') as step
  ),
  points as (
    select b.period, b.first_day, coalesce(sum(d.approved_count), 0)::bigint as trees
      from buckets b
      left join public.stats_daily d on d.day between b.first_day and b.last_day
     group by b.period, b.first_day
  )
  select jsonb_build_object(
    'summary', public.statistics_summary(p_today),
    'continents', coalesce((
      select jsonb_agg(
               jsonb_build_object('code', c.code, 'names', c.names, 'trees', s.approved_count)
               order by s.approved_count desc, c.code)
        from public.stats_by_continent s
        join public.continents c on c.code = s.continent_code
       where s.approved_count > 0
    ), '[]'::jsonb),
    'species', coalesce((
      select jsonb_agg(
               jsonb_build_object('id', top.id, 'names', top.names, 'trees', top.approved_count)
               order by top.approved_count desc, top.id)
        from (
          select t.id, t.names, s.approved_count
            from public.stats_by_tree_type s
            join public.tree_types t on t.id = s.tree_type_id
           where s.approved_count > 0
           order by s.approved_count desc, t.id
           limit 8
        ) top
    ), '[]'::jsonb),
    'countries', coalesce((
      select jsonb_agg(
               jsonb_build_object('code', top.code, 'names', top.names, 'trees', top.approved_count, 'rank', top.place)
               order by top.place, top.code)
        from (
          select c.code, c.names, s.approved_count,
                 rank() over (order by s.approved_count desc) as place
            from public.stats_by_country s
            join public.countries c on c.code = s.country_code
           where s.approved_count > 0
           order by s.approved_count desc, c.code
           limit 10
        ) top
    ), '[]'::jsonb),
    'series', (
      select jsonb_object_agg(grouped.period, grouped.points)
        from (
          select p.period,
                 jsonb_agg(jsonb_build_object('start', p.first_day, 'trees', p.trees) order by p.first_day) as points
            from points p
           group by p.period
        ) grouped
    )
  )
$$;

/** Une page du classement des pays. Les ex æquo partagent leur rang. */
create or replace function public.statistics_countries(p_page integer, p_size integer default 20)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with bounds as (
    select least(greatest(coalesce(p_size, 20), 1), 50) as size,
           greatest(coalesce(p_page, 1), 1)::bigint as page
  ),
  ranked as (
    select c.code, c.names, s.approved_count as trees,
           rank() over (order by s.approved_count desc) as place
      from public.stats_by_country s
      join public.countries c on c.code = s.country_code
     where s.approved_count > 0
  )
  select jsonb_build_object(
    'total', (select count(*) from ranked),
    'rows', coalesce((
      select jsonb_agg(
               jsonb_build_object('code', slice.code, 'names', slice.names, 'trees', slice.trees, 'rank', slice.place)
               order by slice.place, slice.code)
        from (
          select * from ranked
           order by ranked.place, ranked.code
           limit (select size from bounds)
          offset (select (page - 1) * size from bounds)
        ) slice
    ), '[]'::jsonb)
  )
$$;

revoke all on function
  public.statistics_summary(date),
  public.statistics_overview(date),
  public.statistics_countries(integer, integer)
  from public;
grant execute on function
  public.statistics_summary(date),
  public.statistics_overview(date),
  public.statistics_countries(integer, integer)
  to anon, authenticated, service_role;
