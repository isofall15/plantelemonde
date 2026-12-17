-- Carte mondiale. Deux portes de lecture publiques : `plantations_in_bbox` pour les arbres d'une
-- emprise, `map_cities` pour la recherche d'une ville. Ni l'une ni l'autre ne connaît autre chose
-- que les arbres approuvés et leur position arrondie.
--
-- Elles s'exécutent avec les droits de leur propriétaire (`security definer`), comme la vue
-- public_plantations : à travers la vue, sa barrière de sécurité empêcherait PostgreSQL d'utiliser
-- l'index géographique.
--
-- La position exacte (`location`, `latitude`, `longitude`) n'est lue nulle part, pas même pour
-- filtrer : une emprise qui la testerait permettrait de la retrouver en resserrant la boîte.

create index if not exists plantations_approved_position_idx
  on public.plantations using gist ((public_location::extensions.geometry))
  where status = 'approved';

create index if not exists plantations_approved_city_idx
  on public.plantations (lower(city) text_pattern_ops)
  where status = 'approved' and city is not null;

/**
 * Les arbres approuvés dont la position publique est dans l'emprise, bord ouest et bord sud
 * compris, bord est et bord nord exclus (sauf au bout du monde) : deux emprises voisines ne
 * comptent jamais le même arbre.
 *
 * À partir du zoom 12, des points : `items` = [[id, longitude, latitude], …], les plus récents
 * d'abord. En dessous, ou avec le filtre `aggregate`, des groupes : `items` =
 * [[longitude, latitude, arbres], …], la somme des groupes valant `total`. Dans les deux cas,
 * `max_results` éléments au plus, et `latest` donne les dix dernières plantations de l'emprise :
 * [[id, type d'arbre, libellé « Autre », pays, ville, date], …].
 *
 * Filtres, tous facultatifs : country, continent, tree (identifiant du type), recent (plantés
 * depuis 30 jours), aggregate (jamais de points).
 */
