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

## D-010 — TypeScript 6.0 et ESLint 9, plutôt que leurs dernières versions majeures

- **Date :** 2026-12-16
- **Contexte :** TypeScript 7.0 et ESLint 10 sont publiés. `eslint-config-next` 16.5.2 dépend de `typescript-eslint` 8 (TypeScript < 6.1) et de greffons (`react`, `import`, `jsx-a11y`) qui ne déclarent pas ESLint 10.
- **Décision :** TypeScript `~6.0.3` et ESLint `^9.39.5`.
- **Justification :** ce sont les versions les plus récentes compatibles avec l'outillage de Next.js, sans `--force` ni `--legacy-peer-deps`. ESLint 9 est signalé en fin de support : réévaluer les deux dès qu'`eslint-config-next` accepte les nouvelles majeures.
- **Source :** Prompt 01 ; plages `peerDependencies` du registre npm.

## D-011 — `cacheComponents` désactivé

- **Date :** 2026-12-16
- **Contexte :** `create-next-app` 16.5 active `cacheComponents` par défaut. Cette option interdit les réglages de segment `dynamic` et `revalidate`.
- **Décision :** ne pas l'activer.
- **Justification :** `CLAUDE.md` impose `export const dynamic = 'force-dynamic'` pour les routes privées et l'ISR pour les pages publiques.
- **Source :** Prompt 01 ; `CLAUDE.md`, section 8.

## D-012 — Validation des variables d'environnement en deux fichiers

- **Date :** 2026-12-16
- **Décision :** `src/lib/env.ts` déclare les deux schémas Zod et lit les variables publiques ; `src/lib/env.server.ts`, marqué `server-only`, lit les secrets. La validation a lieu au démarrage du serveur (`src/instrumentation.ts`) : bloquante en production, simple avertissement en développement. Le build ne demande aucune variable.
- **Justification :** un seul fichier marqué `server-only` rendrait les variables publiques inutilisables côté client. Les variables des modules à venir (Turnstile, saspay, e-mail, cron) restent facultatives jusqu'au prompt qui les utilise.
- **Source :** Prompt 01.

## D-013 — Nom de la marque et source du logo

- **Date :** 2026-12-16
- **Contexte :** les documents écrivent « PlanteleMonde » et le logo « Plante le Monde » (question ouverte Q1) ; le logo n'est disponible qu'en PDF, sur fond blanc (question ouverte Q2).
- **Décision :** le nom s'écrit « PlanteleMonde » dans tous les textes. Le logo est tiré de `design/logos/logos.pdf`, sur fond blanc ou détouré en fond transparent lorsque c'est nécessaire. Aucun autre fichier de logo n'est attendu : le logo provisoire envisagé au Prompt 04 n'a pas lieu d'être.
- **Justification :** le PDF est la seule source disponible. La palette officielle de l'interface ne change pas (voir `docs/ANNEXES.md`, notes de conception).
- **Source :** décision du porteur de projet.

## D-014 — Radix pour la modale seulement

- **Date :** 2026-12-16
- **Contexte :** le Prompt 02 demande des composants de type shadcn/ui, avec Radix « quand l'accessibilité l'exige ».
- **Décision :** une seule dépendance Radix, `@radix-ui/react-dialog`, utilisée par `Modal`. `Select` est la liste native du navigateur ; `Label`, `Toast`, `Avatar` et les autres sont écrits sans bibliothèque.
- **Justification :** piège à focus, touche Échap, inertie du reste de la page et retour du focus sont difficiles à réussir à la main. Le reste est déjà accessible en HTML natif, et chaque primitive évitée allège les pages. `Modal` étant un composant client à part, seules les pages qui l'importent la chargent.
- **Source :** Prompt 02 ; `CLAUDE.md`, section 7.

## D-015 — Lecture vocale avec les voix locales uniquement

- **Date :** 2026-12-16
- **Contexte :** `speechSynthesis` propose aussi, selon le navigateur, des voix synthétisées sur un serveur distant.
- **Décision :** `SpeakButton` n'utilise que les voix déclarées `localService`. Sans voix locale dans la langue de la page, le bouton ne s'affiche pas.
- **Justification :** le Prompt 02 exige qu'aucune donnée ne soit téléchargée. Une voix distante consommerait le forfait mobile, ne fonctionnerait pas hors ligne et enverrait le texte à un tiers.
- **Source :** Prompt 02.

## D-016 — Page `/styleguide` exclue des builds de production

- **Date :** 2026-12-16
- **Contexte :** la page doit répondre 404 en production, mais Playwright teste un build de production.
- **Décision :** la page appelle `notFound()` quand `NODE_ENV` vaut `production`, sauf si `STYLEGUIDE_ENABLED=1` est défini au build. Seul `playwright.config.ts` pose ce drapeau. Les textes de cette page restent en français, hors next-intl.
- **Justification :** les tests portent sur le CSS et le JavaScript réellement livrés. La page est un outil interne : la traduire n'apporterait rien.
- **Source :** Prompt 02.

## D-017 — Captures visuelles de référence produites sous Linux

- **Date :** 2026-12-16
- **Contexte :** le rendu des polices diffère entre Windows et Linux ; une référence produite sur la machine de développement échouerait en CI.
- **Décision :** le test de captures est ignoré hors Linux. Tant que `tests/e2e/__screenshots__/` n'existe pas, la CI produit les références et les publie en artefact, pour relecture puis commit ; ensuite elle compare.
- **Justification :** une référence n'a de valeur que comparée dans l'environnement qui l'a produite, et elle doit être regardée par une personne avant de faire foi.
- **Source :** Prompt 02.

## D-018 — Choix de langue gardé un an

- **Date :** 2026-12-16
- **Contexte :** depuis sa version 4, next-intl pose par défaut `NEXT_LOCALE` en cookie de session : le choix de la personne serait oublié à la fermeture du navigateur.
- **Décision :** `maxAge` d'un an, `SameSite=Lax`, `Secure` en production. Le cookie ne contient que le code de la langue, et il n'est posé que si la langue affichée diffère de celle du navigateur ou d'un choix précédent. Il n'est pas `HttpOnly`, next-intl l'écrivant aussi depuis le navigateur.
- **Justification :** le Prompt 03 demande de mémoriser le choix, sans fuite de donnée personnelle.
- **Source :** Prompt 03.

## D-019 — Arabe activé seulement par un build d'essai

- **Date :** 2026-12-16
- **Contexte :** le RTL doit être testé alors que l'arabe n'est pas validé, et les pages publiques sont générées au build.
- **Décision :** `ar` n'entre dans `routing.ts` que si `NEXT_PUBLIC_I18N_PREVIEW_AR=1` est défini au build. Seul `playwright.rtl.config.ts` le définit, d'où un script et une étape de CI à part (`npm run test:e2e:rtl`). `ar.json` est partiel, complété par le français.
- **Justification :** les autres tests portent sur les langues réellement servies, et aucune page en arabe ne peut partir en production par oubli. Les textes de `ar.json` sont des textes d'essai : ils seront relus par une personne arabophone avant toute activation.
- **Source :** Prompt 03.

## D-020 — Aucun message de traduction envoyé au navigateur par défaut

- **Date :** 2026-12-16
- **Contexte :** `NextIntlClientProvider` sérialise par défaut tous les messages dans chaque page.
- **Décision :** le layout racine passe `messages={null}`. Un îlot client qui traduit est enveloppé dans `ClientMessages`, avec la liste de ses espaces de noms. Les textes simples arrivent en props depuis un composant serveur.
- **Justification :** le poids d'une page ne doit pas grossir avec les traductions des autres pages (priorité à la connexion faible).
- **Source :** Prompt 03 ; `CLAUDE.md`, section 7.

## D-021 — U+00A0 pour les espaces produites par `Intl`

- **Date :** 2026-12-16
- **Contexte :** selon sa version d'ICU, `Intl` sépare les milliers en français par U+00A0 ou par l'espace fine insécable U+202F.
- **Décision :** les fonctions de `src/lib/utils/format.ts` remplacent U+202F par U+00A0.
- **Justification :** le Prompt 03 fixe U+00A0, et un texte différent entre le serveur et le navigateur provoquerait une erreur d'hydratation.
- **Source :** Prompt 03.

## D-022 — Destination du bouton « Faire un don »

- **Date :** 2026-12-16
- **Contexte :** le Prompt 04 affiche le bouton « Faire un don » sur toutes les pages, alors que le module de dons n'arrive qu'au Prompt 21 (question ouverte Q9).
- **Décision :** le bouton est conservé et mène à la page « don » (`/fr/don`, `/en/donate`). Jusqu'à l'arrivée de la vraie page de dons, il mène à une page d'attente.
- **Justification :** le bouton et sa destination sont en place dès le Prompt 04 ; au Prompt 21, seul le contenu de la page sera remplacé.
- **Source :** décision du porteur de projet.

## D-023 — Habillage des pages publiques

- **Date :** 2026-12-16
- **Contexte :** avant de poursuivre avec le Prompt 04, le porteur de projet demande des pages « très classe », d'un design simple mais élégant, attrayant, professionnel et luxuriant, dans la charte graphique et sans alourdir le chargement.
- **Décision :** contenu centré sur fond clair, emblème du logo officiel, nom en deux tons, feuillage dans les coins du haut et paysage de Casamance en bas de page. L'emblème est détouré du logo officiel (D-013), en WebP à fond transparent et en deux tailles. `SiteLogo` rejoint les fichiers autorisés à écrire une balise `<img>` : un emblème détouré ne peut pas porter le cadre de `MediaFrame`. Les règles d'usage sont dans `docs/DESIGN.md`, section 10.
- **Justification :** la nature est portée par deux dessins vectoriels d'environ 1 Ko plutôt que par des photos de plusieurs centaines de Ko. Coût mesuré sur mobile : 16 Ko de plus par page (225 → 241 Ko), aucun JavaScript ajouté.
- **Conséquence pour le Prompt 04 :** le logo officiel est disponible dans `SiteLogo`. L'en-tête le réutilise ; aucun logo provisoire n'est à créer.
- **Source :** décision du porteur de projet.


## D-024 — En-tête, pied de page et navigation dans le layout racine

- **Date :** 2026-12-16
- **Contexte :** le Prompt 04 pose les éléments communs à toutes les pages.
- **Décision :** le layout `src/app/[locale]/layout.tsx` les rend une seule fois, en composants serveur. Les îlots clients se limitent au menu mobile, au sélecteur de langue et à la détection de la page active dans la barre du bas. Le menu mobile est un `<dialog>` natif : couche supérieure et mise en retrait du reste de la page sont fournies par le navigateur, le verrouillage du défilement est en CSS. Le styleguide, seule page sans ces éléments, les masque avec `data-site-bare`.
- **Justification :** ni bibliothèque de menu, ni JavaScript pour l'en-tête et le pied de page. Les icônes sont rendues par le serveur.
- **Sans JavaScript :** un `loading.tsx` fait envoyer le contenu de la page dans un bloc caché, révélé par un script. `NoScriptStyles` le révèle en CSS, sans quoi ces pages resteraient sur leur squelette. Vérifié par `tests/e2e/layout.spec.ts`.
- **Source :** Prompt 04.

## D-025 — Adresses inconnues et segments privés

- **Date :** 2026-12-16
- **Contexte :** une adresse inconnue doit répondre 404 dans la langue de la personne ; les espaces privés doivent refuser l'accès jusqu'au Prompt 07.
- **Décision :** une route attrape-tout, `src/app/[locale]/(fallback)/[...rest]/`, appelle `notFound()`. Aucun `loading.tsx` n'est posé à la racine de `[locale]` ni dans les segments qui peuvent répondre 404 (`marketplace`, `boutique`) : la réponse commencerait en 200. Les segments `(private)` du Prompt 04 sont les groupes `(dashboard)` et `(admin)` imposés par `CLAUDE.md` : leurs layouts appellent `notFound()` et déclarent `noindex`.
- **Limite connue :** quand `notFound()` est appelé, Next.js 16 envoie le statut 404 avec un HTML vide, et c'est le navigateur qui dessine la page « introuvable ». Sans JavaScript, cette seule page reste blanche. À revoir au Prompt 17.
- **Source :** Prompt 04, `CLAUDE.md` sections 4 et 6.

## D-026 — La CI ne produit que les captures de référence manquantes

- **Date :** 2026-12-16
- **Contexte :** la CI ne produisait des captures de référence que si le dossier entier était absent. Ajouter celles de l'accueil aurait obligé à supprimer celles du styleguide, et donc à ne plus les comparer pendant une exécution.
- **Décision :** la CI compare le nombre de captures à trois fois le nombre de fichiers `*.visual.spec.ts`. S'il en manque, elle lance Playwright avec `--update-snapshots=missing`, puis publie le dossier pour relecture.
- **Source :** Prompt 04.

## D-027 — Une déclaration de plantation concerne un seul arbre

- **Date :** 2026-12-16
- **Contexte :** avant le schéma de la base (Prompt 05), il fallait choisir entre une déclaration par arbre et un champ « nombre d'arbres » (question ouverte Q5).
- **Décision :** une déclaration = un arbre. Chaque ligne de `plantations` est un arbre, avec sa photo et sa position. Il n'y a pas de champ « nombre d'arbres » : les compteurs comptent les déclarations approuvées.
- **Source :** décision du porteur de projet.

