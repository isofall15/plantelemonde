-- Statistiques de visite (docs/DECISIONS.md, D-140). Des totaux par jour : aucune adresse IP, aucun
-- identifiant, aucune ligne par visiteur. Le serveur seul écrit et lit.

create table if not exists public.visit_counts (
  day date not null,
  -- view : pages vues (clé : la page) ; visit, visitor : totaux (clé vide) ;
  -- source, country, device : répartition des visites.
  metric text not null check (metric in ('view', 'visit', 'visitor', 'source', 'country', 'device')),
  key text not null check (char_length(key) <= 30),
  total integer not null default 0 check (total >= 0),
  primary key (day, metric, key)
);

alter table public.visit_counts enable row level security;
revoke all on public.visit_counts from anon, authenticated, service_role;
grant select on public.visit_counts to service_role;

-- Compte une page vue. `p_visit` : première page d'une visite ; `p_visitor` : première visite du
-- jour sur cet appareil. Les jours sont ceux de l'heure universelle, qui est celle du Sénégal.
create or replace function public.count_visit(
  p_page text,
  p_visit boolean,
  p_visitor boolean,
  p_source text,
  p_country text,
  p_device text
)
returns void
language sql
security definer
set search_path = ''
as $$
  -- Ménage de la limite de débit, au début d'une visite (D-141) : une tâche planifiée dépendrait
  -- d'un secret réglé chez l'hébergeur. Les compteurs de cette route, qui touchent tous les
  -- visiteurs, partent après une heure ; les autres après sept jours, la plus longue fenêtre
  -- qu'accepte `check_rate_limit` : aucune limite n'est raccourcie, un blocage en cours est gardé.
  -- Une ligne effacée à l'instant où sa clé revient vaut un seul refus, qui n'est pas enregistré.
  delete from public.rate_limits
   where p_visit
     and window_start < now() - interval '1 hour'
     and (key like 'POST /api/visits|%' or window_start < now() - interval '7 days')
     and (blocked_until is null or blocked_until < now());

  insert into public.visit_counts (day, metric, key, total)
  select (now() at time zone 'utc')::date, counted.metric, counted.key, 1
    from (
      values
        ('view', p_page),
        ('visit', case when p_visit then '' end),
        ('visitor', case when p_visitor then '' end),
        ('source', case when p_visit then p_source end),
        ('country', case when p_visit then p_country end),
        ('device', case when p_visit then p_device end)
    ) as counted(metric, key)
   where counted.key is not null
  on conflict (day, metric, key) do update set total = public.visit_counts.total + 1;
$$;

revoke all on function public.count_visit(text, boolean, boolean, text, text, text) from public, anon, authenticated;
grant execute on function public.count_visit(text, boolean, boolean, text, text, text) to service_role;

-- La page « Visites » de l'administration : les jours depuis `p_from`, et les premiers de chaque
-- répartition. La taille de la réponse ne dépend donc pas du nombre de visites.
create or replace function public.visit_summary(p_from date, p_limit integer)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with counted as (
    select day, metric, key, total from public.visit_counts where day >= p_from
  ),
  ranked as (
    select metric, key, sum(total) as total,
           row_number() over (partition by metric order by sum(total) desc, key) as place
      from counted
     where metric in ('view', 'source', 'country', 'device')
     group by metric, key
  )
  select jsonb_build_object(
    'days', coalesce((
      select jsonb_agg(to_jsonb(daily) order by daily.day)
        from (
          select day,
                 coalesce(sum(total) filter (where metric = 'view'), 0) as views,
                 coalesce(sum(total) filter (where metric = 'visit'), 0) as visits,
                 coalesce(sum(total) filter (where metric = 'visitor'), 0) as visitors
            from counted
           group by day
        ) as daily
    ), '[]'::jsonb),
    'shares', coalesce((
      select jsonb_agg(jsonb_build_object('metric', metric, 'key', key, 'total', total) order by metric, place)
        from ranked
       where place <= p_limit
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.visit_summary(date, integer) from public, anon, authenticated;
grant execute on function public.visit_summary(date, integer) to service_role;
