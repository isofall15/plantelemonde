#!/usr/bin/env bash
# Recharge une sauvegarde de scripts/db-backup.sh dans une base qui a déjà le même schéma
# (migrations appliquées). ELLE EFFACE les comptes et les données de la base visée, en une seule
# transaction : au moindre échec, rien ne change.
#
#   scripts/db-restore.sh <fichier.dump.gpg>
#
#   TARGET_DATABASE_URL  base visée. Jamais une valeur par défaut.
#   BACKUP_PASSPHRASE    phrase utilisée pour la sauvegarde
#   CONFIRM_RESTORE      doit valoir « effacer-et-restaurer »
#   PG_RUN               facultatif : préfixe qui fournit psql et pg_restore
set -euo pipefail

file="${1:?Usage : db-restore.sh <fichier.dump.gpg>}"
: "${TARGET_DATABASE_URL:?TARGET_DATABASE_URL manquante : base à restaurer}"
: "${BACKUP_PASSPHRASE:?BACKUP_PASSPHRASE manquante}"
if [ "${CONFIRM_RESTORE:-}" != "effacer-et-restaurer" ]; then
  echo "La restauration efface les données de la base visée. Relancer avec CONFIRM_RESTORE=effacer-et-restaurer." >&2
  exit 1
fi

read -r -a pg <<<"${PG_RUN:-}"
run_pg() { ${pg[@]+"${pg[@]}"} "$@"; }

umask 077
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

gpg --batch --quiet --pinentry-mode loopback --passphrase-fd 3 --decrypt "$file" \
  3<<<"$BACKUP_PASSPHRASE" >"$work/data.dump"

{
  cat <<'SQL'
begin;
-- Les déclencheurs et les clés étrangères se taisent : les lignes reviennent telles qu'elles
-- étaient, sans recompter les arbres ni recréer les profils.
set local session_replication_role = replica;
do $$
declare
  tables text;
begin
  select string_agg(format('%I.%I', schemaname, tablename), ', ') into tables
    from pg_tables where schemaname = 'public' and tablename <> 'spatial_ref_sys';
  execute 'truncate table ' || tables || ' cascade';
end;
$$;
delete from auth.identities;
delete from auth.sessions;
delete from auth.users;
SQL
  run_pg pg_restore --data-only --no-owner --file=- <"$work/data.dump"
  echo 'commit;'
} >"$work/restore.sql"

run_pg psql "$TARGET_DATABASE_URL" --quiet --no-psqlrc --set=ON_ERROR_STOP=1 <"$work/restore.sql" >/dev/null

run_pg psql "$TARGET_DATABASE_URL" --no-psqlrc --set=ON_ERROR_STOP=1 --tuples-only --no-align <<'SQL'
select 'comptes : ' || count(*) from auth.users;
select 'profils : ' || count(*) from public.profiles;
select 'arbres : ' || count(*) from public.plantations;
select 'arbres approuvés au compteur : ' || approved_count from public.stats_global;
SQL
