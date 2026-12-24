-- Marketplace B (Prompt 23) : catégories, produits, photos, clics vers WhatsApp et signalements.
--
-- Un produit n'est public que s'il est publié ET si sa boutique est ouverte à cet instant
-- (public.is_shop_active, Prompt 22). Le vendeur écrit ses produits avec sa session, sous RLS ;
-- les photos, la suppression et la modération passent par le serveur.

do $$ begin
  create type public.product_status as enum ('published', 'suspended', 'rejected', 'deleted');
exception when duplicate_object then null;
end; $$;

-- Catégories --------------------------------------------------------------------

-- L'identifiant est aussi l'ordre d'affichage, celui du cahier des charges (section 10.6).
create table if not exists public.product_categories (
  id smallint primary key,
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  names jsonb not null check (
    coalesce(jsonb_typeof(names -> 'fr') = 'string' and jsonb_typeof(names -> 'en') = 'string', false)
  )
);

insert into public.product_categories (id, slug, names) values
  (1,  'sowing-seeds',          '{"fr": "Semences", "en": "Sowing seeds"}'),
  (2,  'seeds',                 '{"fr": "Graines", "en": "Seeds and kernels"}'),
  (3,  'fruit',                 '{"fr": "Fruits", "en": "Fruit"}'),
  (4,  'cereals',               '{"fr": "Céréales", "en": "Cereals"}'),
  (5,  'germination-kits',      '{"fr": "Kits de germination", "en": "Germination kits"}'),
  (6,  'natural-oils',          '{"fr": "Huiles naturelles", "en": "Natural oils"}'),
  (7,  'herbal-teas',           '{"fr": "Infusions et herboristerie", "en": "Herbal teas and herbs"}'),
  (8,  'bookshop',              '{"fr": "Librairie spécialisée", "en": "Specialist books"}'),
  (9,  'observation-tools',     '{"fr": "Outils d''observation", "en": "Observation tools"}'),
  (10, 'plant-jewellery',       '{"fr": "Bijoux en matières végétales", "en": "Plant-based jewellery"}'),
  (11, 'nurseries',             '{"fr": "Pépinières", "en": "Nurseries"}'),
  (12, 'seedlings-and-shrubs',  '{"fr": "Jeunes plants et arbustes", "en": "Seedlings and shrubs"}'),
  (13, 'medicinal-plants',      '{"fr": "Plantes médicinales", "en": "Medicinal plants"}'),
  (14, 'organic-fertilisers',   '{"fr": "Engrais biologiques", "en": "Organic fertilisers"}'),
  (15, 'organic-pesticides',    '{"fr": "Pesticides biologiques", "en": "Organic pesticides"}'),
  (16, 'fodder',                '{"fr": "Fourrages", "en": "Fodder"}')
on conflict (id) do update set slug = excluded.slug, names = excluded.names;

-- Produits ------------------------------------------------------------------------

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  name text not null check (char_length(name) between 2 and 80),
  price numeric(12, 2) not null check (price > 0),
  -- La même liste que src/constants/products.ts ; un essai les compare.
  currency text not null check (currency in (
    'XOF', 'XAF', 'EUR', 'USD', 'GBP', 'CHF', 'CAD', 'MAD', 'DZD', 'TND', 'MRU',
    'GMD', 'GNF', 'NGN', 'GHS', 'CVE', 'KES', 'ZAR', 'RWF', 'CDF', 'MGA'
  )),
  description text not null check (char_length(description) between 1 and 1000),
  category_id smallint not null references public.product_categories (id),
  country_code text not null references public.countries (code),
  city text not null check (char_length(city) between 1 and 120),
  -- La ville sans accents, majuscules ni ponctuation, pour le filtre.
  city_key text not null default '' check (city_key <> ''),
  -- Effacé quand le produit est supprimé.
  whatsapp text check (whatsapp ~ '^\+[1-9][0-9]{6,14}$'),
  status public.product_status not null default 'published',
  search_vector tsvector not null default ''::tsvector,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((status = 'deleted') = (whatsapp is null))
);

-- La liste publique, puis chacun de ses filtres et de ses tris.
create index if not exists products_public_idx
  on public.products (created_at desc, id desc) where status = 'published';
create index if not exists products_price_idx
  on public.products (currency, price, id) where status = 'published';
create index if not exists products_category_idx
  on public.products (category_id, created_at desc, id desc) where status = 'published';