## D-028 — Aucun compte à reprendre de l'ancien site

- **Date :** 2026-12-16
- **Contexte :** avant le Prompt 05, il fallait savoir si le site `plantelemonde.vercel.app` contenait des comptes à migrer (question ouverte Q10).
- **Décision :** il n'en contient pas. La base part de zéro, sans migration de comptes.
- **Source :** décision du porteur de projet.

## D-029 — Supabase local : CLI du projet, ports propres, tests en conditions réelles

- **Date :** 2026-12-16
- **Contexte :** le Prompt 05 introduit Supabase. La machine de développement fait déjà tourner un autre projet Supabase sur les ports par défaut.
- **Décision :** la CLI `supabase` 3.6 est une dépendance de développement, identique en local et en CI. Configuration en `supabase/config.toml` (la CLI 3 propose `config.jsonc`, le Prompt 05 demande le TOML). Ports en `5732x`. Studio et Realtime coupés par défaut. Les tests d'intégration lisent les clés avec `supabase status`, ouvrent de vraies sessions avec `@supabase/supabase-js` et préparent les données avec `pg`, tous deux en dépendances de développement (`supabase-js` deviendra une dépendance de l'application au Prompt 06).
- **Justification :** avec les ports par défaut, les tests auraient écrit dans la base de l'autre projet.
- **Source :** Prompt 05.

## D-030 — Modèle d'accès à la base

- **Date :** 2026-12-16
- **Décision :** trois couches. Les `GRANT` disent quelles colonnes le navigateur peut atteindre, la RLS quelles lignes, et des déclencheurs départagent ce que les deux ne savent pas exprimer (l'auteur écrit le contenu d'une déclaration, la modération écrit la décision). Les droits par défaut de `anon` et `authenticated` sont retirés. `has_role`, `is_staff` et les autres fonctions internes vivent dans un schéma `private`, non exposé par l'API. Le public lit par deux vues qui s'exécutent avec les droits de leur propriétaire.
- **Justification :** « défaut = refus » (`CLAUDE.md`, section 6). Dans `public`, `has_role` serait appelable en RPC et dirait à n'importe qui quels comptes sont administrateurs.
- **Source :** Prompt 05.

## D-031 — Position exacte et position publique

- **Date :** 2026-12-16
- **Contexte :** un type `geography` ramène en silence une coordonnée hors bornes dans les bornes : une contrainte CHECK posée sur lui ne refuserait rien. Et beaucoup d'arbres seront plantés chez leur planteur.
- **Décision :** `latitude` et `longitude` sont les colonnes saisies, avec leurs CHECK ; `location` en est une colonne générée. `public_location` est le point ramené par déclencheur sur une grille de 0,01 degré, soit environ 1,1 km.
- **Justification :** l'arrondi est déterministe : relire ou moyenner la position publique ne rapproche pas du point exact. Le pas pourra être élargi par une migration.
- **Source :** Prompt 05.

## D-032 — CSP à nonce sur les pages privées seulement

