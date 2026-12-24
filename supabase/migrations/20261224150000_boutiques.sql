-- Marketplace A (Prompt 22) : les boutiques et leurs abonnements mensuels.
--
-- Une boutique s'ouvre en brouillon, puis devient active quand le serveur a vérifié le paiement
-- auprès de SasPay. La vérité sur son ouverture est toujours la date d'expiration, lue au moment
-- de la question (is_shop_active) : la tâche planifiée ne fait que mettre les statuts à jour.
--
-- Le propriétaire crée sa boutique et en corrige les informations ; il n'écrit jamais ni son
-- statut, ni ses abonnements. Les paiements passent par la même table que les dons.

do $$ begin
  create type public.shop_status as enum ('draft', 'active', 'suspended', 'closed');
exception when duplicate_object then null;
end; $$;

do $$ begin
  create type public.shop_suspension as enum ('expired', 'moderation');
exception when duplicate_object then null;
end; $$;

do $$ begin
  create type public.subscription_status as enum ('pending', 'active', 'expired', 'cancelled');
exception when duplicate_object then null;
end; $$;

-- Tables ----------------------------------------------------------------------

create table if not exists public.shops (
  id uuid primary key default gen_random_uuid(),
  -- Vide après la suppression du compte : la boutique est alors fermée et vidée de son contenu.
  owner_id uuid default auth.uid() references public.profiles (id) on delete set null,
  name text not null check (char_length(name) between 2 and 80),
  address text not null check (char_length(address) between 2 and 200),
  country_code text not null references public.countries (code),
  city text not null check (char_length(city) between 1 and 120),
  -- La ville sans accents, majuscules ni ponctuation : « Dakar » et « DAKAR » sont la même.
  city_key text not null default '' check (city_key <> ''),
  phone text check (phone ~ '^\+[1-9][0-9]{6,14}$'),
  description text not null check (char_length(description) between 1 and 1000),
  logo_path text check (char_length(logo_path) <= 200),
  status public.shop_status not null default 'draft',
  suspension_reason public.shop_suspension,
  -- Première activation : à partir d'elle, son propriétaire est vendeur.
  activated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((status = 'suspended') = (suspension_reason is not null)),
  check (status = 'closed' or phone is not null)
);

-- Une boutique par localité et par personne.
create unique index if not exists shops_owner_locality_unique
  on public.shops (owner_id, country_code, city_key) where status <> 'closed';
create index if not exists shops_owner_idx on public.shops (owner_id, created_at desc, id desc);
create index if not exists shops_status_idx on public.shops (status);
create index if not exists shops_country_idx on public.shops (country_code);