create index if not exists products_place_idx
  on public.products (country_code, city_key text_pattern_ops) where status = 'published';
create index if not exists products_shop_idx
  on public.products (shop_id, created_at desc, id desc);
create index if not exists products_search_idx
  on public.products using gin (search_vector) where status = 'published';

create table if not exists public.product_photos (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  position smallint not null check (position between 1 and 2),
  thumbnail_path text not null check (char_length(thumbnail_path) <= 200),
  medium_path text not null check (char_length(medium_path) <= 200),
  width integer not null check (width > 0),
  height integer not null check (height > 0),
  dominant_color text not null check (dominant_color ~ '^#[0-9a-f]{6}$'),
  created_at timestamptz not null default now(),
  unique (product_id, position)
);

-- Clics vers WhatsApp : un nombre par produit, sans personne, ni date, ni adresse.
create table if not exists public.product_clicks (
  product_id uuid primary key references public.products (id) on delete cascade,
  whatsapp integer not null default 0 check (whatsapp >= 0)
);

-- Règles -------------------------------------------------------------------------

create or replace function private.products_derive()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.shop_id <> old.shop_id then
      raise exception 'un produit ne change pas de boutique' using errcode = 'PL409';
    end if;
    if old.status = 'deleted' and new.status <> 'deleted' then
      raise exception 'un produit supprimé le reste' using errcode = 'PL409';
    end if;
  end if;

  if new.status = 'deleted' then
    -- Ni le numéro ni les textes ne sont gardés.
    new.whatsapp := null;
    new.name := 'Produit retiré';
    new.description := 'Produit retiré';
  end if;

  new.city_key := private.locality_key(new.city);
  new.search_vector := to_tsvector('simple', private.search_key(new.name || ' ' || new.description));

  -- Quinze produits actifs au plus. Un produit suspendu compte : il peut être rétabli.
  if new.status in ('published', 'suspended')
     and (tg_op = 'INSERT' or old.status not in ('published', 'suspended')) then
    -- Deux publications en même temps ne passent pas la limite à deux.
    perform pg_advisory_xact_lock(hashtextextended('products:' || new.shop_id::text, 0));
    if (select count(*) from public.products
         where shop_id = new.shop_id and status in ('published', 'suspended') and id <> new.id) >= 15 then
      raise exception 'quinze produits au maximum' using errcode = 'PLP01';
    end if;
  end if;
  return new;
end;
$$;

create or replace function private.product_photos_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('photos:' || new.product_id::text, 0));
  if (select count(*) from public.product_photos where product_id = new.product_id and id <> new.id) >= 2 then
    raise exception 'deux photos au maximum' using errcode = 'PLP02';
  end if;
  return new;
end;
$$;

-- Les fichiers sont effacés par le serveur ; les lignes le sont ici.
create or replace function private.products_forget_photos()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.product_photos where product_id = new.id;
  return null;
end;
$$;

-- Boutique fermée, ou compte supprimé : ses produits le sont aussi.
create or replace function private.shops_drop_products()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.products set status = 'deleted' where shop_id = new.id and status <> 'deleted';
  return null;
end;
$$;

revoke all on function
  private.products_derive(), private.product_photos_limit(),
  private.products_forget_photos(), private.shops_drop_products()
  from public;

drop trigger if exists products_20_derive on public.products;
create trigger products_20_derive before insert or update on public.products
  for each row execute function private.products_derive();
drop trigger if exists products_90_updated_at on public.products;
create trigger products_90_updated_at before update on public.products
  for each row execute function private.set_updated_at();
drop trigger if exists products_forget_photos on public.products;
create trigger products_forget_photos after update on public.products
  for each row when (new.status = 'deleted' and old.status <> 'deleted')
  execute function private.products_forget_photos();
drop trigger if exists product_photos_limit on public.product_photos;
create trigger product_photos_limit before insert or update of product_id on public.product_photos
  for each row execute function private.product_photos_limit();
-- Sans « of status » : la fermeture due à un compte supprimé est posée par un autre déclencheur.
drop trigger if exists shops_drop_products on public.shops;
create trigger shops_drop_products after update on public.shops
  for each row when (new.status = 'closed' and old.status <> 'closed')
  execute function private.shops_drop_products();

-- Droits : défaut = refus ----------------------------------------------------------

alter table public.product_categories enable row level security;
alter table public.products enable row level security;
alter table public.product_photos enable row level security;
alter table public.product_clicks enable row level security;

