-- Inscription en attente de confirmation (Prompt 07).
--
-- Supabase Auth garde le premier mot de passe reçu pour une adresse non confirmée : quelqu'un
-- pourrait donc inscrire l'adresse d'une autre personne avec son mot de passe à lui, puis attendre
-- qu'elle confirme le compte. Le serveur doit pouvoir retrouver une telle inscription pour la
-- remplacer (voir docs/DECISIONS.md, D-036). L'API Auth ne sait pas chercher par adresse.

/**
 * Identifiant du compte créé par une inscription jamais confirmée, ou NULL. Un compte invité,
 * confirmé ou déjà utilisé n'est jamais rendu.
 */
create or replace function public.pending_signup_id(p_email text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select u.id
    from auth.users u
   where u.email = lower(p_email)
     and u.email_confirmed_at is null
     and u.invited_at is null
     and u.last_sign_in_at is null
     and not u.is_sso_user
     and not u.is_anonymous
   limit 1
$$;

-- Dire si une adresse est en attente, c'est dire qu'elle s'est inscrite : serveur seul.
revoke all on function public.pending_signup_id(text) from public, anon, authenticated;
grant execute on function public.pending_signup_id(text) to service_role;
