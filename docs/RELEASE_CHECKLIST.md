# Publication

Rien n’est publié tant que tous les contrôles ne sont pas verts, et rien n’est fusionné dans `main` sans accord explicite.

## 1. État au 25 décembre 2026

- Vercel publie **`main`** sur www.plantelemonde.com, relié au projet Supabase de production, avec Turnstile et Resend réels. **Fusionner dans `development` ne publie plus** : on publie par une demande de fusion de `development` vers `main`.
- La version complète (Prompt 25) a été publiée le 25 décembre à 23 h 30 UTC (PR 42, `6921ea4`).
- Il n’y a pas de projet Supabase de préproduction : les aperçus Vercel gardent des valeurs factices. La « préproduction » est donc le build de production joué en local et en CI (`npm run test:e2e`), tant que le second projet n’est pas créé.
- Les migrations jusqu’à `20261225090000` sont appliquées en production. La version 2026-12-25 n’en ajoute aucune.
- Premier superadministrateur : créé le 2026-12-22.
- Suite de fumée : 8 essais sur 8 réussis sur le build de production local, parcours complet compris, et 8 sur 8 en lecture seule sur www.plantelemonde.com après la publication.

Cible, quand un projet de préproduction existera :

| | Préproduction | Production |
|---|---|---|
| Branche Git | `development` | `main` |
| Déploiement Vercel | *Preview* | *Production* |
| Adresse | `…-git-development-….vercel.app` | https://www.plantelemonde.com |
| Projet Supabase | `plantelemonde-dev` | le projet actuel |
| Turnstile | Clés de test de Cloudflare | Widget réel |
| Comptes d’essai | Créés puis effacés par la suite de fumée | **Aucun** |

## 2. Comptes et services

- [ ] Double authentification sur GitHub, Vercel, Supabase, Cloudflare, Resend, SasPay et le registraire.
- [ ] Turnstile : widget de production avec `www.plantelemonde.com` et `plantelemonde.com`.
- [ ] Resend : domaine `plantelemonde.com` vérifié (SPF, DKIM), clé d’envoi.
- [ ] SasPay : compte marchand validé pour l’argent réel (`docs/PAYMENTS.md`, 3.2). *Le 26 décembre : un don réel a réussi ; la confirmation écrite est toujours attendue.*

## 3. Base de données (Supabase)

- [ ] Migrations et référentiels : `npx supabase db push --remote=<ref> --dry-run`, puis sans `--dry-run`. Sans `--remote`, la commande agit sur la base locale.
- [ ] Schéma exposé par l’API : `public` seulement.
- [ ] Realtime : « Allow public access » activé (`docs/SUPABASE_SETUP.md`, 2).
- [ ] Authentification : réglages de `docs/SUPABASE_SETUP.md`, 7.1 (code à **6 chiffres**, 10 minutes, mot de passe de 8 caractères avec lettres et chiffres, confirmation d’adresse).
- [ ] Modèles d’e-mail collés depuis `supabase/templates/`, SMTP Resend, limite d’e-mails par heure relevée.
- [ ] Captcha activé (Turnstile) avec la clé secrète de l’environnement.
- [ ] URL Configuration : *Site URL* de l’environnement, aucune *Redirect URL*.
- [ ] Buckets et limites : `plantation-pending` (privé, 2 Mio), `plantation-public` (2 Mio, WebP), `avatars` (512 Kio), `partner-logos` (512 Kio), `shop-logos` (512 Kio), `product-photos` (1 Mio).
- [ ] Conseillers de sécurité relus : les deux vues publiques sont signalées, c’est voulu (`docs/SECURITY.md`, 18.3).
- [ ] Aucun compte d’essai en production. La requête ne renvoie aucune ligne :

```sql
select email from auth.users where email like '%@plantelemonde.test' or email like '%@example.test' or email like 'fumee%';
```

## 4. Variables d’environnement Vercel

Dans *Project Settings > Environment Variables*, chaque valeur pour **un seul** environnement. Aucune valeur de production dans *Preview*.

| Variable | Preview | Production |
|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | adresse de préproduction | `https://www.plantelemonde.com` |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | projet `dev` ou valeurs factices | projet de production |
| `IP_HASH_SALT` | 32 caractères au hasard | 32 autres |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | clés de test de Cloudflare | le widget réel |
| `EMAIL_API_KEY`, `EMAIL_FROM` | vide | Resend |
| `CONTACT_NOTIFICATION_TO` | vide | facultatif |
| `SASPAY_SECRET_KEY`, `SASPAY_WEBHOOK_SECRET` | compte Sandbox | compte Live, quand il est validé (`docs/PAYMENTS.md`) |
| `SASPAY_API_URL` | vide | `https://api.saspay.me/api/v1`, avec les clés Live |
| `CRON_SECRET` | vide | 32 caractères au hasard |

- [ ] `NEXT_PUBLIC_I18N_PREVIEW_DRAFTS` **absente** en production.
- [ ] Après tout changement : redéployer (les variables `NEXT_PUBLIC_` sont écrites au build).
- [x] Webhook SasPay de production : `https://www.plantelemonde.com/api/webhooks/saspay`, secret identique à `SASPAY_WEBHOOK_SECRET`.

## 5. Vercel et GitHub

