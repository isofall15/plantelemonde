# Architecture de PlanteleMonde

> État : architecture cible, issue du cahier des charges et des prompts. Depuis le Prompt 01 existent le socle Next.js, l'arborescence vide, la validation de l'environnement, les tests et la CI. À mettre à jour à mesure que les modules sont construits.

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

### 3.3. Déclaration d'une plantation, en ligne ou hors ligne

1. Le client génère un `client_id` (UUID).
2. Sans réseau : formulaire et photo compressée sont conservés dans IndexedDB.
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

## 5. Tables principales

Liste de référence : section 12 du cahier des charges. Le schéma détaillé sera documenté ici au Prompt 05, puis complété aux Prompts 15, 19 à 24.

## 6. Internationalisation

next-intl, avec la langue en tête de chaque URL (`/fr/a-propos`, `/en/about`).

| Quoi | Où |
|---|---|
| Langues servies, direction du texte | `src/i18n/locales.ts` |
| URL de chaque page dans chaque langue, cookie `NEXT_LOCALE` | `src/i18n/routing.ts` |
| Traductions, par espaces de noms | `src/i18n/messages/<langue>.json` |
| `Link`, `redirect`, `usePathname`, `useRouter` localisés | `src/i18n/navigation.ts` |
| Détection de la langue et réécriture des URL localisées | `src/proxy.ts` |
| Dates, nombres, devises, noms des langues | `src/lib/utils/format.ts` |

Règles d'usage :

- **Page ou layout public :** appeler `await initLocale(params)` (`src/i18n/server.ts`) avant toute traduction. Sans cet appel, la page perd son rendu statique.
- **Nouvelle page :** ranger le dossier sous son nom français, puis déclarer ses URL dans `pathnames`. Un test échoue si un dossier public n'y figure pas.
- **Îlot client qui traduit :** l'envelopper dans `ClientMessages` avec la liste de ses espaces de noms. Le layout racine n'envoie aucun message au navigateur.
- **Clé de traduction :** espace de noms écrit en toutes lettres dans `getTranslations("…")` ou `useTranslations("…")`, sans quoi `check:i18n` ne peut pas suivre son usage.
- **Nouvelle langue :** ajouter son fichier de messages et ses URL dans `pathnames`, l'essayer d'abord dans `previewLocales`, puis la passer dans `locales` et dans `completeLocales` (`scripts/check-i18n.mjs`) une fois relue.
