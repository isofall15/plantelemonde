# Publication de la version 1

Rien n'est publié tant que tous les contrôles ne sont pas verts, et rien n'est fusionné dans `main` sans accord explicite.

Deux environnements, deux projets Supabase **distincts** :

| | Préproduction | Production |
|---|---|---|
| Branche Git | `development` | `main` |
| Déploiement Vercel | *Preview* | *Production* |
| Adresse | `…-git-development-….vercel.app` | https://www.plantelemonde.com |
| Projet Supabase | `plantelemonde-dev` | `plantelemonde-prod` |
| Turnstile | Clés de test de Cloudflare | Widget réel |
| Comptes d'essai | Créés puis effacés par la suite de fumée | **Aucun** |

**État au 22 décembre 2026 :** Vercel publie `development` sur www.plantelemonde.com, relié au projet Supabase de production, avec Turnstile et Resend réels. Il n'y a pas encore de projet de préproduction (les aperçus gardent des valeurs factices), et la branche `main` n'existe pas encore sur GitHub.

## 1. Comptes et services

- [ ] Supabase : créer `plantelemonde-dev` et `plantelemonde-prod` (`docs/SUPABASE_SETUP.md`, section 2).
- [ ] Cloudflare Turnstile : un widget pour la production, avec `www.plantelemonde.com` et `plantelemonde.com`.
- [ ] Resend : domaine `plantelemonde.com` vérifié (SPF, DKIM), une clé d'envoi.
- [ ] Double authentification sur GitHub, Vercel, Supabase, Cloudflare, Resend et le registraire.

## 2. Chaque projet Supabase (préproduction d'abord)