create table if not exists public.shop_subscriptions (
  id uuid primary key default gen_random_uuid(),
  -- Une pièce comptable : la boutique qui a un abonnement ne s'efface pas.
  shop_id uuid not null references public.shops (id) on delete restrict,
  tx_ref text not null unique check (tx_ref ~ '^SUB-[A-Z0-9]{16}$'),
  status public.subscription_status not null default 'pending',
  amount_minor bigint not null check (amount_minor > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  period_start timestamptz,
  expires_at timestamptz,
  confirmed_at timestamptz,
  -- Rappels de renouvellement déjà envoyés pour cette période.
  reminded_week_at timestamptz,
  reminded_day_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((period_start is null) = (expires_at is null)),
  check ((status in ('active', 'expired')) = (period_start is not null)),
  check (expires_at > period_start)
);

create index if not exists shop_subscriptions_shop_idx
  on public.shop_subscriptions (shop_id, created_at desc, id desc);
create index if not exists shop_subscriptions_coverage_idx
  on public.shop_subscriptions (shop_id, expires_at desc) where status = 'active';
create index if not exists shop_subscriptions_expiry_idx
  on public.shop_subscriptions (expires_at) where status = 'active';

-- Les paiements d'abonnement rejoignent ceux des dons : un seul journal, un seul webhook.
alter table public.payment_transactions
  add column if not exists subscription_id uuid references public.shop_subscriptions (id) on delete restrict;
create index if not exists payment_transactions_subscription_idx
  on public.payment_transactions (subscription_id) where subscription_id is not null;
alter table public.payment_transactions drop constraint if exists payment_transactions_parent;
alter table public.payment_transactions add constraint payment_transactions_parent check (
  (kind = 'donation' and donation_id is not null and subscription_id is null)
  or (kind = 'subscription' and subscription_id is not null and donation_id is null)
);

drop trigger if exists shop_subscriptions_updated_at on public.shop_subscriptions;
create trigger shop_subscriptions_updated_at before update on public.shop_subscriptions
  for each row execute function private.set_updated_at();

-- Règles des boutiques ----------------------------------------------------------

-- « Saint-Louis », « saint louis » et « SAINTLOUIS » sont la même ville : seuls comptent les lettres
-- et les chiffres, sans leurs accents.
create or replace function private.locality_key(p_city text)
returns text
language sql
immutable
set search_path = ''
as $$
  select regexp_replace(lower(normalize(p_city, NFD)), '[^[:alnum:]]+', '', 'g');
$$;

/** Clé de localité, cinq boutiques au plus, et ce qui reste d'une boutique sans propriétaire. */
create or replace function private.shops_derive()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if old.status = 'closed' and new.status <> 'closed' then
      raise exception 'une boutique fermée le reste' using errcode = 'PL409';
    end if;
    if new.owner_id is null and old.owner_id is not null then
      -- Compte supprimé : il ne reste que ce que la comptabilité demande.
      new.status := 'closed';
      new.suspension_reason := null;
      new.name := 'Boutique fermée';
      new.address := 'Compte supprimé';
      new.description := 'Compte supprimé';
      new.phone := null;
      new.logo_path := null;
    end if;
  end if;

  new.city_key := private.locality_key(new.city);

  -- Une écriture au nom d'un autre est laissée à la RLS : le compte de ses boutiques ne se
  -- devine pas par les messages d'erreur.
  if new.owner_id is not null and new.status <> 'closed'
     and ((select auth.uid()) is null or new.owner_id = (select auth.uid()))
     and (tg_op = 'INSERT'
          or new.city_key is distinct from old.city_key
          or new.country_code is distinct from old.country_code) then
    -- Deux ouvertures en même temps ne passent pas la limite à deux.
    perform pg_advisory_xact_lock(hashtextextended('shops:' || new.owner_id::text, 0));
    if tg_op = 'INSERT' and (
      select count(*) from public.shops where owner_id = new.owner_id and status <> 'closed'
    ) >= 5 then
      raise exception 'cinq boutiques au maximum' using errcode = 'PLS01';
    end if;
    if exists (
      select 1 from public.shops
       where owner_id = new.owner_id and status <> 'closed' and id <> new.id
         and country_code = new.country_code and city_key = new.city_key
    ) then
      raise exception 'une boutique existe déjà dans cette localité' using errcode = 'PLS02';
    end if;
  end if;
  return new;
end;
$$;

/**
 * Le rôle de vendeur suit les boutiques : donné à la première activation, retiré quand la
 * personne ferme la dernière boutique qui a été active. Une boutique expirée ou suspendue ne le
 * retire pas : elle peut reprendre.
 */
create or replace function private.shops_follow_up()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'closed' then
    update public.shop_subscriptions set status = 'cancelled' where shop_id = new.id and status = 'pending';
  end if;
  if new.owner_id is null then
    return null;
  end if;

  if new.activated_at is not null and new.status <> 'closed' then
    insert into public.user_roles (user_id, role) values (new.owner_id, 'seller') on conflict do nothing;
  elsif new.status = 'closed' and not exists (
    select 1 from public.shops
     where owner_id = new.owner_id and status <> 'closed' and activated_at is not null
  ) then
    delete from public.user_roles where user_id = new.owner_id and role = 'seller';
  end if;
  return null;
end;
$$;

revoke all on function private.locality_key(text), private.shops_derive(), private.shops_follow_up() from public;
grant execute on function private.locality_key(text) to authenticated, service_role;

drop trigger if exists shops_20_derive on public.shops;
create trigger shops_20_derive before insert or update on public.shops
  for each row execute function private.shops_derive();
drop trigger if exists shops_90_updated_at on public.shops;
create trigger shops_90_updated_at before update on public.shops
  for each row execute function private.set_updated_at();
drop trigger if exists shops_follow_up on public.shops;
create trigger shops_follow_up after insert or update of status, activated_at on public.shops
  for each row execute function private.shops_follow_up();

-- Questions posées à la base ----------------------------------------------------

/** Peut-on ouvrir une boutique : compte actif et au moins un arbre approuvé. */
create or replace function public.can_open_shop(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    -- Chacun ne pose la question que pour soi ; le serveur et l'équipe, pour tout le monde.
    ((select auth.uid()) is null
      or (select auth.uid()) = p_user_id
      or private.is_staff((select auth.uid())))
    and private.is_active_user(p_user_id)
    and exists (select 1 from public.plantations p where p.user_id = p_user_id and p.status = 'approved'),
    false
  );
$$;

/**
 * La boutique est-elle ouverte au public, à cet instant ? Il faut un abonnement qui couvre
 * « maintenant », un propriétaire actif, ni fermeture ni suspension par la modération.
 */
create or replace function public.is_shop_active(p_shop_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.shops s
     where s.id = p_shop_id
       and s.status <> 'closed'
       and s.suspension_reason is distinct from 'moderation'
       and private.is_active_user(s.owner_id)
       and exists (
         select 1 from public.shop_subscriptions b
          where b.shop_id = s.id and b.status = 'active'
            and b.period_start <= now() and now() < b.expires_at
       )
  );
$$;

-- Droits : défaut = refus ------------------------------------------------------

alter table public.shops enable row level security;
alter table public.shop_subscriptions enable row level security;

revoke all on public.shops, public.shop_subscriptions from anon, authenticated, service_role;

grant select on public.shops, public.shop_subscriptions to authenticated;
-- Ni statut, ni propriétaire après coup, ni logo (ré-encodé par le serveur).
grant insert (owner_id, name, address, country_code, city, phone, description) on public.shops to authenticated;
grant update (name, address, country_code, city, phone, description) on public.shops to authenticated;
grant select, insert, update on public.shops, public.shop_subscriptions to service_role;
-- Pour annuler une création dont le logo n'a pas pu être déposé. Une boutique qui a un abonnement
-- ne s'efface pas (clé étrangère « on delete restrict »).
grant delete on public.shops to service_role;

drop policy if exists shops_select_own on public.shops;
create policy shops_select_own on public.shops
  for select to authenticated using (owner_id = (select auth.uid()));
drop policy if exists shops_select_staff on public.shops;
create policy shops_select_staff on public.shops
  for select to authenticated using ((select private.is_staff((select auth.uid()))));
drop policy if exists shops_insert_own on public.shops;
create policy shops_insert_own on public.shops
  for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and status = 'draft'
    and (select public.can_open_shop((select auth.uid())))
  );
