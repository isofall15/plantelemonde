# PlanteleMonde

Plateforme internationale de plantation d’arbres et de reboisement participatif, en ligne sur https://www.plantelemonde.com.

*Ensemble, reboisons le monde 🌍*

On y déclare un arbre planté (avec ou sans réseau), une équipe le valide, et il apparaît sur la carte, dans la galerie et dans les statistiques. Le site porte aussi une messagerie chiffrée, les dons, des boutiques avec leurs produits et l’administration complète. Langues publiées : français et anglais ; espagnol, portugais et arabe sont traduits en brouillon, à relire avant publication.

## 1. Installation

**Prérequis :** Node.js 26 et npm ; Docker (Desktop sous Windows), que la Supabase CLI installée avec le projet utilise pour la base locale.

```bash
npm ci
cp .env.example .env.local   # PowerShell : Copy-Item .env.example .env.local
npm run db:start             # base, authentification et stockage locaux ; applique les migrations
npm run dev
```

Le site est servi sur http://localhost:3000, qui redirige vers `/fr`. Les couleurs et les composants se consultent sur http://localhost:3000/fr/styleguide (en développement). Comptes et données d’essai : [docs/SUPABASE_SETUP.md](docs/SUPABASE_SETUP.md).

## 2. Variables d’environnement

Décrites une à une dans [.env.example](.env.example), validées au démarrage par [src/lib/env.ts](src/lib/env.ts) : en développement une variable obligatoire manquante produit un avertissement, en production elle arrête le serveur en la nommant.

| Variable | Secrète | Rôle |
|---|:-:|---|
| `NEXT_PUBLIC_SITE_URL` | non | Adresse du site |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | non | Projet Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | **oui** | Serveur seul : contourne la RLS |
| `IP_HASH_SALT` | **oui** | 32 caractères au hasard : aucune adresse IP n’est enregistrée en clair |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | la seconde | Anti-robot Cloudflare |
| `SASPAY_SECRET_KEY`, `SASPAY_WEBHOOK_SECRET`, `SASPAY_API_URL` | les deux premières | Paiements ([docs/PAYMENTS.md](docs/PAYMENTS.md)) |
| `EMAIL_API_KEY`, `EMAIL_FROM`, `CONTACT_NOTIFICATION_TO` | **oui** | E-mails (Resend) |
| `CRON_SECRET` | **oui** | Autorise la tâche quotidienne des boutiques |

`NEXT_PUBLIC_I18N_PREVIEW_DRAFTS=1` construit le site avec les langues en brouillon, pour les relire : jamais en production.

## 3. Scripts

| Commande | Rôle |
|---|---|
| `npm run dev` / `npm run build` / `npm start` | Développement, build de production, service du build |
| `npm run verify` | typecheck, lint, check:i18n, check:routes, tests unitaires, tests d’intégration, build |
| `npm run lint` / `npm run typecheck` | ESLint sans aucun avertissement ; types des routes puis TypeScript |
| `npm test` / `npm run test:coverage` | Tests unitaires ; avec les seuils de couverture |
| `npm run test:integration` | Base, RLS, routes et actions, sur le Supabase local |
| `npm run test:e2e` | Playwright à 375, 768 et 1280 px, sur un build de production |
| `npm run test:e2e:rtl` | Écriture de droite à gauche, avec l’arabe activé |
| `npm run test:perf` / `npm run test:lighthouse` | Budgets en « 3G lente » ; notes Lighthouse |
| `npm run test:smoke` | Contre un site déjà en ligne (`SMOKE_BASE_URL`) |
| `npm run check:i18n` / `check:routes` | Traductions et typographie ; autorisations de chaque route et action |
| `npm run check:bundle` / `check:secrets` / `check:client-secrets` | Poids envoyé au navigateur ; secrets dans Git ; secrets dans le build |
| `npm run db:start` / `db:stop` / `db:reset` / `db:types` | Supabase local ; types TypeScript de la base |

Avant le premier `npm run test:e2e` sur une machine : `npx playwright install chromium`.

## 4. Architecture

```text
src/app/          pages et routes (App Router), sous [locale]/ ; aucune logique métier
src/components/   composants d’interface
src/services/     logique métier
src/lib/          code technique : Supabase, authentification, sécurité, paiements, hors ligne
src/constants/    budgets, limites, registres
supabase/         migrations SQL, modèles d’e-mail
tests/            unit/, integration/, e2e/, performance/, smoke/
scripts/          contrôles lancés par npm et par la CI
```

Next.js (App Router), React, TypeScript strict, Tailwind CSS, Supabase (PostgreSQL, Auth, Storage, Realtime, RLS, PostGIS), next-intl, Leaflet, Serwist. Détails : [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

**Textes :** aucun texte visible dans le code. Un nouveau texte s’ajoute sous la même clé dans chaque fichier de [src/i18n/messages/](src/i18n/messages/) ; `npm run check:i18n` vérifie le tout.

**Publier une langue relue :** ajouter son code à `releasedDrafts` dans [src/i18n/locales.ts](src/i18n/locales.ts).

## 5. Tests

Stratégie, seuils et matrice fonctionnalité → tests : [docs/TESTS.md](docs/TESTS.md). Aucune fonctionnalité n’est terminée sans ses tests ; aucun test existant n’est supprimé ni affaibli.

## 6. Déploiement

Vercel construit le dépôt GitHub. Les migrations s’appliquent à la main (`npx supabase db push --remote=<ref>`), après une sauvegarde et avant la fusion. La marche à suivre, le retour arrière et la suite de fumée : [docs/RELEASE_CHECKLIST.md](docs/RELEASE_CHECKLIST.md). Incidents : [docs/RUNBOOK.md](docs/RUNBOOK.md). Sauvegardes : [docs/BACKUP_RESTORE.md](docs/BACKUP_RESTORE.md).

## 7. Règles de travail

- Règles permanentes : [CLAUDE.md](CLAUDE.md) ; avancement : [docs/PROGRESS.md](docs/PROGRESS.md)
- Sécurité : [docs/SECURITY.md](docs/SECURITY.md) ; performance : [docs/PERFORMANCE.md](docs/PERFORMANCE.md)
- Design : [docs/DESIGN.md](docs/DESIGN.md) ; décisions : [docs/DECISIONS.md](docs/DECISIONS.md)
- Branches : `main` (production), `development`, `feature/*` ; jamais de poussée directe sur `main`
