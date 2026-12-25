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

Colonne « Mesuré » : état du 25 décembre 2026 (Prompt 25), sur ce poste sauf mention.

| Ce qui est limité | Limite | Mesuré | Vérifié par |
|---|---|---|---|
| JavaScript initial d’une page publique, hors socle React et Next.js (gzip) | 100 Ko | 99,2 Ko au plus (connexion, 68 pages) | `npm run check:bundle` |
| Bibliothèque de carte, à la demande (gzip) | 52 Ko | 45,8 Ko | `check:bundle` |
| Feuille de style (gzip) | 12 Ko | 9,7 Ko | `check:bundle` |
| Polices préchargées | 1 fichier, 10 Ko | 1, 8 Ko | `check:bundle` |
| Carte, graphiques ou administration sur une page publique sans rapport | aucun | aucun | `check:bundle` |
| LCP, accueil | 2,5 s | 2,4 s sur le poste (poste chargé), 1,4 s en CI | `npm run test:perf` |
| LCP, galerie (voir ci-dessous) | 2,5 s | 2,9 à 3,0 s sur le poste (poste chargé), 2,0 s en CI | `test:perf` |
| CLS | 0,1 | 0,00 à 0,03 (39 pages) | `test:perf` |
| Poids total de l’accueil, images comprises | 300 Ko | 286 Ko | `test:perf` |
| Poids de la première page de galerie | 500 Ko (450 en économie de données) | 437 Ko | `test:perf` |
| Première étape de « Planter » affichée | 12 s | 9,5 à 12,6 s sur le poste (deux essais sur trois sous 12 s) | `test:perf` |
| Lighthouse : performance, carte à part | 0,8 (carte 0,5) | 0,85 à 0,97 (carte 0,66) | `npm run test:lighthouse` |
| Lighthouse : accessibilité, bonnes pratiques, SEO | 0,95, 0,9, 0,9 | 0,97 au moins, 0,96, 1 | `test:lighthouse` |

**Budget de la page carte.** La carte est son contenu principal : sa bibliothèque (45,8 Ko) est chargée en plus, à la demande, avec son propre budget ; sa note de performance a un seuil distinct.

## 4. Ce qui n’est pas atteint

- **Galerie, LCP < 2,5 s, sur ce poste seulement :** la CI le tient avec de la marge (1,9 à 2,0 s), mais sur le poste de développement les mesures vont de 2,2 à 3,4 s selon la charge (médiane de 3,0 s le 25 décembre, poste chargé) : `test:perf` peut y échouer, avec le même poids de page qu’en CI. Le temps est celui de l’arrivée de la première photo, en concurrence avec la page, la feuille de style, les polices et les scripts. La CI garde un garde-fou à 3 s.
- **« Planter », délai de 12 s, sur ce poste :** un essai sur trois le dépasse (12,6 s) quand le poste est chargé, pour le même poids de page qu’en ligne.
- **« Planter » :** l’assistant n’existe que dans le navigateur, où se trouve son brouillon ; il attend donc 260 Ko de scripts, dont 31 Ko de validation (Zod) et 14 Ko de gestion de formulaire. Les alléger demande de revoir les validations partagées avec le serveur.
- **Carte, Lighthouse 0,66 :** Leaflet occupe le processeur au moment d’afficher la carte.

## 5. Toutes les pages (Prompt 25)

Une mesure par page, en « 3G lente », compte et données de démonstration, base neuve. L’espace personnel et l’administration sont mesurés connectés. Ce poste est environ deux fois plus lent que la CI.