drop policy if exists shops_update_own on public.shops;
create policy shops_update_own on public.shops
  for update to authenticated
  using (
    owner_id = (select auth.uid())
    and status <> 'closed'
    and (select private.is_active_user((select auth.uid())))
  )
  with check (owner_id = (select auth.uid()));

-- Les abonnements : leur propriétaire, et les administrateurs pour la comptabilité.
drop policy if exists shop_subscriptions_select_own on public.shop_subscriptions;
create policy shop_subscriptions_select_own on public.shop_subscriptions
  for select to authenticated using (
    exists (
      select 1 from public.shops s
       where s.id = shop_subscriptions.shop_id and s.owner_id = (select auth.uid())
    )
  );
drop policy if exists shop_subscriptions_select_admin on public.shop_subscriptions;
create policy shop_subscriptions_select_admin on public.shop_subscriptions
  for select to authenticated using ((select private.is_admin((select auth.uid()))));

-- Ce que le public voit : les boutiques ouvertes à cet instant, et leurs seules colonnes utiles.
create or replace view public.public_shops
with (security_barrier = true)
as
  select id, name, address, country_code, city, phone, description, logo_path
    from public.shops
   where public.is_shop_active(id);

revoke all on public.public_shops from anon, authenticated;
grant select on public.public_shops to anon, authenticated, service_role;

-- Une fonction appelée par une vue l'est avec les droits du visiteur.
revoke all on function public.can_open_shop(uuid), public.is_shop_active(uuid) from public, anon, authenticated;
grant execute on function public.can_open_shop(uuid) to authenticated, service_role;
grant execute on function public.is_shop_active(uuid) to anon, authenticated, service_role;

-- Paiement et expiration, réservés au serveur ------------------------------------

/**
 * La ligne du journal qui correspond à cette transaction de SasPay, pour un don ou un
 * abonnement : retrouvée, rattachée à l'ouverture encore libre, ou créée pour une nouvelle
 * tentative. Vide si la transaction appartient à un autre paiement.
 */
create or replace function private.claim_payment(
  p_donation_id uuid,
  p_subscription_id uuid,
  p_tx_ref text,
  p_transaction_id text,
  p_amount_minor bigint,
  p_currency text
)
returns public.payment_transactions
language plpgsql
set search_path = ''
as $$
declare
  payment public.payment_transactions;
