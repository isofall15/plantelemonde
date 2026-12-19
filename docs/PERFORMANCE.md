# Performance

Mesures du Prompt 17, le 2026-12-18. Les limites sont dans `src/constants/performance-budget.ts`.

## 1. Comment on mesure

- **« 3G lente » :** 400 kbit/s, 400 ms d’aller-retour, processeur quatre fois plus lent, cache vide, sans Service Worker (D-082). Profil de téléphone : 375 × 812, densité 2,75.
- **Données :** un compte et douze arbres publiés, avec des photos au poids réaliste (`scripts/perf/seed.mjs`), posés puis retirés par les scripts. Base locale uniquement.
- **Serveur :** `next start` sur ce poste (HTTP/1.1, gzip). En ligne, Vercel sert en HTTP/2 et Brotli ; cela n’a pas été mesuré, pas plus qu’un vrai téléphone.
- **Précision :** ce poste varie du simple au double en vitesse d’une mesure à l’autre. Un temps isolé vaut à quelques centaines de millisecondes près.

## 2. Avant et après

« Avant » : la branche `development` (commit `0fd4d05`). Une mesure par page.

### En « 3G lente »

| Page | Requêtes | Total (Ko) | JS (Ko) | Images (Ko) | Polices (Ko) | LCP (s) | CLS |
|---|---|---|---|---|---|---|---|
| /fr | 27 → 22 | 311 → 278 | 194 → 195 | 25 → 25 | 62 → 27 | 3,7 → 2,5 | 0,00 → 0,00 |
| /fr/galerie | 52 → 27 | 1 049 → 433 | 275 → 199 | 636 → 167 | 62 → 35 | 16,9 → 2,5 | 0,00 → 0,00 |
| /fr/carte | 26 → 22 | 303 → 278 | 207 → 208 | 8 → 8 | 62 → 35 | 2,9 → 2,0 | 0,00 → 0,00 |
| /fr/statistiques | 26 → 22 | 294 → 269 | 192 → 193 | 10 → 10 | 62 → 35 | 3,2 → 2,6 | 0,00 → 0,00 |
| /fr/a-propos | 27 → 22 | 306 → 272 | 191 → 192 | 25 → 25 | 62 → 27 | 3,0 → 2,1 | 0,00 → 0,00 |
| /fr/partenaires | 26 → 21 | 287 → 254 | 191 → 192 | 10 → 10 | 62 → 27 | 2,8 → 2,4 | 0,37 → 0,01 |
| /fr/contact | 27 → 23 | 339 → 314 | 244 → 244 | 8 → 8 | 62 → 35 | 2,9 → 2,3 | 0,00 → 0,00 |
| /fr/connexion | 27 → 23 | 341 → 316 | 245 → 245 | 8 → 8 | 62 → 35 | 2,5 → 3,8 | 0,00 → 0,00 |
| /fr/inscription | 27 → 23 | 341 → 315 | 244 → 245 | 8 → 8 | 62 → 35 | 2,5 → 2,4 | 0,00 → 0,00 |
| /en | 48 → 23 | 540 → 304 | 275 → 195 | 127 → 51 | 62 → 27 | 2,9 → 2,7 | 0,00 → 0,00 |
| /fr/planter | 28 → 23 | 358 → 324 | 259 → 259 | 8 → 8 | 62 → 27 | 2,7 → 2,4 | 0,15 → 0,00 |
| /fr/dashboard | 25 → 20 | 293 → 259 | 193 → 194 | 8 → 8 | 62 → 27 | 3,8 → 3,6 | 0,00 → 0,00 |

LCP : affichage du plus grand élément. CLS : décalages de mise en page cumulés. Accueil et galerie, médiane de cinq mesures après : **2,0 s** et **2,4 à 2,6 s**.

### Lighthouse (mobile, médiane de trois)

| Page | Performance | Accessibilité | Bonnes pratiques | SEO | LCP simulé (s) | Blocage (ms) |
|---|---|---|---|---|---|---|
| /fr | 89 → 93 | 100 → 100 | 100 → 100 | 100 → 100 | 1,0 → 1,1 | 438 → 310 |
| /fr/galerie | 75 → 85 | 99 → 99 | 100 → 100 | 100 → 100 | 4,4 → 3,2 | 402 → 348 |
| /fr/carte | 64 → 66 | 97 → 97 | 96 → 96 | 100 → 100 | 4,9 → 4,6 | 704 → 675 |
| /fr/statistiques | 89 → 86 | 100 → 100 | 100 → 100 | 100 → 100 | 1,0 → 1,1 | 452 → 570 |
| /fr/a-propos | 92 → 97 | 100 → 100 | 100 → 100 | 100 → 100 | 0,9 → 0,9 | 344 → 191 |

