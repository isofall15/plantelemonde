-- Administration complète (Prompt 24) : contenus en texte structuré, galerie et commentaires
-- modérés, vendeurs vérifiés, remboursements notés, réglages sans redéploiement et confirmation
-- par mot de passe. Toute écriture passe par le serveur (clé de service), qui l'inscrit au journal.

-- Textes traduits --------------------------------------------------------------------

/** {"fr": "…", "en": "…"} : le français est obligatoire. */
create or replace function private.is_localized_text(value jsonb, max_length integer)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    jsonb_typeof(value) = 'object'
      and coalesce(char_length(value ->> 'fr'), 0) between 1 and max_length
      and coalesce(char_length(value ->> 'en'), 0) <= max_length,
    false)
$$;

/** {"fr": [blocs], "en": [blocs]} : titres, paragraphes et listes. Jamais de HTML. */
create or replace function private.is_localized_blocks(value jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    jsonb_typeof(value) = 'object'
      and jsonb_typeof(value -> 'fr') = 'array'
      and (value -> 'en' is null or jsonb_typeof(value -> 'en') = 'array')
      and octet_length(value::text) <= 65536,
    false)
$$;

revoke all on function private.is_localized_text(jsonb, integer), private.is_localized_blocks(jsonb) from public;
grant execute on function private.is_localized_text(jsonb, integer), private.is_localized_blocks(jsonb)
  to service_role;

-- Actualités -------------------------------------------------------------------------

do $$ begin
  create type public.article_status as enum ('draft', 'published');
exception when duplicate_object then null;
end $$;

create table if not exists public.articles (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 80),
  titles jsonb not null check (private.is_localized_text(titles, 150)),
  summaries jsonb not null check (private.is_localized_text(summaries, 300)),
  bodies jsonb not null check (private.is_localized_blocks(bodies)),
  status public.article_status not null default 'draft',
  author_id uuid references public.profiles (id) on delete set null,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((status = 'published') = (published_at is not null))
);

create index if not exists articles_published_idx
  on public.articles (published_at desc, id desc) where status = 'published';
create index if not exists articles_recent_idx on public.articles (updated_at desc, id desc);

create or replace trigger articles_90_updated_at before update on public.articles
  for each row execute function private.set_updated_at();

-- Équipe -----------------------------------------------------------------------------

