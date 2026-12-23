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
| 7. Authentification : OTP, modèles d'e-mail, SMTP, redirections, Captcha | Prompt 07 |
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

Studio est coupé dans `supabase/config.toml` : il alourdit le démarrage. Realtime est activé depuis le Prompt 19, pour la cloche. En local, il ne relaie les messages de la base que quelques secondes après la première connexion : les tests s'en assurent avant de publier.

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
6. Dans les réglages de Realtime, laisser « Allow public access » activé (valeur par défaut) : la cloche s'abonne à un canal public au nom secret (D-094). Sans lui, elle se contente de relire toutes les 2 minutes.

## 3. Variables d'environnement

| Variable | Visibilité | En local | Projet hébergé |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Publique | `http://127.0.0.1:57321` | `https://<référence-du-projet>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Publique, droits limités par la RLS | `npx supabase status` | Project Settings > API Keys : **Publishable key** (`sb_publishable_…`) |
| `SUPABASE_SERVICE_ROLE_KEY` | **Secrète**, contourne la RLS | `npx supabase status` | Project Settings > API Keys : **Secret key** (`sb_secret_…`) |
| `IP_HASH_SALT` | **Secrète**, sel des empreintes d'adresses IP | 32 caractères au hasard, de votre choix | 32 caractères au hasard, différents par environnement. Ne vient pas de Supabase |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Publique, clé de site du widget anti-robot | `1x00000000000000000000AA`, la clé de test publiée par Cloudflare | Cloudflare > Turnstile (section 7) |
| `TURNSTILE_SECRET_KEY` | **Secrète** | `1x0000000000000000000000000000000AA`, la clé de test publiée par Cloudflare | Cloudflare > Turnstile (section 7) |
| `EMAIL_API_KEY` | **Secrète**, clé Resend | laisser vide : les messages de contact sont seulement enregistrés | Resend > API Keys |
| `EMAIL_FROM` | Adresse d'expédition des notifications | laisser vide | Une adresse d'un domaine vérifié chez Resend |
| `CONTACT_NOTIFICATION_TO` | Destinataire des messages de contact | laisser vide | Facultative : sinon l'adresse du site (D-070) |

En local, les valeurs vont dans `.env.local`, ignoré par Git. Sur Vercel, dans *Project Settings > Environment Variables*, avec les valeurs du projet de développement pour *Preview* et celles du projet de production pour *Production*.

Sur Vercel, les variables `NEXT_PUBLIC_…` sont de type **Config** : le type *Secret* leur est refusé, et une variable déjà secrète ne se convertit pas (la supprimer, puis la recréer).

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

**Chaque commande destinée à un projet hébergé porte `--remote=<référence-du-projet>`.** Sans cette option, la CLI agit sur la base **locale** de votre poste et annonce une réussite : rien ne change en ligne. La référence est le nom de vingt lettres qui figure dans l'adresse du projet.

Se connecter une fois à la CLI :

```powershell
npx supabase login
```

Regarder ce qui va partir, sans rien appliquer :

```powershell
npx supabase db push --remote=<référence-du-projet> --dry-run
```

Appliquer. `--include-seed` charge les continents, les pays et les types d'arbres, dont l'application a besoin partout ; le bloc des comptes de test ne fait rien hors du Supabase local (section 6) :

```powershell
npx supabase db push --remote=<référence-du-projet> --include-seed
```

Contrôler ensuite, dans l'éditeur SQL du projet, qu'aucun compte de test n'existe. La requête ne doit renvoyer aucune ligne :

```sql
select email from auth.users where email like '%@plantelemonde.test';
```

## 5. Stockage

Les buckets et leurs politiques sont créés par la migration `20261216121200_stockage.sql` ; `20261216140000_declaration_des_plantations.sql` y ajoute le quota de 20 fichiers déposés hors de l'API. Le premier segment du chemin est toujours l'identifiant de la personne.

| Bucket | Lecture | Écriture | Poids maximal | Types acceptés |
|---|---|---|---|---|
| `plantation-pending` | Privé : l'auteur et la modération | Le serveur ; l'auteur dans son dossier, 20 fichiers au plus hors photos déclarées, sans remplacement ni suppression | 2 Mio | JPEG, PNG, WebP, AVIF |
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

## 7. Authentification

En local, tout est déjà réglé par `supabase/config.toml`. Après une modification de ce fichier ou d'un modèle dans `supabase/templates/`, redémarrer : `npm run db:stop`, puis `npm run db:start`. Les e-mails envoyés en local n'arrivent à personne : ils se lisent sur `http://127.0.0.1:57324`.

Un projet hébergé ne lit **pas** `config.toml` : les réglages ci-dessous sont à faire à la main, dans le tableau de bord de chaque projet (développement, puis production), **avant** d'y ouvrir les inscriptions.

### 7.1. Réglages

| Où | Réglage | Valeur |
|---|---|---|
| Authentication > Sign In / Providers | Allow new users to sign up | Activé |
| | Confirm email | Activé |
| | Allow anonymous sign-ins | Désactivé |
| Authentication > Sign In / Providers > Email | Secure password change | Activé |
| | Minimum password length | 8 |
| | Password requirements | Letters and digits |
| | Email OTP length | 6 |
| | Email OTP expiration | 600 secondes (10 minutes) |
| Authentication > URL Configuration | Site URL | `https://www.plantelemonde.com` en production, l'adresse de préproduction en développement |
| | Redirect URLs | Aucune : les e-mails portent un code, jamais un lien |
| Authentication > Attack Protection | Enable Captcha protection | Activé, fournisseur **Turnstile by Cloudflare**, avec la clé secrète du widget (7.3) |

