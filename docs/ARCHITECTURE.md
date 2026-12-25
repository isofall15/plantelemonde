# Architecture de PlanteleMonde

> État : architecture cible, issue du cahier des charges et des prompts. Existent déjà : le socle Next.js, les pages publiques de base (Prompts 01 à 04), le schéma de base de données avec sa RLS et son stockage (Prompt 05) et la couche de sécurité : clients Supabase, gardes d'accès, proxy (Prompt 06). À mettre à jour à mesure que les modules sont construits.

## 1. Vue d'ensemble

Une seule application Next.js (App Router, TypeScript strict), déployée sur Vercel, adossée à Supabase.

```text
 Navigateur / PWA                     Vercel                          Supabase
┌──────────────────┐        ┌──────────────────────────┐        ┌────────────────────┐
│ Pages (RSC)      │        │ Pages publiques          │ lecture│ Vues publiques     │
│ Îlots client     │──────▶ │  statiques ou ISR        │───────▶│ (colonnes sûres)   │
│ Service Worker   │        ├──────────────────────────┤        ├────────────────────┤
│ IndexedDB        │        │ Pages privées            │ session│ Auth               │
└──────────────────┘        │ Server Actions, API      │───────▶│ PostgreSQL + RLS   │
                            │  ↓                       │        │ + PostGIS          │
                            │ src/services  (métier)   │        │ Storage, Realtime  │
                            │ src/lib       (technique)│        └────────────────────┘
                            ├──────────────────────────┤
                            │ api/webhooks             │◀────── saspay
                            └──────────────────────────┘
```

## 2. Couches

| Couche | Emplacement | Responsabilité | Interdit |
|---|---|---|---|
| Présentation | `src/components/`, pages | Affichage, interactions | Logique métier |
| Entrées serveur | pages privées, `src/app/api/`, Server Actions | Validation, appel du service, réponse | Logique métier, requêtes directes |
| Métier | `src/services/` | Règles fonctionnelles, orchestration | Dépendance à l'interface |
| Technique | `src/lib/` | Clients Supabase, auth, sécurité, paiements, hors ligne | Texte visible codé en dur |
| Données | `supabase/migrations/` | Schéma, RLS, déclencheurs, fonctions, index | Modification manuelle hors migration |

## 3. Flux de données

### 3.1. Lecture publique (accueil, carte, galerie, statistiques)

1. Page statique ou ISR.
2. Client Supabase public, sans cookies.
3. Lecture de vues ou de fonctions qui n'exposent que les plantations `approved`, avec une position approximative.
4. Statistiques lues depuis des compteurs agrégés, jamais recalculées à chaque affichage.
5. Carte : requêtes par emprise et niveau de zoom, agrégats, plafond de résultats.

### 3.2. Opération privée

```text
requête → validation Zod → getUser() → contrôle du rôle → service → RLS → (audit_logs) → réponse
```

Le proxy ou middleware peut rediriger tôt, mais ne constitue jamais le contrôle d'accès.

Pour ajouter un point d'entrée privé (détail : `docs/SECURITY.md`, section 6) :

- **route d'API :** la déclarer dans `apiRoutes` (`src/lib/security/route-policy.ts`), puis écrire `export const POST = withApi({ route: "POST /api/…", schema }, handler)` ;
- **action serveur :** la déclarer dans `serverActions`, puis écrire `export const nom = withAction({ action: "…", schema }, handler)` dans un fichier `"use server"` ;
- **page :** la placer sous une zone de `privateAreas`, avec `export const dynamic = "force-dynamic"` et `await guardPage(zone, locale)` en tête du layout et de la page.

`npm run check:routes` refuse tout point d'entrée qui ne suit pas ces formes.

### 3.3. Déclaration d'une plantation, en ligne ou hors ligne

1. L'assistant « Planter un arbre » génère un `client_id` (UUID v4) à son ouverture et compresse la photo dans le navigateur. Il envoie par `PlantationSubmitter` (`src/lib/offline/submitter.ts`), jamais directement à l'API.
2. Sans réseau : la saisie reste à l'écran. Au Prompt 16, une seconde implémentation de `PlantationSubmitter` conservera formulaire et photo dans IndexedDB.
3. Au retour du réseau : envoi séquentiel, nouvelles tentatives avec attente exponentielle.
4. Le serveur traite l'envoi de façon idempotente sur `(user_id, client_id)` : aucun doublon.
5. La plantation est créée en `pending`.
6. Un modérateur ou un administrateur l'approuve, la refuse, la signale ou demande une correction.
7. Seule l'approbation la rend publique et l'intègre au compteur officiel.