La catégorie « PWA » n’existe plus dans Lighthouse : voir D-080.

## 3. Budgets

| Ce qui est limité | Limite | Mesuré | Vérifié par |
|---|---|---|---|
| JavaScript initial d’une page publique, hors socle React et Next.js (gzip) | 100 Ko | 95,2 Ko au plus (connexion) | `npm run check:bundle` |
| Bibliothèque de carte, à la demande (gzip) | 52 Ko | 45,8 Ko | `check:bundle` |
| Feuille de style (gzip) | 12 Ko | 9 Ko | `check:bundle` |
| Polices préchargées | 1 fichier, 10 Ko | 1, 8 Ko | `check:bundle` |
| Carte, graphiques ou administration sur une page publique sans rapport | aucun | aucun | `check:bundle` |
| LCP, accueil | 2,5 s | 2,0 s sur le poste, 1,4 s en CI | `npm run test:perf` |
| LCP, galerie (voir ci-dessous) | 2,5 s | 2,4 à 2,6 s sur le poste, 1,9 s en CI | `test:perf` |
| CLS | 0,1 | 0,00 à 0,03 | `test:perf` |
| Poids total de l’accueil, images comprises | 300 Ko | 278 Ko | `test:perf` |
| Poids de la première page de galerie | 500 Ko (450 en économie de données) | 433 Ko (431) | `test:perf` |
| Première étape de « Planter » affichée | 12 s | 9 à 10,7 s | `test:perf` |
| Lighthouse : performance, carte à part | 0,8 (carte 0,5) | 0,85 à 0,97 (carte 0,66) | `npm run test:lighthouse` |
| Lighthouse : accessibilité, bonnes pratiques, SEO | 0,95, 0,9, 0,9 | 0,97 au moins, 0,96, 1 | `test:lighthouse` |

**Budget de la page carte.** La carte est son contenu principal : sa bibliothèque (45,8 Ko) est chargée en plus, à la demande, avec son propre budget ; sa note de performance a un seuil distinct.

## 4. Ce qui n’est pas atteint

- **Galerie, LCP < 2,5 s, sur ce poste seulement :** la CI le tient avec de la marge (1,9 s), mais sur le poste de développement les mesures vont de 2,2 à 3,2 s (médianes autour de 2,5 s) : `test:perf` peut y échouer. Le temps est celui de l’arrivée de la première photo, en concurrence avec la page, la feuille de style, les polices et les scripts. La CI garde un garde-fou à 3 s.
- **Connexion, LCP :** 2,5 s avant, 3,8 s après, alors que le premier affichage est plus tôt (2,1 s contre 2,5 s). L’élément mesuré est le feuillage décoratif d’arrière-plan (350 octets), qui arrive désormais après les polices. Page hors budget.
- **« Planter » :** l’assistant n’existe que dans le navigateur, où se trouve son brouillon ; il attend donc 260 Ko de scripts, dont 31 Ko de validation (Zod) et 14 Ko de gestion de formulaire. Les alléger demande de revoir les validations partagées avec le serveur.
- **Carte, Lighthouse 0,66 :** Leaflet occupe le processeur au moment d’afficher la carte.

## 5. Base de données

Avec 50 000 arbres (`EXPLAIN ANALYZE`, transaction annulée) : galerie 5 ms, derniers arbres 6 ms, carte d’une région 24 ms, recherche de ville 15 ms, statistiques 1 à 4 ms, espace personnel et file de modération moins de 1 ms, carte du monde entier 483 ms. Cette dernière relit tous les arbres, un index n’y changerait rien, et sa réponse est gardée 60 s. Aucune migration.

## 6. Refaire les mesures

Avec le Supabase local démarré :

```powershell
npm run test:perf
```

```powershell
npm run test:lighthouse
```

```powershell
npm run check:bundle
```

Le relevé de toutes les pages (`tests/performance/audit.spec.ts`) ne juge rien : si une page ne cesse jamais de demander quelque chose au réseau, il le signale sous son tableau, avec les adresses, au lieu d’échouer.

Analyse du contenu des paquets : `npx next analyze`.