revoke all on public.product_categories, public.products, public.product_photos, public.product_clicks
  from anon, authenticated, service_role;

grant select on public.product_categories to anon, authenticated;
grant select on public.products, public.product_photos, public.product_clicks to authenticated;
-- Ni le statut, ni, après coup, la boutique.
grant insert (shop_id, name, price, currency, description, category_id, country_code, city, whatsapp)
  on public.products to authenticated;
grant update (name, price, currency, description, category_id, country_code, city, whatsapp)
  on public.products to authenticated;
grant select, insert, update, delete
  on public.product_categories, public.products, public.product_photos, public.product_clicks
  to service_role;

drop policy if exists product_categories_select_public on public.product_categories;
create policy product_categories_select_public on public.product_categories
  for select to anon, authenticated using (true);

drop policy if exists products_select_own on public.products;
create policy products_select_own on public.products
  for select to authenticated using (
    exists (select 1 from public.shops s where s.id = products.shop_id and s.owner_id = (select auth.uid()))
  );
drop policy if exists products_select_staff on public.products;
create policy products_select_staff on public.products
  for select to authenticated using ((select private.is_staff((select auth.uid()))));
-- is_shop_active exige aussi un propriétaire actif.
drop policy if exists products_insert_own on public.products;
create policy products_insert_own on public.products
  for insert to authenticated with check (
    status = 'published'
    and exists (select 1 from public.shops s where s.id = products.shop_id and s.owner_id = (select auth.uid()))
    and public.is_shop_active(shop_id)
  );
drop policy if exists products_update_own on public.products;
create policy products_update_own on public.products
  for update to authenticated
  using (
    status in ('published', 'suspended')
    and exists (select 1 from public.shops s where s.id = products.shop_id and s.owner_id = (select auth.uid()))
    and public.is_shop_active(shop_id)
  )
  with check (
    exists (select 1 from public.shops s where s.id = products.shop_id and s.owner_id = (select auth.uid()))
  );

drop policy if exists product_photos_select_own on public.product_photos;
create policy product_photos_select_own on public.product_photos
  for select to authenticated using (
    exists (
      select 1 from public.products p join public.shops s on s.id = p.shop_id
       where p.id = product_photos.product_id and s.owner_id = (select auth.uid())
    )
  );
drop policy if exists product_photos_select_staff on public.product_photos;
create policy product_photos_select_staff on public.product_photos
  for select to authenticated using ((select private.is_staff((select auth.uid()))));

drop policy if exists product_clicks_select_own on public.product_clicks;
create policy product_clicks_select_own on public.product_clicks
  for select to authenticated using (
    exists (
      select 1 from public.products p join public.shops s on s.id = p.shop_id
       where p.id = product_clicks.product_id and s.owner_id = (select auth.uid())
    )
  );
drop policy if exists product_clicks_select_staff on public.product_clicks;
create policy product_clicks_select_staff on public.product_clicks
  for select to authenticated using ((select private.is_staff((select auth.uid()))));

-- Ce que le public voit : les produits publiés des boutiques ouvertes à cet instant.
create or replace view public.public_products
with (security_barrier = true)
as
  select p.id, p.shop_id, s.name as shop_name, p.name, p.price, p.currency, p.description,
         p.category_id, p.country_code, p.city, p.whatsapp, p.created_at,
         coalesce(
           (select jsonb_agg(
                     jsonb_build_object(
                       'thumbnail', f.thumbnail_path, 'medium', f.medium_path,
                       'width', f.width, 'height', f.height, 'color', f.dominant_color
                     ) order by f.position)
              from public.product_photos f where f.product_id = p.id),
           '[]'::jsonb
         ) as photos
    from public.products p
    join public.shops s on s.id = p.shop_id
   where p.status = 'published' and public.is_shop_active(p.shop_id);

revoke all on public.public_products from anon, authenticated;
grant select on public.public_products to anon, authenticated, service_role;

/**
 * Une page de la liste publique, filtrée et triée, avec un curseur (valeur de tri, identifiant).
 * `security definer` pour la recherche dans le texte, sur les seuls produits de public_products.
 */
