Voici le fichier `prompts.md` complet. Copiez le contenu du bloc ci-dessous dans un fichier nommé `prompts.md` à la racine de votre dossier de travail.

````markdown
# PROMPTS CLAUDE CODE — PROJET PLANTELEMONDE

Suite séquentielle de prompts pour construire PlanteleMonde avec Claude Code, dans l'ordre chronologique du développement d'une plateforme SaaS.

---

## MODE D'EMPLOI

1. Placez le cahier des charges complet dans `docs/CAHIER_DES_CHARGES.md`, le logos placé dans`design/logos/logos.pdf` et l'annexes dans `docs/ANNEXES.md` avant le Prompt 00.
2. Exécutez **un seul prompt par session**. Entre deux prompts, tapez `/clear`, puis collez le prompt suivant.
3. Ne passez au prompt suivant que si le précédent est entièrement validé : tests verts, build réussi, commit effectué.
4. Si Claude Code signale un blocage, utilisez les annexes A, B, C et D en fin du fichier `docs/ANNEXES.md`.
5. Chaque prompt est rédigé à la première personne et s'adresse directement à Claude Code.

## NOTES DE CONCEPTION

- **Ordre des phases.** Je suis la recommandation du cahier des charges (section 24) : le cœur du projet (authentification, plantations, validation, compteur, carte, galerie, statistiques, PWA hors ligne) est livré en premier. Le réseau social, les dons et la marketplace viennent ensuite.
- **Hors ligne conçu dès le début.** L'identifiant unique généré côté client (`client_id`), l'idempotence et l'interface de file d'attente sont posés dès les Prompts 05, 08 et 09. La PWA complète arrive au Prompt 16, avant la publication de la version 1.
- **Écart d'arborescence assumé.** Les dossiers `dashboard` et `admin` sont placés sous `src/app/[locale]/` (groupes de routes) afin que l'internationalisation, le SEO et la sécurité restent cohérents. Cet écart est documenté dans `docs/DECISIONS.md`.
- **Contraste des couleurs.** La palette officielle n'est jamais modifiée. Certaines couleurs officielles n'atteignent pas le ratio WCAG AA pour du petit texte (Primary Light, Accent, Error et Success sur fond blanc). Le Prompt 02 impose donc des variantes dérivées, réservées aux textes. Un test automatique valide les ratios.
- **Informations à me demander ou à me faire fournir.** Le logo officiel, les liens des réseaux sociaux, les horaires de disponibilité, le contenu de la page de don de référence, les textes de l'équipe et des partenaires, les accès Supabase, Vercel, saspay, Resend et Cloudflare Turnstile. Claude Code ne doit jamais inventer ces éléments.

## SOMMAIRE

**Phase 0 — Fondations**
- Prompt 00 — Règles permanentes et documentation
- Prompt 01 — Initialisation du projet, outillage et CI
- Prompt 02 — Design system (charte graphique)
- Prompt 03 — Internationalisation
- Prompt 04 — Layout global et pages de base

**Phase 1 — Cœur de la plateforme (MVP)**
- Prompt 05 — Base de données noyau, RLS et stockage
- Prompt 06 — Couche de sécurité transverse
- Prompt 07 — Authentification complète
- Prompt 08 — Plantations : backend
- Prompt 09 — Plantations : formulaire « Planter un arbre »
- Prompt 10 — Espace personnel du planteur
- Prompt 11 — Administration : validation des plantations
- Prompt 12 — Statistiques et compteur mondial
- Prompt 13 — Carte mondiale
- Prompt 14 — Galerie et profils publics
- Prompt 15 — Accueil, À propos, Partenaires, Contact
- Prompt 16 — PWA et fonctionnement hors ligne
- Prompt 17 — Optimisation réseau et budget de performance
- Prompt 18 — Durcissement, SEO de base et livraison de la version 1

**Phase 2 — Extensions**
- Prompt 19 — Réseau social : commentaires, réactions, signalements, notifications
- Prompt 20 — Messagerie privée
- Prompt 21 — Dons et paiements
- Prompt 22 — Marketplace A : boutiques et abonnements
- Prompt 23 — Marketplace B : produits et tableau de bord vendeur
- Prompt 24 — Administration complète
- Prompt 25 — Finalisation : langues futures, audit global et mise en production

**Annexes**
- A — Correction de bug avec test de non-régression
- B — Reprise après interruption
- C — Revue de fin de phase
- D — Conflit de dépendances










# ANNEXES

---

## Annexe A — Correction de bug avec test de non-régression

