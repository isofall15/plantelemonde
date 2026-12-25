# Stratégie de tests

> État : l'outillage est en place depuis le Prompt 01, les tests d'intégration de la base depuis le Prompt 05. Ces derniers tournent sur le Supabase local, avec de vrais jetons par rôle : lancez `npm run db:start` avant (voir `docs/SUPABASE_SETUP.md`). Depuis le Prompt 06, Playwright s'en sert aussi, pour ouvrir les pages privées ; sans Supabase local, ces tests-là sont ignorés, sauf en CI où ils sont obligatoires.

## 1. Niveaux

| Niveau | Outil | Dossier | Cible |
|---|---|---|---|
| Unitaire | Vitest | `tests/unit/` | Fonctions, validations Zod, services isolés, composants |
| Intégration | Vitest + Supabase local (Docker) | `tests/integration/` | RLS, déclencheurs, fonctions SQL, routes API, Server Actions |
| Bout en bout | Playwright | `tests/e2e/` | Parcours réels : inscription, plantation, modération, hors ligne, paiement simulé |

## 2. Règles

- Toute fonctionnalité reçoit ses tests de non-régression dans la même session.
- Tout bug reçoit d'abord un test qui échoue, puis le correctif (voir `docs/ANNEXES.md`, annexe A).
- Aucun test existant n'est supprimé, désactivé ou affaibli pour faire passer une étape.
- Chaque politique RLS est testée dans les deux sens : ce qui est permis et ce qui est refusé.

## 3. Seuils de couverture

| Périmètre | Minimum |
|---|---|
| `src/lib`, `src/services` | 80 % |
| Modules `auth`, `security`, `payments`, `offline` | 90 % |

## 4. Commande de validation

`npm run verify` enchaîne : typecheck, lint, check:i18n, check:routes, tests unitaires, tests d'intégration, build. Il demande donc que Docker et le Supabase local soient démarrés.
Les tests Playwright concernés s'ajoutent à cette commande dans la définition de terminé. Ils se lancent en deux fois : `npm run test:e2e` sur le build tel qu'il sera publié, puis `npm run test:e2e:rtl` sur un build qui active l'arabe.
Après chaque déploiement, la suite de fumée (`npm run test:smoke`, `tests/smoke/`) vise une adresse en ligne : lecture seule partout, parcours complet en préproduction seulement (voir `docs/RELEASE_CHECKLIST.md`, section 7).
Les performances se vérifient à part, sur une machine au calme, avec le Supabase local : `npm run check:bundle` (après un build), `npm run test:perf` (budgets en « 3G lente ») et `npm run test:lighthouse` (notes minimales). Les limites sont dans `src/constants/performance-budget.ts`, les mesures dans `docs/PERFORMANCE.md`.

## 5. Matrice fonctionnalité → tests

Statut : ✅ en place. `tests/e2e/accessibility.spec.ts` passe en plus sur toutes les pages (axe AA, téléphone et ordinateur).

