# Configuration de Supabase

Ne jamais inscrire dans ce fichier de clé, de mot de passe de production ni de secret.

| Section | État |
|---|---|
| 1. Environnement local | Prompt 05 |
| 2. Projets de développement et de production | Prompt 05, liste de mise en production au Prompt 18 |
| 3. Variables d'environnement | Prompt 05 |
| 4. Schéma et migrations | Prompt 05 |
| 5. Stockage | Prompt 05 |
| 6. Comptes de test locaux | Prompt 05 |
| 7. Authentification : OTP, modèles d'e-mail, SMTP, redirections, Captcha | À rédiger au Prompt 07 |
| 8. Premier superadministrateur | À rédiger au Prompt 11 |
| 9. Sauvegardes et restauration | À rédiger aux Prompts 18 et 25 |

## 1. Environnement local

Prérequis : Docker Desktop démarré, Node.js 26, `npm ci` effectué. La CLI Supabase est une dépendance de développement du projet : rien à installer en plus.

Démarrer. La première fois, Docker télécharge environ 3,5 Go d'images, et les migrations puis `supabase/seed.sql` sont appliqués :

```powershell
npm run db:start
```

Repartir d'une base vierge (efface les données locales, rejoue migrations et seed) :

```powershell
npm run db:reset
```

Lancer les tests d'intégration :

```powershell
npm run test:integration
```

Arrêter, en gardant les données :

```powershell
npm run db:stop
```

| Service | Adresse locale |
|---|---|
| API | `http://127.0.0.1:57321` |
| PostgreSQL | `127.0.0.1:57322` |
| Boîte de réception de test (Mailpit) | `http://127.0.0.1:57324` |
| Studio, coupé par défaut | `http://127.0.0.1:57323` une fois `[studio] enabled = true` dans `supabase/config.toml` |

Les ports sont en `5732x`, et non ceux par défaut de Supabase (`5432x`) : ce projet peut ainsi tourner en même temps qu'un autre projet Supabase, et ses tests ne risquent pas d'écrire dans la base de l'autre. Les tests refusent par ailleurs toute base qui n'est pas sur la machine.

Studio et Realtime sont coupés dans `supabase/config.toml` : le premier alourdit le démarrage, le second ne sert qu'à partir du Prompt 19.

`npm run verify` inclut les tests d'intégration : Supabase doit être démarré avant de le lancer.

## 2. Projets de développement et de production

Deux projets hébergés, **distincts** : aucune donnée, aucune clé ni aucun mot de passe en commun.

| | Développement | Production |
|---|---|---|
| Nom conseillé | `plantelemonde-dev` | `plantelemonde-prod` |
| Sert à | Préproduction, essais avant publication | www.plantelemonde.com |
| Variables Vercel | Environnement *Preview* | Environnement *Production* |
| Comptes de test | Aucun | Aucun |

