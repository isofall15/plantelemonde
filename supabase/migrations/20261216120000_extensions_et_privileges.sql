-- Extensions, schéma interne et privilèges par défaut.

create extension if not exists postgis with schema extensions;
create extension if not exists pgcrypto with schema extensions;

-- Schéma des fonctions internes (contrôles de rôle, déclencheurs). Il n'est pas exposé par l'API :
-- aucune de ses fonctions ne peut être appelée en RPC. Les utilisateurs connectés en ont l'usage,
-- parce que les politiques RLS et les déclencheurs les appellent en leur nom ; les visiteurs
-- anonymes ne lisent que des données publiques et n'en ont aucun besoin.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- Défaut = refus. Supabase accorde historiquement tout aux rôles de l'API sur chaque nouvel objet
-- du schéma public : on le retire. Chaque migration accorde ensuite, explicitement, ce qu'il faut.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated;
-- Le droit d'exécution donné à PUBLIC est un défaut global : il ne se retire pas par schéma.
alter default privileges revoke execute on functions from public;

-- Met à jour `updated_at` à chaque modification d'une ligne.
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