| Fonctionnalité | Prompt | Unitaire | Intégration | E2E | Cas à ne pas manquer |
|---|:-:|:-:|:-:|:-:|---|
| Variables d'environnement | 01 | ✅ `tests/unit/env.test.ts`, `env-example.test.ts` | — | — | Variable manquante, secret absent du schéma public, `.env.example` synchronisé |
| Détection de secrets | 01 | ✅ `tests/unit/check-secrets.test.ts` | — | — | Fichier `.env` suivi par Git, valeur jamais affichée |
| Socle Next.js | 01 | ✅ `tests/unit/home-page.test.tsx`, `next-config.test.ts` | — | ✅ `tests/e2e/home.spec.ts` | Statut 200 aux trois tailles, pas de `X-Powered-By` |
| Design system | 02 | ✅ `tests/unit/design-tokens.test.ts`, `design-lint.test.ts`, `cn.test.ts`, `ui-utils.test.ts`, `styleguide.test.tsx`, `ui/` | — | ✅ `tests/e2e/styleguide.spec.ts`, `styleguide.visual.spec.ts` (Linux) | Ratios de contraste WCAG AA, couleurs officielles inchangées, `alt` obligatoire, axe sans violation, zones de 48 px |
| Internationalisation | 03 | ✅ `tests/unit/check-i18n.test.ts`, `format.test.ts`, `i18n-*.test.ts`, `messages.test.ts`, `language-switcher.test.tsx`, `no-hardcoded-text.test.ts` | — | ✅ `tests/e2e/i18n.spec.ts`, `tests/e2e/rtl/rtl.spec.ts` (`npm run test:e2e:rtl`) | Clés manquantes entre `fr` et `en`, URL localisées, RTL, texte codé en dur |
| Habillage des pages | — | ✅ `tests/unit/page-design.test.tsx`, `design-assets.test.ts` | — | ✅ `tests/e2e/page-design.spec.ts` | Poids des images, texte jamais sur le paysage, 320 px, moins de mouvement |
| Layout | 04 | ✅ `tests/unit/header.test.tsx`, `bottom-nav.test.tsx`, `mobile-menu.test.tsx`, `footer.test.tsx`, `layout-states.test.tsx`, `placeholder-pages.test.tsx`, `navigation-utils.test.ts` | — | ✅ `tests/e2e/base-pages.spec.ts`, `layout.spec.ts`, `mobile-menu.spec.ts`, `links.spec.ts`, `home.visual.spec.ts` (Linux) | 375, 768 et 1280 px, bouton Don toujours visible, aucun lien mort, focus piégé, segments privés fermés aux visiteurs |
| Schéma et RLS | 05 | — | ✅ `tests/integration/db/` : `access-matrix`, `rls-guard`, `plantations`, `profiles-and-roles`, `handle-new-user`, `counters`, `audit-logs`, `rate-limits`, `storage`, `seed` | — | Chaque table × chaque rôle × chaque opération, table sans RLS, position exacte, compteurs sous accès concurrents, comptes de test hors local |
| Couche de sécurité | 06 | ✅ `tests/unit/auth/`, `tests/unit/security/`, `check-routes.test.ts` | ✅ `tests/integration/security/access.test.ts` | ✅ `tests/e2e/security.spec.ts` ; pages privées dans `base-pages.spec.ts` et `links.spec.ts` | Route non déclarée refusée, limitation de débit, chaque rôle avec son jeton, compte suspendu, origine étrangère, redirection ouverte, secrets masqués dans les journaux, CSP à nonce |
| Authentification | 07 | ✅ `tests/unit/auth/` : `validations`, `helpers`, `services`, `actions`, `forms`, `pages` | ✅ `tests/integration/auth/auth.test.ts` (codes lus dans Mailpit) | ✅ `tests/e2e/auth.spec.ts` | Code à six chiffres réel, code faux ou expiré, non-énumération, adresse inscrite d'abord par quelqu'un d'autre, sessions révoquées, destination externe refusée |
| Déclaration de plantation | 08, 09 | 08 : ✅ `tests/unit/plantations/`, `tests/unit/security/multipart.test.ts` · 09 : ✅ `tests/unit/offline/`, `tests/unit/plantations/plant-wizard.test.tsx` | 08 : ✅ `tests/integration/plantations/api.test.ts`, `tests/integration/db/declaration.test.ts` · 09 : ✅ listes et position de la photo, dans `api.test.ts` | 08 : ✅ `tests/e2e/plantations-api.spec.ts`, sur le build de production · 09 : ✅ `tests/e2e/plant.spec.ts` | Double envoi du même `client_id`, envois simultanés, faux JPEG, polyglotte, EXIF GPS publié, plantation d’un autre, modération sans le rôle, position exacte dans une réponse publique, compteurs après une suite aléatoire. Au 09 : GPS refusé, coordonnées impossibles, photo illisible ou trop lourde, double appui, réseau coupé, réponse perdue puis second essai, rechargement au milieu |
| Espace personnel | 10 | ✅ `tests/unit/dashboard/` | ✅ `tests/integration/dashboard/`, `tests/integration/profile/` | ✅ `tests/e2e/dashboard.spec.ts`, `dashboard.visual.spec.ts` (Linux) | Arbre d’une autre personne, suppression du compte, photo de profil sans métadonnées |
| Modération | 11 | ✅ `tests/unit/admin/` | ✅ `tests/integration/admin/`, `tests/integration/db/server-writes.test.ts` | ✅ `tests/e2e/admin.spec.ts`, `admin-review.visual.spec.ts` (Linux) | Double approbation, rôle insuffisant, écriture dans `audit_logs`, sa propre déclaration |
| Statistiques et compteur | 12 | ✅ `tests/unit/statistics/` | ✅ `tests/integration/db/statistics.test.ts`, `counters.test.ts` | ✅ `tests/e2e/statistics.spec.ts`, `statistics.visual.spec.ts` (Linux) | Seules les `approved` sont comptées, tableau lu à la place du graphique |
| Carte | 13 | ✅ `tests/unit/map/` | ✅ `tests/integration/db/map.test.ts`, `map-load.test.ts`, `tests/integration/map/` | ✅ `tests/e2e/map.spec.ts`, `map.visual.spec.ts` (Linux) | Aucune position exacte exposée, plafond de résultats, clavier |
| Galerie et profils publics | 14 | ✅ `tests/unit/gallery/` | ✅ `tests/integration/db/gallery.test.ts`, `gallery-load.test.ts`, `tests/integration/gallery/` | ✅ `tests/e2e/gallery.spec.ts`, `gallery.visual.spec.ts` (Linux) | Ni e-mail ni plantation non approuvée |
| Pages publiques et contact | 15 | ✅ `tests/unit/public/` | ✅ `tests/integration/db/public-pages.test.ts`, `tests/integration/contact/` | ✅ `tests/e2e/public-pages.spec.ts`, `public-pages.visual.spec.ts` (Linux) | Honeypot, Turnstile invalide, limite par adresse |
| PWA et hors ligne | 16 | ✅ `tests/unit/offline/` | ✅ `tests/integration/plantations/offline-sync.test.ts` | ✅ `tests/e2e/pwa.spec.ts`, `plant.spec.ts` | Coupure pendant l’envoi, reprise sans doublon, mise à jour de l’application |
| Performance | 17 | ✅ `tests/unit/performance/`, `tests/unit/data-saver/`, `tests/unit/check-bundle.test.ts` | — | ✅ `tests/e2e/static-cache.spec.ts`, `data-saver.spec.ts`, `tests/performance/budgets.spec.ts` (`npm run test:perf`), Lighthouse CI | Budgets par page, ni carte ni administration d'emblée, cache et compression, LCP et CLS en réseau lent |
| SEO et indexation | 18 | ✅ `tests/unit/seo/` | — | ✅ `tests/e2e/seo.spec.ts` | Titres et descriptions uniques, canonical, hreflang, zones privées non indexées, sitemap et robots.txt, 404 localisée |
| Intrusion et secrets | 18 | ✅ `tests/unit/check-client-secrets.test.ts` | ✅ `tests/integration/db/server-writes.test.ts` | ✅ `tests/e2e/intrusion.spec.ts` | Accès anonyme, élévation de privilèges, injections, faux fichiers, redirection ouverte, autre origine, énumération de comptes, secret dans les fichiers servis |
| Sauvegarde et restauration | 18 | — | ✅ `tests/integration/backup/restore.test.ts` | — | Phrase secrète courte ou fausse, restauration sans confirmation, fichier incomplet |
| Publication | 18 | — | — | ✅ `tests/smoke/` (adresse en ligne) | Jamais de compte d'essai en production |
| Réseau social | 19 | ✅ `tests/unit/social/` | ✅ `tests/integration/db/social.test.ts`, `tests/integration/social/` | ✅ `tests/e2e/social.spec.ts`, `social.visual.spec.ts` (Linux) | XSS, anti-spam, signalements, temps réel |
| Messagerie | 20 | ✅ `tests/unit/messaging/` | ✅ `tests/integration/db/messaging.test.ts`, `tests/integration/messaging/api.test.ts` | ✅ `tests/e2e/messaging.spec.ts`, `messaging.visual.spec.ts` (Linux) | Lecture de la conversation d'un tiers, écoute temps réel d'un tiers, blocage, message renvoyé deux fois, plafonds, envoi hors ligne, deux comptes supprimés au même moment ; chiffrement : texte jamais en base, message déplacé ou modifié, envoi en clair ou avec une clé périmée, clé fausse à un signalement, code de secours faux, nouvel appareil, code perdu |
| Dons | 21 | ✅ `tests/unit/payments/` | ✅ `tests/integration/payments/donations.test.ts`, `tests/integration/db/access-matrix.test.ts` | ✅ `tests/e2e/donations.spec.ts`, `donations.visual.spec.ts` (Linux), avec un faux SasPay (`tests/helpers/fake-saspay.ts`) | Webhook non signé, trop vieux, rejoué dix fois ou simultané ; montant, devise ou statut divergents ; transaction inconnue ; écriture depuis le navigateur ; dons d'autrui ; adresse de retour manipulée ; clé absente des réponses |
| Boutiques et abonnements | 22 | ✅ `tests/unit/shops/` | ✅ `tests/integration/db/shops.test.ts`, `tests/integration/shops/` | ✅ `tests/e2e/shops.spec.ts`, `shops.visual.spec.ts` (Linux) | Sixième boutique, expiration, éligibilité, tâche planifiée sans secret |
| Produits | 23 | ✅ `tests/unit/products/` | ✅ `tests/integration/db/products.test.ts`, `tests/integration/products/` | ✅ `tests/e2e/marketplace.spec.ts`, `marketplace.visual.spec.ts` (Linux) | Seizième produit, troisième photo, boutique suspendue |
| Administration complète | 24 | ✅ `tests/unit/admin/` | ✅ `tests/integration/admin/matrix.test.ts`, `behaviors.test.ts`, `flows.test.ts`, `tests/integration/db/administration.test.ts` | ✅ `tests/e2e/admin-content.spec.ts`, `admin.visual.spec.ts` (Linux) | Matrice rôle × action, dernier superadministrateur, confirmation par mot de passe |
| Finalisation | 25 | ✅ `tests/unit/i18n-drafts.test.ts`, `seo/share-card.test.ts`, `seo/service.test.ts`, `email-typography.test.ts`, `design-lint.test.ts` | ✅ `tests/integration/db/storage.test.ts` (logos et photos) | ✅ `tests/e2e/accessibility.spec.ts`, `seo.spec.ts`, `rtl/rtl.spec.ts`, `page-design.spec.ts`, `tests/performance/budgets.spec.ts` | Langue en brouillon jamais servie, toutes les pages auditées, actualités et boutiques au plan du site, logo d’une boutique fermée effacé, photo de 480 px sur téléphone |