### 3.4. Paiement (dons, puis abonnements des boutiques)

1. Le serveur crée une transaction `pending` avec une référence unique et un montant calculé côté serveur.
2. L'utilisateur paie chez le prestataire.
3. Le prestataire appelle le webhook ; la signature est vérifiée.
4. Le serveur interroge l'API du prestataire et compare statut, montant, devise et référence.
5. Seule cette vérification confirme le paiement. Le retour du navigateur n'a aucun effet.

## 4. Schéma des dossiers (cible)

```text
plantelemonde/
├── CLAUDE.md
├── design/logos/              # sources graphiques
├── docs/                      # documentation technique
├── prompts/                   # prompts de construction, P00 à P25
├── public/                    # images, logos, icons, fonts, manifest.json
├── src/
│   ├── app/
│   │   ├── [locale]/
│   │   │   ├── layout.tsx
│   │   │   ├── page.tsx
│   │   │   ├── planter/  carte/  galerie/  statistiques/
│   │   │   ├── a-propos/  partenaires/  contact/  don/
│   │   │   ├── marketplace/  boutique/  profil/
│   │   │   ├── connexion/  inscription/
│   │   │   ├── (dashboard)/dashboard/
│   │   │   │   └── plantations/  messages/  notifications/  boutiques/  parametres/
│   │   │   └── (admin)/admin/
│   │   │       └── utilisateurs/  plantations/  boutiques/  produits/
│   │   │           dons/  partenaires/  signalements/  parametres/
│   │   └── api/
│   │       └── plantations/  payments/  donations/  shops/  products/  webhooks/
│   ├── components/            # ui, layout, home, plantations, map, gallery,
│   │                          # statistics, marketplace, dashboard, admin
│   ├── lib/                   # supabase, auth, security, validations, payments,
│   │                          # geolocation, offline, email, utils
│   ├── services/
│   ├── hooks/  types/  constants/  i18n/  styles/
├── supabase/                  # migrations/, seed.sql, config.toml
└── tests/                     # unit/, integration/, e2e/
```

Les noms de dossiers ci-dessus sont les noms internes. Les URL visibles sont localisées par les `pathnames` de next-intl.

## 5. Base de données

Schéma posé au Prompt 05 (`supabase/migrations/`), complété aux Prompts 15 et 19, à compléter aux Prompts 20 à 24. Liste de référence : section 12 du cahier des charges. Le code importe le type `Database` depuis `src/types/supabase.ts`, qui précise les types générés dans `src/types/database.ts`.

### 5.1. Tables

Toutes ont la RLS activée. « Personne » veut dire : aucun accès depuis le navigateur ; le serveur passe par la clé Service Role.

| Table | Contenu | Lecture depuis le navigateur | Écriture depuis le navigateur |
|---|---|---|---|
| `continents`, `countries`, `tree_types` | Référentiels, noms en français et en anglais | Tout le monde | Personne |
| `profiles` | Profil, sans adresse e-mail | La personne, la modération. Le public par la vue `public_profiles` | La personne, ses propres champs. Un administrateur, le statut d'autrui ; le statut d'un administrateur, un superadministrateur seulement ; un superadministrateur ne se suspend pas |
| `user_roles` | Rôles | La personne, les administrateurs | Les administrateurs ; `admin` et `superadmin`, un superadministrateur seulement |
| `plantations` | Un arbre par ligne | La personne, la modération. Le public par la vue `public_plantations` : arbres approuvés, position arrondie | La personne : sa déclaration, tant qu'elle est en attente ou à corriger. La modération : la décision |
| `plantation_photos` | Chemins et dimensions des photos | La personne, la modération | Personne |
| `plantation_history` | Valeurs d'avant chaque modification d'une déclaration ou de sa décision | La modération | Personne. Tenue par déclencheur |
| `notifications` | Événements adressés à une personne | La personne | La personne : « lue », rien d'autre |
| `audit_logs` | Actions sensibles | Les administrateurs | Personne. Le serveur ajoute ; nul ne modifie ni ne supprime |
| `rate_limits` | Limitation de débit, par `check_rate_limit()` | Personne | Personne |
| `comments` | Commentaires d'un arbre : visible, masqué ou supprimé | L'auteur, la modération. Le public par `plantation_comments()` : visibles, arbre publié | Personne |
| `reactions` | Une par arbre, par personne et par type | La personne, les siennes | Personne |
| `plantation_social_counts` | Compteurs de commentaires et de réactions. Tenus par déclencheur | Le public par `social_counts()` : arbres publiés | Personne |
| `reports` | Signalements | L'auteur, la modération | Personne |
| `banned_words` | Mots refusés dans un commentaire | Les administrateurs | Personne |
| `notification_channels` | Nom du canal temps réel de chaque personne | Personne | Personne |
| `shops`, `shop_subscriptions` | Boutiques et abonnements | La personne, la modération. Le public par la vue `public_shops` : boutiques payées | La personne, les informations de sa boutique |
| `product_categories` | Les seize catégories, dans l'ordre du cahier des charges | Tout le monde | Personne |
| `products` | Produits d'une boutique | Le vendeur, la modération. Le public par la vue `public_products` et la fonction `product_page()` : produits en vente des boutiques ouvertes | Le vendeur : publier (boutique ouverte) et corriger |
| `product_photos` | Deux photos au plus par produit | Le vendeur, la modération | Personne |
| `product_clicks` | Un nombre de clics WhatsApp par produit | Le vendeur par `product_interactions()` | Personne |
| `stats_global`, `stats_by_continent`, `stats_by_country`, `stats_by_tree_type`, `stats_daily` | Compteurs des arbres approuvés | Tout le monde | Personne. Tenus par déclencheur, recalculés par `rebuild_stats()` |