Pour chacun, sur [supabase.com/dashboard](https://supabase.com/dashboard) :

1. **New project**, région en Europe de l'Ouest (la plus proche du Sénégal parmi les régions proposées), PostgreSQL 17 : la même version majeure que `major_version` dans `supabase/config.toml`.
2. Conserver le mot de passe de la base dans un gestionnaire de mots de passe, différent pour chaque projet.
3. Dans les réglages de la Data API, ne laisser exposé que le schéma `public`. Le schéma `private` ne doit **jamais** être exposé.
4. Si l'option d'exposer automatiquement les nouvelles tables est proposée, la refuser. Les migrations retirent de toute façon les droits par défaut.
5. Appliquer les migrations et les référentiels (section 4).

## 3. Variables d'environnement

| Variable | Visibilité | En local | Projet hébergé |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Publique | `http://127.0.0.1:57321` | Project Settings > API |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Publique, droits limités par la RLS | `npx supabase status` | Project Settings > API |
| `SUPABASE_SERVICE_ROLE_KEY` | **Secrète**, contourne la RLS | `npx supabase status` | Project Settings > API |
| `IP_HASH_SALT` | **Secrète**, sel des empreintes d'adresses IP | 32 caractères au hasard, de votre choix | 32 caractères au hasard, différents par environnement. Ne vient pas de Supabase |

En local, les valeurs vont dans `.env.local`, ignoré par Git. Sur Vercel, dans *Project Settings > Environment Variables*, avec les valeurs du projet de développement pour *Preview* et celles du projet de production pour *Production*.

Les tests d'intégration ne lisent aucune de ces variables : ils demandent l'adresse et les clés locales à `supabase status`.

## 4. Schéma et migrations

Le schéma ne se modifie que par une migration, jamais à la main dans un tableau de bord.

### Écrire une migration

```powershell
npx supabase migration new nom_du_sujet
```

Une migration par sujet, commentée en français, rejouable quand c'est possible (`if not exists`, `create or replace`, `drop policy if exists`). Une migration déjà appliquée à un projet hébergé ne se modifie plus : on en écrit une nouvelle.

Pour toute nouvelle table :

1. `enable row level security` ;
2. des `grant` explicites : par défaut, `anon` et `authenticated` n'ont **aucun** droit ;
3. une politique par opération permise ; une opération sans politique est refusée ;
4. ses lignes dans la matrice d'accès, `tests/integration/db/access-matrix.test.ts` (un test échoue tant qu'une table n'y figure pas).

Pour toute nouvelle fonction : aucun droit d'exécution par défaut, et `set search_path = ''` si elle est `SECURITY DEFINER`. Les fonctions internes vont dans le schéma `private`.

Pour toute nouvelle vue : n'accorder que `SELECT`. Une vue simple est modifiable en PostgreSQL.

### Appliquer en local

```powershell
npm run db:reset
```

Puis régénérer les types, et committer `src/types/database.ts` avec la migration :

```powershell
npm run db:types
```

### Appliquer à un projet hébergé

Toujours sur le projet de développement d'abord, puis sur la production une fois vérifié.

```powershell
npx supabase link --project-ref <référence-du-projet>
```

Regarder ce qui va partir, sans rien appliquer :

```powershell
npx supabase db push --dry-run
```

Appliquer. `--include-seed` charge les continents, les pays et les types d'arbres, dont l'application a besoin partout ; le bloc des comptes de test ne fait rien hors du Supabase local (section 6) :

```powershell
npx supabase db push --include-seed
```

Contrôler ensuite, dans l'éditeur SQL du projet, qu'aucun compte de test n'existe. La requête ne doit renvoyer aucune ligne :

```sql
select email from auth.users where email like '%@plantelemonde.test';
```

## 5. Stockage

Les buckets et leurs politiques sont créés par la migration `20261216121200_stockage.sql`. Le premier segment du chemin est toujours l'identifiant de la personne.

| Bucket | Lecture | Écriture | Poids maximal | Types acceptés |
|---|---|---|---|---|
| `plantation-pending` | Privé : l'auteur et la modération | Dépôt par l'auteur dans son dossier ; ni remplacement ni suppression | 2 Mio | JPEG, PNG, WebP, AVIF |
| `plantation-public` | Publique, par adresse | Serveur seul, à l'approbation | 2 Mio | WebP |
| `avatars` | Publique, par adresse | La personne, dans son dossier | 512 Kio | JPEG, PNG, WebP |

Le cycle de vie d'une photo est décrit dans `docs/ARCHITECTURE.md`, section 5.2.

## 6. Comptes de test locaux

Créés par `supabase/seed.sql`, sur la base locale uniquement. Mot de passe commun : `Arbre2026test`.

| Adresse | Rôles |
|---|---|
| `utilisateur@plantelemonde.test` | `user` |
| `planteur@plantelemonde.test` | `user`, `planter` |
| `moderateur@plantelemonde.test` | `user`, `moderator` |
| `admin@plantelemonde.test` | `user`, `admin` |
| `superadmin@plantelemonde.test` | `user`, `superadmin` |

Ce mot de passe est public, puisqu'il est dans le dépôt : ces comptes ne doivent exister sur aucun projet hébergé. Le bloc qui les crée ne fait rien :

- si la base ne porte pas le secret JWT public du Supabase local (un projet hébergé a le sien) ;
- ou si elle contient déjà un compte dont l'adresse n'est pas en `@plantelemonde.test`.

Les deux cas sont vérifiés par `tests/integration/db/seed.test.ts`.