- **Date :** 2026-12-16
- **Contexte :** le Prompt 06 demande une CSP stricte, et `CLAUDE.md` des pages publiques statiques. Or un nonce change à chaque requête : l'imposer partout obligerait Next.js à rendre chaque page publique à la demande. Et Next.js écrit des scripts en ligne dans les pages statiques.
- **Décision :** les pages privées, déjà rendues à chaque requête, reçoivent une CSP à nonce avec `'strict-dynamic'`. Les pages publiques reçoivent une CSP fixe qui autorise les scripts en ligne du site et aucun script d'un autre site, à part Turnstile.
- **Justification :** le rendu statique passe avant (priorité 3, connexion faible, et coût d'hébergement), et les pages qui portent une session et des données personnelles gardent la protection forte. À revoir au Prompt 18, notamment pour les pages qui afficheront du contenu écrit par les utilisateurs (galerie, profils publics, commentaires).
- **Source :** Prompt 06.

## D-033 — Sel des empreintes d'adresses IP

- **Date :** 2026-12-16
- **Contexte :** la limitation de débit et le journal d'audit enregistrent une empreinte de l'adresse IP. Sans secret, l'empreinte d'une adresse IPv4 se retrouve en quelques minutes, en essayant les quatre milliards d'adresses.
- **Décision :** nouvelle variable serveur obligatoire `IP_HASH_SALT` (16 caractères au minimum), clé d'un HMAC-SHA256. Différente par environnement. La changer remet à zéro les compteurs de débit et rompt le rapprochement avec les anciennes lignes du journal.
- **Source :** Prompt 06.

## D-034 — Les pages privées sont testées avec de vraies sessions

- **Date :** 2026-12-16
- **Contexte :** `/planter` devient privée. Ne la tester qu'en visiteur aurait retiré ses contrôles d'affichage, d'accessibilité et de liens, et la CSP à nonce ne se vérifie que dans un vrai navigateur.
- **Décision :** Playwright lit les clés du Supabase local, les donne au serveur testé et ouvre les pages privées avec les comptes du seed. En CI, Supabase reste allumé pendant les tests end-to-end. Sans Supabase local, ces tests sont ignorés sur la machine de développement, jamais en CI.
- **Source :** Prompt 06.

## D-035 — Captcha : vérifié par nos actions serveur, imposé par Supabase Auth aux appels directs

- **Date :** 2026-12-16
- **Contexte :** le Prompt 07 veut Turnstile sur l'inscription et le mot de passe oublié, et à la connexion seulement après plusieurs essais. Or le captcha de Supabase Auth est tout ou rien : une fois activé, il l'exige à chaque inscription et à chaque connexion. Le désactiver laisserait n'importe qui appeler Supabase Auth avec la clé publique, sans passer par le site.
- **Décision :** le captcha de Supabase Auth est activé. Les actions serveur vérifient elles-mêmes le jeton Turnstile quand il est dû, puis appellent Supabase Auth avec la clé Service Role, à laquelle il ne demande pas de jeton. La vérification d'un code reçu par e-mail, qui n'est pas soumise au captcha, se fait avec la clé anonyme.
- **Conséquences :** les limites de débit de Supabase Auth par adresse IP voient l'adresse de nos serveurs : ce sont nos compteurs, par IP et par adresse e-mail, qui protègent. Les tests ouvrent leurs sessions avec la clé Service Role locale.
- **Source :** Prompt 07.

## D-036 — Une inscription en attente est liée au navigateur qui l'a faite

- **Date :** 2026-12-16
- **Contexte :** constaté sur Supabase Auth : réinscrire une adresse jamais confirmée renvoie un code, mais **garde le mot de passe de la première inscription**. Quelqu'un pouvait donc inscrire l'adresse d'une autre personne avec un mot de passe de son choix, attendre qu'elle s'inscrive et saisisse son code, puis entrer dans son compte.
- **Décision :** deux mesures. Une nouvelle inscription supprime l'inscription jamais confirmée de la même adresse (`public.pending_signup_id`, réservée à la clé Service Role) avant de créer la sienne. Et chaque inscription dépose une preuve aléatoire dans un cookie HttpOnly, dont l'empreinte est gardée dans les métadonnées du compte : un code saisi sans cette preuve confirme l'adresse, mais le mot de passe est remplacé, les sessions sont fermées et la personne est envoyée choisir son mot de passe.
- **Conséquences :** quelqu'un qui s'inscrit sur un appareil et saisit son code sur un autre devra choisir son mot de passe une seconde fois, par « mot de passe oublié ». Couvert par `tests/integration/auth/auth.test.ts`.
- **Source :** Prompt 07.

## D-037 — Comptes de personnes seulement, avec une adresse e-mail

- **Date :** 2026-12-16
- **Contexte :** questions ouvertes Q5 (comptes d'organisation : école, association) et Q6 (personnes sans adresse e-mail, ou ne sachant pas lire un code reçu par e-mail).
- **Décision :** la version 1 n'ouvre que des comptes de personnes, avec cinq champs : nom, prénoms, adresse e-mail, mot de passe, confirmation. Le code arrive par e-mail uniquement. Qui n'y arrive pas seul se fait aider : chaque écran d'authentification porte un bouton d'écoute des consignes et un bouton « Besoin d'aide ? » qui appelle le numéro de contact de PlanteleMonde.
- **Source :** décision du porteur de projet.

## D-038 — `sharp` pour les photos, côté serveur seulement

- **Date :** 2026-12-16
- **Contexte :** une photo envoyée par un téléphone porte la position GPS exacte de la prise de vue, et un fichier reçu peut être autre chose qu'une image. Le Prompt 08 demande de ré-encoder chaque photo en deux variantes WebP, sans métadonnées.
- **Décision :** `sharp` 0.35 en dépendance de l'application, importée seulement par `src/lib/images/` (`server-only`) : rien ne part vers le navigateur. C'est la bibliothèque que Next.js utilise déjà, avec des binaires prêts pour Windows, Linux et Vercel. Avant de décoder, le format est lu dans les octets et le fichier doit s'arrêter là où l'image s'arrête ; la position GPS est lue par une centaine de lignes dans `src/lib/images/exif.ts`, sans bibliothèque EXIF.
- **Source :** Prompt 08.

## D-039 — Vérifier le pays d'un point sans service extérieur

- **Date :** 2026-12-16
- **Contexte :** le Prompt 08 demande de vérifier « lorsque c'est possible » que le point déclaré est dans le pays déclaré. Un service de géocodage recevrait la position exacte des planteurs, et serait une panne de plus.
- **Décision :** `@rapideditor/country-coder` 6 (licence ISC, 2,2 Mo dont les frontières), en mémoire sur le serveur, importé seulement par `src/lib/geolocation/plantation-checks.ts` (`server-only`). Ses frontières sont simplifiées : un désaccord ne refuse jamais une déclaration, il ajoute une raison dans `plantations.review_reasons`, pour la modération.
- **Source :** Prompt 08.

## D-040 — Une déclaration s'écrit par le serveur, en une transaction

- **Date :** 2026-12-16
- **Contexte :** une déclaration, sa photo et sa photo principale sont trois écritures. Le navigateur ne doit pas pouvoir désigner lui-même le fichier qui sera publié. Et le Prompt 08 permet de corriger une déclaration refusée, alors que la RLS du Prompt 05 la ferme au navigateur.
- **Décision :** deux fonctions réservées à la clé Service Role, `create_plantation` et `revise_plantation`, appelées après contrôle et ré-encodage de la photo. La RLS du Prompt 05 ne change pas : une déclaration refusée sans demande de correction ne se rouvre que par l'API. L'historique est tenu par déclencheur, et la limite de 50 déclarations par 24 heures est posée en base, pour valoir aussi sans passer par l'API. Une décision de modération, elle, s'écrit avec la session de la personne qui modère, pour que la RLS revérifie son rôle.
- **Source :** Prompt 08.

## D-041 — La photo est compressée dans le téléphone, sa position lue avant

- **Date :** 2026-12-16
- **Contexte :** une photo de téléphone pèse 3 à 8 Mo, et l’API en refuse plus de 2. Mais la ré-encoder dans le navigateur efface son EXIF, donc la position GPS que le serveur compare au point déclaré (Prompt 08) : le contrôle « photo prise loin du lieu déclaré » aurait cessé de fonctionner sans que rien ne le signale.
- **Décision :** les API du navigateur seulement (`createImageBitmap`, `OffscreenCanvas`, dans un worker quand il existe), sans bibliothèque : 1280 px sur le grand côté, WebP (JPEG à défaut), 300 Ko visés. La position est lue dans le fichier d’origine avant compression, par le lecteur déjà écrit (`src/lib/images/exif.ts`, désormais commun au serveur et au navigateur), et part dans `photo_location`, facultatif. Le serveur ne s’en sert que si le fichier reçu ne porte pas de position, ne la conserve pas, et n’en tire qu’un signalement pour la modération : comme un EXIF, elle vient du client et ne prouve rien.
- **Source :** Prompt 09.

## D-042 — L’envoi d’une déclaration passe par `PlantationSubmitter`

- **Date :** 2026-12-16
- **Contexte :** le Prompt 16 ajoutera l’envoi différé (IndexedDB) et ne doit pas réécrire le formulaire.
- **Décision :** l’assistant ne connaît que `submit(draft)` (`src/lib/offline/submitter.ts`), qui ne lève jamais et rend `sent`, `queued` ou `failed` avec une raison. L’écran « gardé pour plus tard » existe déjà. Le `client_id` est tiré à l’entrée de l’assistant et vit avec le brouillon jusqu’à un envoi réussi : une réponse perdue puis un second appui retombent sur la même déclaration. Le brouillon est en `sessionStorage`, par personne : il survit à un rechargement, pas à la fermeture de l’onglet ni à la déconnexion.
- **Source :** Prompt 09.

## D-043 — Lecture vocale en français et en anglais

- **Date :** 2026-12-16
- **Contexte :** Q7 devait être tranchée avant le formulaire. Les voix viennent de l’appareil (D-015), et aucun téléphone courant n’a de voix wolof ou diola.
- **Décision :** les consignes de chaque écran sont lues dans la langue de la page, français ou anglais, avec les textes de `plant.*.speech`. Le wolof et le diola demanderont des enregistrements audio ; rien dans les écrans ne l’empêche.
- **Source :** choix par défaut au Prompt 09, à confirmer par le porteur de projet.

## D-044 — Les champs de saisie ont un contour plus foncé

- **Date :** 2026-12-16
- **Contexte :** la couleur officielle `border` (`#C0D9CB`) ne fait que 1,50:1 sur blanc. WCAG 1.4.11 demande 3:1 pour repérer le contour d’un champ, et en plein soleil on distinguait mal où écrire (question Q13).
- **Décision :** une couleur dérivée `field` (`#6B9A7F`, 3,20:1 sur blanc et 3,06:1 sur le fond de page) pour le contour de `Input`, `Select` et `Textarea` seulement. `border` ne change pas pour les cartes, les séparateurs et les choix en liste.
- **Source :** choix du porteur de projet, sur captures comparées, après le Prompt 09.

## D-045 — Un profil public à partir du premier arbre approuvé

- **Date :** 2026-12-17
- **Contexte :** depuis le Prompt 05, `public_profiles` montrait le prénom, le nom, la ville et la biographie de tout compte actif, y compris celui d’une personne inscrite qui n’a encore rien planté.
- **Décision :** la vue ne rend que les comptes actifs dont `approved_trees_count` est supérieur à 0. Si le dernier arbre approuvé d’une personne quitte cet état, son profil redevient privé. Les réglages le disent à côté du bouton « Enregistrer ».
- **Source :** choix du porteur de projet, au Prompt 10.

## D-046 — Les photos de profil sont écrites par le serveur seul

- **Date :** 2026-12-17
- **Contexte :** le Prompt 05 ouvrait à chacun l’écriture dans son dossier du bucket `avatars`, qui est public. Une image déposée avec son jeton, sans passer par l’application, aurait été publiée avec sa position GPS.
- **Décision :** les politiques d’insertion, de modification et de suppression du bucket sont retirées. L’envoi passe par `PUT /api/profile/avatar`, qui contrôle et ré-encode. Le test de stockage du Prompt 05 qui vérifiait qu’une personne remplace son avatar en direct vérifie maintenant qu’elle ne le peut pas.
- **Source :** Prompt 10.

## D-047 — Supprimer son compte efface la personne et garde ses arbres approuvés

- **Date :** 2026-12-17
- **Contexte :** les arbres approuvés font les chiffres et la carte de la plateforme, mais leur message, leur ville, leur position exacte et jusqu’au chemin de leur photo désignent leur auteur.
- **Décision :** suppression immédiate, sur mot de passe, sans délai de repentir. Les arbres approuvés restent sans auteur, réduits à l’espèce, au pays, à la date, à la position publique et à la photo principale renommée ; tout le reste est effacé. Détail et déroulé : `docs/SECURITY.md`, section 10.3. La politique de confidentialité à rédiger (Q8) devra dire la même chose.
- **Source :** Prompt 10.

## D-048 — Personne n’approuve sa propre déclaration, sauf le superadministrateur

- **Date :** 2026-12-17
- **Contexte :** point ouvert depuis le Prompt 05. Un modérateur est aussi une personne qui plante : s’il approuve ses propres arbres, plus rien ne garantit que le compteur mondial est vérifié par quelqu’un d’autre. Mais au démarrage, le porteur de projet sera seul dans l’équipe.
- **Décision :** approuver son propre arbre est refusé aux modérateurs et aux administrateurs, par le service de modération et par un déclencheur en base. Un superadministrateur le peut, et la ligne d’audit porte alors `self: true`.
- **Source :** Prompt 11.

## D-049 — Suspendre un compte le déconnecte tout de suite et cache ses photos

- **Date :** 2026-12-17
- **Contexte :** une suspension qui attend l’expiration du jeton laisse la personne agir encore une heure. Et `public_plantations` cachait déjà le nom d’un compte suspendu, mais pas le chemin de ses photos, qui commence par l’identifiant du compte.
- **Décision :** la suspension ferme les sessions de la personne par `close_user_sessions`, réservée à la clé Service Role. La vue publique ne rend plus les chemins de photo d’un compte suspendu. Les arbres approuvés restent comptés ; les photos reviennent si le compte est réactivé.
- **Source :** Prompt 11.

## D-050 — Un signalement ne prévient pas la personne qui a planté

- **Date :** 2026-12-17
- **Contexte :** le Prompt 11 demande une notification à chaque action de modération. Le Prompt 08 a fait du signalement une mise de côté pour vérification, sans message, ce que ses tests vérifient.
- **Décision :** approbation, refus, demande de correction et suppression préviennent la personne. Le signalement non : annoncer un soupçon avant de l’avoir vérifié inquiète une personne honnête et avertit une personne qui fraude. L’arbre affiche « en cours de vérification » dans son espace.
- **Source :** Prompt 11.

## D-051 — Leaflet, chargé seulement à la demande sur la fiche de modération

- **Date :** 2026-12-17
- **Contexte :** la modération doit voir le point déclaré sur une carte. Leaflet et React Leaflet sont imposés par la stack, pèsent une quarantaine de Ko compressés, et afficher des tuiles dit à OpenStreetMap quelle zone est regardée, donc à peu près où est l’arbre.
- **Décision :** Leaflet n’est importé que par `control-map-view`, chargé en différé quand la personne appuie sur « Voir sur la carte ». Avant cela, ni script ni tuile ne partent ; un test de bout en bout le vérifie. Aucune page publique ne change.
- **Source :** Prompt 11. Le Prompt 13 construira la carte publique avec les mêmes bibliothèques.

## D-052 — Les accès refusés à l’administration vont au journal, en nombre borné

- **Date :** 2026-12-17
- **Contexte :** le Prompt 11 demande de journaliser les accès refusés. `audit_logs` ne s’efface pas : sans borne, un compte qui recharge `/admin` en boucle le remplirait.
- **Décision :** `admin.access_denied` est écrit quand une personne connectée est refusée par une page, une route ou une action réservée à l’équipe, avec ce qu’elle visait. Vingt lignes au plus par personne et par heure. Un visiteur sans session est envoyé à la connexion, sans ligne.
- **Source :** Prompt 11.

## D-053 — Les statistiques dans le temps suivent la date de plantation

- **Date :** 2026-12-17
- **Contexte :** « cette semaine » et les courbes peuvent compter les arbres à la date où ils ont été plantés ou à celle où ils ont été approuvés. Le compteur par jour du Prompt 05 (`stats_daily`) est tenu par date de plantation.
- **Décision :** par date de plantation déclarée. La semaine va du lundi au dimanche, et le jour courant est pris en temps universel, qui est l’heure du Sénégal. Un arbre planté en mars et approuvé en décembre apparaît en mars.
- **Source :** Prompt 12.

## D-054 — Graphiques en SVG et en CSS, choix de la période sans JavaScript

- **Date :** 2026-12-17
- **Contexte :** une bibliothèque de graphiques pèse de 50 à 300 Ko compressés, pour une courbe et quelques répartitions.
- **Décision :** la courbe est un SVG rendu par le serveur ; les répartitions sont des barres en CSS, chacune avec son nom, son nombre et sa part écrits (pas d’anneau, qui se lit mal sur un téléphone). Les trois périodes sont dans la page et des boutons radio en montrent une, en CSS (`:has`). Seul le compteur animé est un composant client. `npm run check:bundle` pèse désormais chaque page publique après le build, en CI, et refuse toute bibliothèque de graphiques.
- **Source :** Prompt 12.

## D-055 — Les treize pages du classement des pays sont préparées au build

- **Date :** 2026-12-17
- **Contexte :** le layout racine n’accepte que les adresses préparées au build (`dynamicParams = false`), ce qu’une page fille ne peut pas rouvrir. Un classement préparé seulement pour les pays déjà présents répondrait 404 le jour où un 21ᵉ pays plante.
- **Décision :** préparer les pages 1 à 13, de quoi ranger les 249 pays à 20 par page. Une page encore vide le dit ; au-delà de 13, l’adresse n’existe pas.
- **Mise à jour (Prompt 14) :** le réglage `dynamicParams = false` n’est plus sur le layout racine mais sur la page du classement elle-même (D-061). Le comportement du classement ne change pas.
- **Source :** Prompt 12.

## D-056 — Des statistiques illisibles ne bloquent ni ne vident le site

- **Date :** 2026-12-17
- **Contexte :** ces pages sont statiques et lisent la base au build puis à chaque revalidation. Une base injoignable ferait échouer une mise en ligne, ou remplacerait de vrais chiffres par des zéros.
- **Décision :** pendant le build, la page sort avec « Les chiffres ne sont pas disponibles pour le moment », jamais avec des zéros. En service, l’erreur remonte : Next.js continue de servir la dernière page réussie et réessaiera.
- **Source :** Prompt 12.

## D-057 — Les arbres de la carte sont groupés par la base, pas par le téléphone

- **Date :** 2026-12-17
- **Contexte :** envoyer tous les arbres d’un pays pour les regrouper dans le navigateur ne tient ni sur une connexion faible ni à 100 000 arbres. Le visiteur n’a aucun droit de lecture sur `plantations`.
- **Décision :** une seule fonction, `plantations_in_bbox`, `security definer`, ne lit que les arbres approuvés et leur position arrondie (`public_location`). Sous le zoom 12 elle rend des cellules (grille d’un quart de tuile, élargie jusqu’à tenir dans la limite), à partir de 12 des points, 300 au plus. Les filtres portent sur la même position arrondie : aucun ne permet de deviner la position exacte. Côté navigateur, une requête part 300 ms après le dernier mouvement, sur une emprise alignée sur la grille, et une zone déjà vue n’est pas redemandée. Aucun module de regroupement n’est ajouté.
- **Source :** Prompt 13.

## D-058 — Tuiles d’OpenStreetMap et géocodage par Nominatim, pour le lancement

- **Date :** 2026-12-17
- **Contexte :** les deux services sont gratuits et ont une politique d’usage stricte ([tuiles](https://operations.osmfoundation.org/policies/tiles/), [Nominatim](https://operations.osmfoundation.org/policies/nominatim/)) : attribution visible, pas de trafic lourd, application identifiée, une requête de géocodage par seconde au plus, pas de recherche pendant la frappe.
- **Décision :** l’adresse des tuiles et celle du géocodeur vivent dans `src/constants/map.ts`, la CSP en découle. L’attribution est affichée sur la carte et sous les lieux trouvés. La recherche d’un lieu ne part qu’à la validation, passe par `GET /api/map/places` (le visiteur ne parle jamais à Nominatim), sous une limite d’une requête par seconde pour tout le site, et sa réponse est gardée un jour par le CDN. Pendant la frappe, seuls la liste locale des pays et les villes déjà plantées sont proposés. **Avant un trafic important (campagne, presse), passer à un fournisseur de tuiles et de géocodage dédié** : les serveurs d’OpenStreetMap peuvent bloquer un site sans préavis. Les tests de bout en bout ne les sollicitent pas.
- **Source :** Prompt 13.

## D-059 — Limites de temps de la carte à 100 000 arbres

- **Date :** 2026-12-17
- **Contexte :** les cellules sont calculées à chaque requête. Il faut savoir jusqu’où cela tient avant d’ajouter des tables précalculées.
- **Décision :** pas de précalcul pour l’instant. `tests/integration/db/map-load.test.ts` pose 100 000 arbres approuvés dans une transaction annulée et mesure la fonction. Relevé local : monde entier 614 ms, un pays 337 ms, le monde sur 30 jours 74 ms, une région 21 ms, un quartier 4 ms. Le test échoue au-delà de 3 s, 2 s, 1,5 s, 700 ms et 300 ms, avec une marge pour la CI. Les réponses sont gardées une minute par le CDN. Si la vue du monde approche sa limite en production, précalculer les cellules des zooms 2 à 5.
- **Source :** Prompt 13.

## D-060 — Mode économie de données, et aperçu de l’accueil sous le premier écran

- **Date :** 2026-12-17
- **Contexte :** une carte est ce qu’il y a de plus lourd sur le site : des dizaines de tuiles, et Leaflet.
- **Décision :** le mode s’allume seul quand le navigateur annonce `saveData`, `2g` ou `slow-2g`, et un interrupteur visible l’emporte, retenu sur l’appareil. Il demande des tuiles d’un zoom plus bas, agrandies (quatre fois moins de fichiers), des groupes seulement, 100 au plus, et aucune photo. L’aperçu de l’accueil est toujours dans ce mode, placé sous le premier écran, et ni Leaflet ni tuile ni arbre ne sont demandés avant qu’il entre dans l’écran. `check:bundle` refuse qu’une page publique demande Leaflet d’emblée.
- **Source :** Prompt 13.

## D-061 — `dynamicParams` est posé page par page, plus sur le layout racine

- **Date :** 2026-12-17
- **Contexte :** les profils publics (`/profil/[id]`) et les pages numérotées de la galerie ne peuvent pas être listés au build : il y aura autant d’identifiants que de planteurs. Avec `dynamicParams = false` sur le layout racine, toute adresse non préparée répondait 404, même quand la page fille déclare `dynamicParams = true` (essayé : 404 sur un identifiant inconnu, puis 200 et `x-nextjs-cache: HIT` une fois la ligne retirée du layout).
- **Décision :** retirer le réglage du layout racine et le poser sur la seule page qui en a besoin, le classement des pays (D-055), avec un test. Une langue inconnue reste refusée par le proxy et par `initLocale`. Les profils et les pages numérotées sont préparés à la première visite (`generateStaticParams` vide), puis relus chaque minute.
- **Conséquence :** une adresse de profil jamais vue est rendue à la demande, même si l’identifiant est tiré au hasard : la base reçoit une lecture par clé primaire et Next.js garde la réponse 404 une minute. C’est borné par le coût d’une lecture indexée ; la limitation de débit du pare-feu de Vercel (Prompt 18) est la bonne protection contre un balayage.
- **Source :** Prompt 14.

## D-062 — La galerie est lue par une fonction, pas par la vue publique

- **Date :** 2026-12-17
- **Contexte :** la galerie veut une recherche (espèce, pays, ville), des filtres, deux ordres, un curseur stable et des noms dans la langue de la page. La vue `public_plantations` ne sait rien de tout cela, et la lire avec des filtres PostgREST laisserait le navigateur composer ses requêtes.
- **Décision :** `public.gallery_page(filters jsonb, page_size, after_date, after_id, skip)`, `security definer`, `search_path` vide, ouverte au visiteur seul. Elle valide tout (erreur `22023`), compose une requête dynamique dont seules les directions sont du texte, passe toutes les valeurs par `USING`, et rend les lignes avec leurs noms en toutes langues (`tree_names`, `country_names`) : une page préparée sert les deux langues sans réécrire la requête. La recherche porte sur le début d’un mot (espèce, pays) ou d’un libellé (ville, « Autre ») ; elle passe par `private.search_key` (minuscules, sans accents, immuable) et par des bornes `>=` / `<`, pas par `LIKE` : `%`, `_` et `\` sont des caractères ordinaires. Sept index partiels (arbres approuvés qui ont leur photo principale, comme la requête) tiennent le tri et chaque filtre, et ne se présentent pas pour les autres lectures de ces arbres (carte, statistiques). Un test de charge (100 000 arbres, 2 000 planteurs, `tests/integration/db/gallery-load.test.ts`) mesure de 6 à 105 ms par page et fixe des limites de 300 à 1 500 ms : il attrape une perte d’index, pas une variation de machine. Le test de l’index de la carte (`map.test.ts`) retire de même, le temps de sa transaction annulée, les index qui pourraient le concurrencer : sur une table presque vide, l’optimiseur hésitait entre deux chemins de coût presque égal, et l’état laissé par les tests de charge décidait pour lui.
- **Source :** Prompt 14.

## D-063 — Ce que la galerie montre, et ce qui la quitte

- **Date :** 2026-12-17
- **Contexte :** une galerie de photos sans photo ne dit rien, et un compte suspendu n’a plus à être montré (D-049).
- **Décision :** un arbre y figure s’il est approuvé, s’il a une photo principale publiée et si son planteur est actif. Un arbre dont le planteur a supprimé son compte reste, sans planteur (D-047). Le tri est la date de plantation, avec l’identifiant pour départager (D-053, comme la carte). Un arbre refusé, signalé, supprimé ou dont le compte est suspendu sort dès que la base le sait ; les pages préparées sont revalidées par les décisions de modération et de suspension (étiquette `map`), et les réponses de la route gardées une minute par le CDN.
- **Source :** Prompt 14.

## D-064 — « Voir plus » par curseur, pages numérotées pour les moteurs de recherche

- **Date :** 2026-12-17
- **Contexte :** le prompt veut un bouton « Voir plus » et des liens de pages pour l’indexation, sans défilement infini.
- **Décision :** « Voir plus » demande la suite par curseur (date et identifiant du dernier arbre) : stable quand des arbres arrivent ou partent entre deux appels, sans doublon ni oubli (testé sur 100 arbres aux dates répétées). Les pages `/galerie/page/2` à `/galerie/page/50` se lisent par décalage (`skip`, jusqu’à 2 400) et sont préparées à la première visite. Sur la galerie, « Voir plus » est un vrai lien vers la page suivante : sans JavaScript, ou ouvert dans un autre onglet, il y mène ; avec JavaScript, un clic simple charge la suite sur place. Un lien « Page précédente » relie les pages. Au-delà de la page 50, les anciens arbres se lisent avec « Voir plus » et les filtres.
- **Source :** Prompt 14.

## D-065 — Recherche et filtres dans l’adresse, appliqués par le navigateur

- **Date :** 2026-12-17
- **Contexte :** la page de la galerie doit rester statique (rapide, indexable) ; un filtre ne peut donc pas être lu côté serveur.
- **Décision :** la page statique dessine la première page ; un îlot client lit `window.location.search` (même mécanisme que la carte, factorisé dans `createUrlFilters`), demande la sélection à `GET /api/gallery` et remplace la grille. L’adresse est réécrite sans nouvelle entrée d’historique. La recherche part à la validation, pas à chaque lettre, à partir de deux caractères. Les listes de pays et d’espèces ne sont demandées qu’à la première ouverture du panneau de filtres. Une sélection n’est pas indexée : `X-Robots-Tag: noindex, follow`, posé par une règle d’en-têtes de `next.config.ts` pour chacun des paramètres `country`, `continent`, `tree`, `q` et `sort` (une page statique ne peut pas lire son adresse), les liens vers les profils restant suivis. **Limite connue :** un lien filtré partagé montre un instant la première page non filtrée, le temps que le navigateur ait chargé le JavaScript de l’îlot.
- **Source :** Prompt 14.

## D-066 — Images de la grille : miniature, largeur choisie, poids vérifié

- **Date :** 2026-12-17
- **Contexte :** la galerie est la page la plus chargée en images, souvent sur des connexions faibles.
- **Décision :** chaque carte déclare la miniature (480 px) et la variante moyenne (960 px) avec `sizes` calé sur les colonnes de la grille (100 vw, puis 50 vw, 33 vw et 25 vw à 768, 1 024 et 1 280 px), pour qu’un écran à densité 1 reçoive la miniature. Seule la première photo de la première page est prioritaire ; les autres sont en chargement différé. Cette image prioritaire est rendue par un petit composant client (`MediaImage`) : React annonce comme « à précharger », dans la réponse que le navigateur lit en anticipant un lien, toute image non différée d’un composant serveur. Sans cela, chaque page du site qui mène à la galerie aurait téléchargé sa première photo en grande taille (trouvé par le test de poids de `/en/about`). Dans le HTML de la galerie elle-même, l’annonce reste, et un test de bout en bout vérifie les deux. La couleur dominante de la photo (validée `#rrggbb` avant d’entrer dans un style) sert de fond en attendant. Un test de bout en bout charge douze arbres aux photos réalistes à densité 1 et vérifie qu’aucune variante moyenne n’est demandée, que le total reste sous `galleryImageBudgetBytes` (600 Ko) et, sur téléphone, que seules les premières photos partent au chargement.
- **Source :** Prompt 14.

## D-067 — Un profil public est un 404 pour qui n’a rien à montrer

- **Date :** 2026-12-17
- **Contexte :** dire « ce compte est suspendu » ou « ce compte existe mais n’a pas d’arbre » apprend quelque chose sur une personne.
- **Décision :** `/profil/[id]` lit la vue `public_profiles` (compte actif, au moins un arbre approuvé, colonnes non sensibles). Un identifiant inconnu, suspendu, supprimé ou sans arbre approuvé répond la même chose : 404, sans indexation. La page montre photo, prénom et nom, pays, ville, biographie, **mois** d’inscription (le jour n’est pas publié), nombre d’arbres approuvés et la liste paginée de ses arbres. Les données structurées Schema.org `Person` reprennent le nom, l’adresse publiée, la biographie et l’avatar, jamais l’e-mail, la date exacte ni le nombre d’arbres, et sont rendues sûres pour une balise `<script>`. `/profil` sans identifiant renvoie à la galerie. Le nom du planteur, dans la fiche d’un arbre de la carte, y mène aussi : la réponse de la fiche gagne `planterId`, lu dans la même vue publique, donc vide pour un compte suspendu ou supprimé. Les commentaires et les réactions ne sont pas encore construits : aucun compteur ni bouton n’est affiché, et le pied de chaque carte est la place prévue.
- **Source :** Prompt 14.

## D-068 — Accueil : pas de photo de bandeau au lancement

- **Date :** 2026-12-18
- **Contexte :** le prompt demande une image d’arrière-plan légère « ou un fond sans image pour les connexions lentes ». Aucune photo du projet n’a été fournie.
- **Décision :** le bandeau reprend l’habillage vectoriel des autres pages (lumière, feuillage), l’emblème, le nom, le slogan, une phrase et deux boutons. Rien à télécharger de plus, et un contraste garanti. **TODO :** remplacer ou compléter par une vraie photo de plantation quand elle sera fournie (WebP ou AVIF, dimensions adaptées, voile).
- **Source :** Prompt 15.

## D-069 — Accueil et pages publiques : préparées à l’avance, relues régulièrement

- **Date :** 2026-12-18
- **Contexte :** l’accueil mêle des chiffres, des arbres, des personnes et des partenaires qui changent.
- **Décision :** l’accueil est statique et relu chaque minute, « À propos » et « Partenaires » toutes les cinq minutes (cache `partners`). Les derniers arbres sont les six **derniers approuvés**, et non les six plantés le plus récemment : un arbre validé aujourd’hui doit se voir aujourd’hui. La date d’approbation n’est posée que par la modération : un arbre écrit directement en base n’en a pas, et passe après les autres. Les planteurs mis en avant sont les comptes actifs qui ont le plus d’arbres approuvés (douze au plus) : uniquement ce que leur profil public montre déjà. Sans base, chaque section dit ce qui manque au lieu d’afficher un zéro. La carte miniature est celle du Prompt 13 (D-060).
- **Source :** Prompt 15.

## D-070 — E-mail : une interface, Resend derrière, et jamais un message perdu

- **Date :** 2026-12-18
- **Contexte :** le prompt demande un enregistrement en base **et** une notification, par une interface `EmailProvider`.
- **Décision :** `src/lib/email/` définit l’interface, un adaptateur Resend (appel HTTP direct, sans bibliothèque) et un adaptateur factice pour les tests. Resend ne sert que si `EMAIL_API_KEY` et `EMAIL_FROM` sont renseignées. La notification part à `CONTACT_NOTIFICATION_TO`, sinon à l’adresse du site. Le message est d’abord enregistré : si l’e-mail échoue, la personne reçoit quand même sa confirmation et l’échec est journalisé. **Mise à jour du 2026-12-24 :** l’adresse du site est `plantelemonde@gmail.com`, ouverte par le porteur de projet. Celle du domaine, restée sans boîte, n’est plus affichée : il n’y a pas d’enregistrement MX à créer.
- **Source :** Prompt 15.

## D-071 — Formulaire de contact : protections, et fermeture sans clé anti-robot

- **Date :** 2026-12-18
- **Contexte :** un formulaire public attire les robots.
- **Décision :** Zod des deux côtés, texte nettoyé, champ piège (réponse identique à un succès, rien n’est gardé), Turnstile, 10 envois par heure et par adresse IP, 3 par heure et par adresse e-mail (empreinte). Sans `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, aucun envoi ne pourrait aboutir : la page le dit et renvoie au téléphone et à l’e-mail au lieu de montrer un formulaire sans issue.
- **Source :** Prompt 15.

## D-072 — Aucun cookie non essentiel : ni bandeau ni page de gestion

- **Date :** 2026-12-18
- **Contexte :** le prompt demande une page de gestion des cookies seulement s’il en existe de non essentiels.
- **Décision :** il n’y en a pas (session, langue ; préférences et brouillons en mémoire du navigateur ; ni publicité ni mesure d’audience). La politique de confidentialité le dit. Ajouter un outil de mesure imposerait de revoir cette décision.
- **Source :** Prompt 15.

## D-073 — Contenus provisoires à fournir ou à valider (TODO)

- **Date :** 2026-12-18
- **Contexte :** plusieurs informations n’ont pas été fournies. Rien de factuel n’a été inventé.
- **Décision :** les emplacements existent, avec un texte qui dit ce qui manque.

| À fournir ou à valider | Où | Ce qui s’affiche en attendant |
|---|---|---|
| **TODO** histoire du projet | `about.historyPending` | « bientôt racontée ici » |
| **TODO** membres de l’équipe | `about.teamPending` | « bientôt présentés ici » |
| **TODO** photos et biographies du fondateur et du référent | `about`, `PEOPLE` | initiales, nom et rôle |
| **TODO** mission, vision, objectifs, engagements : rédigés à partir du cahier des charges, à valider | `about.*` | le texte proposé |
| **TODO** horaires de disponibilité | `contact.hoursPending` | « à compléter » |
| **TODO** liens des réseaux sociaux | `SOCIAL_LINKS` | la rubrique est masquée |
| **TODO** partenaires confirmés (saisie au Prompt 24) | table `partners` | état vide, avec « Nous écrire » |
| **TODO** forme juridique et numéro d’enregistrement | `legal.pending` | « À compléter » |
| **TODO** mentions légales et politique de confidentialité, à faire relire par un juriste (mineurs, déclaration CDP) | `legal.*` | bandeau « Version provisoire » |
| **TODO** photo du bandeau d’accueil | D-068 | décor vectoriel |

- **Source :** Prompt 15.

## D-074 — CI : les références visuelles se comptent par capture

- **Date :** 2026-12-18
- **Contexte :** la CI ne produisait les références manquantes qu’en comptant les fichiers `*.visual.spec.ts` ; un fichier à quatre captures aurait faussé le compte.
- **Décision :** elle compte les appels à `toHaveScreenshot(`, fois trois tailles. Écrire une capture par appel, sans boucle.
- **Source :** Prompt 15.

## D-075 — Serwist gardé, avec notre propre script de construction

- **Date :** 2026-12-18
- **Contexte :** le greffon `@serwist/next` passe par webpack ; ce projet construit avec Turbopack. Serwist propose un mode « configurateur », indépendant de l’outil de construction.
- **Décision :** `serwist` 9.6.0 dans `src/app/sw.ts`, assemblé par `scripts/build-sw.mjs` (esbuild) après `next build`, vers `public/sw.js` (non versionné). Sans `@serwist/cli` : le script choisit fichier par fichier ce qui est installé d’avance. En développement, aucun Service Worker n’est enregistré. Le script d’installation d’`esbuild` reste bloqué par `allowScripts`.
- **Construction chez l’hébergeur :** Vercel construit avec un « adapter » de Next.js. Les pages préparées sont alors rangées dans `.next/server/route-cache/` (et non `server/app/`) et les fichiers sous `_next/static/immutable/`. Le script lit les deux dispositions, et arrête la construction s’il ne trouve aucun script pour les pages hors ligne. La CI construit sans « adapter » : seule la construction de l’hébergeur exerce cette disposition.
- **Source :** Prompt 16.

## D-076 — Ce qui est installé d’avance, et ce qui est gardé en route

- **Date :** 2026-12-18
- **Contexte :** chaque fichier installé d’avance est payé par la personne, sur une connexion faible.
- **Décision :** d’avance, seulement la page de repli et le formulaire hors ligne (deux langues), leurs fichiers, et quelques images : 47 fichiers, environ 440 Ko transférés. Les polices devanagari, qu’aucune de ces pages n’affiche, en sont écartées. Le reste se garde à l’usage, avec des plafonds de nombre, de durée et de poids (`cacheLimits`). Tout ce qui n’est pas nommé dans `cache-policy.ts` passe par le réseau et n’est jamais gardé : pages privées, administration, connexion, API privées, paiements, webhooks, réponses `private` ou `no-store`.
- **Préparation :** une personne connectée reçoit les listes du formulaire, les chiffres et la galerie, une fois par jour, jamais en mode économie de données ; ce qu’une coupure a fait manquer est redemandé à l’ouverture suivante.
- **Textes envoyés au navigateur :** chaque écran ne reçoit que sa part de l’espace `offline` (`SHELL_MESSAGES`, `WIZARD_MESSAGES`), pour ne pas alourdir toutes les pages.
- **Scripts de « worker » :** servis depuis le cache, ils perdaient les réglages que Turbopack place dans leur adresse, et la compression des photos retombait sur le fil principal. Ils sont rendus sans adresse propre.
- **Source :** Prompt 16.

## D-077 — Planter sans réseau : une page à part, et la personne notée sur l’appareil

- **Date :** 2026-12-18
- **Contexte :** `/planter` est rendue par le serveur pour une personne connectée : elle ne peut pas être gardée.
- **Décision :** `/hors-ligne/planter` est une page statique, sans donnée personnelle, qui reprend le même assistant. Elle lit dans IndexedDB l’identifiant, le nom et le pays notés lors d’une visite connectée (ni adresse e-mail ni jeton). Sans cette note, elle demande de se connecter. Sans réseau, `/planter` y mène.
- **Source :** Prompt 16.

## D-078 — La file d’attente : un arbre ne part jamais au nom d’une autre personne

- **Date :** 2026-12-18
- **Contexte :** les téléphones se partagent ; la session peut changer ou expirer entre la saisie et l’envoi.
- **Décision :** chaque arbre gardé porte son compte. L’envoi ajoute l’en-tête `x-ptm-owner` et le serveur refuse (409 `ACCOUNT_MISMATCH`) si la session est celle de quelqu’un d’autre ; l’en-tête ne donne aucun droit. Session expirée : l’arbre attend la reconnexion. Refus définitif : la personne peut réessayer ou supprimer, sans corriger sur place (la correction demande le serveur). Vingt arbres au plus ; huit essais, avec attente croissante, puis le bouton « Réessayer ». La déconnexion prévient, puis efface file et données.
- **Source :** Prompt 16.

## D-079 — Mise à jour et installation : toujours à la demande

- **Date :** 2026-12-18
- **Décision :** une nouvelle version attend que la personne touche « Mettre à jour » ; la saisie en cours revient ensuite par le brouillon. La proposition d’installation arrive après une première plantation, et un refus est retenu. Sur iOS, qui n’a pas de demande native, elle explique le geste.
- **Source :** Prompt 16.

## D-080 — Installabilité vérifiée sans Lighthouse

- **Date :** 2026-12-18
- **Contexte :** le Prompt 16 demande un contrôle « Lighthouse PWA » ; Lighthouse 12 a supprimé cette catégorie.
- **Décision :** le test de bout en bout interroge Chromium (`Page.getInstallabilityErrors`, `Page.getAppManifest`) pour les deux langues. Les autres tests Playwright bloquent le Service Worker, qui répondrait à la place du réseau qu’ils interceptent.
- **Source :** Prompt 16.

## D-081 — Manifeste par langue, icônes tirées du logo officiel

- **Date :** 2026-12-18
- **Décision :** `public/manifest.json` (français) et `public/manifest.en.json`, avec nom, description, page de départ et raccourcis dans la langue. Icônes 192 et 512, dont une « maskable », et icône Apple : l’emblème (globe et pousse) découpé dans `design/logos/logos.pdf`, sur fond blanc.
- **Source :** Prompt 16.

## D-082 — La « 3G lente » des budgets : 400 kbit/s, 400 ms, processeur ralenti quatre fois

- **Date :** 2026-12-18
- **Contexte :** le Prompt 17 demande un LCP sous 2,5 s « en simulation 3G lente », sans la définir. Le préréglage « Slow 3G » des outils de développement impose environ 2 s de délai par requête : la seule page HTML, puis la feuille de style, dépassent déjà 2,5 s.
- **Décision :** 400 kbit/s, 400 ms d’aller-retour et processeur quatre fois plus lent, cache vide et sans Service Worker (`tests/performance/helpers/measure.ts`).
- **Source :** Prompt 17.

## D-083 — Budgets de performance : un seul fichier, deux contrôles

- **Date :** 2026-12-18
- **Décision :** les limites sont dans `src/constants/performance-budget.ts`. `check:bundle` les tient sur le build (scripts, feuille de style, polices préchargées, bibliothèque de carte à la demande, aucun code d’administration ni bibliothèque de graphiques sur une page publique) ; `npm run test:perf` les tient dans un navigateur (LCP, CLS, poids de l’accueil et de la galerie, assistant de plantation). `npm run test:lighthouse` (Lighthouse CI) ajoute des notes minimales (performance 0,8, carte 0,5 ; accessibilité 0,95 ; bonnes pratiques et SEO 0,9) ; ses rapports restent sur la machine et en pièce jointe de la CI, sans envoi à un service public. La CI les lance dans un travail séparé, pour mesurer sur une machine au calme.
- **Limites posées d’après les mesures :** la galerie tient le LCP de 2,5 s demandé sur la machine de la CI (1,9 s), pas à coup sûr sur le poste de développement (médiane autour de 2,5 s) : la limite reste à 2,5 s, c’est la CI qui fait foi. La première étape de « Planter » (9 à 10,7 s, scripts à charger) : 12 s. Détail dans `docs/PERFORMANCE.md`, section 4.
- **Analyse des paquets :** `npx next analyze` (analyseur intégré à Next.js, compatible Turbopack), et non `@next/bundle-analyzer`, qui ne fonctionne qu’avec webpack.
- **Source :** Prompt 17.

## D-084 — Mode économie de données pour tout le site

- **Date :** 2026-12-18
- **Contexte :** le mode existait sur la carte (Prompt 13). Il doit s’appliquer partout, dès le premier affichage.
- **Décision :** l’interrupteur est dans le menu et le pied de page ; le choix est gardé sur l’appareil, sinon le mode suit `saveData` et les réseaux 2G. Un court script dans `<head>` pose `data-saver` avant le premier rendu et retire `srcset` aux images différées : la version la plus légère est alors chargée. La feuille de style retire les décors et les animations, et le compteur s’affiche sans défiler. Ce script est une constante ; son empreinte est ajoutée à la CSP des pages privées (`script-src`), sans autre élargissement.
- **Limite :** le script ne s’exécute pas sans JavaScript.
- **Source :** Prompt 17.

## D-085 — Pages plus légères : liens sans préchargement, photos de 480 px, une seule police préchargée

- **Date :** 2026-12-18
- **Contexte (mesuré) :** les liens préchargeaient les pages voisines (jusqu’à vingt requêtes et 80 Ko) ; sur un téléphone dense, la galerie prenait les photos de 960 px (636 Ko d’images) ; huit fichiers de police étaient préchargés ; le logo, décoratif, était demandé en priorité haute.
- **Décision :** `Link` ne précharge plus, sauf demande explicite : la page se charge quand on la touche. La grille annonce 150 px sur téléphone (amende D-066, qui n’avait été vérifiée qu’à la densité 1). Seule la graisse 400 en alphabet latin est préchargée, et le logo se charge en priorité basse : sur la médiane de trois mesures en « 3G lente », le LCP passe de 2,42 à 2,07 s à l’accueil et de 2,48 à 2,29 s à la galerie (quatre graisses préchargées : au-delà de 2,7 s). Les graisses 500 à 700 et l’extension latine restent déclarées, à la demande.
- **Essais écartés, mesures à l’appui :** feuille de style intégrée à la page (`inlineCss`, expérimental : photo de la galerie à 6,1 s, 16 Ko de plus par page) ; script du mode économie de données en fin de page (premier affichage retardé d’une seconde : en tête, il retient les gros scripts et laisse le débit à la feuille de style).
- **Contrepartie :** la première ouverture d’une page attend le réseau, avec sa forme d’attente ; sur un écran dense, les photos de la grille sont un peu moins fines ; les titres et les boutons passent de la police de repli à Poppins un instant après.
- **Source :** Prompt 17.

## D-086 — Cache : empreinte sur les lectures publiques, un jour pour les images du dépôt

- **Date :** 2026-12-18
- **Décision :** les réponses publiques mises en cache portent un `ETag` et répondent 304 à qui les a déjà. Les icônes, logos et images de `public/` se gardent un jour, puis une semaine pendant la revérification (leur nom ne change pas avec leur contenu). Les fichiers versionnés de Next.js restent immuables un an.
- **Non retenus, faute de gain mesuré :** chargement différé de l’assistant de plantation (c’est le contenu de sa page), `preconnect` (le préchargement ouvre déjà la connexion), nouvel index en base (avec 50 000 arbres, chaque requête fréquente répond en moins de 25 ms ; la carte du monde entier, à 0,5 s, doit relire tous les arbres et sa réponse est gardée 60 s).
- **Source :** Prompt 17.

## D-087 — CSP des pages publiques : revue et maintenue, attributs d’événement refusés

- **Date :** 2026-12-19
- **Contexte :** D-032 demandait de revoir au Prompt 18 la CSP des pages publiques, qui affichent désormais du contenu écrit par les utilisateurs (galerie, profils).
- **Décision :** les pages publiques restent statiques et gardent `script-src 'self' 'unsafe-inline'`. S’y ajoute `script-src-attr 'none'` : un attribut injecté (`onerror=`, `onclick=`) ne s’exécute pas.
- **Justification :** le rendu statique passe avant (connexion faible). Aucun contenu d’utilisateur n’est injecté en HTML : React l’échappe, les données structurées passent par `serializeStructuredData`, et la règle `react/no-danger` signale tout ajout.
- **Source :** Prompt 18.

## D-088 — Les écritures sensibles sont réservées au serveur

- **Date :** 2026-12-19
- **Contexte :** la RLS laissait un modérateur décider ou supprimer, et un administrateur changer un rôle ou un statut, en parlant directement à la base avec son jeton : le droit était vérifié, mais rien n’entrait au journal.
- **Décision :** ces politiques sont retirées. Cinq fonctions (`moderate_plantation`, `remove_plantation`, `set_account_status`, `grant_role`, `revoke_role`), réservées à la clé Service Role, reçoivent l’identité de la personne et revérifient ses droits en base. Le service vérifie la session, appelle la fonction, puis journalise.
- **Non retenu :** un déclencheur d’audit en base, qui ne connaît ni le motif ni la requête et doublerait les lignes écrites par l’application.
- **Conséquence :** des tests qui écrivaient avec le jeton d’un modérateur passent par ces fonctions ; la matrice d’accès attend désormais un refus.
- **Source :** Prompt 18.

## D-089 — Sauvegarde : les données seules, chiffrées, et jamais dans un dépôt public

- **Date :** 2026-12-19
- **Contexte :** l’offre gratuite de Supabase n’a ni sauvegarde ni restauration à un instant donné.
- **Décision :** `scripts/db-backup.sh` copie les comptes et les tables publiques avec `pg_dump`, chiffrés par `gpg` (AES-256). Le schéma revient des migrations. La tâche nocturne garde le fichier 30 jours en pièce jointe, seulement si le dépôt est privé.
- **Justification :** une sauvegarde de données seules se recharge dans un projet Supabase neuf sans se heurter aux schémas qu’il gère. `gpg` contrôle aussi l’intégrité, ce que `openssl enc` ne fait pas.
- **Conséquence :** les photos ne sont pas comprises ; leur copie est manuelle (`docs/BACKUP_RESTORE.md`).
- **Source :** Prompt 18.

## D-090 — Référencement : ce qui est indexé, et les images de partage

- **Date :** 2026-12-19
- **Décision :** toute page publique a son titre, sa description, son adresse canonique et ses trois liens `hreflang` (fr, en, x-default = fr). Ne sont pas indexées : les pages privées, la vérification du code, la réinitialisation du mot de passe, la page hors ligne et le guide de style. Le plan du site comprend les pages publiques et les profils qui ont un arbre approuvé, ces derniers dans un second plan découpé par 1 000. La page « Faire un don », en attente, n’y est pas.
- **Images de partage :** deux fichiers fixes de 1200 × 630 (`public/images/partage-fr.jpg` et `-en.jpg`), fabriqués par `scripts/build-share-images.mjs` à partir du logo et du slogan : rien n’est calculé à la demande.
- **Adresse de référence :** `NEXT_PUBLIC_SITE_URL`, et à défaut `https://www.plantelemonde.com`, pour qu’un build sans variables reste possible.
- **Source :** Prompt 18.

## D-091 — Suite de fumée : lecture seule partout, parcours complet en préproduction

- **Date :** 2026-12-19
- **Décision :** `npm run test:smoke` vérifie un site déjà en ligne. Sans clé, elle ne fait que lire : elle peut viser la production. Avec la clé Service Role d’un projet de **préproduction**, elle ajoute le parcours inscription, connexion, plantation, validation, compteur, puis efface ce qu’elle a créé. Elle refuse ce parcours sur `plantelemonde.com`.
- **Justification :** aucun compte de test ne doit exister en production. Le code reçu par e-mail est lu par l’API d’administration, faute de boîte aux lettres à interroger.
- **Source :** Prompt 18.

## D-092 — Réseau social : toute écriture passe par le serveur

- **Date :** 2026-12-22
- **Contexte :** le Prompt 19 demande une écriture réservée aux personnes authentifiées et non suspendues, en leur nom, avec des limites anti-abus (doublons, plafond horaire, mots interdits, Turnstile).
- **Décision :** comme pour D-088, aucune politique RLS n'autorise le navigateur à écrire un commentaire, une réaction ou un signalement. Des fonctions réservées à la clé Service Role (`add_comment`, `delete_comment`, `toggle_reaction`, `file_report`, `resolve_reports`) reçoivent l'identité, la revérifient et appliquent les limites dans la même transaction.
- **Justification :** une politique `insert` directe laisserait contourner les limites en appelant l'API de la base avec son propre jeton. Le refus est donc plus strict que ce que demandait le prompt.
- **Conséquence :** « modifier son commentaire » n'existe pas : on le retire et on en écrit un autre. La liste des mots refusés est la table `banned_words`, réglable sans redéployer.
- **Source :** Prompt 19.

## D-093 — Compteurs sociaux : une table tenue par déclencheurs, lue à part

- **Date :** 2026-12-22
- **Décision :** `plantation_social_counts` porte, par arbre, le nombre de commentaires visibles et de réactions de chaque type. La galerie, l'accueil et les profils lisent ces compteurs par `social_counts(ids)`, en une requête de plus, sans compter de lignes.
- **Non retenu :** ajouter les compteurs à `gallery_page` et à la vue `public_plantations`, ce qui aurait réécrit une requête paginée déjà éprouvée. Si la lecture des compteurs échoue, la galerie s'affiche quand même.
- **Source :** Prompt 19.

## D-094 — Cloche en temps réel : un signal vide sur un canal secret

- **Date :** 2026-12-22
- **Contexte :** les cookies de session sont `HttpOnly` (D-036) : le navigateur n'a pas de jeton à donner à Realtime, et ne peut pas s'abonner aux lignes de `notifications` sous RLS.
- **Décision :** à chaque notification, la base envoie un message **vide** sur le canal `notifications:<uuid au hasard>` de la personne (`realtime.send`). Le serveur ne donne ce nom qu'à elle, avec le nombre de non lues. À la réception, la page relit ses notifications par l'API.
- **Repli :** sans connexion temps réel, relecture toutes les 2 minutes, 10 en économie de données, et seulement page visible et en ligne.
- **Bibliothèque :** `@supabase/realtime-js` seul, en dépendance directe à la version exacte de celle de `supabase-js`, chargé à la demande pour une personne connectée. `supabase-js` entier ajoutait près de 70 Ko compressés et apportait au navigateur le code des jetons de session, que `tests/e2e/auth.spec.ts` refuse.
- **Risque accepté :** qui obtiendrait le nom du canal saurait qu'une nouvelle arrive, sans rien pouvoir en lire.
- **Source :** Prompt 19.

## D-095 — Fiche d'un arbre sous /galerie/arbre/[id]

- **Date :** 2026-12-22
- **Décision :** la fiche publique d'un arbre approuvé est `/galerie/arbre/[id]` (`/gallery/tree/[id]`), générée à la demande puis revalidée chaque minute. Les réactions et les commentaires s'y chargent après la page : la galerie ne les demande jamais, et une personne en économie de données les demande d'un appui.
- **Source :** Prompt 19.

## D-096 — Anti-abus : plafonds en base, Turnstile seulement sur un envoi suspect

- **Date :** 2026-12-22
- **Décision :** 20 commentaires et 10 signalements par heure et par personne (base) ; 500 caractères ; même texte refusé pendant 24 heures ; mots de `banned_words`. L'API limite en plus chaque route par adresse IP et par personne. Turnstile n'est demandé que pour un commentaire qui contient un lien, ou après 5 commentaires en 10 minutes.
- **Justification :** un anti-robot à chaque envoi pèserait sur une connexion faible et sur une personne peu lectrice.
- **Source :** Prompt 19.

## D-097 — Modération des signalements : version minimale

- **Date :** 2026-12-22
- **Décision :** une file (`/admin/signalements`) groupée par contenu, du plus anciennement signalé au plus récent, avec masquer, supprimer, avertir et classer sans suite. Masquer un arbre le passe en `flagged` (hors publication, réversible) ; le supprimer réutilise la suppression de la modération, motif obligatoire, photos comprises. Un compte ne se suspend que depuis sa fiche. Chaque décision est journalisée ; les personnes qui ont signalé et l'auteur sont prévenus.
- **Reporté au Prompt 24 :** historique, filtres, suspension depuis la file.
- **Source :** Prompt 19.

## D-098 — Messagerie : dans l'espace personnel, pas dans un groupe `(private)`

- **Date :** 2026-12-23
- **Contexte :** le Prompt 20 cite `src/app/[locale]/(private)/dashboard/messages/`.
- **Décision :** les pages sont sous `(dashboard)/dashboard/messages/`. L'arborescence de `CLAUDE.md`, section 4, prévaut ; la garde d'accès est la même.
- **Source :** Prompt 20.

## D-099 — Messagerie : écriture par le serveur, lecture sous RLS

- **Date :** 2026-12-23
- **Décision :** comme D-092, aucune politique n'autorise le navigateur à écrire. Les fonctions `start_conversation`, `send_message`, `read_conversation`, `file_conversation` et `set_block` sont réservées à la clé Service Role, revérifient la personne et appliquent blocage et plafonds dans la même transaction. La lecture est tenue par la RLS ; la liste et l'en-tête d'une conversation passent par `conversation_list` et `conversation_view` (`SECURITY DEFINER`), pour ne jamais montrer quand l'autre a lu ou archivé.
- **Source :** Prompt 20.

## D-100 — Messagerie en temps réel : le signal vide du canal secret

- **Date :** 2026-12-23
- **Contexte :** le Prompt 20 demande un abonnement Realtime limité aux conversations de la personne, autorisé par RLS. Les cookies de session sont `HttpOnly` (D-036) : le navigateur n'a pas de jeton à donner à Realtime.
- **Décision :** reprendre D-094. À chaque message, la base envoie un signal **sans contenu** sur le canal secret de chacun des deux participants ; la page relit alors par l'API, où la RLS s'applique. Aucune table n'est publiée. Sans temps réel, relecture toutes les 15 secondes ; en économie de données, pas de temps réel et relecture toutes les 60 secondes.
- **Source :** Prompt 20.

## D-101 — On écrit à une personne depuis son profil public

- **Date :** 2026-12-23
- **Décision :** le dialogue « Nouvelle conversation » s'ouvre depuis `/profil/[id]`. Il n'y a ni annuaire ni recherche de personnes.
- **Justification :** un annuaire exposerait les comptes et servirait le démarchage. La table des conversations prévoit un contexte (produit, boutique) que la marketplace utilisera ; aucune route ne le renseigne encore.
- **Source :** Prompt 20.

## D-102 — Messagerie : anti-spam

- **Date :** 2026-12-23
- **Décision :** 1 000 caractères ; 10 messages par minute et 200 par jour ; 10 nouvelles conversations par 24 heures ; un même texte d'au moins 20 lettres ou chiffres refusé à la quatrième fois dans l'heure, où qu'il soit envoyé (retiré par D-105 : le serveur ne lit plus les textes) ; les routes ont en plus leur limite d'appel. Trois personnes différentes avec un signalement ouvert contre un compte ou ses messages le mettent en sourdine jusqu'à la décision de la modération. Le texte est affiché tel quel, sans lien cliquable, avec un avertissement quand il contient une adresse.
- **Justification :** les plafonds sont tenus par la base, donc valables quel que soit le code qui appelle. Pas d'anti-robot dans la messagerie : il pèserait à chaque envoi sur une connexion faible.
- **Source :** Prompt 20.

## D-103 — Compte supprimé : ses conversations disparaissent pour les deux

- **Date :** 2026-12-23
- **Décision :** supprimer un compte efface ses conversations et leurs messages, y compris chez la personne avec qui il écrivait, et les annonces correspondantes.
- **Justification :** les messages d'une personne qui part sont ses données ; une conversation à une seule voix n'a plus d'usage.
- **Source :** Prompt 20.

## D-104 — Messagerie : la modération ne voit que le message signalé

- **Date :** 2026-12-23
- **Décision :** la file des signalements montre le message signalé, sans le reste de la conversation, et chaque affichage est noté au journal d'audit (`report.message_viewed`). La modération n'a aucun droit de lecture sur les tables de la messagerie.
- **Source :** Prompt 20.

## D-105 — Messagerie chiffrée de bout en bout, avec Web Crypto seul

- **Date :** 2026-12-23
- **Décision :** chaque personne a une paire de clés ECDH P-256 ; chaque message a sa propre clé AES-256-GCM, dérivée par HKDF du secret des deux personnes et d'un sel tiré pour lui. La base n'accepte plus aucun message en clair. Aucune bibliothèque ajoutée. La clé se crée sans rien demander à la première visite de l'espace personnel. Les anciens messages restent lisibles et sont annoncés comme non chiffrés.
- **Justification :** Web Crypto est dans tous les navigateurs visés et ne pèse rien sur les pages publiques. Une clé par message permet d'en révéler une seule à la modération.
- **Conséquence :** la détection des textes répétés (D-102) disparaît ; on ne peut pas écrire à une personne qui n'a pas encore de clé, plutôt que d'envoyer en clair.
- **Source :** demande du porteur de projet.

## D-106 — Code de secours de 24 chiffres

- **Date :** 2026-12-23
- **Décision :** la clé privée est confiée au serveur chiffrée par un code de 24 chiffres (PBKDF2-SHA-256, 600 000 tours), montré une fois avec un bouton « Écouter » et gardé sur l'appareil jusqu'à « J'ai gardé mon code ». Sur un nouvel appareil, on le redonne ; perdu, on repart d'une clé neuve et les anciens messages restent illisibles.
- **Justification :** rien à faire au quotidien ; des chiffres se recopient et se photographient sans savoir lire, et 80 bits ne se devinent pas, même avec la base entre les mains. Choisi par le porteur de projet parmi les façons de retrouver ses messages.
- **Source :** demande du porteur de projet.

## D-107 — Signaler un message chiffré : remettre la clé de ce message

- **Date :** 2026-12-23
- **Décision :** l'appareil de la personne qui signale remet la clé du seul message visé. Le serveur vérifie qu'elle l'ouvre, la garde tant que le signalement est ouvert, puis la base l'efface. L'écran dit que le texte sera transmis à la modération.
- **Justification :** la modération (D-104) lit exactement ce qui a été reçu ; une personne ne peut pas lui faire lire un autre texte, et les autres messages restent fermés.
- **Source :** Prompt 20 et D-105.

## D-108 — Dons : SasPay en paiement hébergé, sans SDK

- **Date :** 2026-12-23
- **Décision :** le serveur ouvre une page de paiement chez SasPay (`saspay.me`) et y redirige le navigateur. Trois appels seulement, avec `fetch` ; aucune bibliothèque, aucune origine ajoutée à la CSP.
- **Justification :** aucune donnée de carte ni de téléphone de paiement ne transite par le site, et la page de don ne charge rien de plus.
- **Source :** Prompt 21, documentation officielle (docs.saspay.me), qui répond à la question Q11.

## D-109 — Signature des webhooks : HMAC avec horodatage, pas `verif-hash`

- **Date :** 2026-12-23
- **Décision :** le webhook vérifie `X-Webhook-Signature`, le HMAC-SHA256 de `horodatage.corps`, avec `X-Webhook-Timestamp` à cinq minutes près, comparé à temps constant.
- **Justification :** `verif-hash`, demandé par le Prompt 21, est l'en-tête d'un autre prestataire (Flutterwave). SasPay signe ainsi ; un secret recopié tel quel dans un en-tête n'existe pas chez lui.
- **Source :** docs.saspay.me, Webhooks.

## D-110 — Un don n'est confirmé que par la lecture de la transaction

- **Date :** 2026-12-23
- **Décision :** le webhook ne sert qu'à savoir quoi aller vérifier. La fonction `settle_donation` compare montant et devise sous verrou, numérote le reçu sans trou et rend `anomaly` au moindre écart. Le rôle `service_role` seul l'exécute. Le même chemin sert à la page de retour quand le webhook tarde.
- **Justification :** ni le navigateur, ni un appel forgé, ni un rejeu ne peuvent créer un don réussi ou un second reçu.
- **Source :** Prompt 21, CLAUDE.md section 6.

## D-111 — Rattacher un paiement à son don par les pages de paiement

- **Date :** 2026-12-23
- **Décision :** le webhook et la transaction ne portent pas notre référence. Le serveur interroge l'état des pages ouvertes depuis 48 heures (au plus 25, les plus probables d'abord : référence dans le libellé, même montant, don encore en attente) et ne retient que celle qui désigne la transaction.
- **Justification :** seule réponse de SasPay qui relie les deux avec certitude. Un paiement introuvable est journalisé (`payment.unknown_transaction`) et ne confirme rien.
- **Source :** docs.saspay.me.

## D-112 — Francs CFA et dollars, ni euro ni PayPal

- **Date :** 2026-12-23
- **Décision :** Mobile Money en XOF, carte en USD ; PayPal masqué par `paymentMethods`. L'ordre et les textes de l'ancienne page sont repris (`docs/references/ancienne-page-don.md`), la carte étant choisie d'avance comme autrefois.
- **Justification :** SasPay ne prend ni l'euro ni PayPal (`docs/PAYMENTS.md`). Un moyen indisponible n'est jamais simulé.
- **Source :** Prompt 21, étapes 0 et 1.

## D-113 — Suivre un don sans compte : un lien signé de trente jours

- **Date :** 2026-12-23
- **Décision :** les adresses de retour et de reçu portent la référence et un jeton `expiration.HMAC`, signé avec une clé dérivée de la clé de service. Une personne connectée lit aussi ses dons sans jeton.
- **Justification :** aucune table de jetons, aucune lecture anonyme en base ; une référence seule n'ouvre rien.
- **Source :** Prompt 21.

## D-114 — Un montant converti par SasPay est admis, et c'est lui que porte le reçu

- **Date :** 2026-12-24
- **Décision :** quand la devise payée diffère de la devise choisie (XOF et USD seulement), le don est confirmé si la page ouverte pour lui désigne la transaction, porte le montant choisi, et si le taux est entre 450 et 750 F pour un dollar. Le don et le reçu prennent le montant réellement payé ; `payment_transactions` garde le choix d'origine.
- **Justification :** la page de SasPay laisse changer de moyen et coche Orange Money d'avance, même pour un don en dollars ; son API ne permet ni de l'interdire ni de bloquer la devise. Sans cela, des donateurs payaient sans recevoir de reçu. Aucun taux n'est publié en bac à sable : la fourchette n'arrête que l'aberrant.
- **Source :** essai en bac à sable du 2026-12-24.

## D-115 — Les frais de paiement sont pris sur le don

- **Date :** 2026-12-24
- **Décision :** le donateur paie exactement le montant choisi ; les frais sont retranchés de ce que PlanteleMonde reçoit (`DEDUCTED`). Le site l'indique à chaque ouverture de page, et le compte SasPay doit être réglé de même.
- **Justification :** demande du porteur de projet, le 24 décembre 2026. Le reçu porte la somme donnée.
- **Source :** docs.saspay.me, ouverture d'une page de paiement.

## D-116 — Abonnement : 5 € débités en francs CFA

- **Date :** 2026-12-24
- **Décision :** un mois d'abonnement de boutique coûte 5 €, demandés à SasPay en francs CFA au taux fixe de 655,957 F pour 1 €, soit **3 280 F CFA**. Le serveur seul fixe le montant. Une carte bancaire voit la page de SasPay le convertir en dollars : la règle de D-114 s'applique.
- **Justification :** le porteur de projet a ramené le prix de 10 € à 5 € dans `prompts/P22.md`, qui l'emporte sur le cahier des charges (mis à jour). SasPay n'encaisse pas l'euro.
- **Source :** `prompts/P22.md` ; docs.saspay.me, relu le 2026-12-24.

## D-117 — Renouvellement à la main, avec deux rappels

- **Date :** 2026-12-24
- **Décision :** rien n'est prélevé automatiquement. La personne paie chaque mois ; un paiement fait avant l'échéance ajoute un mois après la période en cours. Un courriel part 7 jours puis 1 jour avant la fin (dès 36 heures avant, la tâche ne passant qu'une fois par jour).
- **Justification :** SasPay ne propose ni abonnement, ni mandat, ni carte enregistrée, et Mobile Money demande une validation du payeur à chaque débit (`docs/PAYMENTS.md`, section 5).

## D-118 — Boutiques : qui est vendeur, et ce que la modération fait

- **Date :** 2026-12-24
- **Décision :** une boutique neuve est un brouillon, invisible. Le rôle `seller` est donné à l'activation de la première boutique et retiré quand la dernière boutique qui a été active est fermée ; une simple expiration ne le retire pas. Une boutique fermée le reste, et libère sa place parmi les cinq et sa localité. Renouveler demande les mêmes conditions qu'ouvrir : un compte actif et un arbre approuvé. Une boutique suspendue par la modération ne se ferme pas, et payer ne la rétablit pas. La localité se compare sans accents, espaces ni ponctuation. À la suppression d'un compte, ses boutiques sont fermées et leurs coordonnées effacées ; l'historique des paiements reste.
- **Justification :** une boutique échue se rouvre en payant : lui retirer son rôle obligerait à le redonner. L'écran de modération vient avec le Prompt 24 ; en attendant, `docs/RUNBOOK.md`, section 12.

## D-119 — Tâche du jour : Vercel Cron, et une vérité qui n'en dépend pas

- **Date :** 2026-12-24
- **Décision :** `vercel.json` appelle `GET /api/cron/subscriptions` une fois par jour, avec `Authorization: Bearer CRON_SECRET`. Elle met les statuts à jour et envoie les rappels. La visibilité d'une boutique se calcule à la lecture, sur la date d'expiration (`is_shop_active`) : une tâche en panne ne laisse rien d'échu en ligne.
- **Justification :** une seule tâche, qui a besoin du service d'e-mail de l'application ; `pg_cron` ne sait pas l'appeler sans extension ni secret en base.

## D-120 — `libphonenumber-js` : valider les numéros, sur le serveur seulement

- **Date :** 2026-12-24
- **Décision :** ajouter `libphonenumber-js`, version `min`, importée par un fichier `server-only`. Elle vérifie les numéros et donne l'indicatif de chaque pays ; le navigateur reçoit la liste toute faite dans la page, sans la bibliothèque.
- **Justification :** demandée par `prompts/P22.md`. Les longueurs et préfixes de plus de 200 pays ne se recopient pas à la main. Aucun poids ajouté au JavaScript du navigateur.

## D-121 — Prix : une liste de devises, et une seule à la fois pour comparer

- **Date :** 2026-12-24
- **Décision :** un produit porte son prix dans l'une de 21 devises (liste dans `src/constants/products.ts` et dans la base, comparées par un essai) ; le franc CFA est proposé d'abord. Filtrer par prix ou trier par prix ne porte que sur une devise, le franc CFA tant que la personne n'en choisit pas une autre. Aucune conversion.
- **Justification :** comparer 500 F CFA à 5 € tromperait. Une conversion demanderait un taux à tenir à jour, donc un service extérieur.

## D-122 — Produits : limite, statuts et fichiers

- **Date :** 2026-12-24
- **Décision :** la limite de 15 compte les produits en vente et ceux que la modération a suspendus ; un produit refusé ou retiré libère sa place. Retirer un produit efface ses textes, son numéro et ses photos, mais garde la ligne (les conversations qui en parlent le disent « retiré »). Fermer une boutique retire ses produits de la même façon. Les photos sont dans un bucket public, sous `propriétaire/produit/`, écrites par le serveur seul.
- **Justification :** `prompts/P23.md` demande 15 produits actifs. Un numéro WhatsApp et des photos ne doivent pas survivre à un retrait.

## D-123 — Contacter le vendeur sans connaître son compte

- **Date :** 2026-12-24
- **Décision :** « Contacter par chat » envoie l'identifiant du produit (ou de la boutique) ; le serveur trouve le vendeur, ouvre ou reprend la conversation et y note le contexte, affiché en tête de la conversation. Le lien WhatsApp est construit par une fonction pure à partir du numéro lu en base. Les clics sont comptés dans une table d'un seul nombre par produit : ni qui, ni quand.
- **Justification :** l'identifiant du compte d'un vendeur n'a pas à sortir de la base. `prompts/P23.md` demande un comptage anonyme.

## D-124 — La marketplace entre au menu

- **Date :** 2026-12-24
- **Décision :** `features.marketplace` passe à `true` : « Marketplace » apparaît dans les menus et au plan du site. La page d'une boutique montre ses produits et un bouton « Contacter par chat ». `/boutique` (liste des boutiques) reste une page d'attente, sans lien vers elle.
- **Justification :** la seconde moitié de la marketplace est construite. Les abonnements ne s'ouvrent en ligne qu'avec les clés SasPay : jusque-là la liste sera vide. Repasser l'indicateur à `false` la retire du site.

## D-125 — La validation du don se charge après l'ouverture de la page

- **Date :** 2026-12-24
- **Décision :** le formulaire de don ne charge la bibliothèque de validation que lorsque la personne le touche, au plus tard à l'envoi. Le calcul du montant, affiché d'emblée, est dans `src/lib/payments/donation-amount.ts`, sans dépendance. Si le chargement échoue, le formulaire dit qu'il n'y a pas de connexion.
- **Justification :** `/don` était à quelques octets du plafond de 100 Ko ; les adresses ajoutées par la marketplace, embarquées dans toutes les pages, l'ont dépassé en CI. La validation pèse environ 31 Ko compressés et ne sert qu'à l'envoi ; le serveur revalide tout.

## D-126 — Administration : qui peut quoi

- **Date :** 2026-12-25
- **Décision :** la modération garde ce qui se modère (arbres, signalements, commentaires, galerie, boutiques, produits). Les comptes, les contenus, les finances, le journal, les réglages et la vérification d'un vendeur sont réservés aux administrateurs. Aucun rôle financier n'est créé.
- **Justification :** « aucune donnée financière dans les listes accessibles aux modérateurs ». Un rôle de plus demanderait l'accord du porteur de projet, et personne ne le réclame aujourd'hui.

## D-127 — Mot de passe redemandé pour les gestes sensibles

- **Date :** 2026-12-25
- **Décision :** changement de rôle, suppression, remboursement, réglage et export financier exigent un mot de passe confirmé depuis moins de dix minutes, pour la session en cours (`admin_confirmations`, que seul le serveur lit et écrit). La vérification se fait dans une session à part, aussitôt fermée ; les essais sont limités.
- **Justification :** une session volée ou un téléphone prêté ne suffisent pas à détruire ni à donner des droits.

## D-128 — Contenu rédigé : des blocs, jamais de HTML

- **Date :** 2026-12-25
- **Décision :** articles et passages des pages sont saisis en texte simple (`# titre`, `- liste`), enregistrés en blocs (titre, paragraphe, liste) et rendus par des composants. Les passages modifiables sont une liste fermée : l'histoire (« À propos ») et les horaires (« Contact »).
- **Justification :** sans HTML interprété, pas de XSS par le contenu.

## D-129 — Partenaires : plus d'écriture depuis le navigateur

- **Date :** 2026-12-25
- **Décision :** les politiques qui laissaient un administrateur écrire `partners` avec sa session sont retirées. Tout passe par le serveur.
- **Justification :** chaque geste doit laisser exactement une trace au journal ; une écriture directe n'en laissait aucune. Les essais qui attendaient cette écriture attendent maintenant un refus.

## D-130 — Exports et journal

- **Date :** 2026-12-25
- **Décision :** les exports CSV (plantations, dons, abonnements, transactions) sont bornés à mille lignes, filtrables par période, neutralisent les formules de tableur et s'inscrivent au journal. L'export des plantations ne porte ni position exacte ni planteur. Le journal se consulte et se filtre ; il ne se modifie pas.
- **Justification :** un fichier sorti du site ne doit contenir que le nécessaire, et on doit savoir qui l'a sorti.

## D-131 — Remboursements : une note, pas un paiement

- **Date :** 2026-12-25
- **Décision :** le site n'envoie aucun argent. Un remboursement fait chez SasPay est noté à la main, avec sa référence et son motif ; la note ne dépasse jamais le montant reçu et ne se modifie pas. Un don remboursé en entier passe à « remboursé ».
- **Justification :** le prompt demande un « enregistrement manuel ».

## D-132 — Réglages sans redéploiement

- **Date :** 2026-12-25
- **Décision :** liste fermée dans `app_settings` : ouverture des dons, des boutiques, des commentaires et de la messagerie, et nombre d'arbres déclarables par personne et par jour. La base refuse toute autre clé. Le serveur garde les valeurs trente secondes et reste ouvert si la base ne répond pas.
- **Justification :** fermer vite une fonction en cas d'abus, sans redéployer. Les indicateurs de fonctionnalités du code (`features`) restent dans le code.

## D-133 — Les essais qui publient passent en dernier

- **Date :** 2026-12-25
- **Décision :** `tests/e2e/admin-content.spec.ts` est un projet Playwright à part (« contenus »), lancé après les trois tailles d'écran.
- **Justification :** il ajoute des articles, des partenaires et des boutiques que les captures et les essais des pages publiques verraient au passage.

## D-134 — « Diannah » sur les captures

- **Date :** 2026-12-25
- **Décision :** sur les captures et les images qui peuvent servir à présenter le site, on écrit « Diannah », jamais « Kafountine ». L'adresse s'y lit « Diannah, Ziguinchor, Sénégal ». Le site ne change pas : le texte est réécrit dans la page juste avant la photo (`tests/e2e/helpers/captures.ts`), et un essai vérifie que chaque capture de référence le fait.
- **Justification :** demande du porteur de projet.

## D-135 — Espagnol, portugais, arabe : brouillons à relire par un locuteur natif

- **Date :** 2026-12-25
- **Décision :** `es.json`, `pt.json` et `ar.json` sont complets mais sont des **BROUILLONS, à relire par un locuteur natif** : **aucune de ces trois traductions n'est validée**. Le portugais suit la norme européenne, la plus proche de l'usage en Afrique lusophone. Les textes juridiques traduits (mentions légales, confidentialité) sont à relire avec une attention particulière.
- **Publication :** elle tient à une seule constante, `releasedDrafts` dans `src/i18n/locales.ts` (par exemple `["es"]`). Les adresses, le sélecteur, les hreflang, le plan du site, le Service Worker, le manifeste et les contrôles la suivent (`scripts/locales.mjs` lit ce fichier).
- **À décider avec la relecture, avant de publier :** les noms d'adresses (es, pt et ar gardent les noms français des dossiers : `/es/carte`) ; les images de partage (elles portent le slogan français) ; le sens du mot « Free » parmi les moyens de paiement, dans toutes les langues.
- **Ce qui reste en français ou en anglais dans ces langues :** les contenus saisis dans la base (noms d'espèces et de catégories, actualités, passages de pages, équipe, partenaires) et les e-mails, qui n'existent qu'en français et en anglais.
- **Justification :** ne pas faire passer une traduction automatique pour une traduction validée.
- **Relecture du 2026-12-31 :** les trois fichiers ont été relus par Claude contre `fr.json` et `en.json`, et corrigés. Ce n'est **pas** la relecture par un locuteur natif : la décision ci-dessus tient toujours.

## D-136 — Audit de droite à gauche de l’arabe

- **Date :** 2026-12-25
- **Décision :** l’audit a porté sur toutes les pages publiques, l’espace personnel et l’administration, sur téléphone et sur ordinateur, avec carte, galerie et graphiques remplis. Aucune page ne déborde. Corrigé : le nombre « 10 000 000 » de la page « À propos », que l’écriture de droite à gauche affichait à l’envers. Le feuillage décoratif passe en propriétés logiques (`inset-inline-*`), sans changer le rendu. ESLint refuse désormais les classes physiques (`ml-`, `pr-`, `left-`, `text-right`…) et un test refuse `left` et `right` dans les feuilles de style.
- **Formats :** `Intl` suit la langue. L’arabe garde les chiffres occidentaux (téléphones, coordonnées et montants s’y lisent) ; l’espagnol écrit « 15.000 », le portugais « 15 000 ». Le graphique d’évolution se lit de droite à gauche.
- **À vérifier par le relecteur arabe :** la police (Poppins n’a pas de lettres arabes, l’appareil prend la sienne) et l’affichage des dollars, qu’`Intl` écrit « US$ » et que le sens d’écriture montre « $US ».

## D-137 — Référencement complété

- **Date :** 2026-12-25
- **Données structurées :** `Article` sur chaque actualité, en plus de `Organization`, `WebSite`, `BreadcrumbList`, `Product` + `Offer` et `Person`. **Pas de `FAQPage` :** le site n’a pas de page de questions et réponses ; les moteurs refusent ce balisage sans le texte visible.
- **Plan du site :** les actualités (les 1 000 plus récentes) et leurs pages numérotées rejoignent `sitemap.xml` ; les boutiques ouvertes et les produits en vente ont leurs fichiers, `/catalogue/sitemap/<n>.xml`, découpés comme ceux des profils. Aucune page privée, d’administration ou personnelle n’y figure ; elles gardent `noindex`.
- **Images de partage :** les pages avec photo la montrent (arbre, produit, profil). Les actualités et les boutiques sans logo ont une image dessinée à la demande par `next/og` (`/api/og/<article|shop>/<clé>`), gardée un jour : un PNG de quelques dizaines de Ko. La police fournie ne connaît que l’alphabet latin : pour un autre texte (arabe), l’image du site la remplace. `robots.txt` ouvre `/api/og/`.
- **`/boutique` :** la page « bientôt disponible » n’avait plus lieu d’être ; elle renvoie pour de bon (308) vers la marketplace, qui montre les produits de toutes les boutiques. Il n’y a pas d’annuaire des boutiques : le cahier des charges n’en demande pas.
- **Liens canoniques :** les listes filtrées (galerie, marketplace) gardent `noindex, follow` et désignent la liste sans filtre ; chaque page numérotée est sa propre adresse de référence.

## D-138 — Surveillance légère par la suite de fumée

- **Date :** 2026-12-25
- **Décision :** un flux GitHub (`.github/workflows/monitoring.yml`) joue chaque matin la partie en lecture seule de la suite de fumée contre www.plantelemonde.com ; un échec envoie le courrier de GitHub. Aucun service ni compte de plus, aucune bibliothèque dans le site.
- **Écarté :** un service de suivi d’erreurs (compte, script dans le navigateur, données de visiteurs confiées à un tiers). À reconsidérer si les journaux de Vercel, gardés peu de temps sur l’offre gratuite, ne suffisent plus.
- **Limite :** il voit un site en panne ou un parcours public cassé, pas une erreur qui ne touche qu’une page privée.

## D-139 — Sur téléphone, la petite photo aussi sur les fiches ; le feuillage dans la feuille de style

- **Date :** 2026-12-25
- **Constat (mesuré en « 3G lente ») :** les fiches d’un arbre et d’un produit, la boutique et le marketplace demandaient la photo de 960 px sur un téléphone (LCP 8,6 s sur les fiches), alors que la galerie s’en tient à 480 px (D-085). Sur les pages courtes, le feuillage décoratif, chargé après la feuille de style, devenait le plus grand élément, une à deux secondes après le texte.
- **Décision :** même règle que la galerie pour ces pages ; le feuillage est écrit en `data:` dans `globals.css`, identique à `public/images/decor/feuillage.svg` (vérifié par un essai), et n’est plus installé d’avance par le Service Worker.
- **Contrepartie :** sur un écran dense, ces photos sont un peu moins nettes ; la feuille de style grossit d’environ 400 octets compressés.

## D-140 — Statistiques de visite : un compteur à soi, sans cookie

- **Date :** 2026-12-28
- **Demande :** voir la fréquentation du site dans l’administration.
- **Décision :** le site compte lui-même ses pages publiques. Une table `visit_counts` ne garde que des totaux par jour (pages vues, visites, visiteurs, provenance, pays, type d’appareil) ; aucune adresse IP, aucun identifiant, aucune ligne par visiteur. La limite de débit de la route note, elle, une empreinte de l’adresse (D-033) : pour le compteur, `count_visit` efface celles de plus d’une heure. La page « Visites » (`/admin/frequentation`) est réservée aux administrateurs.
- **Comment :** le navigateur envoie à `POST /api/visits` le chemin, deux oui/non (première page de la visite, première visite du jour) et le nom du site d’origine. Le serveur ne retient que des noms de listes fermées (`src/constants/visits.ts`) : les fiches d’un même genre sont réunies. La visite se retient dans `sessionStorage`, le jour dans `localStorage`, sous des noms sans le préfixe « ptm » : la déconnexion, qui efface les données de la personne, garde ces deux repères, sans quoi le même téléphone serait compté deux fois. Espace personnel, administration, robots, `Do Not Track` et `Global Privacy Control` ne sont pas comptés.
- **Ce qui change par rapport à D-072 :** le site mesure désormais son audience. Toujours ni cookie non essentiel ni bandeau ; la politique de confidentialité le décrit, dans les cinq langues.
- **Écarté :** Google Analytics (cookies, bandeau, données chez un tiers, script lourd) ; Vercel Web Analytics (les chiffres restent chez Vercel, pas dans l’administration du site).
- **Limites :** les chiffres sont des ordres de grandeur. Un visiteur est un appareil par jour ; un envoi peut être imité (limité à 3 000 par 10 minutes et par adresse : sur un réseau mobile, beaucoup de personnes partagent une adresse) ; les liens ouverts depuis une application (WhatsApp, SMS) arrivent sans origine et comptent comme « direct ».

## D-141 — Effacement des compteurs anti-abus

- **Date :** 2026-12-28
- **Constat :** la table `rate_limits` garde des empreintes d’adresses IP et d’e-mail, et des identifiants de compte ; rien ne les effaçait.
- **Décision :** `count_visit` efface, au début d’une visite, les compteurs de plus de sept jours (la plus longue fenêtre que `check_rate_limit` accepte) et, après une heure, ceux de `POST /api/visits`. Un blocage en cours est gardé. La politique de confidentialité le dit.
- **Écarté :** la tâche planifiée de Vercel, qui ne tourne que si `CRON_SECRET` est réglé ; `pg_cron`, une extension de plus pour trois lignes.
- **Limite :** sans aucune visite, rien n’est effacé. Une ligne effacée à l’instant exact où sa clé revient vaut un refus isolé, non enregistré.

## D-142 — Le podium des trois meilleurs planteurs

- **Date :** 2026-12-28
- **Demande :** sur la page des statistiques, un podium inspiré d’une image (trois cylindres, couronnes de laurier), aux couleurs de la charte, avec la photo de chacun à la place des chiffres sur les marches, le prénom, le nom et le nombre d’arbres, à jour tout seul.
- **Décision :** le podium reprend `featured_planters` (les comptes actifs qui ont des arbres approuvés) : rien de nouveau n’est publié, la politique de confidentialité annonce déjà ces données, et la base de production ne change pas. Les ex æquo partagent leur rang, leur médaille et la hauteur de leur marche ; entre eux, l’ordre est stable mais sans signification (identifiant). Les places sans planteur restent visibles, « libres ».
- **Mise à jour :** la page est revalidée par les étiquettes `map` et `statistics`. Ouverte, elle relit `GET /api/statistics/podium` chaque minute et ne se redessine que si le classement a changé. Mesuré en local : un nouveau premier apparaît sans recharger en 3 minutes environ, chaque cache servant une dernière fois l’ancienne version.
- **Couleurs :** deux variantes, `silver` et `bronze`, pour ce seul usage. Tout est dessiné en CSS et en SVG : aucune image à charger, hors les photos de profil.
- **Écarté :** un départage par ancienneté, qui demandait une migration de la base ; à décider si beaucoup de planteurs restent à égalité.

## D-143 — « Sponsoriser un arbre » remplace « Faire un don »

- **Date :** 2026-12-31
- **Demande :** du porteur de projet : « Sponsoriser un arbre » à la place de « Faire un don », et partout les mots et les icônes du sponsoring à la place de ceux du don.
- **Décision :** tout ce qu’une personne lit ou voit change : les cinq langues, l’e-mail de reçu, l’alerte à l’équipe, le libellé envoyé à SasPay (`Sponsoring PlanteleMonde …`), l’export, les adresses (`/fr/sponsoring`, `/en/sponsor`, `/dashboard/sponsoring`) et les icônes (`SponsorIcon`, une main qui porte une pousse). Les anciennes adresses redirigent pour toujours : les reçus déjà envoyés les portent.
- **Restent en `don` ou `donation` :** les noms internes du code, de l’API et de la base, et la référence `DON-…` des paiements, contrôlée par une contrainte de la base : la changer demande une migration en production, à appliquer avant le code.
- **À savoir :** le paiement n’est rattaché à aucun arbre. Les textes disent que le sponsoring finance la plantation, sans promettre un arbre précis ni un prix par arbre. La catégorie déclarée chez SasPay doit rester exacte (`docs/PAYMENTS.md`, 3.2).
