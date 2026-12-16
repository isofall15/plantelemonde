# Journal des décisions techniques

Une entrée par décision, ajoutée en bas. Une décision n'est jamais réécrite : si elle change, une nouvelle entrée la remplace et le signale.

Format : date, contexte, décision, justification, source.

---

## D-001 — Next.js App Router et Supabase comme socle

- **Date :** 2026-12-16
- **Contexte :** plateforme internationale, pages publiques indexables, espaces privés, faible connexion.
- **Décision :** Next.js (App Router) + React + TypeScript strict ; Supabase pour la base, l'authentification, le stockage et le temps réel ; déploiement sur Vercel.
- **Justification :** rendu statique pour les pages publiques, contrôle serveur pour les pages privées, RLS et PostGIS disponibles nativement.
- **Source :** cahier des charges, sections 2 et 16.

## D-002 — `dashboard` et `admin` sous `src/app/[locale]/`

- **Date :** 2026-12-16
- **Contexte :** la section 17 du cahier des charges place `dashboard` et `admin` directement sous `src/app/`.
- **Décision :** les placer sous `src/app/[locale]/`, dans les groupes de routes `(dashboard)` et `(admin)`.
- **Justification :** l'internationalisation, le SEO et la sécurité restent cohérents sur toute l'application. Écart d'arborescence assumé.
- **Source :** Prompt 00 ; `docs/ANNEXES.md`, notes de conception.

## D-003 — Logique métier hors des composants et des routes

- **Date :** 2026-12-16
- **Décision :** la logique métier vit dans `src/services/` et `src/lib/`. Un fichier de route se limite à : validation, appel du service, réponse.
- **Justification :** une seule implémentation de chaque règle, testable sans interface, et une surface d'audit de sécurité réduite.
- **Source :** Prompt 00.

## D-004 — Rendu statique par défaut pour le public, dynamique ciblé pour le privé

- **Date :** 2026-12-16
- **Décision :** pages publiques en génération statique ou ISR, avec un client Supabase public sans cookies ; `force-dynamic` uniquement dans les routes privées concernées.
- **Justification :** moins de latence et de coût, meilleur comportement sur connexion faible ; la lecture de cookies rendrait les pages publiques dynamiques.
- **Source :** cahier des charges, sections 2.2 et 23 ; Prompt 00.

## D-005 — Hors ligne prévu dès le schéma de données

- **Date :** 2026-12-16
- **Décision :** identifiant `client_id` généré côté client et idempotence serveur posés dès les Prompts 05, 08 et 09 ; PWA complète au Prompt 16.
- **Justification :** ajouter la synchronisation après coup exposerait à des doublons de plantations, donc à un compteur faux.
- **Source :** cahier des charges, sections 3.2 et 23 ; `docs/ANNEXES.md`.

## D-006 — Version 1 limitée au cœur du projet

- **Date :** 2026-12-16
- **Contexte :** la feuille de route de la section 18 place la PWA en phase 11 ; la section 24 recommande de l'inclure dans la première version.
- **Décision :** suivre la section 24 et l'ordre des prompts : authentification, plantations, validation, compteur, carte, galerie, statistiques et PWA d'abord (Prompts 00 à 18) ; réseau social, messagerie, dons et marketplace ensuite (Prompts 19 à 25).
- **Justification :** lancer tôt et attirer de vrais planteurs avant les fonctions commerciales.
- **Source :** cahier des charges, section 24 ; `docs/ANNEXES.md`.

## D-007 — Node.js 26 (LTS) comme version de référence

- **Date :** 2026-12-16
- **Contexte :** le Prompt 00 exige la LTS actuelle. Node.js 26 est en LTS active depuis le 2026-10-28 ; la machine de développement est en 26.13.0 (dernière publiée : 26.15.0).
- **Décision :** développer sur la ligne 26.x. Le Prompt 01 la fixera dans l'outillage et la CI.
- **Justification :** ligne supportée jusqu'au 2029-04-30.
- **Source :** Prompt 00 ; calendrier officiel des versions de Node.js.

## D-008 — Dépôt GitHub privé `isofall15/plantelemonde`

- **Date :** 2026-12-16
- **Contexte :** aucun dépôt distant n'existait (question ouverte Q4).
- **Décision :** dépôt privé https://github.com/isofall15/plantelemonde, déclaré en `origin`. Seule la branche `development` est poussée à la création ; la publication de `main` revient au porteur de projet.
- **Justification :** le cahier des charges impose un dépôt privé, et `CLAUDE.md` interdit à Claude Code de pousser sur `main`.
- **Source :** cahier des charges, section 16.1 ; accord du porteur de projet.

## D-009 — Le budget de 100 Ko s'entend hors socle React + Next.js

- **Date :** 2026-12-16
- **Contexte :** le Prompt 00 fixe un budget JavaScript initial de 100 Ko gzip par page publique, hors carte, sans dire si le socle React + Next.js est compté (question ouverte Q3).
- **Décision :** les 100 Ko gzip s'entendent hors carte **et** hors socle React + Next.js. Ils mesurent ce que la page ajoute à ce socle : code de l'application et bibliothèques tierces.
- **Justification :** le socle pèse à lui seul de l'ordre de 100 Ko gzip ; le compter rendrait le budget intenable. Cette précision s'applique aussi à la mesure du Prompt 17.
- **Source :** décision du porteur de projet.