| Page | Total (Ko) | JS (Ko) | Images (Ko) | LCP (s) | CLS |
|---|---|---|---|---|---|
| /fr | 286 | 201 | 23 | 3,3 | 0 |
| /fr/galerie | 437 | 205 | 161 | 3,6 | 0 |
| /fr/carte | 284 | 213 | 6 | 2,5 | 0 |
| /fr/statistiques | 276 | 198 | 9 | 2,8 | 0 |
| /fr/a-propos | 279 | 198 | 23 | 2,6 | 0,001 |
| /fr/partenaires | 261 | 198 | 9 | 2,8 | 0 |
| /fr/contact | 321 | 250 | 6 | 2,8 | 0 |
| /fr/connexion | 322 | 251 | 6 | 1,8 | 0 |
| /fr/inscription | 322 | 251 | 6 | 2,5 | 0 |
| /fr/mot-de-passe-oublie | 321 | 251 | 6 | 2,0 | 0 |
| /fr/actualites | 255 | 196 | 6 | 2,2 | 0 |
| /fr/actualites/[adresse] | 256 | 196 | 6 | 2,2 | 0 |
| /fr/marketplace | 302 | 204 | 32 | 2,7 | 0 |
| /fr/don | 290 | 218 | 6 | 2,5 | 0 |
| /fr/mentions-legales | 257 | 196 | 6 | 2,2 | 0 |
| /fr/politique-de-confidentialite | 258 | 196 | 6 | 2,3 | 0 |
| /en | 311 | 201 | 49 | 2,7 | 0,001 |
| /fr/galerie/arbre/[id] | 294 | 204 | 32 | 2,9 | 0 |
| /fr/profil/[id] | 401 | 203 | 136 | 3,2 | 0 |
| /fr/boutique/[id] | 286 | 198 | 32 | 2,2 | 0 |
| /fr/marketplace/[id] | 288 | 200 | 32 | 2,5 | 0 |
| /fr/planter | 332 | 267 | 6 | 2,1 | 0 |
| /fr/dashboard | 268 | 200 | 6 | 2,3 | 0 |
| /fr/dashboard/plantations | 264 | 200 | 6 | 2,2 | 0 |
| /fr/dashboard/messages | 266 | 201 | 6 | 2,5 | 0 |
| /fr/dashboard/notifications | 267 | 200 | 6 | 2,4 | 0 |
| /fr/dashboard/boutiques | 260 | 198 | 6 | 2,8 | 0 |
| /fr/dashboard/parametres | 355 | 270 | 6 | 3,1 | 0 |
| /fr/dashboard/dons | 259 | 198 | 6 | 2,1 | 0 |
| /fr/admin | 261 | 196 | 6 | 2,4 | 0 |
| /fr/admin/plantations | 306 | 215 | 6 | 2,2 | 0 |
| /fr/admin/boutiques | 321 | 249 | 6 | 2,0 | 0,003 |
| /fr/admin/produits | 347 | 249 | 32 | 2,7 | 0 |
| /fr/admin/utilisateurs | 270 | 196 | 6 | 1,9 | 0 |
| /fr/admin/contenus/actualites | 288 | 216 | 6 | 2,1 | 0 |
| /fr/admin/finances | 296 | 216 | 6 | 2,1 | 0 |
| /fr/admin/journal | 274 | 198 | 6 | 2,1 | 0 |
| /fr/admin/parametres | 296 | 216 | 6 | 2,1 | 0 |

**Corrigé à cette occasion :**

| Défaut | Avant | Après |
|---|---|---|
| Fiches d’un arbre et d’un produit : photo de 960 px sur un téléphone (la galerie prenait déjà 480 px) | LCP 8,6 s, 110 Ko d’image | 2,5 à 2,9 s, 32 Ko |
| Boutique et marketplace : même photo de 960 px pour chaque carte | 110 Ko par photo | 32 Ko |
| Pages courtes (connexion, mot de passe oublié, espace personnel, administration) : le feuillage décoratif, chargé à part, devenait le plus grand élément, une à deux secondes après le texte | connexion 3,5 s, administration 3,3 à 3,6 s | 1,8 s, 1,9 à 2,7 s |

Le feuillage est désormais écrit dans la feuille de style (environ 400 octets compressés). Un essai vérifie qu’il reste identique à son fichier ; un autre, qu’un téléphone ne demande aucune photo de 960 px sur les fiches, la boutique et le marketplace.

**Au-dessus de 2,5 s sur ce poste, sans budget propre :** accueil en mesure isolée, galerie, statistiques, à propos, partenaires, contact, fiches d’arbre et de profil, marketplace, paramètres. Leur poids est celui des autres pages. La CI est environ deux fois plus rapide que ce poste : sur la version précédente, les pages qu’elle mesurait déjà y étaient entre 1,4 et 2,0 s, sauf la connexion et l’espace personnel (3,0 à 3,2 s), que la correction du feuillage vise.

## 6. Base de données

Avec 50 000 arbres (`EXPLAIN ANALYZE`, transaction annulée) : galerie 5 ms, derniers arbres 6 ms, carte d’une région 24 ms, recherche de ville 15 ms, statistiques 1 à 4 ms, espace personnel et file de modération moins de 1 ms, carte du monde entier 483 ms. Cette dernière relit tous les arbres, un index n’y changerait rien, et sa réponse est gardée 60 s. Aucune migration.

## 7. Refaire les mesures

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
