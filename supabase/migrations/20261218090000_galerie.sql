-- Galerie communautaire et profils publics (Prompt 14). Une seule porte de lecture publique :
-- `gallery_page`, pour la galerie, la liste d'arbres d'un profil et les pages numérotées.
--
-- Elle s'exécute avec les droits de son propriétaire (`security definer`), comme `plantations_in_bbox` :
-- à travers la vue `public_plantations`, sa barrière de sécurité obligerait PostgreSQL à construire
-- toutes les lignes jointes avant de trier et de couper, soit un parcours de tous les arbres à
-- chaque page. Les règles de la vue sont reprises ici à l'identique, et un test d'intégration
-- compare les deux, arbre par arbre.
--
-- Ce qui est montré : les arbres approuvés qui ont une photo publiable, et pour chacun le planteur
-- (prénom, nom, photo de profil) tant que son compte est actif. Jamais la position exacte, ni le
-- statut, ni les notes de modération, ni l'e-mail : aucune de ces colonnes n'est lue.

-- Recherche sans accents ni majuscules ---------------------------------------------
-- Une personne qui ne peut pas écrire « é » doit trouver « Sénégal » en tapant « senegal ». La
-- fonction est immuable pour pouvoir servir dans un index ; elle ne ramène que les lettres latines
-- accentuées, ce qui couvre les langues du site.