- [ ] *Settings > Git* : dépôt relié, aperçus activés.
- [ ] *Settings > Deployment Protection* : aperçus protégés.
- [ ] *Settings > Domains* : `www.plantelemonde.com` principal ; `plantelemonde.com` redirigé vers lui (308).
- [ ] Tâche planifiée : *Settings > Cron Jobs* montre `/api/cron/subscriptions`, tous les jours à 8 h UTC (`vercel.json`) ; le dernier passage a réussi.
- [x] Protéger `main` et `development` : fusion par demande de fusion, CI verte exigée, ni poussée forcée ni suppression. Posé le 2026-12-26 : règle « Protection de main » (*Settings > Rules*), trois contrôles de la CI exigés, aucune approbation, aucune exception. Un contrôle exigé porte le nom exact de la tâche : un nom inconnu bloque toute fusion.
- [ ] Dépôt repassé en privé (à partir du 1er janvier 2027), secrets de sauvegarde posés (`docs/BACKUP_RESTORE.md`, 2). La sauvegarde ne part pas tant que le dépôt est public. **Sur GitHub gratuit, la règle de protection cesse alors d’agir** : prendre GitHub Pro, ou s’en remettre à la discipline (`CLAUDE.md`, 12).
- [ ] Offre Vercel à décider : Pro couvre l’usage commercial et permet une seconde personne (`docs/RUNBOOK.md`, 1).

## 6. La publication

Les cases disent où en est la publication du 25 décembre 2026. L’étape 1 est faite une fois pour toutes ; les étapes 2 à 8 recommencent à chaque publication.

1. [x] **Créer `main` sur GitHub** depuis l’état de `development` qui précède la version (bouton *Branches > New branch*), **puis** *Vercel > Settings > Environments > Production > Branch Tracking* : `main`. On ne pousse rien sur `main` depuis un ordinateur. Vercel refuse ce réglage tant que la branche n’a aucun déploiement : d’abord *Deployments* > menu **⋯** > *Create Deployment* > `main`.
2. [x] `npm run verify`, `npm run test:e2e` et `npm run test:e2e:rtl` verts sur la branche de travail.
3. [x] Demande de fusion vers `development` : CI verte, relecture, fusion (avec `main` créée, elle ne publie plus).
4. [ ] Préproduction : suite de fumée (section 7), essai à la main sur un téléphone (inscription avec une vraie adresse, plantation, validation, compteur). *Le 25 décembre : fumée jouée sur le build de production local. Le 26 décembre : essai sur téléphone fait sur la production ; aucun nouvel arbre validé (compteur resté à 1).*
5. [x] Demande de fusion de `development` vers `main`. **Accord explicite exigé.**
6. [x] Juste avant la fusion : sauvegarde de la production, puis `npx supabase db push --remote=<ref de production>` si la version porte des migrations.
7. [x] Fusion : Vercel publie.
8. [x] Suite de fumée **en lecture seule** sur la production (section 7), sans créer de données.
9. [x] Essai réel d’une restauration de la sauvegarde de production, consigné dans `docs/BACKUP_RESTORE.md`. *Le 26 décembre : dans une base jetable du Supabase local, pas dans un projet Supabase neuf.*

## 7. La suite de fumée

Sans clé, elle ne fait que lire : pages, compteur, en-têtes, plan du site, zones privées, anti-robot, application installable, redirections du domaine.

```powershell
$env:SMOKE_BASE_URL = "https://www.plantelemonde.com"
```

```powershell
npm run test:smoke
```

Pour une préproduction avec son propre projet Supabase, ajouter ses accès : la suite joue alors inscription, connexion, plantation, validation et compteur, puis efface ses deux comptes. Elle refuse ce parcours sur `plantelemonde.com`.

```powershell
$env:SMOKE_BASE_URL = "https://<préproduction>.vercel.app"
```

```powershell
$env:SMOKE_VERCEL_BYPASS = Read-Host "Secret de contournement Vercel"
```

```powershell
$env:SMOKE_SUPABASE_URL = "https://<ref-dev>.supabase.co"
```

```powershell
$env:SMOKE_SUPABASE_SERVICE_ROLE_KEY = Read-Host "Clé service_role du projet de préproduction"
```

```powershell
$env:SMOKE_EMAIL = "delivered+{id}@resend.dev"
```

```powershell
npm run test:smoke
```

Fermer ensuite le terminal : il garde la clé en mémoire.

## 8. Surveillance

- **Chaque matin**, `.github/workflows/monitoring.yml` joue la suite de fumée en lecture seule contre www.plantelemonde.com ; un échec envoie le courrier de GitHub. Il ne tourne qu’une fois le fichier sur la branche par défaut.
- **Erreurs du serveur :** Vercel > Logs, filtrer le niveau *error*. Chaque erreur d’API porte un `requestId`, aussi donné à la personne. L’offre gratuite ne garde ces journaux qu’un temps court.
- **Base et authentification :** Supabase > Logs. **E-mails :** Resend > Logs. **Paiements :** tableau de bord SasPay, puis Administration > Finances > Anomalies.
- **Qui a fait quoi :** Administration > Journal.

## 9. Revenir en arrière

- **Le site :** Vercel > Deployments, choisir le dernier déploiement sain, **Promote to Production**. Immédiat, sans build.
- **La base :** une migration ne se défait pas toute seule. Écrire une migration inverse, ou restaurer une sauvegarde (`docs/BACKUP_RESTORE.md`, 4), en perdant ce qui a été écrit depuis.
- Un déploiement plus ancien doit rester compatible avec le schéma : ne retirer une colonne ou une fonction qu’à la version suivante.
