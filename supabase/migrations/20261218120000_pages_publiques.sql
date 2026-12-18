-- Accueil, À propos, Partenaires et Contact (Prompt 15) : les partenaires, les messages du
-- formulaire de contact, le bucket des logos, et les deux lectures propres à l'accueil.

-- Partenaires -----------------------------------------------------------------------
-- Publics dès qu'ils sont actifs ; gérés par l'administration (son écran arrive au Prompt 24).

do $$
begin
  if not exists (select 1 from pg_type where typname = 'partner_category' and typnamespace = 'public'::regnamespace) then
    create type public.partner_category as enum ('ngo', 'organisation', 'school');
  end if;
  if not exists (select 1 from pg_type where typname = 'contact_status' and typnamespace = 'public'::regnamespace) then
    create type public.contact_status as enum ('new', 'read', 'archived');
  end if;
end
$$;

create table if not exists public.partners (
  id uuid primary key default gen_random_uuid(),
  -- Nom propre : il n'est pas traduit.
  name text not null check (char_length(name) between 1 and 150),
  -- {"fr": "…", "en": "…"}, comme les noms des référentiels. Le français est obligatoire.
  descriptions jsonb not null
    check (jsonb_typeof(descriptions) = 'object' and coalesce(char_length(descriptions ->> 'fr'), 0) between 1 and 600),
  category public.partner_category not null,
  -- Chemin du fichier dans le bucket partner-logos ; vide tant que le logo n'est pas fourni.
  logo_path text check (char_length(logo_path) between 1 and 300),
  website text check (website ~ '^https?://[^[:space:]]+$' and char_length(website) <= 300),
  position integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists partners_public_idx on public.partners (category, position, name) where active;

create or replace trigger partners_90_updated_at
  before update on public.partners
  for each row execute function private.set_updated_at();

alter table public.partners enable row level security;

revoke all on public.partners from anon, authenticated;
grant select on public.partners to anon, authenticated;
grant insert, update, delete on public.partners to authenticated;
grant select, insert, update, delete on public.partners to service_role;

drop policy if exists partners_select_active on public.partners;
create policy partners_select_active on public.partners
  for select to anon, authenticated
  using (active);

drop policy if exists partners_select_admin on public.partners;
create policy partners_select_admin on public.partners
  for select to authenticated
  using ((select private.is_admin((select auth.uid()))));

drop policy if exists partners_insert_admin on public.partners;
create policy partners_insert_admin on public.partners
  for insert to authenticated
  with check ((select private.is_admin((select auth.uid()))));

drop policy if exists partners_update_admin on public.partners;
create policy partners_update_admin on public.partners
  for update to authenticated
  using ((select private.is_admin((select auth.uid()))))
  with check ((select private.is_admin((select auth.uid()))));

drop policy if exists partners_delete_admin on public.partners;
create policy partners_delete_admin on public.partners
  for delete to authenticated
  using ((select private.is_admin((select auth.uid()))));

-- Messages de contact ---------------------------------------------------------------
-- Écrits par le serveur seul, après ses contrôles ; lus par l'administration seule.

create table if not exists public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (char_length(full_name) between 1 and 120),
  email text not null check (char_length(email) between 3 and 254),
  subject text not null check (char_length(subject) between 1 and 150),
  message text not null check (char_length(message) between 1 and 5000),
  status public.contact_status not null default 'new',
  -- Empreinte salée de l'adresse IP, jamais l'adresse.
  ip_hash text not null check (ip_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);

create index if not exists contact_messages_created_at_idx on public.contact_messages (created_at desc);

alter table public.contact_messages enable row level security;

revoke all on public.contact_messages from anon, authenticated;
grant select on public.contact_messages to authenticated;
grant select, insert, update, delete on public.contact_messages to service_role;

drop policy if exists contact_messages_select_admin on public.contact_messages;
create policy contact_messages_select_admin on public.contact_messages
  for select to authenticated
  using ((select private.is_admin((select auth.uid()))));

-- Logos des partenaires --------------------------------------------------------------
-- Lecture par l'adresse publique du bucket, écriture par le serveur seul : aucune politique.
-- Pas de SVG, qui peut contenir du script.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('partner-logos', 'partner-logos', true, 524288, array['image/png', 'image/webp', 'image/jpeg'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Accueil : les derniers arbres approuvés --------------------------------------------
-- Mêmes règles et mêmes colonnes que `gallery_page` (un test compare les deux), dans l'ordre de
-- l'approbation au lieu de la date de plantation. Un arbre écrit hors de la modération n'a pas de
-- date d'approbation : il passe après les autres, au lieu de prendre la tête.

create index if not exists plantations_gallery_approved_idx
  on public.plantations (approved_at desc nulls last, id desc)
  where status = 'approved' and primary_photo_id is not null;

create or replace function public.latest_plantations(how_many integer default 6)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(to_jsonb(r) - 'approved_at' order by r.approved_at desc nulls last, r.id desc), '[]'::jsonb)
    from (
      select pl.id, pl.tree_type_id, pl.other_tree_label, pl.country_code, pl.city, pl.planted_on,
             pl.message, pl.approved_at,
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
         and (pr.id is not null or pl.user_id is null)
       order by pl.approved_at desc nulls last, pl.id desc
       limit least(greatest(coalesce(how_many, 6), 1), 12)
    ) r
$$;

revoke all on function public.latest_plantations(integer) from public;
grant execute on function public.latest_plantations(integer) to anon, authenticated, service_role;

-- Accueil : des planteurs -------------------------------------------------------------
-- Les comptes actifs qui ont au moins un arbre approuvé, les plus engagés d'abord. Rien de plus
-- que ce que montre déjà la vue `public_profiles`.

create index if not exists profiles_featured_idx
  on public.profiles (approved_trees_count desc, id)
  where status = 'active' and approved_trees_count > 0;

create or replace function public.featured_planters(how_many integer default 12)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(to_jsonb(r) order by r.trees desc, r.id), '[]'::jsonb)
    from (
      select p.id, p.first_name, p.last_name, p.avatar_path, p.approved_trees_count as trees
        from public.profiles p
       where p.status = 'active'
         and p.approved_trees_count > 0
       order by p.approved_trees_count desc, p.id
       limit least(greatest(coalesce(how_many, 12), 1), 24)
    ) r
$$;

revoke all on function public.featured_planters(integer) from public;
grant execute on function public.featured_planters(integer) to anon, authenticated, service_role;
