#!/usr/bin/env bash
# Sauvegarde chiffrée des données de la base : comptes (auth.users, auth.identities) et tables
# publiques. Le schéma n'y est pas : il est dans supabase/migrations. Les photos du stockage n'y
# sont pas non plus (docs/BACKUP_RESTORE.md).
#
#   DATABASE_URL       adresse de connexion à la base (« Session pooler » chez Supabase)
#   BACKUP_PASSPHRASE  phrase qui chiffre le fichier, 20 caractères au moins
#   BACKUP_DIR         dossier d'arrivée (par défaut : backups)
#   PG_RUN             facultatif : préfixe qui fournit pg_dump, par exemple
#                      « docker run --rm -i --network host postgres:17 »
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL manquante : adresse de connexion à la base}"
: "${BACKUP_PASSPHRASE:?BACKUP_PASSPHRASE manquante : phrase qui chiffre la sauvegarde}"
if [ "${#BACKUP_PASSPHRASE}" -lt 20 ]; then
  echo "BACKUP_PASSPHRASE doit faire au moins 20 caractères." >&2
  exit 1
fi

read -r -a pg <<<"${PG_RUN:-}"
run_pg() { ${pg[@]+"${pg[@]}"} "$@"; }

umask 077
directory="${BACKUP_DIR:-backups}"
mkdir -p "$directory"

# La dernière migration appliquée va dans le nom : la restauration demande le même schéma.
schema=$(run_pg psql "$DATABASE_URL" -At -c "select max(version) from supabase_migrations.schema_migrations" | tr -d '\r')
target="$directory/plantelemonde-$(date -u +%Y%m%d-%H%M%S)-schema-$schema.dump.gpg"

# Un échec ne laisse pas derrière lui un fichier qui ressemble à une sauvegarde.
trap 'rm -f "$target.partiel"' EXIT

run_pg pg_dump "$DATABASE_URL" --data-only --no-owner --no-privileges --format=custom \
  --table='public.*' --table=auth.users --table=auth.identities \
  --exclude-table-data=public.rate_limits |
  gpg --batch --quiet --pinentry-mode loopback --passphrase-fd 3 \
    --symmetric --cipher-algo AES256 --output "$target.partiel" 3<<<"$BACKUP_PASSPHRASE"

mv "$target.partiel" "$target"
echo "$target"