begin
  select * into payment from public.payment_transactions
   where provider = 'saspay' and provider_transaction_id = p_transaction_id;
  if found then
    if payment.donation_id is distinct from p_donation_id
       or payment.subscription_id is distinct from p_subscription_id then
      return null;
    end if;
    return payment;
  end if;

  update public.payment_transactions set provider_transaction_id = p_transaction_id
   where id = (
     select id from public.payment_transactions
      where (donation_id = p_donation_id or subscription_id = p_subscription_id)
        and provider_transaction_id is null
      order by created_at limit 1
   )
  returning * into payment;
  if found then
    return payment;
  end if;

  insert into public.payment_transactions
    (kind, donation_id, subscription_id, tx_ref, provider_session_id, provider_transaction_id,
     expected_amount_minor, currency)
  values (
    case when p_donation_id is null then 'subscription' else 'donation' end::public.payment_kind,
    p_donation_id, p_subscription_id, p_tx_ref,
    (select provider_session_id from public.payment_transactions
      where donation_id = p_donation_id or subscription_id = p_subscription_id limit 1),
    p_transaction_id, p_amount_minor, p_currency
  )
  returning * into payment;
  return payment;
end;
$$;

revoke all on function private.claim_payment(uuid, uuid, text, text, bigint, text) from public;
grant execute on function private.claim_payment(uuid, uuid, text, text, bigint, text) to service_role;

/**
 * La même fonction que la migration « dons payés dans une autre devise », qui confie maintenant
 * à claim_payment la recherche de la ligne du journal. Rien d'autre ne change.
 */
create or replace function public.settle_donation(
  p_tx_ref text,
  p_transaction_id text,
  p_status text,
  p_amount_minor bigint,
  p_currency text,
  p_method text,
  p_payload jsonb,
  p_converted boolean default false
)
returns text
language plpgsql
set search_path = ''
as $$
declare
  gift public.donations;
  payment public.payment_transactions;
  -- Une conversion vérifiée reste bornée aux deux devises proposées.
  converted boolean := coalesce(p_converted and p_amount_minor > 0 and p_currency in ('XOF', 'USD'), false);
begin
  select * into gift from public.donations where tx_ref = p_tx_ref for update;
  if not found then
    return 'unknown';
  end if;

  payment := private.claim_payment(gift.id, null, gift.tx_ref, p_transaction_id, gift.amount_minor, gift.currency);
  if payment.id is null then
    return 'unknown';
  end if;

  if p_status in ('FAILED', 'CANCELLED') then
    if payment.status <> 'pending' then
      return 'unchanged';
    end if;
    update public.payment_transactions set status = 'failed', method = p_method, payload = p_payload
     where id = payment.id;
    if gift.status <> 'pending' then
      return 'unchanged';
    end if;
    update public.donations set status = 'failed' where id = gift.id;
    return 'failed';
  end if;

  if p_status <> 'SUCCESS' then
    return 'pending';
  end if;

  -- Une transaction déjà jugée ne change plus de verdict.
  if payment.status in ('succeeded', 'anomaly') then
    return 'unchanged';
  end if;

  if not converted
     and (p_amount_minor is distinct from gift.amount_minor or p_currency is distinct from gift.currency) then
    update public.payment_transactions
       set status = 'anomaly', confirmed_amount_minor = p_amount_minor, method = p_method, payload = p_payload
     where id = payment.id;
    if gift.status in ('pending', 'failed') then
      update public.donations set status = 'anomaly' where id = gift.id;
    end if;
    return 'anomaly';
  end if;

  if gift.status in ('succeeded', 'refunded') then
    -- De l'argent reçu deux fois pour le même don : à rembourser à la main, sans second reçu.
    update public.payment_transactions
       set status = 'anomaly', confirmed_amount_minor = p_amount_minor, method = p_method, payload = p_payload
     where id = payment.id;
    return 'duplicate_payment';
  end if;

  update public.payment_transactions
     set status = 'succeeded', confirmed_amount_minor = p_amount_minor, method = p_method, payload = p_payload
   where id = payment.id;
  -- Sans conversion, ces montants sont déjà ceux du don.
  update public.donations
     set status = 'succeeded', confirmed_at = now(), amount_minor = p_amount_minor, currency = p_currency
   where id = gift.id;

  -- Numéros de reçu à la suite, sans trou : un seul reçu s'écrit à la fois.
  perform pg_advisory_xact_lock(hashtextextended('receipt_number', 0));
  insert into public.receipts (donation_id, number, amount_minor, currency)
  values (gift.id, coalesce((select max(number) from public.receipts), 0) + 1, p_amount_minor, p_currency);

  return 'succeeded';