- [ ] Migrations et référentiels : `npx supabase db push --remote=<ref> --dry-run`, puis `npx supabase db push --remote=<ref> --include-seed`. Sans `--remote`, la commande agit sur la base locale.
- [ ] Schéma exposé par l'API : `public` seulement.
- [ ] Realtime : « Allow public access » activé (`docs/SUPABASE_SETUP.md`, section 2).
- [ ] Authentification : tous les réglages de `docs/SUPABASE_SETUP.md`, 7.1 (code à **6 chiffres**, 10 minutes, mot de passe de 8 caractères avec lettres et chiffres, confirmation d'adresse).
- [ ] Modèles d'e-mail collés depuis `supabase/templates/` (7.2), SMTP Resend, limite d'e-mails par heure relevée.
- [ ] Captcha activé (Turnstile) avec la clé secrète de l'environnement.
- [ ] URL Configuration : *Site URL* de l'environnement, aucune *Redirect URL*.
- [ ] Buckets présents avec leurs limites : `plantation-pending` (privé, 2 Mio), `plantation-public` (2 Mio, WebP), `avatars` (512 Kio), `partner-logos` (512 Kio).
- [ ] Conseillers de sécurité de Supabase relus : les deux vues publiques sont signalées, c'est voulu (`docs/SECURITY.md`, 18.3).
- [ ] Production seulement : aucun compte d'essai. La requête ne renvoie aucune ligne.

```sql
select email from auth.users where email like '%@plantelemonde.test' or email like 'fumee%';
```

## 3. Variables d'environnement Vercel

Dans *Project Settings > Environment Variables*, chaque valeur pour **un seul** environnement. Aucune valeur de production dans *Preview*.

| Variable | Preview | Production |
|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | adresse de préproduction | `https://www.plantelemonde.com` |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | projet `dev` | projet `prod` |
| `IP_HASH_SALT` | 32 caractères au hasard | 32 autres |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | `1x00000000000000000000AA` et `1x0000000000000000000000000000000AA` (clés de test publiées par Cloudflare) | le widget réel |
| `EMAIL_API_KEY`, `EMAIL_FROM` | vide | Resend |
| `CONTACT_NOTIFICATION_TO` | vide | facultatif |
| `SASPAY_SECRET_KEY`, `SASPAY_WEBHOOK_SECRET` | compte Sandbox | compte Live (`docs/PAYMENTS.md`) |
| `SASPAY_API_URL` | vide | `https://api.saspay.me/api/v1` |
| `CRON_SECRET` | pas encore utilisée | pas encore utilisée |

- [ ] Après tout changement : redéployer (les variables `NEXT_PUBLIC_` sont écrites au build).

## 4. Vercel relié à GitHub

Aucun `vercel.json` : la détection de Next.js suffit, et les en-têtes viennent de `next.config.ts`.

- [ ] *Settings > Git* : dépôt relié, aperçus activés pour toutes les branches.
- [ ] *Settings > Deployment Protection* : protection des aperçus activée, et un secret *Protection Bypass for Automation* pour la suite de fumée.
- [ ] Créer `main` (voir 6, étape 1), **puis** *Settings > Environments > Production > Branch Tracking* : `main`.
- [ ] *Settings > Domains* : `www.plantelemonde.com` en domaine principal ; `plantelemonde.com` redirigé vers lui (308).
- [ ] HTTPS actif sur les deux noms (certificat automatique) ; `Strict-Transport-Security` est envoyé par l'application.

## 5. GitHub

- [ ] Protéger `main` et `development` : fusion par demande de fusion, CI verte exigée, ni poussée forcée ni suppression.
- [ ] Repasser le dépôt en privé (prévu à partir du 1er janvier 2027), puis poser les secrets de sauvegarde (`docs/BACKUP_RESTORE.md`, 2). La sauvegarde ne part pas tant que le dépôt est public.

## 6. La publication

1. [ ] **Créer `main` sur GitHub** depuis l'état de `development` qui précède cette version (bouton *Branches > New branch*). On ne pousse rien sur `main` depuis un ordinateur.
2. [ ] `npm run verify` et `npm run test:e2e` verts sur la branche de travail.
3. [ ] Demande de fusion vers `development` : CI verte, relecture, fusion.
4. [ ] Vercel déploie la préproduction. `npx supabase db push --remote=<ref de plantelemonde-dev>` si la version porte des migrations.
5. [ ] Suite de fumée complète sur la préproduction (section 7).
6. [ ] Essai à la main sur un téléphone : inscription avec une vraie adresse, code reçu, plantation, validation, compteur.
7. [ ] Demande de fusion de `development` vers `main`. **Accord explicite exigé.**
8. [ ] Juste avant la fusion : sauvegarde de la production, puis `npx supabase db push --remote=<ref de plantelemonde-prod>`.
9. [ ] Fusion : Vercel publie.
10. [ ] Suite de fumée en lecture seule sur la production.
11. [ ] Premier superadministrateur (`docs/SUPABASE_SETUP.md`, section 8).
12. [ ] Essai réel d'une restauration de la sauvegarde de production dans `plantelemonde-dev`, consigné dans `docs/BACKUP_RESTORE.md`.

## 7. La suite de fumée

Sans clé, elle ne fait que lire : pages, compteur, en-têtes, plan du site, zones privées, anti-robot, application installable, redirections du domaine.

```powershell
$env:SMOKE_BASE_URL = "https://www.plantelemonde.com"
```

```powershell
npm run test:smoke
```

Pour la préproduction, ajouter les accès du projet `dev` : elle joue alors inscription, connexion, plantation, validation et compteur, puis efface ses deux comptes. Elle refuse ce parcours sur `plantelemonde.com`.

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

Un projet hébergé envoie un vrai e-mail à chaque inscription. Pour ne rien envoyer à une adresse qui n'existe pas, utiliser [l'adresse de test de Resend](https://resend.com/docs/dashboard/emails/send-test-emails) (elle compte dans le quota d'envoi) :

```powershell
$env:SMOKE_EMAIL = "delivered+{id}@resend.dev"
```

```powershell
npm run test:smoke
```

Fermer ensuite le terminal : il garde la clé en mémoire.

## 8. Revenir en arrière

- **Le site :** Vercel > Deployments, choisir le dernier déploiement sain, **Promote to Production**. Immédiat, sans build.
- **La base :** une migration ne se défait pas toute seule. Écrire une migration inverse, ou restaurer une sauvegarde (`docs/BACKUP_RESTORE.md`, 4), en perdant ce qui a été écrit depuis.
- Un déploiement plus ancien doit rester compatible avec le schéma : ne retirer une colonne ou une fonction qu'à la version suivante. Pour la version 1, la migration `20261219090000` retire des écritures directes : **le code précédent ne peut plus modérer ni changer un rôle** une fois qu'elle est appliquée.