create table if not exists public.team_members (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  roles jsonb not null check (private.is_localized_text(roles, 120)),
  bios jsonb check (bios is null or private.is_localized_text(bios, 400)),
  position integer not null default 0 check (position between 0 and 999),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists team_members_public_idx on public.team_members (position, name) where active;

create or replace trigger team_members_90_updated_at before update on public.team_members
  for each row execute function private.set_updated_at();

-- Passages modifiables des pages publiques : une liste fermée.
create table if not exists public.page_sections (
  key text primary key check (key in ('about.history', 'contact.hours')),
  bodies jsonb not null check (private.is_localized_blocks(bodies)),
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.articles enable row level security;
alter table public.team_members enable row level security;
alter table public.page_sections enable row level security;

revoke all on public.articles, public.team_members, public.page_sections from anon, authenticated, service_role;
grant select on public.articles, public.team_members, public.page_sections to anon, authenticated;
grant select, insert, update, delete on public.articles, public.team_members, public.page_sections to service_role;

drop policy if exists articles_select_published on public.articles;
create policy articles_select_published on public.articles
  for select to anon, authenticated using (status = 'published');
drop policy if exists articles_select_admin on public.articles;
create policy articles_select_admin on public.articles
  for select to authenticated using ((select private.is_admin((select auth.uid()))));

drop policy if exists team_members_select_active on public.team_members;
create policy team_members_select_active on public.team_members
  for select to anon, authenticated using (active);
drop policy if exists team_members_select_admin on public.team_members;
create policy team_members_select_admin on public.team_members
  for select to authenticated using ((select private.is_admin((select auth.uid()))));

drop policy if exists page_sections_select_public on public.page_sections;
create policy page_sections_select_public on public.page_sections
  for select to anon, authenticated using (true);

-- Partenaires : l'écriture directe avec le jeton d'un administrateur n'entrait pas au journal.
drop policy if exists partners_insert_admin on public.partners;
drop policy if exists partners_update_admin on public.partners;
drop policy if exists partners_delete_admin on public.partners;
revoke insert, update, delete on public.partners from authenticated;

-- Catégories de produits --------------------------------------------------------------
-- Une catégorie se ferme, elle ne se supprime pas : ses produits la gardent.

alter table public.product_categories add column if not exists active boolean not null default true;

create or replace function private.products_category_active()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.category_id is not distinct from old.category_id then
    return new;
  end if;
  -- Une catégorie inconnue reste refusée par la clé étrangère.
  if exists (select 1 from public.product_categories c where c.id = new.category_id and not c.active) then
    raise exception 'catégorie fermée' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

revoke all on function private.products_category_active() from public;

drop trigger if exists products_25_category_active on public.products;
create trigger products_25_category_active before insert or update on public.products
  for each row execute function private.products_category_active();

-- Galerie : masquer la photo d'un arbre ------------------------------------------------
-- L'arbre reste compté et sur la carte ; sa photo n'est plus montrée au public.

alter table public.plantations add column if not exists photo_hidden_at timestamptz;
alter table public.plantations
  add column if not exists photo_hidden_by uuid references public.profiles (id) on delete set null;

create or replace function private.plantations_protect_hidden_photo()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;
  if (tg_op = 'INSERT' and (new.photo_hidden_at is not null or new.photo_hidden_by is not null))
     or (tg_op = 'UPDATE' and row(new.photo_hidden_at, new.photo_hidden_by)
           is distinct from row(old.photo_hidden_at, old.photo_hidden_by)) then
    raise exception 'colonne protégée' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

revoke all on function private.plantations_protect_hidden_photo() from public;

drop trigger if exists plantations_25_protect_hidden_photo on public.plantations;
create trigger plantations_25_protect_hidden_photo before insert or update on public.plantations
  for each row execute function private.plantations_protect_hidden_photo();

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
    case when pl.photo_hidden_at is null and (pr.id is not null or pl.user_id is null)
      then ph.thumbnail_path end as photo_thumbnail_path,
    case when pl.photo_hidden_at is null and (pr.id is not null or pl.user_id is null)
      then ph.medium_path end as photo_medium_path,
    case when pl.photo_hidden_at is null then ph.dominant_color end as photo_dominant_color,
    case when pl.photo_hidden_at is null then ph.width end as photo_width,
    case when pl.photo_hidden_at is null then ph.height end as photo_height
  from public.plantations pl
  left join public.profiles pr on pr.id = pl.user_id and pr.status = 'active'
  left join public.plantation_photos ph
    on ph.id = pl.primary_photo_id and ph.plantation_id = pl.id
  where pl.status = 'approved';

revoke all on public.public_plantations from anon, authenticated, service_role;
grant select on public.public_plantations to anon, authenticated, service_role;

-- Vendeurs vérifiés -------------------------------------------------------------------

alter table public.shops add column if not exists verified_at timestamptz;
alter table public.shops
  add column if not exists verified_by uuid references public.profiles (id) on delete set null;

-- La vérification porte sur ce qui a été contrôlé : le changer la retire.
create or replace function private.shops_reset_verification()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if row(new.name, new.address, new.country_code, new.city, new.phone, new.owner_id)
     is distinct from row(old.name, old.address, old.country_code, old.city, old.phone, old.owner_id) then
    new.verified_at := null;
    new.verified_by := null;
  end if;
  return new;
end;
$$;

revoke all on function private.shops_reset_verification() from public;

drop trigger if exists shops_30_reset_verification on public.shops;
create trigger shops_30_reset_verification before update on public.shops
  for each row execute function private.shops_reset_verification();

create or replace view public.public_shops
with (security_barrier = true)
as
  select id, name, address, country_code, city, phone, description, logo_path,
         verified_at is not null as verified
    from public.shops
   where public.is_shop_active(id);

revoke all on public.public_shops from anon, authenticated;
grant select on public.public_shops to anon, authenticated, service_role;

-- Modération directe des commentaires et des produits ---------------------------------

create or replace function public.moderate_comment(p_actor_id uuid, p_comment_id uuid, p_action text)
returns public.comment_status
language plpgsql
set search_path = ''
as $$
declare
  target public.comments;
  outcome public.comment_status;
begin
  if not coalesce(private.is_staff(p_actor_id), false) then
    raise exception 'réservé à la modération' using errcode = 'insufficient_privilege';
  end if;
  if p_action is null or p_action not in ('hide', 'restore', 'delete') then
    raise exception 'action inconnue' using errcode = 'invalid_parameter_value';
  end if;
  select * into target from public.comments where id = p_comment_id for update;
  if not found then
    raise exception 'commentaire introuvable' using errcode = 'PL404';
  end if;

  outcome := case
    when p_action = 'hide' and target.status = 'visible' then 'hidden'
    when p_action = 'restore' and target.status = 'hidden' then 'visible'
    when p_action = 'delete' and target.status <> 'deleted' then 'deleted'
  end;
  if outcome is null then
    raise exception 'ce commentaire a changé' using errcode = 'PL409';
  end if;
  update public.comments set status = outcome where id = p_comment_id;

  if p_action <> 'restore' and target.user_id <> p_actor_id then
    perform private.notify(target.user_id, 'moderation.warning',
      jsonb_build_object('plantation_id', target.plantation_id, 'target', 'comment',
        'action', case p_action when 'hide' then 'hidden' else 'removed' end),
      'warning:' || p_comment_id || ':' || p_action);
  end if;
  return outcome;
end;
$$;

/** Retire un produit non conforme. Le serveur efface ensuite ses photos. */
create or replace function public.reject_product(p_actor_id uuid, p_product_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  owner uuid;
begin
  if not coalesce(private.is_staff(p_actor_id), false) then
    raise exception 'réservé à l''équipe' using errcode = 'PL403';
  end if;
  update public.products set status = 'rejected'
   where id = p_product_id and status in ('published', 'suspended');
  if not found then
    raise exception 'produit introuvable ou déjà retiré' using errcode = 'PL409';
  end if;
  select s.owner_id into owner
    from public.products p join public.shops s on s.id = p.shop_id
   where p.id = p_product_id;
  if owner is not null and owner <> p_actor_id then
    perform private.notify(owner, 'moderation.warning',
      jsonb_build_object('product_id', p_product_id, 'target', 'product', 'action', 'removed'),
      'warning:' || p_product_id || ':rejected');
  end if;
end;
$$;

-- Remboursements faits chez le prestataire, notés à la main ----------------------------
-- L'application ne déplace pas d'argent. Une ligne ne se corrige pas.

create table if not exists public.refunds (
  id uuid primary key default gen_random_uuid(),
  payment_transaction_id uuid not null references public.payment_transactions (id) on delete restrict,
  amount_minor bigint not null check (amount_minor > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  provider_reference text not null check (char_length(provider_reference) between 1 and 100),
  reason text not null check (char_length(reason) between 1 and 500),
  recorded_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (payment_transaction_id, provider_reference)
);

create index if not exists refunds_recent_idx on public.refunds (created_at desc, id desc);

alter table public.refunds enable row level security;
revoke all on public.refunds from anon, authenticated, service_role;
grant select on public.refunds to authenticated;
grant select, insert on public.refunds to service_role;

drop policy if exists refunds_select_admin on public.refunds;
create policy refunds_select_admin on public.refunds
  for select to authenticated using ((select private.is_admin((select auth.uid()))));

create or replace function public.record_refund(
  p_actor_id uuid,
  p_transaction_id uuid,
  p_amount_minor bigint,
  p_currency text,
  p_reference text,
  p_reason text
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  payment public.payment_transactions;
  gift public.donations;
  already bigint;
  created uuid;
begin
  if not coalesce(private.is_admin(p_actor_id), false) then
    raise exception 'réservé aux administrateurs' using errcode = 'insufficient_privilege';
  end if;
  -- Verrou : deux notes simultanées ne dépassent pas ensemble le montant reçu.
  select * into payment from public.payment_transactions where id = p_transaction_id for update;
  if not found then
    raise exception 'paiement introuvable' using errcode = 'PL404';
  end if;
  if payment.status not in ('succeeded', 'anomaly') or payment.confirmed_amount_minor is null then
    raise exception 'aucun argent reçu à rembourser' using errcode = 'PL409';
  end if;
  if payment.donation_id is not null then
    select * into gift from public.donations where id = payment.donation_id for update;
  end if;
  -- Un paiement réussi se rembourse dans la devise reçue. Une anomalie : celle qui est saisie.
  if payment.status = 'succeeded' and p_currency is distinct from coalesce(gift.currency, payment.currency) then
    raise exception 'devise différente du paiement' using errcode = 'check_violation';
  end if;

  select coalesce(sum(r.amount_minor), 0) into already
    from public.refunds r where r.payment_transaction_id = payment.id;
  if already + p_amount_minor > payment.confirmed_amount_minor then
    raise exception 'plus que le montant reçu' using errcode = 'check_violation';
  end if;

  insert into public.refunds
    (payment_transaction_id, amount_minor, currency, provider_reference, reason, recorded_by)
  values (payment.id, p_amount_minor, p_currency, p_reference, p_reason, p_actor_id)
  returning id into created;

  if payment.status = 'succeeded' and payment.donation_id is not null
     and already + p_amount_minor = payment.confirmed_amount_minor then
    update public.donations set status = 'refunded' where id = gift.id and status = 'succeeded';
  end if;
  return created;
end;
$$;

-- Réglages : liste fermée, types vérifiés -------------------------------------------------

create table if not exists public.app_settings (
  key text primary key,
  value jsonb not null,
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  constraint app_settings_allowed check (
    case
      when key in ('donations.open', 'shops.open', 'comments.open', 'messaging.open')
        then jsonb_typeof(value) = 'boolean'
      when key = 'plantations.daily_limit'
        then jsonb_typeof(value) = 'number' and value::text ~ '^[1-9][0-9]{0,2}$'
      else false
    end
  )
);

alter table public.app_settings enable row level security;
revoke all on public.app_settings from anon, authenticated, service_role;
grant select, insert, update, delete on public.app_settings to service_role;

/** Arbres déclarables par personne et par jour. 50 tant que rien n'est réglé. */
create or replace function private.plantations_per_day()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select (s.value::text)::integer from public.app_settings s where s.key = 'plantations.daily_limit'),
    50)
$$;

revoke all on function private.plantations_per_day() from public;

-- Confirmation par mot de passe avant une action sensible, propre à une session.
create table if not exists public.admin_confirmations (
  user_id uuid not null references public.profiles (id) on delete cascade,
  session_id uuid not null,
  confirmed_at timestamptz not null default now(),
  primary key (user_id, session_id)
);

alter table public.admin_confirmations enable row level security;
revoke all on public.admin_confirmations from anon, authenticated, service_role;
grant select, insert, update, delete on public.admin_confirmations to service_role;

-- Chiffres du tableau de bord qui ne sont pas déjà tenus par des compteurs -------------

create or replace function public.admin_figures()
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'shops', (select count(*) from public.shops where status <> 'closed'),
    'active_subscriptions',
      (select count(*) from public.shop_subscriptions where status = 'active' and expires_at > now()),
    'donations', (select count(*) from public.donations where status = 'succeeded'),
    'donation_totals', coalesce(
      (select jsonb_object_agg(t.currency, t.total)
         from (select currency, sum(amount_minor)::bigint as total
                 from public.donations where status = 'succeeded' group by currency) t),
      '{}'::jsonb))
$$;

revoke all on function
  public.moderate_comment(uuid, uuid, text),
  public.reject_product(uuid, uuid),
  public.record_refund(uuid, uuid, bigint, text, text, text),
  public.admin_figures()
  from public, anon, authenticated;
grant execute on function
  public.moderate_comment(uuid, uuid, text),
  public.reject_product(uuid, uuid),
  public.record_refund(uuid, uuid, bigint, text, text, text),
  public.admin_figures()
  to service_role;

-- Listes paginées de l'administration ---------------------------------------------------

create index if not exists audit_logs_action_idx on public.audit_logs (action, created_at desc, id desc);
create index if not exists reports_handled_idx
  on public.reports (handled_at desc, id desc) where status <> 'open';
create index if not exists comments_recent_idx on public.comments (created_at desc, id desc);
create index if not exists shops_recent_idx on public.shops (created_at desc, id desc);
create index if not exists products_recent_idx on public.products (created_at desc, id desc);
create index if not exists donations_recent_idx on public.donations (created_at desc, id desc);
create index if not exists shop_subscriptions_recent_idx on public.shop_subscriptions (created_at desc, id desc);
create index if not exists payment_transactions_recent_idx on public.payment_transactions (created_at desc, id desc);

-- Galerie et accueil : une photo masquée n'y paraît plus ----------------------------------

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
           and pl.photo_hidden_at is null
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
         and pl.photo_hidden_at is null
         and pl.primary_photo_id is not null
         and (pr.id is not null or pl.user_id is null)
       order by pl.approved_at desc nulls last, pl.id desc
       limit least(greatest(coalesce(how_many, 6), 1), 12)
    ) r
$$;
