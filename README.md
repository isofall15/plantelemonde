# PlanteleMonde

Plateforme internationale de plantation d'arbres et de reboisement participatif.

*Ensemble, reboisons le monde 🌍*

## Prérequis

- Node.js 26 (LTS) et npm
- Docker et la Supabase CLI, à partir du moment où la base de données locale sera configurée (Prompt 05)

## Démarrage

```bash
npm ci
cp .env.example .env.local   # PowerShell : Copy-Item .env.example .env.local
npm run dev
```

Le site est servi sur http://localhost:3000, qui redirige vers `/fr`. Les couleurs, la typographie et les composants se consultent sur http://localhost:3000/fr/styleguide (en développement uniquement).

Les variables d'environnement sont décrites dans [.env.example](.env.example) et validées au démarrage par [src/lib/env.ts](src/lib/env.ts) :

- en développement, une variable obligatoire manquante produit un avertissement dans le terminal ;
- en production, elle bloque le serveur, qui indique le nom de la variable à renseigner.

`IP_HASH_SALT` est obligatoire et ne vient d’aucun service : mettez-y 32 caractères au hasard.

## Scripts

| Commande | Rôle |
|---|---|
| `npm run dev` | Serveur de développement |
| `npm run build` | Build de production |
| `npm start` | Sert le build de production |
| `npm run lint` | ESLint, sans aucun avertissement toléré |
| `npm run typecheck` | Génère les types des routes, puis vérifie TypeScript |
| `npm test` | Tests unitaires (Vitest) |
| `npm run test:watch` | Tests unitaires en mode surveillance |
| `npm run test:coverage` | Tests unitaires avec couverture et contrôle des seuils |
| `npm run test:integration` | Tests d'intégration (aucun pour l'instant : la commande réussit) |
| `npm run test:e2e` | Tests Playwright à 375, 768 et 1280 px, sur un build de production reconstruit |
| `npm run test:e2e:rtl` | Tests Playwright de l'écriture de droite à gauche, sur un build qui active l'arabe |
| `npm run check:i18n` | Contrôle des traductions : clés manquantes ou inutilisées, valeurs vides, typographie française |
| `npm run check:routes` | Contrôle des autorisations par route. **Squelette**, renforcé au Prompt 06 |
| `npm run check:bundle` | Contrôle du budget JavaScript. **Squelette**, renforcé au Prompt 17 |
| `npm run check:secrets` | Recherche de secrets dans les fichiers suivis par Git (exécuté en CI) |
| `npm run verify` | typecheck, lint, check:i18n, check:routes, tests unitaires, tests d'intégration, build |

Avant le premier `npm run test:e2e` sur une nouvelle machine :

```bash
npx playwright install chromium
```

## Textes et traductions

Aucun texte visible ne s'écrit dans le code. Un nouveau texte s'ajoute sous la même clé dans [src/i18n/messages/fr.json](src/i18n/messages/fr.json) et [src/i18n/messages/en.json](src/i18n/messages/en.json), puis s'affiche avec `getTranslations` (composant serveur) ou `useTranslations` (composant client, enveloppé dans `ClientMessages`). `npm run check:i18n` vérifie le tout. Détails : [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), section 6.

## Organisation

```text
src/app/          pages et routes (App Router), sous [locale]/
src/components/   composants d'interface
src/services/     logique métier
src/lib/          code technique (Supabase, auth, sécurité, paiements, hors ligne)
supabase/         migrations SQL
tests/            unit/, integration/, e2e/
scripts/          contrôles exécutés par npm et par la CI
docs/             cahier des charges, architecture, décisions, avancement
```

## Règles de travail

- Règles permanentes du projet : [CLAUDE.md](CLAUDE.md)
- Avancement : [docs/PROGRESS.md](docs/PROGRESS.md)
- Architecture : [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- Design system : [docs/DESIGN.md](docs/DESIGN.md)
- Décisions techniques : [docs/DECISIONS.md](docs/DECISIONS.md)
- Branches : `main` (production), `development`, `feature/*`
