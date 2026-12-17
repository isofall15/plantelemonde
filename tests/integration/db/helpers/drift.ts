import { sql } from "./db";

type Drift = { counter: string; key: string; stored: string; actual: string };

/** Liste les compteurs qui s'écartent d'un comptage direct. Vide = tout est juste. */
export function drift() {
  return sql<Drift>(`
    with approved as (select * from public.plantations where status = 'approved'),
    stored as (
      select 'total' as counter, '' as key, approved_count as n from public.stats_global
      union all select 'planteurs', '', planters_count from public.stats_global
      union all select 'continent', continent_code, approved_count from public.stats_by_continent
      union all select 'pays', country_code, approved_count from public.stats_by_country
      union all select 'arbre', tree_type_id::text, approved_count from public.stats_by_tree_type
      union all select 'jour', day::text, approved_count from public.stats_daily
      union all select 'profil', id::text, approved_trees_count from public.profiles
      union all select 'en attente', '', pending_count from public.stats_moderation
      union all select 'refusés', '', rejected_count from public.stats_moderation
      union all select 'signalés', '', flagged_count from public.stats_moderation
      union all select 'comptes', '', users_count from public.stats_moderation
    ),
    actual as (
      select 'total' as counter, '' as key, count(*) as n from approved
      union all select 'planteurs', '', count(distinct user_id) from approved
      union all select 'continent', continent_code, count(*) from approved group by 2
      union all select 'pays', country_code, count(*) from approved group by 2
      union all select 'arbre', tree_type_id::text, count(*) from approved group by 2
      union all select 'jour', planted_on::text, count(*) from approved group by 2
      union all select 'profil', user_id::text, count(*) from approved
                 where user_id is not null group by 2
      union all select 'en attente', '', count(*) from public.plantations where status = 'pending'
      union all select 'refusés', '', count(*) from public.plantations where status = 'rejected'
      union all select 'signalés', '', count(*) from public.plantations where status = 'flagged'
      union all select 'comptes', '', count(*) from public.profiles
    )
    select counter, key,
           coalesce(stored.n, 0)::text as stored, coalesce(actual.n, 0)::text as actual
      from stored full join actual using (counter, key)
     where coalesce(stored.n, 0) <> coalesce(actual.n, 0)
  `);
}