create or replace function public.product_page(
  filters jsonb default '{}'::jsonb,
  page_size integer default 24,
  after_value text default null,
  after_id uuid default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  sorting text := coalesce(filters ->> 'sort', 'new');
  size integer := least(greatest(coalesce(page_size, 24), 1), 48);
  words text;
  city_prefix text := private.locality_key(coalesce(filters ->> 'city', ''));
  key_column text;
  direction text;
  comparison text;
  value_type text;
  result jsonb;
begin
  if sorting not in ('new', 'old', 'price_asc', 'price_desc') then
    raise exception 'tri inconnu' using errcode = 'invalid_parameter_value';
  end if;
  if (after_value is null) <> (after_id is null) then
    raise exception 'curseur incomplet' using errcode = 'invalid_parameter_value';
  end if;

  key_column := case when sorting like 'price%' then 'p.price' else 'p.created_at' end;
  value_type := case when sorting like 'price%' then 'numeric' else 'timestamptz' end;
  direction := case when sorting in ('old', 'price_asc') then 'asc' else 'desc' end;
  comparison := case when direction = 'asc' then '>' else '<' end;

  -- Chaque mot, sans accents, est cherché par son début : « compo » trouve « compost ».
  select string_agg(part || ':*', ' & ')
    into words
    from regexp_split_to_table(private.search_key(coalesce(filters ->> 'q', '')), '[^[:alnum:]]+') as part
   where part <> '';

  execute format(
    $query$
      with page as (
        select p.id, p.name, p.price, p.currency, p.country_code, p.city, p.category_id, p.shop_id,
               s.name as shop_name, p.created_at,
               (select jsonb_build_object('thumbnail', f.thumbnail_path, 'medium', f.medium_path,
                                          'width', f.width, 'height', f.height, 'color', f.dominant_color)
                  from public.product_photos f where f.product_id = p.id order by f.position limit 1) as photo,
               %1$s::text as key_value,
               row_number() over (order by %1$s %2$s, p.id %2$s) as rank
          from public.products p
          join public.shops s on s.id = p.shop_id
         where p.status = 'published'
           and ($1 is null or p.category_id = $1)
           and ($2 is null or p.country_code = $2)
           and ($3 = '' or p.city_key like $3 || '%%')
           and ($4 is null or p.currency = $4)
           and ($5 is null or p.price >= $5)
           and ($6 is null or p.price <= $6)
           and ($7 is null or p.search_vector @@ to_tsquery('simple', $7))
           and ($8 is null or p.shop_id = $8)
           and ($9 is null or (%1$s, p.id) %3$s ($9::%4$s, $10))
           and public.is_shop_active(p.shop_id)
         order by %1$s %2$s, p.id %2$s
         limit $11 + 1
      )
      select jsonb_build_object(
        'items', coalesce(
          (select jsonb_agg(to_jsonb(page) - 'rank' order by rank) from page where rank <= $11), '[]'::jsonb),
        'more', exists (select 1 from page where rank > $11)
      )
    $query$,
    key_column, direction, comparison, value_type
  )
  into result
  using
    (filters ->> 'category')::smallint,
    filters ->> 'country',
    city_prefix,
    filters ->> 'currency',
    (filters ->> 'min')::numeric,
    (filters ->> 'max')::numeric,
    words,
    (filters ->> 'shop')::uuid,
    after_value,
    after_id,
    size;

  return result;
end;
$$;

revoke all on function public.product_page(jsonb, integer, text, uuid) from public, anon, authenticated;
grant execute on function public.product_page(jsonb, integer, text, uuid) to anon, authenticated, service_role;

/** Un clic de plus vers WhatsApp pour un produit visible. Aucune trace de qui a cliqué. */
create or replace function public.count_whatsapp_click(p_product_id uuid)
returns void
language sql
set search_path = ''
as $$
  insert into public.product_clicks (product_id, whatsapp)
  select id, 1 from public.public_products where id = p_product_id
  on conflict (product_id) do update set whatsapp = public.product_clicks.whatsapp + 1;
$$;

/** Pour le vendeur : par produit de sa boutique, les conversations ouvertes et les clics. */
create or replace function public.product_interactions(p_shop_id uuid)
returns table (product_id uuid, conversations integer, whatsapp_clicks integer)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id,
         (select count(*) from public.conversations c
           where c.context_type = 'product' and c.context_id = p.id)::integer,
         coalesce((select k.whatsapp from public.product_clicks k where k.product_id = p.id), 0)
    from public.products p
    join public.shops s on s.id = p.shop_id
   where p.shop_id = p_shop_id and s.owner_id = (select auth.uid()) and p.status <> 'deleted'
   limit 100;
$$;

/**
 * De quoi parle chacune de ces conversations, pour l'une des deux personnes : le produit ou la
 * boutique, et si sa page est encore ouverte au public.
 */
create or replace function public.conversation_contexts(p_ids uuid[])
returns table (conversation_id uuid, context_type text, context_id uuid, label text, visible boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.context_type, c.context_id,
         case c.context_type
           when 'product' then (select p.name from public.products p where p.id = c.context_id and p.status <> 'deleted')
           else (select s.name from public.shops s where s.id = c.context_id and s.status <> 'closed')
         end,
         case c.context_type
           when 'product' then exists (select 1 from public.public_products v where v.id = c.context_id)
           else public.is_shop_active(c.context_id)
         end
    from public.conversations c
    join public.conversation_participants me on me.conversation_id = c.id and me.user_id = (select auth.uid())
   where c.id = any(p_ids[1:100]) and c.context_type is not null;
$$;

revoke all on function
  public.count_whatsapp_click(uuid), public.product_interactions(uuid), public.conversation_contexts(uuid[])
  from public, anon, authenticated;
grant execute on function public.count_whatsapp_click(uuid) to service_role;
grant execute on function public.product_interactions(uuid), public.conversation_contexts(uuid[])
  to authenticated, service_role;

-- Modération -----------------------------------------------------------------------

/**
 * Suspension ou rétablissement d'un produit par l'équipe, hors signalement. L'écran viendra avec
 * l'administration complète (Prompt 24) ; en attendant, voir docs/RUNBOOK.md.
 */
create or replace function public.moderate_product(p_actor_id uuid, p_product_id uuid, p_suspend boolean)
returns public.product_status
language plpgsql
set search_path = ''
as $$
declare
  outcome public.product_status;
begin
  if not coalesce(private.is_staff(p_actor_id), false) then
    raise exception 'réservé à l''équipe' using errcode = 'PL403';
  end if;
  update public.products
     set status = case when p_suspend then 'suspended'::public.product_status
                       else 'published'::public.product_status end
   where id = p_product_id and status in ('published', 'suspended', 'rejected')
  returning status into outcome;
  if outcome is null then
    raise exception 'produit introuvable' using errcode = 'PL404';
  end if;
  return outcome;
end;
$$;

revoke all on function public.moderate_product(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.moderate_product(uuid, uuid, boolean) to service_role;

-- Signalements : les mêmes fonctions qu'à la messagerie, avec les produits en plus.

/**
 * Signale un contenu. Signaler deux fois la même cible ne fait rien de plus. Pour un message
 * chiffré, `p_message_key` est la clé de ce seul message, que le serveur a vérifiée.
 */
create or replace function public.file_report(
  p_actor_id uuid,
  p_target_type public.report_target,
  p_target_id uuid,
  p_reason public.report_reason,
  p_message_key text default null
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  reportable boolean;
  sealed boolean := false;
begin
  perform private.assert_active(p_actor_id);

  -- On ne signale que ce qui est public, ou un message qu'on a reçu, et jamais le sien.
  reportable := case p_target_type
    when 'plantation' then exists (
      select 1 from public.plantations
       where id = p_target_id and status = 'approved' and user_id is distinct from p_actor_id)
    when 'comment' then exists (
      select 1 from public.comments c
        join public.plantations pl on pl.id = c.plantation_id and pl.status = 'approved'
       where c.id = p_target_id and c.status = 'visible' and c.user_id <> p_actor_id)
    when 'profile' then exists (
      select 1 from public.profiles
       where id = p_target_id and status = 'active' and id <> p_actor_id)
    when 'message' then exists (
      select 1 from public.messages m
        join public.conversation_participants p
          on p.conversation_id = m.conversation_id and p.user_id = p_actor_id
       where m.id = p_target_id and m.status = 'visible' and m.author_id <> p_actor_id)
    when 'product' then exists (
      select 1 from public.public_products v
        join public.shops s on s.id = v.shop_id
       where v.id = p_target_id and s.owner_id <> p_actor_id)
    else false
  end;
  if not reportable then
    raise exception 'contenu absent ou non signalable' using errcode = 'PL404';
  end if;

  if p_target_type = 'message' then
    select m.cipher_version is not null into sealed from public.messages m where m.id = p_target_id;
    if sealed and p_message_key is null then
      raise exception 'clé du message absente' using errcode = 'invalid_parameter_value';
    end if;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('report:' || p_actor_id, 0));
  if (select count(*) from public.reports
       where reporter_id = p_actor_id and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'plafond de signalements atteint' using errcode = 'PL429';
  end if;

  insert into public.reports (reporter_id, target_type, target_id, reason)
  values (p_actor_id, p_target_type, p_target_id, p_reason)
  on conflict (reporter_id, target_type, target_id) where status = 'open' do nothing;

  if sealed then
    insert into public.reported_message_keys (message_id, message_key)
    values (p_target_id, p_message_key)
    on conflict (message_id) do update set message_key = excluded.message_key;
  end if;
end;
$$;

/** Pour un produit : « hidden » le suspend, « removed » le refuse ; le vendeur est prévenu. */
create or replace function public.resolve_reports(
  p_actor_id uuid,
  p_target_type public.report_target,
  p_target_id uuid,
  p_action text
)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  author uuid;
  tree uuid;
  product uuid;
  closed integer := 0;
  report record;
begin
  if not coalesce(private.is_staff(p_actor_id), false) then
    raise exception 'réservé à la modération' using errcode = 'insufficient_privilege';
  end if;
  if p_action is null or p_action not in ('hidden', 'removed', 'warned', 'dismissed') then
    raise exception 'action inconnue' using errcode = 'invalid_parameter_value';
  end if;

  -- Verrou : deux personnes de l'équipe ne traitent pas la même cible à la fois.
  perform pg_advisory_xact_lock(hashtextextended('resolve:' || p_target_id, 0));
  if not exists (select 1 from public.reports
                  where target_type = p_target_type and target_id = p_target_id and status = 'open') then
    return 0;
  end if;

  if p_target_type = 'comment' then
    select user_id, plantation_id into author, tree from public.comments where id = p_target_id;
    if p_action in ('hidden', 'removed') then
      update public.comments
         set status = case p_action when 'hidden' then 'hidden'::public.comment_status
                                    else 'deleted'::public.comment_status end
       where id = p_target_id;
    end if;
  elsif p_target_type = 'message' then
    select author_id into author from public.messages where id = p_target_id;
    if p_action in ('hidden', 'removed') then
      update public.messages
         set status = case p_action when 'hidden' then 'hidden'::public.message_status
                                    else 'removed'::public.message_status end
       where id = p_target_id;
    end if;
  elsif p_target_type = 'plantation' then
    select user_id, id into author, tree from public.plantations where id = p_target_id;
    if p_action = 'hidden' then
      perform set_config('plantelemonde.actor_id', p_actor_id::text, true);
      update public.plantations
         set status = 'flagged', approved_at = null, approved_by = null
       where id = p_target_id and status = 'approved';
    end if;
  elsif p_target_type = 'product' then
    select s.owner_id, p.id into author, product
      from public.products p join public.shops s on s.id = p.shop_id
     where p.id = p_target_id and p.status <> 'deleted';
    if p_action in ('hidden', 'removed') then
      update public.products
         set status = case p_action when 'hidden' then 'suspended'::public.product_status
                                    else 'rejected'::public.product_status end
       where id = p_target_id and status <> 'deleted';
    end if;
  elsif p_target_type = 'profile' then
    author := p_target_id;
    if p_action in ('hidden', 'removed') then
      raise exception 'un compte se suspend depuis sa fiche' using errcode = 'invalid_parameter_value';
    end if;
  end if;

  if p_action <> 'dismissed' and author is not null and author <> p_actor_id then
    perform private.notify(author, 'moderation.warning',
      jsonb_strip_nulls(jsonb_build_object(
        'plantation_id', tree, 'product_id', product, 'action', p_action, 'target', p_target_type)),
      'warning:' || p_target_id || ':' || p_action);
  end if;

  for report in
    update public.reports
       set status = case p_action when 'dismissed' then 'dismissed'::public.report_status
                                  else 'resolved'::public.report_status end,
           resolution = p_action,
           handled_by = p_actor_id,
           handled_at = now()
     where target_type = p_target_type and target_id = p_target_id and status = 'open'
    returning id, reporter_id
  loop
    closed := closed + 1;
    if report.reporter_id <> p_actor_id then
      perform private.notify(report.reporter_id, 'report.handled',
        jsonb_build_object('action', p_action), 'report:' || report.id);
    end if;
  end loop;
  return closed;
end;
$$;

-- Photos : lecture publique, écriture par le serveur seul, déjà ré-encodées.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-photos', 'product-photos', true, 1048576, array['image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