create or replace function private.search_key(value text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select pg_catalog.lower(
    pg_catalog.translate(
      value,
      'ÀÁÂÃÄÅàáâãäåÇçÈÉÊËèéêëÌÍÎÏìíîïÑñÒÓÔÕÖØòóôõöøÙÚÛÜùúûüÝýÿ',
      'AAAAAAaaaaaaCcEEEEeeeeIIIIiiiiNnOOOOOOooooooUUUUuuuuYyy'
    )
  )
$$;

-- Les écritures de plantations évaluent les expressions des index au nom de la personne qui écrit.
revoke all on function private.search_key(text) from public;
grant execute on function private.search_key(text) to authenticated, service_role;

-- Index -----------------------------------------------------------------------------
-- Trois sortes de lecture : tous les arbres, un pays, un continent, une espèce ou un planteur, du
-- plus récent au plus ancien (et l'inverse, en lisant l'index à rebours) ; une ville ou un libellé
-- « Autre » qui commence par ce qu'on a tapé. Les pays et les espèces se cherchent par leur nom, dans
-- les petits référentiels : leurs identifiants rejoignent ensuite les index ci-dessus.
--
-- Chaque index ne couvre que ce que la galerie montre : un arbre approuvé qui a sa photo principale
-- (la requête de la fonction répète ce prédicat). Ils restent plus petits, et ils ne se présentent
-- pas comme un chemin possible pour les autres lectures des arbres approuvés (la carte, les
-- statistiques), qui ont leurs propres index.

create index if not exists plantations_gallery_idx
  on public.plantations (planted_on desc, id desc)
  where status = 'approved' and primary_photo_id is not null;

create index if not exists plantations_gallery_country_idx
  on public.plantations (country_code, planted_on desc, id desc)
  where status = 'approved' and primary_photo_id is not null;

create index if not exists plantations_gallery_continent_idx
  on public.plantations (continent_code, planted_on desc, id desc)
  where status = 'approved' and primary_photo_id is not null;

create index if not exists plantations_gallery_tree_idx
  on public.plantations (tree_type_id, planted_on desc, id desc)
  where status = 'approved' and primary_photo_id is not null;

create index if not exists plantations_gallery_planter_idx
  on public.plantations (user_id, planted_on desc, id desc)
  where status = 'approved' and primary_photo_id is not null;

create index if not exists plantations_gallery_city_idx
  on public.plantations (private.search_key(city) text_pattern_ops)
  where status = 'approved' and primary_photo_id is not null and city is not null;

create index if not exists plantations_gallery_other_idx
  on public.plantations (private.search_key(other_tree_label) text_pattern_ops)
  where status = 'approved' and primary_photo_id is not null and other_tree_label is not null;

/**
 * Une page d'arbres approuvés, du plus récent au plus ancien (ou l'inverse), à partir de la date
 * de plantation puis de l'identifiant.
 *
 * `filters`, tous facultatifs : country, continent, tree (identifiant du type), planter
 * (identifiant d'un compte), sort (`new` ou `old`), q (début d'un nom d'espèce, de pays ou de
 * ville, sans tenir compte des accents ni des majuscules).
 *
 * Deux façons de choisir la page, jamais les deux : `after_date` et `after_id` ensemble, la
 * dernière ligne de la page précédente (aucun doublon, aucun oubli même si des arbres arrivent
 * entre deux pages) ; ou `skip`, un nombre de lignes à passer, pour les pages numérotées que les
 * moteurs de recherche suivent.
 *
 * Rend {"items": [...], "more": booléen}. `page_size` vaut 24 au plus.
 */
create or replace function public.gallery_page(
  filters jsonb default '{}'::jsonb,
  page_size integer default 12,
  after_date date default null,
  after_id uuid default null,
  skip integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  size constant integer := least(greatest(coalesce(page_size, 12), 1), 24);
  only_country text;
  only_continent text;
  only_tree integer;
  only_planter uuid;
  newest boolean;
  needle text;
  escaped text;
  tree_ids integer[] := array[]::integer[];
  country_codes text[] := array[]::text[];
  direction text;
  comparison text;
  rows_json jsonb;
  fetched integer;
begin
  -- Écrit à l'endroit : NULL ne passe aucune de ces comparaisons.
  if not coalesce(
       (filters is not null and jsonb_typeof(filters) = 'object')
       and skip between 0 and 2400
       and ((after_date is null and after_id is null) or (after_date is not null and after_id is not null and skip = 0)),
       false) then
    raise exception 'paramètres invalides' using errcode = 'invalid_parameter_value';
  end if;

  only_country := filters ->> 'country';
  only_continent := filters ->> 'continent';
  if only_country is not null and only_country !~ '^[A-Z]{2}$' then
    raise exception 'pays invalide' using errcode = 'invalid_parameter_value';
  end if;
  if only_continent is not null and only_continent !~ '^[A-Z]{2}$' then
    raise exception 'continent invalide' using errcode = 'invalid_parameter_value';
  end if;
  if filters ? 'tree' then
    if filters ->> 'tree' !~ '^[1-9][0-9]{0,4}$' then
      raise exception 'espèce invalide' using errcode = 'invalid_parameter_value';
    end if;
    only_tree := (filters ->> 'tree')::integer;
  end if;
  if filters ? 'planter' then
    if filters ->> 'planter' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'planteur invalide' using errcode = 'invalid_parameter_value';
    end if;
    only_planter := (filters ->> 'planter')::uuid;
  end if;
  if coalesce(filters ->> 'sort', 'new') not in ('new', 'old') then
    raise exception 'tri invalide' using errcode = 'invalid_parameter_value';
  end if;
  newest := coalesce(filters ->> 'sort', 'new') = 'new';

  needle := private.search_key(pg_catalog.btrim(coalesce(filters ->> 'q', '')));
  if char_length(needle) > 60 then
    raise exception 'recherche trop longue' using errcode = 'invalid_parameter_value';
  end if;

  if needle <> '' then
    -- Les caractères de `like` perdent leur sens : la saisie est un texte, pas un motif.
    escaped := replace(replace(replace(needle, '\', '\\'), '%', '\%'), '_', '\_');

    select coalesce(array_agg(t.id::integer), array[]::integer[])
      into tree_ids
      from public.tree_types t
     where t.is_active
       and exists (
         select 1
           from jsonb_each_text(t.names) n
          where private.search_key(n.value) like escaped || '%'
             or private.search_key(n.value) like '% ' || escaped || '%'
       );

    select coalesce(array_agg(c.code), array[]::text[])
      into country_codes
      from public.countries c
     where exists (
       select 1
         from jsonb_each_text(c.names) n
        where private.search_key(n.value) like escaped || '%'
           or private.search_key(n.value) like '% ' || escaped || '%'
     );
  end if;

  direction := case when newest then 'desc' else 'asc' end;
  comparison := case when newest then '<' else '>' end;

  -- Une ligne de plus que la page : elle dit s'il y a une suite, sans compter.
  execute format(
    $query$
    select coalesce(
             jsonb_agg(
               jsonb_build_object(
                 'id', r.id,
                 'tree_type_id', r.tree_type_id,
                 'other_tree_label', r.other_tree_label,
                 'country_code', r.country_code,
                 'city', r.city,
                 'planted_on', r.planted_on,
                 'message', r.message,
                 'planter_id', r.planter_id,
                 'planter_first_name', r.planter_first_name,
                 'planter_last_name', r.planter_last_name,
                 'planter_avatar_path', r.planter_avatar_path,
                 'photo_thumbnail_path', r.photo_thumbnail_path,
                 'photo_medium_path', r.photo_medium_path,
                 'photo_dominant_color', r.photo_dominant_color,
                 'photo_width', r.photo_width,
                 'photo_height', r.photo_height,
                 'tree_names', r.tree_names,
                 'country_names', r.country_names)
               order by r.place)
             filter (where r.place <= $1),
             '[]'::jsonb),
           count(*)
      from (
        -- Le rang est donné après `offset` et `limit` : il numérote la page, pas toute la galerie.
        select s.*, row_number() over (order by s.planted_on %1$s, s.id %1$s) as place
          from (
        select pl.id, pl.tree_type_id, pl.other_tree_label, pl.country_code, pl.city, pl.planted_on,
               pl.message,
               pr.id as planter_id, pr.first_name as planter_first_name, pr.last_name as planter_last_name,
               pr.avatar_path as planter_avatar_path,
               ph.thumbnail_path as photo_thumbnail_path, ph.medium_path as photo_medium_path,
               ph.dominant_color as photo_dominant_color, ph.width as photo_width, ph.height as photo_height,
               tt.names as tree_names, co.names as country_names
          from public.plantations pl
          join public.tree_types tt on tt.id = pl.tree_type_id
          join public.countries co on co.code = pl.country_code
          join public.plantation_photos ph on ph.id = pl.primary_photo_id and ph.plantation_id = pl.id
          left join public.profiles pr on pr.id = pl.user_id and pr.status = 'active'
         where pl.status = 'approved'
           and pl.primary_photo_id is not null
           -- Un compte suspendu n'a plus de nom ni de photo publics : ses arbres quittent la galerie.
           and (pr.id is not null or pl.user_id is null)
           and ($2::text is null or pl.country_code = $2)
           and ($3::text is null or pl.continent_code = $3)
           and ($4::integer is null or pl.tree_type_id = $4)
           and ($5::uuid is null or pl.user_id = $5)
           and (
             $6::text = ''
             or (private.search_key(pl.city) operator(pg_catalog.~>=~) $6
                 and private.search_key(pl.city) operator(pg_catalog.~<~) ($6 || chr(1114111)))
             or (private.search_key(pl.other_tree_label) operator(pg_catalog.~>=~) $6
                 and private.search_key(pl.other_tree_label) operator(pg_catalog.~<~) ($6 || chr(1114111)))
             or pl.tree_type_id = any($7)
             or pl.country_code = any($8)
           )
           and ($9::date is null or (pl.planted_on, pl.id) %2$s ($9, $10))
         order by pl.planted_on %1$s, pl.id %1$s
         offset $11
         limit $1 + 1
          ) s
      ) r
    $query$,
    direction, comparison)
  into rows_json, fetched
  using size, only_country, only_continent, only_tree, only_planter, needle,
        tree_ids, country_codes, after_date, after_id, skip;

  return jsonb_build_object('items', rows_json, 'more', fetched > size);
end;
$$;

revoke all on function public.gallery_page(jsonb, integer, date, uuid, integer) from public;
grant execute on function public.gallery_page(jsonb, integer, date, uuid, integer)
  to anon, authenticated, service_role;
