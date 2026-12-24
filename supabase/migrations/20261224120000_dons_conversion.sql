-- Dons payés dans une autre devise que celle choisie sur le site.
--
-- La page de paiement de SasPay laisse changer de moyen : la carte se paie en dollars, le Mobile
-- Money en francs, et SasPay convertit. Le serveur vérifie que la conversion vient bien de la page
-- ouverte pour ce don, puis le signale par p_converted. Le don et son reçu portent alors ce qui a
-- été réellement payé ; le choix d'origine reste dans payment_transactions (expected_amount_minor,
-- currency).

drop function if exists public.settle_donation(text, text, text, bigint, text, text, jsonb);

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

revoke all on function public.settle_donation(text, text, text, bigint, text, text, jsonb, boolean)
  from public, anon, authenticated;
grant execute on function public.settle_donation(text, text, text, bigint, text, text, jsonb, boolean)
  to service_role;
