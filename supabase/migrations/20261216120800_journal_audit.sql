-- Journal des actions sensibles : le serveur ajoute, les administrateurs lisent, personne ne
-- modifie ni ne supprime.

create table if not exists public.audit_logs (
  id bigint generated always as identity primary key,
  -- Sans clé étrangère, exprès : la trace survit à la suppression du compte de son auteur.
  actor_id uuid,
  action text not null check (action ~ '^[a-z][a-z0-9_.]{0,127}$'),
  entity text not null check (char_length(entity) between 1 and 64),
  entity_id text check (char_length(entity_id) <= 128),
  metadata jsonb not null default '{}'::jsonb check (
    jsonb_typeof(metadata) = 'object' and octet_length(metadata::text) <= 16384
  ),
  -- Empreinte SHA-256 : une adresse IP en clair ne passe pas cette contrainte.
  ip_hash text check (ip_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);

create index if not exists audit_logs_created_at_idx on public.audit_logs (created_at desc, id desc);
create index if not exists audit_logs_actor_id_idx on public.audit_logs (actor_id);
create index if not exists audit_logs_entity_idx on public.audit_logs (entity, entity_id);

create or replace function private.audit_logs_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'audit_logs est immuable : % refusé', tg_op
    using errcode = 'insufficient_privilege';
end;
$$;

revoke all on function private.audit_logs_immutable() from public;

create or replace trigger audit_logs_no_change
  before update or delete on public.audit_logs
  for each row execute function private.audit_logs_immutable();

create or replace trigger audit_logs_no_truncate
  before truncate on public.audit_logs
  for each statement execute function private.audit_logs_immutable();

alter table public.audit_logs enable row level security;

revoke all on public.audit_logs from anon, authenticated, service_role;
grant select on public.audit_logs to authenticated;
grant select, insert on public.audit_logs to service_role;

drop policy if exists audit_logs_select_admin on public.audit_logs;
create policy audit_logs_select_admin on public.audit_logs
  for select to authenticated
  using ((select private.is_admin((select auth.uid()))));

-- Pas de politique INSERT (serveur seul), ni UPDATE, ni DELETE.