create or replace function public.plantations_in_bbox(
  min_lon double precision,
  min_lat double precision,
  max_lon double precision,
  max_lat double precision,
  zoom integer,
  filters jsonb default '{}'::jsonb,
  max_results integer default 300
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  cap constant integer := least(greatest(coalesce(max_results, 300), 1), 300);
  -- Les positions publiques sont sur une grille de 0,01 degré, avec le bruit des nombres
  -- flottants : ce qui est sur un bord à un milliardième de degré près est sur ce bord.
  epsilon constant double precision := 1e-9;
  area extensions.geometry;
  widest double precision;
  cell double precision;
  only_country text;
  only_continent text;
  only_tree integer;
  since date;
  aggregate_only boolean;
  total bigint;
  groups integer;
  items jsonb;
  latest jsonb;
begin
  -- Écrit à l'endroit : NaN et NULL ne passent aucune de ces comparaisons.
  if not coalesce(
       zoom between 0 and 19
       and min_lon >= -180 and max_lon <= 180 and min_lon < max_lon
       and min_lat >= -90 and max_lat <= 90 and min_lat < max_lat,
       false) then
    raise exception 'emprise invalide' using errcode = 'invalid_parameter_value';
  end if;

  -- 32 tuiles de 256 px : plus large que le plus grand des écrans à ce zoom.
  widest := 360.0 / (2 ^ zoom) * 32;
  if max_lon - min_lon > widest or max_lat - min_lat > widest then
    raise exception 'emprise trop grande pour ce zoom' using errcode = 'invalid_parameter_value';
  end if;

  only_country := filters ->> 'country';
  only_continent := filters ->> 'continent';
  only_tree := (filters ->> 'tree')::integer;
  if coalesce((filters ->> 'recent')::boolean, false) then
    since := (now() at time zone 'UTC')::date - 30;
  end if;
  aggregate_only := coalesce((filters ->> 'aggregate')::boolean, false);

  area := extensions.st_makeenvelope(min_lon, min_lat, max_lon, max_lat, 4326);

  select coalesce(
           jsonb_agg(
             jsonb_build_array(t.id, t.tree_type_id, t.other_tree_label, t.country_code, t.city, t.planted_on)
             order by t.planted_on desc, t.id),
           '[]'::jsonb)
    into latest
    from (
      select p.id, p.tree_type_id, p.other_tree_label, p.country_code, p.city, p.planted_on
        from public.plantations p
       cross join lateral (select p.public_location::extensions.geometry as point) g
       where p.status = 'approved'
         and p.public_location::extensions.geometry operator(extensions.&&) extensions.st_expand(area, epsilon)
         and extensions.st_x(g.point) >= min_lon - epsilon
         and (extensions.st_x(g.point) < max_lon - epsilon or max_lon >= 180)
         and extensions.st_y(g.point) >= min_lat - epsilon
         and (extensions.st_y(g.point) < max_lat - epsilon or max_lat >= 90)
         and (only_country is null or p.country_code = only_country)
         and (only_continent is null or p.continent_code = only_continent)
         and (only_tree is null or p.tree_type_id = only_tree)
         and (since is null or p.planted_on >= since)
       order by p.planted_on desc, p.id
       limit 10
    ) t;

  if zoom >= 12 and not aggregate_only then
    select count(*),
           coalesce(
             jsonb_agg(
               jsonb_build_array(t.id, round(t.lon::numeric, 5), round(t.lat::numeric, 5))
               order by t.planted_on desc, t.id)
             filter (where t.place <= cap),
             '[]'::jsonb)
      into total, items
      from (
        select p.id, p.planted_on,
               extensions.st_x(g.point) as lon, extensions.st_y(g.point) as lat,
               row_number() over (order by p.planted_on desc, p.id) as place
          from public.plantations p
         cross join lateral (select p.public_location::extensions.geometry as point) g
         where p.status = 'approved'
           and p.public_location::extensions.geometry operator(extensions.&&) extensions.st_expand(area, epsilon)
           and extensions.st_x(g.point) >= min_lon - epsilon
           and (extensions.st_x(g.point) < max_lon - epsilon or max_lon >= 180)
           and extensions.st_y(g.point) >= min_lat - epsilon
           and (extensions.st_y(g.point) < max_lat - epsilon or max_lat >= 90)
           and (only_country is null or p.country_code = only_country)
           and (only_continent is null or p.continent_code = only_continent)
           and (only_tree is null or p.tree_type_id = only_tree)
           and (since is null or p.planted_on >= since)
      ) t;

    return jsonb_build_object('mode', 'points', 'total', total, 'items', items, 'latest', latest);
  end if;

  -- Un quart de tuile, soit 64 px. Si les groupes dépassent le plafond, la grille s'élargit : on
  -- ne coupe jamais dans les groupes, leur somme doit rester le nombre d'arbres.
  cell := 360.0 / (2 ^ zoom) / 4;
  loop
    select count(*),
           coalesce(sum(t.trees), 0),
           coalesce(
             jsonb_agg(
               jsonb_build_array(round(t.lon::numeric, 4), round(t.lat::numeric, 4), t.trees)
               order by t.trees desc, t.lon, t.lat),
             '[]'::jsonb)
      into groups, total, items
      from (
        select avg(extensions.st_x(s.point)) as lon, avg(extensions.st_y(s.point)) as lat, count(*) as trees
          from (
            select g.point,
                   extensions.st_snaptogrid(
                     extensions.st_translate(g.point, epsilon, epsilon),
                     -180 + cell / 2, -90 + cell / 2, cell, cell) as center
              from public.plantations p
             cross join lateral (select p.public_location::extensions.geometry as point) g
             where p.status = 'approved'
               and p.public_location::extensions.geometry operator(extensions.&&) extensions.st_expand(area, epsilon)
               and extensions.st_x(g.point) >= min_lon - epsilon
               and (extensions.st_x(g.point) < max_lon - epsilon or max_lon >= 180)
               and extensions.st_y(g.point) >= min_lat - epsilon
               and (extensions.st_y(g.point) < max_lat - epsilon or max_lat >= 90)
               and (only_country is null or p.country_code = only_country)
               and (only_continent is null or p.continent_code = only_continent)
               and (only_tree is null or p.tree_type_id = only_tree)
               and (since is null or p.planted_on >= since)
          ) s
         group by extensions.st_x(s.center), extensions.st_y(s.center)
      ) t;

    exit when groups <= cap;
    cell := cell * 2;
  end loop;

  return jsonb_build_object('mode', 'cells', 'total', total, 'items', items, 'latest', latest);
end;
$$;

/**
 * Les villes déjà enregistrées dont le nom commence par `query`, les plus plantées d'abord, huit
 * au plus : [[ville, pays, longitude, latitude], …], au milieu de leurs arbres.
 */
create or replace function public.map_cities(query text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with matches as (
    select lower(p.city) as key, p.city, p.country_code, p.public_location::extensions.geometry as point
      from public.plantations p
     where p.status = 'approved'
       and p.city is not null
       and char_length(btrim(query)) between 2 and 120
       and lower(p.city) operator(pg_catalog.~>=~) lower(btrim(query))
       and lower(p.city) operator(pg_catalog.~<~) (lower(btrim(query)) || chr(1114111))
     limit 5000
  )
  select coalesce(
           jsonb_agg(jsonb_build_array(c.name, c.country_code, c.lon, c.lat) order by c.trees desc, c.name, c.country_code),
           '[]'::jsonb)
    from (
      select min(m.city) as name, m.country_code, count(*) as trees,
             round(avg(extensions.st_x(m.point))::numeric, 2) as lon,
             round(avg(extensions.st_y(m.point))::numeric, 2) as lat
        from matches m
       group by m.key, m.country_code
       order by count(*) desc, min(m.city), m.country_code
       limit 8
    ) c
$$;

revoke all on function
  public.plantations_in_bbox(double precision, double precision, double precision, double precision, integer, jsonb, integer),
  public.map_cities(text)
  from public;
grant execute on function
  public.plantations_in_bbox(double precision, double precision, double precision, double precision, integer, jsonb, integer),
  public.map_cities(text)
  to anon, authenticated, service_role;