Le captcha est ce qui empêche d'appeler Supabase Auth directement avec la clé publique, sans passer par le site (`docs/DECISIONS.md`, D-035). Ne pas le désactiver.

### 7.2. Modèles d'e-mail et envoi

Dans **Authentication > Emails**, coller le contenu du fichier en face de chaque modèle, avec son objet :

| Modèle | Objet | Fichier |
|---|---|---|
| Confirm signup | `Votre code PlanteleMonde / Your PlanteleMonde code` | `supabase/templates/confirmation.html` |
| Reset password | `Nouveau mot de passe PlanteleMonde / New PlanteleMonde password` | `supabase/templates/recovery.html` |
| Password changed (notification, à activer) | `Votre mot de passe PlanteleMonde a changé / Your PlanteleMonde password has changed` | `supabase/templates/password-changed.html` |

Les deux premiers doivent contenir `{{ .Token }}` et aucun `{{ .ConfirmationURL }}` : le site demande le code à six chiffres.

Le service d'envoi fourni par Supabase est réservé aux essais (quelques e-mails par heure, et seulement vers les membres de l'équipe). Il faut un SMTP à soi, dans **Project Settings > Authentication > SMTP Settings**. Avec Resend, par exemple :

1. Vérifier le domaine `plantelemonde.com` chez Resend (enregistrements SPF et DKIM à ajouter au DNS), puis créer une clé d'API limitée à l'envoi.
2. Host `smtp.resend.com`, port `465`, user `resend`, password : la clé d'API.
3. Sender email : une adresse du domaine vérifié, par exemple `no-reply@plantelemonde.com`. Sender name : `PlanteleMonde`.
4. Dans **Authentication > Rate Limits**, relever « emails sent per hour » au volume attendu.

La clé d'API se colle dans le tableau de bord Supabase, nulle part dans le dépôt.

### 7.3. Turnstile

1. Sur Cloudflare, **Turnstile > Add widget**, mode *Managed*, avec les noms de domaine du site. Un widget par environnement.
2. Sur Vercel : `NEXT_PUBLIC_TURNSTILE_SITE_KEY` (clé de site) et `TURNSTILE_SECRET_KEY` (clé secrète), puis redéployer. La première est intégrée au build.
3. Sur Supabase, la même clé secrète dans **Authentication > Attack Protection**.

Sans ces clés, personne ne peut créer de compte ni demander un nouveau mot de passe : en cas de doute, c'est non.

Si une inscription répond « Le service ne répond pas pour le moment », le journal de Vercel en dit la raison : `turnstile.service_error` avec `invalid-input-secret` signifie que `TURNSTILE_SECRET_KEY` n'est pas la bonne. Après correction, redéployer.

### 7.4. Limites de débit de Supabase Auth

Les appels partent de nos serveurs, donc de peu d'adresses IP : dans **Authentication > Rate Limits**, les limites par adresse IP comptent **tous les visiteurs ensemble**.

| Limite | Réglage conseillé |
|---|---|
| Sign ups and sign ins | La relever au trafic attendu (**300** par 5 minutes en production). Un appel direct à Supabase reste soumis au captcha. |
| Token verifications | **La laisser à 30** par 5 minutes. La saisie d'un code n'est pas protégée par le captcha : cette limite basse freine qui voudrait deviner un code à six chiffres en appelant Supabase directement. |
| Token refreshes | La laisser à 150. |
| Emails sent per hour | Au volume attendu (7.2), dans la limite de l'offre d'envoi (Resend gratuit : 100 par jour). |

La protection par visiteur et par adresse e-mail est faite par l'application (`docs/SECURITY.md`, section 7.1). Si la limite d'e-mails monte nettement, revoir celle des vérifications : chaque code envoyé est destiné à être saisi.

### 7.5. Vérifier

Sur le projet de développement, avec une vraie adresse : créer un compte, recevoir le code, le saisir, se déconnecter, puis « mot de passe oublié ». Le dernier e-mail reçu doit être « Votre mot de passe PlanteleMonde a changé ».

## 8. Premier superadministrateur

Aucun écran ne permet de devenir superadministrateur quand il n'y en a pas encore. Le premier se crée à la main, une fois, depuis l'ordinateur de la personne responsable. Les suivants se nomment depuis l'administration du site.

1. Créer son compte sur le site, comme n'importe qui, et confirmer son adresse avec le code reçu par e-mail.
2. Créer à la racine du projet un fichier `.env.superadmin.local` (ignoré par Git) avec ces deux lignes. Après le premier `=`, coller l'adresse du projet Supabase visé (`https://<référence-du-projet>.supabase.co`) ; après le second, sa **Secret key** (`sb_secret_…`), lue dans **Project Settings → API Keys**.

   ```text
   NEXT_PUBLIC_SUPABASE_URL=
   SUPABASE_SERVICE_ROLE_KEY=
   ```

3. Lancer le script avec l'adresse e-mail du compte :

   ```powershell
   node --env-file=.env.superadmin.local src/scripts/create-superadmin.ts votre@adresse.org
   ```

   Il affiche le projet visé, puis « C'est fait : ce compte est superadministrateur. » Le relancer ne change rien.

4. Supprimer le fichier : la clé secrète donne tous les droits sur la base et n'a pas à rester sur le disque.

   ```powershell
   Remove-Item .env.superadmin.local
   ```

L'administration est ensuite à `https://www.plantelemonde.com/fr/admin`, et dans « Mon espace », bouton « Administration ».