```text
Relis CLAUDE.md et docs/PROGRESS.md. Je rencontre ce problème :

[Décris précisément : page ou fonctionnalité, étapes pour reproduire, comportement observé, comportement attendu, appareil et navigateur, message d'erreur éventuel.]

Procède dans cet ordre strict, sans sauter d'étape :
1. Reproduis le bug et explique-moi sa cause racine (pas seulement le symptôme).
2. Écris D'ABORD un test automatisé qui échoue à cause de ce bug (unitaire, intégration ou E2E selon le cas). Montre-moi l'échec.
3. Corrige la cause racine, avec la modification minimale. Ne contourne pas le problème, ne désactive aucun test, ne supprime aucune fonctionnalité.
4. Vérifie que le nouveau test passe, puis exécute `npm run verify` et les tests E2E concernés pour prouver l'absence de régression.
5. Vérifie si le même défaut peut exister ailleurs dans le projet et corrige-le de la même manière.
6. Mets à jour docs/PROGRESS.md et docs/TESTS.md, puis fais un commit « fix: … ».
```

---

## Annexe B — Reprise après interruption

```text
Relis CLAUDE.md puis docs/PROGRESS.md, docs/DECISIONS.md et l'historique Git récent (git log, git status, git diff).

Dis-moi :
1. Où nous en sommes exactement (dernier prompt terminé, travail en cours, fichiers modifiés non commités).
2. Ce qui reste à faire pour terminer le prompt en cours.
3. Les tests actuellement en échec, s'il y en a.

Ne modifie rien avant que je te confirme le plan. Une fois confirmé, termine uniquement le travail du prompt en cours, sans empiéter sur les suivants, et applique la définition de terminé de CLAUDE.md.
```

---

## Annexe C — Revue de fin de phase

```text
Relis CLAUDE.md. Je veux une revue indépendante et exigeante de tout ce qui a été fait depuis le dernier jalon, SANS rien modifier dans un premier temps.

Passe en revue et rapporte, sous forme de tableau (constat, gravité, fichier, correction proposée) :
1. Sécurité : routes ou actions absentes de route-policy.ts, tables sans RLS ou aux politiques trop larges, secrets, validation Zod manquante, erreurs trop bavardes, import du client admin hors du serveur.
2. Architecture : écarts avec l'arborescence imposée, logique métier dans les composants ou les routes, duplications, fichiers trop longs, dépendances inutiles.
3. Tests : fonctionnalités sans test de non-régression, tests désactivés ou affaiblis, couverture sous les seuils.
4. Performance : dépassements de budget, composants lourds chargés trop tôt, images non harmonisées, requêtes non paginées.
5. Interface : écarts avec docs/DESIGN.md (tailles de titres, rayons, couleurs, contrastes), textes codés en dur, fautes d'orthographe ou de typographie, boutons non fonctionnels, défauts d'affichage mobile.
6. Accessibilité pour les personnes peu lectrices : pictogrammes, lecture vocale, zones tactiles, simplicité des parcours.

Attends mon accord avant de corriger. Ensuite, applique les corrections validées, chacune avec son test de non-régression.
```

---

## Annexe D — Conflit de dépendances

```text
Relis CLAUDE.md. Une installation ou une compilation échoue à cause de dépendances :

[Colle ici le message d'erreur complet.]

Règles strictes : n'utilise ni `--force` ni `--legacy-peer-deps`, n'ajoute pas react-scripts, ne supprime pas package-lock.json pour « faire passer » l'installation.
1. Explique la cause exacte du conflit (versions demandées par chaque paquet).
2. Consulte la documentation officielle et le registre npm pour identifier des versions stables compatibles entre elles et avec la version de Next.js et de React installée.
3. Propose-moi la solution la plus propre (mise à jour ou rétrogradation ciblée, alternative maintenue), avec ses conséquences, et attends mon accord si elle modifie une technologie imposée par le cahier des charges.
4. Applique-la, puis exécute `npm run verify` et les tests concernés.
5. Consigne la décision dans docs/DECISIONS.md.
```
````

Quelques remarques d'utilisation :

- **Ordre.** J'ai suivi la section 24 de votre cahier des charges : le cœur du projet est livré en version 1 (Prompt 18) avant le réseau social, les dons et la marketplace. Le hors-ligne est préparé dès les Prompts 05, 08 et 09, puis implémenté au Prompt 16.
- **Inscription et connexion.** Le Prompt 07 impose un test de bout en bout avec lecture réelle du code à six chiffres, une exécution triple pour détecter toute instabilité, et un déclencheur SQL qui écrit le profil à la création du compte. L'inscription ne se fait ainsi qu'une seule fois.
- **Lisibilité des couleurs.** Primary Light, Accent, Error et Success sur fond blanc n'atteignent pas le contraste WCAG AA pour du petit texte. Le Prompt 02 conserve la palette officielle et ajoute des variantes dérivées réservées aux textes, avec un test automatique des ratios.
- **Accessibilité pour les personnes qui ne savent pas lire.** Le Prompt 02 crée les composants `IconLabel` et `SpeakButton`. Les Prompts 07 et 09 les utilisent, avec un assistant de plantation pas à pas.