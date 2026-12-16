-- Ce que le public peut lire. Les tables profiles et plantations lui sont fermées : ces deux vues
-- s'exécutent avec les droits de leur propriétaire et choisissent elles-mêmes lignes et colonnes.
-- C'est voulu (le conseiller Supabase le signale). Toute colonne ajoutée ici devient publique.
-- `security_barrier` : une condition posée par le visiteur ne voit jamais les lignes écartées.

create or replace view public.public_profiles
with (security_barrier = true)
as
  select
    id,
    first_name,
    last_name,
    country_code,
    continent_code,
    city,
    bio,
    avatar_path,
    approved_trees_count,
    created_at
  from public.profiles
  where status = 'active';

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
    ph.thumbnail_path as photo_thumbnail_path,
    ph.medium_path as photo_medium_path,
    ph.dominant_color as photo_dominant_color,
    ph.width as photo_width,
    ph.height as photo_height
  from public.plantations pl
  left join public.profiles pr on pr.id = pl.user_id and pr.status = 'active'
  left join public.plantation_photos ph
    on ph.id = pl.primary_photo_id and ph.plantation_id = pl.id
  where pl.status = 'approved';

-- Une vue simple est modifiable en PostgreSQL : seul SELECT doit être accordé.
revoke all on public.public_profiles, public.public_plantations
  from anon, authenticated, service_role;
grant select on public.public_profiles, public.public_plantations
  to anon, authenticated, service_role;