end;
$$;

/** Un mois après, compté en temps universel : le 31 janvier donne le 28 ou le 29 février. */
create or replace function private.add_month(p_from timestamptz)
returns timestamptz
language sql
immutable
set search_path = ''
as $$
  select ((p_from at time zone 'UTC') + interval '1 month') at time zone 'UTC';
$$;

revoke all on function private.add_month(timestamptz) from public;
grant execute on function private.add_month(timestamptz) to service_role;

/**
 * Applique à un abonnement ce que la vérification auprès de SasPay a répondu. Un paiement fait
 * avant l'échéance ajoute un mois après la période en cours. Résultats : ceux de settle_donation,
 * plus 'closed_shop' (argent reçu pour une boutique fermée, à rembourser).
 */
create or replace function public.settle_subscription(
  p_tx_ref text,
  p_transaction_id text,
  p_status text,
  p_amount_minor bigint,
  p_currency text,
  p_method text,
  p_payload jsonb,
  p_converted boolean default false
)
returns text
language plpgsql
set search_path = ''
as $$
declare
  bought public.shop_subscriptions;
  shop public.shops;
  payment public.payment_transactions;
  converted boolean := coalesce(p_converted and p_amount_minor > 0 and p_currency in ('XOF', 'USD'), false);
  starts timestamptz;
begin
  select * into bought from public.shop_subscriptions where tx_ref = p_tx_ref for update;
  if not found then
    return 'unknown';
  end if;
  -- Le verrou de la boutique met à la file deux renouvellements confirmés en même temps.
  select * into shop from public.shops where id = bought.shop_id for update;

  payment := private.claim_payment(null, bought.id, bought.tx_ref, p_transaction_id, bought.amount_minor, bought.currency);
  if payment.id is null then
    return 'unknown';
  end if;

  if p_status in ('FAILED', 'CANCELLED') then
    if payment.status <> 'pending' then
      return 'unchanged';
    end if;
    update public.payment_transactions set status = 'failed', method = p_method, payload = p_payload
     where id = payment.id;
    if bought.status <> 'pending' then
      return 'unchanged';
    end if;
    update public.shop_subscriptions set status = 'cancelled' where id = bought.id;
    return 'failed';
  end if;

  if p_status <> 'SUCCESS' then
    return 'pending';
  end if;
  if payment.status in ('succeeded', 'anomaly') then
    return 'unchanged';
  end if;

  if (not converted
      and (p_amount_minor is distinct from bought.amount_minor or p_currency is distinct from bought.currency))
     or bought.status in ('active', 'expired')
     or shop.status = 'closed' then
    update public.payment_transactions
       set status = 'anomaly', confirmed_amount_minor = p_amount_minor, method = p_method, payload = p_payload
     where id = payment.id;
    -- Déjà payé : un second paiement pour le même mois, à rembourser à la main.
    if bought.status in ('active', 'expired') then
      return 'duplicate_payment';
    end if;
    update public.shop_subscriptions set status = 'cancelled' where id = bought.id;
    return case when shop.status = 'closed' then 'closed_shop' else 'anomaly' end;
  end if;

  update public.payment_transactions
     set status = 'succeeded', confirmed_amount_minor = p_amount_minor, method = p_method, payload = p_payload
   where id = payment.id;

  -- greatest ignore le vide : sans période en cours, le mois commence maintenant.
  select greatest(now(), max(expires_at)) into starts
    from public.shop_subscriptions where shop_id = shop.id and status = 'active';
  update public.shop_subscriptions
     set status = 'active', period_start = starts, expires_at = private.add_month(starts),
         confirmed_at = now(), amount_minor = p_amount_minor, currency = p_currency
   where id = bought.id;

  -- Une suspension par la modération ne se rachète pas.
  update public.shops
     set status = 'active', suspension_reason = null, activated_at = coalesce(activated_at, now())
   where id = shop.id and suspension_reason is distinct from 'moderation';

  return 'succeeded';
end;
$$;

/**
 * Met les statuts en accord avec les dates : abonnements échus, paiements abandonnés depuis deux
 * jours, boutiques à suspendre. Rend le nombre de boutiques suspendues.
 */