Ce que la base fait d'elle-même, quel que soit le code qui écrit :

- à l'inscription, elle crée le profil et le rôle `user` ;
- elle déduit le continent du pays et calcule la position publique, arrondie à 0,01 degré (environ 1 km) ;
- à l'approbation, elle date et signe la décision, met les compteurs à jour dans la même transaction et donne le rôle `planter` ;
- quand l'auteur corrige sa déclaration, elle la repasse en attente ;
- quand un compte est supprimé, ses arbres restent, sans `user_id`.

Les contrôles de rôle lisent la base à chaque requête : une suspension ou un retrait de rôle prend effet aussitôt, sans attendre l'expiration du jeton.

### 5.2. Cycle de vie d'une photo

```text
navigateur ──▶ serveur ──▶ plantation-pending ──▶ modération ──▶ plantation-public
 compresse     contrôle,    privé : l'auteur        approuve      lecture publique
               ré-encode,   et la modération                     
               retire EXIF                        refuse, ou demande une correction :
                                                  la photo reste privée
```

1. **Envoi.** Le navigateur compresse la photo et l'envoie à l'API, jamais directement au public (Prompts 08 et 09).
2. **Contrôle.** Le serveur vérifie le fichier, le ré-encode en WebP (480 px et 960 px de large) et en retire toutes les métadonnées, dont la position GPS.
3. **En attente.** Il dépose les variantes dans `plantation-pending/{user_id}/{plantation_id}/{nom aléatoire}-480.webp` et `-960.webp`, puis écrit en une transaction la déclaration, la ligne `plantation_photos` et `primary_photo_id` (`create_plantation`, `revise_plantation`). `storage_path` est la variante moyenne : le fichier reçu n'est pas conservé. L'auteur ne peut ni remplacer ni supprimer un fichier déposé : ce que la modération a vu est ce qui sera publié.
4. **Approbation.** Le serveur copie les variantes dans `plantation-public`, **au même chemin**, pour que les chemins enregistrés valent dans les deux buckets, puis passe la plantation en `approved`. La vue `public_plantations` donne alors ces chemins.
5. **Refus ou correction.** Rien n'est copié. Une nouvelle photo est un nouveau fichier et une nouvelle ligne.
6. **Retrait.** Quand une plantation quitte l'état `approved` ou est supprimée, le serveur retire ses fichiers de `plantation-public`. Les lignes `plantation_photos` suivent la plantation en cascade ; **les fichiers, non** : c'est au service de les supprimer.

Seule une ligne de `plantation_photos`, que le serveur est seul à écrire, peut désigner un fichier à publier. Un fichier déposé directement dans `plantation-pending` n'est donc jamais publié : une personne ne peut en garder que 20, et le serveur les retire de son dossier, au bout de 24 heures, à sa déclaration suivante.

### 5.3. Préparé, mais pas construit : commandes, paiements, commissions, livraisons, évaluations

La marketplace met en relation : on achète en écrivant au vendeur. Aucune table, aucune route ni aucun code n'existe pour ce qui suit. Ces contrats disent seulement où le brancher, sans toucher à ce qui existe.

