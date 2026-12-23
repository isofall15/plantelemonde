-- Dons et paiements (Prompt 21).
--
-- Rien ne s'écrit depuis le navigateur : les rôles anon et authenticated n'ont aucun droit
-- d'écriture. Le serveur seul crée un don, et seule une vérification faite par lui auprès de SasPay
-- le confirme, dans la fonction settle_donation. Elle verrouille la ligne du don : un même événement
-- reçu dix fois, ou deux événements en même temps, ne produisent qu'un reçu.
--
-- Les montants sont en centièmes de l'unité, quelle que soit la devise : des entiers, jamais de
-- virgule flottante.

do $$ begin
  create type public.donation_status as enum ('pending', 'succeeded', 'failed', 'refunded', 'anomaly');
exception when duplicate_object then null;
end; $$;

do $$ begin
  create type public.payment_kind as enum ('donation', 'subscription');
exception when duplicate_object then null;
end; $$;

do $$ begin
  create type public.payment_status as enum ('pending', 'succeeded', 'failed', 'anomaly');
exception when duplicate_object then null;
end; $$;

-- Tables ----------------------------------------------------------------------

create table if not exists public.donations (
  id uuid primary key default gen_random_uuid(),
  -- La pièce comptable survit à la suppression du compte.
  user_id uuid references public.profiles (id) on delete set null,
  donor_name text not null check (char_length(donor_name) between 1 and 120),
  donor_email text not null check (char_length(donor_email) between 3 and 254),
  -- Langue des écrans au moment du don : celle du lien envoyé par e-mail.
  locale text not null check (locale ~ '^[a-z]{2}$'),
  amount_minor bigint not null check (amount_minor > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  status public.donation_status not null default 'pending',
  tx_ref text not null unique check (tx_ref ~ '^DON-[A-Z0-9]{16}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  confirmed_at timestamptz
);

create index if not exists donations_user_idx
  on public.donations (user_id, created_at desc, id desc) where user_id is not null;
-- Rattacher un paiement annoncé à un don encore ouvert.
create index if not exists donations_open_idx
  on public.donations (created_at desc) where status in ('pending', 'failed');
create index if not exists donations_status_idx on public.donations (status, created_at desc);

create table if not exists public.payment_transactions (
  id uuid primary key default gen_random_uuid(),
  kind public.payment_kind not null default 'donation',
  donation_id uuid references public.donations (id) on delete restrict,
  tx_ref text not null check (char_length(tx_ref) between 1 and 64),
  provider text not null default 'saspay' check (provider = 'saspay'),
  -- Page de paiement ouverte chez le prestataire.
  provider_session_id text check (char_length(provider_session_id) between 1 and 100),
  -- Connu quand la personne a lancé un paiement. Une nouvelle tentative en ouvre un autre.
  provider_transaction_id text check (char_length(provider_transaction_id) between 1 and 100),
  method text check (char_length(method) <= 40),
  expected_amount_minor bigint not null check (expected_amount_minor > 0),
  confirmed_amount_minor bigint,
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  status public.payment_status not null default 'pending',
  -- Réponse de vérification expurgée : ni numéro de téléphone, ni nom, ni adresse.
  payload jsonb not null default '{}'::jsonb check (
    jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 8192
  ),
  -- Dernière interrogation du prestataire depuis la page de retour, pour l'espacer.
  checked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Contre le double traitement : une transaction du prestataire n'entre qu'une fois.
create unique index if not exists payment_transactions_provider_unique
  on public.payment_transactions (provider, provider_transaction_id)
  where provider_transaction_id is not null;
create index if not exists payment_transactions_donation_idx on public.payment_transactions (donation_id);
create index if not exists payment_transactions_session_idx
  on public.payment_transactions (provider, provider_session_id);

create table if not exists public.receipts (
  id uuid primary key default gen_random_uuid(),
  donation_id uuid not null unique references public.donations (id) on delete restrict,
  number bigint not null unique check (number > 0),
  amount_minor bigint not null check (amount_minor > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  issued_at timestamptz not null default now(),
  emailed_at timestamptz
);

drop trigger if exists donations_updated_at on public.donations;
create trigger donations_updated_at before update on public.donations
  for each row execute function private.set_updated_at();
drop trigger if exists payment_transactions_updated_at on public.payment_transactions;
create trigger payment_transactions_updated_at before update on public.payment_transactions
  for each row execute function private.set_updated_at();

-- Droits : défaut = refus ------------------------------------------------------

alter table public.donations enable row level security;
alter table public.payment_transactions enable row level security;
alter table public.receipts enable row level security;

revoke all on public.donations, public.payment_transactions, public.receipts
  from anon, authenticated, service_role;

grant select on public.donations, public.payment_transactions, public.receipts to authenticated;
grant select, insert, update on public.donations, public.payment_transactions, public.receipts
  to service_role;

-- Un donateur connecté lit ses dons et ses reçus. La lecture de l'ensemble est réservée aux
-- administrateurs ; les transactions ne sont lues que par eux.
drop policy if exists donations_select_own on public.donations;
create policy donations_select_own on public.donations
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists donations_select_admin on public.donations;
create policy donations_select_admin on public.donations
  for select to authenticated using ((select private.is_admin((select auth.uid()))));

drop policy if exists payment_transactions_select_admin on public.payment_transactions;
create policy payment_transactions_select_admin on public.payment_transactions
  for select to authenticated using ((select private.is_admin((select auth.uid()))));

drop policy if exists receipts_select_own on public.receipts;
create policy receipts_select_own on public.receipts
  for select to authenticated using (
    exists (
      select 1 from public.donations d
       where d.id = receipts.donation_id and d.user_id = (select auth.uid())
    )
  );
drop policy if exists receipts_select_admin on public.receipts;
create policy receipts_select_admin on public.receipts
  for select to authenticated using ((select private.is_admin((select auth.uid()))));

-- Confirmation -----------------------------------------------------------------

/**
 * Applique à un don ce que la vérification auprès de SasPay a répondu. Appelée par le serveur
 * seulement, avec des valeurs qu'il a lues lui-même chez le prestataire.
 *
 * Résultat : 'succeeded' (première confirmation, un reçu est créé), 'failed', 'anomaly' (montant ou
 * devise différents : aucun reçu), 'duplicate_payment' (un deuxième paiement réussi pour un don déjà
 * confirmé), 'pending', 'unchanged' (déjà traité) ou 'unknown' (don inconnu).
 */
create or replace function public.settle_donation(
  p_tx_ref text,
  p_transaction_id text,
  p_status text,
  p_amount_minor bigint,
  p_currency text,
  p_method text,
  p_payload jsonb
)
returns text
language plpgsql
set search_path = ''
as $$
declare
  gift public.donations;
  payment public.payment_transactions;
begin
  select * into gift from public.donations where tx_ref = p_tx_ref for update;
  if not found then
    return 'unknown';
  end if;

  select * into payment from public.payment_transactions
   where provider = 'saspay' and provider_transaction_id = p_transaction_id;
  if found then
    if payment.donation_id is distinct from gift.id then
      return 'unknown';
    end if;
  else
    update public.payment_transactions set provider_transaction_id = p_transaction_id
     where id = (
       select id from public.payment_transactions
        where donation_id = gift.id and provider_transaction_id is null
        order by created_at limit 1
     )
    returning * into payment;
    if not found then
      insert into public.payment_transactions
        (donation_id, tx_ref, provider_session_id, provider_transaction_id, expected_amount_minor, currency)
      values (
        gift.id, gift.tx_ref,
        (select provider_session_id from public.payment_transactions where donation_id = gift.id limit 1),
        p_transaction_id, gift.amount_minor, gift.currency
      )
      returning * into payment;
    end if;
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

  if p_amount_minor is distinct from gift.amount_minor or p_currency is distinct from gift.currency then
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
  update public.donations set status = 'succeeded', confirmed_at = now() where id = gift.id;

  -- Numéros de reçu à la suite, sans trou : un seul reçu s'écrit à la fois.
  perform pg_advisory_xact_lock(hashtextextended('receipt_number', 0));
  insert into public.receipts (donation_id, number, amount_minor, currency)
  values (gift.id, coalesce((select max(number) from public.receipts), 0) + 1, gift.amount_minor, gift.currency);

  return 'succeeded';
end;
$$;

revoke all on function public.settle_donation(text, text, text, bigint, text, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.settle_donation(text, text, text, bigint, text, text, jsonb)
  to service_role;