create or replace function public.expire_subscriptions()
returns integer
language plpgsql
set search_path = ''
as $$
declare
  suspended integer;
begin
  update public.shop_subscriptions set status = 'expired' where status = 'active' and expires_at <= now();
  update public.shop_subscriptions set status = 'cancelled'
   where status = 'pending' and created_at < now() - interval '48 hours';

  update public.shops s set status = 'suspended', suspension_reason = 'expired'
   where s.status = 'active'
     and not exists (
       select 1 from public.shop_subscriptions b
        where b.shop_id = s.id and b.status = 'active' and b.expires_at > now()
     );
  get diagnostics suspended = row_count;
  return suspended;
end;
$$;

/**
 * Rappels à envoyer : une semaine puis un jour avant la fin de la dernière période payée. Une
 * boutique déjà renouvelée n'en reçoit pas. La tâche ne passe qu'une fois par jour, à une heure
 * près : le rappel de la veille part dès 36 heures avant, pour qu'aucune échéance ne lui échappe.
 */
create or replace function public.due_subscription_reminders(p_limit integer default 200)
returns table (
  subscription_id uuid, shop_id uuid, shop_name text, email text, locale text,
  expires_at timestamptz, kind text
)
language sql
stable
security definer
set search_path = ''
as $$
  select b.id, s.id, s.name, u.email::text, p.locale, b.expires_at,
         case when b.expires_at <= now() + interval '36 hours' then 'day' else 'week' end
    from public.shops s
    join public.profiles p on p.id = s.owner_id and p.status = 'active'
    join auth.users u on u.id = s.owner_id
    cross join lateral (
      select x.* from public.shop_subscriptions x
       where x.shop_id = s.id and x.status = 'active'
       order by x.expires_at desc limit 1
    ) b
   where s.status <> 'closed'
     and s.suspension_reason is distinct from 'moderation'
     and b.expires_at > now() and b.expires_at <= now() + interval '7 days'
     and case when b.expires_at <= now() + interval '36 hours' then b.reminded_day_at is null
              else b.reminded_week_at is null end
   order by b.expires_at
   limit least(greatest(p_limit, 1), 500);
$$;

/**
 * Suspension ou rétablissement d'une boutique par l'équipe. L'écran viendra avec
 * l'administration complète (Prompt 24) ; en attendant, voir docs/RUNBOOK.md.
 */
create or replace function public.moderate_shop(p_actor_id uuid, p_shop_id uuid, p_suspend boolean)
returns public.shop_status
language plpgsql
set search_path = ''
as $$
declare
  shop public.shops;
  outcome public.shop_status;
begin
  if not private.is_staff(p_actor_id) then
    raise exception 'réservé à l''équipe' using errcode = 'PL403';
  end if;
  select * into shop from public.shops where id = p_shop_id for update;
  if not found or shop.status = 'closed' then
    raise exception 'boutique introuvable' using errcode = 'PL404';
  end if;

  if p_suspend then
    update public.shops set status = 'suspended', suspension_reason = 'moderation' where id = shop.id;
    return 'suspended';
  end if;
  if shop.suspension_reason is distinct from 'moderation' then
    return shop.status;
  end if;

  outcome := case
    when exists (
      select 1 from public.shop_subscriptions b
       where b.shop_id = shop.id and b.status = 'active' and b.expires_at > now()
    ) then 'active'
    when shop.activated_at is null then 'draft'
    else 'suspended'
  end;
  update public.shops
     set status = outcome,
         suspension_reason = case when outcome = 'suspended' then 'expired'::public.shop_suspension end,
         activated_at = case when outcome = 'active' then coalesce(activated_at, now()) else activated_at end
   where id = shop.id;
  return outcome;
end;
$$;

revoke all on function
  public.settle_subscription(text, text, text, bigint, text, text, jsonb, boolean),
  public.expire_subscriptions(),
  public.due_subscription_reminders(integer),
  public.moderate_shop(uuid, uuid, boolean)
  from public, anon, authenticated;
grant execute on function
  public.settle_subscription(text, text, text, bigint, text, text, jsonb, boolean),
  public.expire_subscriptions(),
  public.due_subscription_reminders(integer),
  public.moderate_shop(uuid, uuid, boolean)
  to service_role;

-- Logos : lecture publique, écriture par le serveur seul.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('shop-logos', 'shop-logos', true, 524288, array['image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
