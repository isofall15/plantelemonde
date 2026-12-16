# CLAUDE.md — Règles permanentes de PlanteleMonde

À relire au début de chaque session, puis lire `docs/PROGRESS.md`.
Document de référence : `docs/CAHIER_DES_CHARGES.md`. Annexes de travail : `docs/ANNEXES.md`.

## 1. Identité du projet

- **Nom :** PlanteleMonde, en un seul mot dans tous les textes — plateforme internationale de plantation d'arbres et de reboisement participatif
- **Domaine :** www.plantelemonde.com
- **Slogan :** « Ensemble, reboisons le monde 🌍 »
- **Signature :** « Un arbre, un geste, un avenir pour le Monde. »
- **Contact :** contact@plantelemonde.com — +221 77 133 14 82
- **Localisation :** Diannah, Kafountine, Ziguinchor, Sénégal
- **Logo officiel :** `design/logos/logos.pdf`, sur fond blanc ; en tirer une version à fond transparent au besoin (voir `docs/DECISIONS.md`, D-013)

## 2. Priorités absolues (dans cet ordre)

1. Sécurité
2. Fiabilité des données
3. Légèreté et fonctionnement sur connexion faible
4. Simplicité d'usage pour une personne qui ne sait ni lire ni écrire
5. Évolutivité

## 3. Stack imposée

- Next.js (App Router, dernière version stable), React, TypeScript strict
- Tailwind CSS, shadcn/ui (uniquement les composants réellement utilisés), Lucide React (imports nominatifs)
- Supabase : PostgreSQL, Auth, Storage, Realtime, RLS, PostGIS
- Zod, React Hook Form, next-intl
- Leaflet + React Leaflet
- Serwist (PWA)
- saspay (paiements)
- Vitest, Playwright

**Interdits :** Create React App, `react-scripts`, `--force` ou `--legacy-peer-deps` pour masquer un conflit.

## 4. Arborescence imposée

Celle de la section 17 du cahier des charges, avec les précisions ci-dessous.

```text
src/
├── app/
│   ├── [locale]/                      # pages publiques
│   │   ├── (dashboard)/dashboard/     # espace personnel (groupe de routes)
│   │   └── (admin)/admin/             # administration (groupe de routes)
│   └── api/
├── components/                        # ui, layout, home, plantations, map, gallery,
│                                      # statistics, marketplace, dashboard, admin
├── lib/                               # supabase, auth, security, validations, payments,
│                                      # geolocation, offline, email, utils
├── services/                          # logique métier
├── hooks/  types/  constants/  i18n/  styles/
supabase/   migrations/, seed.sql, config.toml
tests/      unit/, integration/, e2e/
public/     images/, logos/, icons/, fonts/, manifest.json
```

- `dashboard` et `admin` vivent sous `src/app/[locale]/`, dans des groupes de routes.
- Les URL sont localisées via les `pathnames` de next-intl.
- Toute logique métier vit dans `src/services/` et `src/lib/`, **jamais** dans les composants ni dans les fichiers de route.
- Un fichier de route ne contient que : **validation, appel du service, réponse**.

## 5. Conventions de code

- Identifiants en anglais ; commentaires en français pour les parties complexes.
- TypeScript strict, sans `any`.
- Composants serveur par défaut ; `'use client'` seulement si nécessaire.
- Aucune duplication : chercher l'existant avant de créer.
- Fichiers courts et cohérents.

## 6. Règles de sécurité permanentes

- **Défaut = refus :** toute route, action serveur et table est inaccessible tant qu'une autorisation explicite n'existe pas.
- Ne jamais se fier au navigateur.
- Authentification vérifiée avec `supabase.auth.getUser()` côté serveur, jamais avec `getSession()` seul.
- Le middleware (ou proxy) ne suffit jamais : chaque layout, page, route API et action serveur privée revérifie l'identité **et** le rôle.
- Validation Zod de toute entrée côté serveur.
- RLS activée sur toute table du schéma `public`, avec des politiques explicites par opération.
- Clé Service Role uniquement dans des fichiers marqués `server-only`.
- Aucun secret dans le code, les logs ou les messages d'erreur.
- Erreurs génériques côté client, détails dans les logs serveur.
- Action sensible = écriture dans `audit_logs`.

## 7. Règles de performance permanentes

- Mobile-first.
- Budget JavaScript initial par page publique : ≤ 100 Ko gzip, hors carte et hors socle React + Next.js (voir `docs/DECISIONS.md`, D-009).
- Carte et graphiques chargés à la demande.
- Images toujours redimensionnées et compressées.
- Aucune bibliothèque lourde sans justification écrite dans `docs/DECISIONS.md`.
- Pagination partout ; jamais de requête sans limite.

## 8. Règles de rendu

- `export const dynamic = 'force-dynamic'` uniquement dans les routes privées concernées, jamais globalement.
- Pages publiques : génération statique ou revalidation (ISR), avec un client Supabase public **sans cookies**.

## 9. Règles d'interface

- Aucun texte visible codé en dur : tout passe par next-intl.
- Propriétés CSS logiques de Tailwind, pour que le RTL arabe fonctionne :

  | Utiliser | À la place de |
  |---|---|
  | `ms-` / `me-` | `ml-` / `mr-` |
  | `ps-` / `pe-` | `pl-` / `pr-` |
  | `text-start` / `text-end` | `text-left` / `text-right` |

- Respect strict de `docs/DESIGN.md` (créé au Prompt 02).

## 10. Règles de test

- Aucune fonctionnalité n'est terminée sans tests de non-régression écrits dans la même session.
- Tout bug corrigé reçoit **d'abord** un test qui échoue, puis le correctif.
- Seuils de couverture : **80 %** minimum sur `src/lib` et `src/services` ; **90 %** minimum sur les modules `auth`, `security`, `payments` et `offline`.

## 11. Définition de terminé (DoD) de chaque prompt

- [ ] `npm run verify` réussit (typecheck, lint, check:i18n, check:routes, tests unitaires, tests d'intégration, build).
- [ ] Les tests Playwright concernés réussissent.
- [ ] Aucun test existant n'a été supprimé, désactivé ou affaibli.
- [ ] `docs/PROGRESS.md` est mis à jour.
- [ ] Un commit au format Conventional Commits est effectué sur la branche feature.

## 12. Git

- Branches : `main` (production), `development`, `feature/*`.
- **Jamais de push sur `main`, jamais de force-push.**
- Fusion dans `development` uniquement une fois la DoD respectée.

## 13. Méthode

- Au début de chaque session : lire `CLAUDE.md`, puis `docs/PROGRESS.md`.
- Avant de créer un fichier, vérifier qu'il n'existe pas.
- Ne jamais supprimer une fonctionnalité opérationnelle.
- En fin de session : mettre à jour `docs/PROGRESS.md`.
