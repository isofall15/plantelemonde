# Sauvegardes et restauration

## 1. Ce qui est sauvegardé, et ce qui ne l'est pas

| Élément | Où il est gardé | Comment il revient |
|---|---|---|
| Schéma de la base (tables, politiques, fonctions) | `supabase/migrations/`, dans Git | `npx supabase db push --remote=<référence>` |
| Comptes (`auth.users`, `auth.identities`) et tables publiques | Sauvegarde chiffrée, chaque nuit | `scripts/db-restore.sh` |
| **Photos** (buckets `plantation-pending`, `plantation-public`, `avatars`, `partner-logos`, `shop-logos`, `product-photos`) | **Stockage Supabase seulement** | Voir section 6 |
| Sessions ouvertes, compteurs d'essais (`rate_limits`) | Nulle part, volontairement | Les personnes se reconnectent |
| Variables d'environnement et clés | Gestionnaire de mots de passe de la personne responsable | Saisie dans Vercel |

**L'offre gratuite de Supabase n'a ni sauvegarde automatique ni restauration à un instant donné.** L'offre Pro ajoute une sauvegarde quotidienne gardée 7 jours ; la restauration à un instant donné (PITR) est une option payante en plus. Aucune de ces sauvegardes ne contient les photos ([documentation Supabase](https://supabase.com/docs/guides/platform/backups)). Le script ci-dessous vaut dans les deux cas : il garde une copie hors de Supabase.

## 2. Mise en place de la sauvegarde nocturne

La tâche `.github/workflows/backup.yml` part chaque nuit à 3 h 17 (UTC) de la branche par défaut.

**Elle ne fait rien tant que le dépôt GitHub est public** : les fichiers joints à un dépôt public sont téléchargeables par n'importe qui. Elle ne fait rien non plus sans les deux secrets ci-dessous, et le dit par un avertissement.

Dans GitHub, **Settings > Secrets and variables > Actions > New repository secret** :

| Secret | Valeur |
|---|---|
| `BACKUP_DATABASE_URL` | Dans Supabase, **Connect > Session pooler** du projet de **production** (port 5432), avec le mot de passe de la base. La connexion directe est en IPv6 sur l'offre gratuite, et les serveurs de GitHub n'ont qu'IPv4 |
| `BACKUP_PASSPHRASE` | Une phrase d'au moins 20 caractères, créée pour cela. **La garder aussi dans un gestionnaire de mots de passe : sans elle, les sauvegardes sont illisibles** |

Puis, dans **Actions > Sauvegarde de la base > Run workflow**, lancer une première fois et vérifier que le fichier `sauvegarde-base` apparaît. Les fichiers sont gardés 30 jours. Une fois par mois, en télécharger un et le ranger hors de GitHub.

Un échec d'une tâche planifiée est signalé par e-mail par GitHub.

## 3. Sauvegarder à la main

Il faut `bash`, `gpg` (fournis avec Git pour Windows) et Docker Desktop démarré. Dans Git Bash, à la racine du projet :

```bash
read -rs DATABASE_URL     # coller l'adresse « Session pooler », puis Entrée
read -rs BACKUP_PASSPHRASE
export DATABASE_URL BACKUP_PASSPHRASE
export PG_RUN="docker run --rm -i postgres:17"
bash scripts/db-backup.sh
```

`read -s` évite que le mot de passe reste dans l'historique du terminal. Le fichier arrive dans `backups/`, ignoré par Git.

## 4. Restaurer

**La restauration efface les comptes et les données de la base visée.** Elle se fait en une seule transaction : si elle échoue, rien ne change.

1. Choisir la base. En cas d'incident, restaurer d'abord dans un **projet neuf** ou le projet de développement, vérifier, puis seulement toucher à la production.
2. Mettre la base au **même schéma** que la sauvegarde. Le nom du fichier porte la dernière migration (`…-schema-20261219090000…`) : se placer sur le code correspondant, puis `npx supabase db push --remote=<référence-de-la-base-visée>` (sans `--include-seed` : les référentiels sont dans la sauvegarde ; sans `--remote`, la commande agit sur la base locale).
3. Mettre le site en pause le temps de l'opération (Vercel > Deployments, ou retirer le domaine), pour que personne n'écrive entre-temps.
4. Restaurer, dans Git Bash :

```bash
read -rs TARGET_DATABASE_URL
read -rs BACKUP_PASSPHRASE
export TARGET_DATABASE_URL BACKUP_PASSPHRASE
export PG_RUN="docker run --rm -i postgres:17"
CONFIRM_RESTORE=effacer-et-restaurer bash scripts/db-restore.sh backups/<fichier>.dump.gpg
```

5. Le script affiche le nombre de comptes, de profils, d'arbres et la valeur du compteur. Les comparer à ce qui est attendu.
6. Se connecter en administrateur et exécuter dans l'éditeur SQL : `select public.rebuild_stats();`.

## 5. Procédure vérifiée

`tests/integration/backup/restore.test.ts` rejoue la sauvegarde et la restauration avec les vrais scripts, à chaque exécution de la suite d'intégration : une base de test jetable reçoit le même schéma, puis les données.

Résultat du 19 décembre 2026, sur le Supabase local (PostgreSQL 17.12) :

| Vérification | Résultat |
|---|:-:|
| Schéma de la base de test identique à l'original (19 tables, 35 politiques, 30 déclencheurs, 0 erreur) | ✅ |
| Fichier chiffré, illisible sans la phrase, sans adresse e-mail en clair | ✅ |
| Phrase trop courte : aucune sauvegarde écrite | ✅ |
| Sans confirmation ou avec une mauvaise phrase : la base visée ne change pas | ✅ |
| Comptes, profils, arbres et compteur retrouvés ; les lignes étrangères à la sauvegarde sont effacées | ✅ |

`pg_dump` avertit que `plantations` et `plantation_photos` se référencent l'une l'autre. C'est sans effet : la restauration suspend les contraintes pendant le rechargement.

**Essai réel du 26 décembre 2026 :** la sauvegarde de production du 25 décembre (schéma `20261225090000`) a été rechargée avec `scripts/db-restore.sh` dans une base jetable du Supabase local, copie du schéma local à la même migration. Résultat : autant de profils que de comptes, et un compteur égal à celui du site public. La base jetable a été effacée aussitôt. **La restauration vers un projet Supabase hébergé n'a pas été essayée.**

## 6. Les photos

La base ne garde que le chemin de chaque photo. Si le stockage est perdu, les arbres et le compteur reviennent, les images non.

Tant qu'il n'y a pas de sauvegarde automatique des photos : une fois par mois, télécharger les buckets avec la CLI Supabase, et ranger la copie hors de Supabase.

```powershell
npx supabase link --project-ref <référence-du-projet-de-production>
```

```powershell
New-Item -ItemType Directory -Force backups/photos
```

```powershell
npx supabase storage cp -r --experimental --remote ss:///plantation-public backups/photos
```

La destination doit être un chemin **relatif** : un chemin commençant par `C:\` est refusé. Les photos arrivent dans `backups/photos/plantation-public/`, ignoré par Git.

Faire de même pour `plantation-pending`, `avatars`, `partner-logos`, `shop-logos` et `product-photos`. Commande essayée sur le stockage local (90 fichiers copiés le 19 décembre 2026), **pas encore sur un projet hébergé** : la vérifier au premier passage.