```ts
// À écrire le jour venu, dans src/services/orders/. Les montants sont en unités mineures.
interface OrderService {
  place(buyerId: string, items: { productId: string; quantity: number }[]): Promise<{ orderId: string }>;
  cancel(actorId: string, orderId: string): Promise<void>;
}
interface OrderPayment {
  // Passe par le prestataire et le webhook des dons et des abonnements (docs/PAYMENTS.md).
  start(orderId: string): Promise<{ checkoutUrl: string }>;
}
interface CommissionPolicy {
  of(order: { amountMinor: number; currency: string; shopId: string }): number;
}
interface DeliveryService {
  ship(sellerId: string, orderId: string, tracking?: string): Promise<void>;
  confirm(buyerId: string, orderId: string): Promise<void>;
}
interface ReviewService {
  // Réservé à qui a reçu sa commande.
  write(buyerId: string, orderId: string, review: { rating: 1 | 2 | 3 | 4 | 5; comment?: string }): Promise<void>;
}
```

Points d'appui déjà là : `products.id` et `shops.id` (jamais effacés tant qu'une conversation les cite), le paiement vérifié à la source, `audit_logs`, les notifications, les signalements. À décider avant de construire : qui encaisse (PlanteleMonde ne garde pas l'argent d'autrui sans un cadre légal), les remboursements, la fiscalité et les pages légales.

## 6. Internationalisation

next-intl, avec la langue en tête de chaque URL (`/fr/a-propos`, `/en/about`).

| Quoi | Où |
|---|---|
| Langues servies, direction du texte | `src/i18n/locales.ts` |
| URL de chaque page dans chaque langue, cookie `NEXT_LOCALE` | `src/i18n/routing.ts` |
| Traductions, par espaces de noms | `src/i18n/messages/<langue>.json` |
| `Link`, `redirect`, `usePathname`, `useRouter` localisés | `src/i18n/navigation.ts` |
| Détection de la langue et réécriture des URL localisées | `src/proxy.ts`, qui renouvelle aussi la session et pose la CSP |
| Dates, nombres, devises, noms des langues | `src/lib/utils/format.ts` |

Règles d'usage :

- **Page ou layout public :** appeler `await initLocale(params)` (`src/i18n/server.ts`) avant toute traduction. Sans cet appel, la page perd son rendu statique.
- **Nouvelle page :** ranger le dossier sous son nom français, puis déclarer ses URL dans `pathnames`. Un test échoue si un dossier public n'y figure pas.
- **Îlot client qui traduit :** l'envelopper dans `ClientMessages` avec la liste de ses espaces de noms. Le layout racine n'envoie aucun message au navigateur.
- **Clé de traduction :** espace de noms écrit en toutes lettres dans `getTranslations("…")` ou `useTranslations("…")`, sans quoi `check:i18n` ne peut pas suivre son usage.
- **Publier un brouillon relu (es, pt, ar) :** l'ajouter à `releasedDrafts` (`src/i18n/locales.ts`). Rien d'autre n'est à changer (D-135).
- **Nouvelle langue :** ajouter son code à `draftLocales`, son fichier de messages complet, son manifeste `public/manifest.<code>.json`, ses trois textes dans `critical-messages.json` et son code Open Graph (`src/constants/seo.ts`), puis la publier comme ci-dessus.

## 7. Référencement et partage

| Quoi | Où |
|---|---|
| Titres, descriptions, canonical, hreflang, Open Graph | `src/lib/seo/metadata.ts` ; réglages dans `src/constants/seo.ts` |
| Données structurées (`Organization`, `Article`, `Product` + `Offer`, `Person`, `BreadcrumbList`) | `src/lib/seo/structured-data.ts`, `src/lib/products/`, `src/lib/gallery/` |
| Plan du site : pages et actualités, `/profils/sitemap/<n>.xml`, `/catalogue/sitemap/<n>.xml` | `src/services/seo/sitemap.ts` |
| Image de partage des pages sans photo (PNG dessiné à la demande, gardé un jour) | `GET /api/og/<article\|shop>/<clé>` : `src/services/seo/share-card.ts`, `src/lib/seo/share-card.tsx` |

Une page privée, d’administration ou personnelle porte `noindex` et ne figure dans aucun plan du site (D-137).

## 8. Surveillance

Journaux structurés d’une ligne (`src/lib/security/logger.ts`, secrets masqués) lus dans Vercel > Logs ; contrôle quotidien du site en ligne par `.github/workflows/monitoring.yml`, en lecture seule. Voir `docs/RELEASE_CHECKLIST.md`, section 8.
