# Sécurité de PlanteleMonde

> État : modèle cible. Déjà en place : validation des variables d'environnement, secrets lus dans un module `server-only`, en-tête `X-Powered-By` désactivé, détection de secrets en CI (Prompt 01) ; RLS sur toutes les tables, droits par défaut retirés, politiques de stockage et journal d'audit immuable, vérifiés par `tests/integration/db/` (Prompt 05) ; gardes d'accès, registre des points d'entrée, limitation de débit et en-têtes de sécurité (Prompt 06, section 6). Audit de la version 1, tests d'intrusion et risques résiduels : section 18 (Prompt 18).

## 1. Actifs à protéger

| Actif | Sensibilité |
|---|---|
| Identifiants, sessions, adresses e-mail | Critique |
| Clé Service Role, clés saspay, clés d'e-mail | Critique |
| Dons, abonnements, transactions | Critique |
| Messages privés, messages de contact | Élevée |
| Position GPS exacte des plantations et des planteurs | Élevée |
| Photos non encore approuvées | Élevée |
| Compteur mondial et statistiques | Élevée (intégrité) |
| Profils publics, plantations approuvées | Publique (intégrité à protéger) |

## 2. Modèle de menaces

| Menace | Parade prévue | Prompt |
|---|---|---|
| Lecture ou modification des données d'autrui | RLS par opération, contrôle serveur, tests par rôle | 05, 06 |
| Élévation de privilèges | Rôles dans `user_roles` uniquement, jamais dans des métadonnées modifiables ; hiérarchie d'attribution | 05, 11, 24 |
| Contournement du middleware | Identité et rôle revérifiés dans chaque layout, page, route et action privée | 06 |
| Force brute, énumération de comptes | Limitation de débit, messages neutres, Turnstile | 06, 07 |
| Spam et robots | Turnstile, honeypot, limitation de débit | 07, 15, 19, 20 |
| Fichier malveillant ou métadonnées de localisation dans une photo | Contrôle du type, de la taille et du contenu, ré-encodage serveur, bucket privé avant approbation | 05, 08 |
| Fausses plantations, gonflement du compteur | Modération, seules les `approved` comptées, idempotence par `client_id` | 08, 11, 12 |
| Localisation d'un planteur à partir de la carte | Position publique approximative ; position exacte jamais exposée | 05, 13, 14 |
| XSS | Contenu toujours échappé, pas de HTML libre, CSP | 06, 18, 19 |
| Injection SQL | Validation Zod, requêtes paramétrées, `search_path` fixé dans les fonctions `SECURITY DEFINER` | 05, 06 |
| CSRF | Cookies SameSite, vérification d'origine lorsque nécessaire | 06, 07 |
| Faux paiement, webhook forgé ou rejoué | Signature vérifiée, confirmation par l'API du prestataire, contraintes d'unicité | 21, 22 |
| Fuite de secrets | `server-only`, variables d'environnement, logs expurgés, tests de non-fuite du bundle | 01, 06, 21 |
| Perte de données | Sauvegardes, procédure de restauration testée | 18, 25 |

## 3. Règles

1. Défaut = refus, pour les routes, les actions serveur et les tables.
2. Ne jamais se fier au navigateur.
3. `supabase.auth.getUser()` côté serveur, jamais `getSession()` seul.
4. Le middleware (ou proxy) ne suffit jamais : revérification de l'identité et du rôle à chaque point d'entrée privé.
5. Validation Zod de toute entrée côté serveur.
6. RLS activée sur toute table du schéma `public`, politiques explicites par opération.
7. Clé Service Role uniquement dans des fichiers `server-only`.
8. Aucun secret dans le code, les logs ou les messages d'erreur.
9. Erreurs génériques côté client, détails dans les logs serveur.
10. Toute action sensible est écrite dans `audit_logs`.

## 4. Matrice des rôles

Rôles (cahier des charges, section 4.5) : visiteur (non connecté), `user`, `planter`, `seller`, `moderator`, `admin`, `superadmin`.

✅ autorisé · 👤 sur ses propres données seulement · — refusé

| Capacité | Visiteur | user | planter | seller | moderator | admin | superadmin |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| Consulter les contenus publics | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Modifier son profil | — | 👤 | 👤 | 👤 | 👤 | 👤 | 👤 |
| Déclarer une plantation | — | 👤 | 👤 | 👤 | 👤 | 👤 | 👤 |
| Commenter, réagir, signaler | — | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Messagerie privée | — | 👤 | 👤 | 👤 | 👤 | 👤 | 👤 |
| Gérer boutiques et produits (conditions de la section 10.2) | — | — | — | 👤 | — | — | — |
| Approuver, refuser, demander une correction | — | — | — | — | ✅ | ✅ | ✅ |
| Modérer contenus et signalements | — | — | — | — | ✅ | ✅ | ✅ |
| Suspendre ou réactiver un compte | — | — | — | — | — | ✅ (sauf superadmin) | ✅ |
| Attribuer les rôles non administratifs | — | — | — | — | — | ✅ | ✅ |
| Attribuer `admin` ou `superadmin` | — | — | — | — | — | — | ✅ |
| Consulter les données financières globales | — | — | — | — | — | ✅ | ✅ |

Points à préciser lors des prompts concernés :

- le moment où `seller` est attribué ou retiré, notamment à l'expiration d'un abonnement (Prompt 22) ;
- l'éventuelle création d'un rôle financier, soumise à validation du porteur de projet (Prompt 24).

`user` est donné à l'inscription, `planter` à la première plantation approuvée. Les deux ont aujourd'hui les mêmes droits dans la base : `planter` dit qu'une personne a au moins un arbre validé.

## 5. Points relevés au Prompt 05, à traiter plus loin

| Point | À traiter au |
|---|:-:|
| Le Prompt 05 demande que chacun puisse écrire dans son dossier d'`avatars`, qui est un bucket public. Une image déposée sans passer par le serveur garde ses métadonnées EXIF, position GPS comprise. Retirer ce droit d'écriture quand l'envoi d'avatar passera par le serveur. | Fait au Prompt 10 (10.2) |
| À la suppression d'un compte, la base détache les arbres approuvés de leur auteur, mais garde leur message, leur ville et leur position exacte. L'anonymisation doit effacer ce qui identifie encore la personne. | Fait au Prompt 10 (10.3) |
| Rien n'empêche un modérateur d'approuver sa propre déclaration. À décider : l'interdire, ou l'autoriser en le journalisant. | Fait au Prompt 11 (D-048) |
| `public_profiles` montre le prénom, le nom, la ville et la biographie de **tout** compte actif, y compris celui d'une personne qui n'a encore planté aucun arbre. À décider : ne montrer que les planteurs (`approved_trees_count > 0`), ou demander l'accord de la personne. | Fait au Prompt 10 (D-045) |
| `public_profiles` et `public_plantations` s'exécutent avec les droits de leur propriétaire, exprès. Le conseiller de sécurité de Supabase les signalera. Toute colonne qu'on leur ajoute devient publique. | Revu au Prompt 18 : voulu. La liste de leurs colonnes est gardée par `rls-guard.test.ts` |
| Relevé au Prompt 08. Le chemin d'une photo publiée commence par l'identifiant du compte de son auteur. Il reste lisible quand le compte est suspendu ou supprimé, alors que `public_plantations` cache alors le planteur. | Compte supprimé : fait au Prompt 10 (10.3). Compte suspendu : fait au Prompt 11 (D-049) |
| Relevé au Prompt 08. Une décision de modération écrite directement en base, avec le jeton d'un modérateur, passe la RLS mais ne publie ni ne retire la photo, ne prévient pas le planteur et n'entre pas au journal d'audit. L'écran de modération doit passer par `src/services/plantations/moderation.ts`. | L'écran : fait au Prompt 11. L'appel direct à la base : refusé depuis le Prompt 18 (18.2) |
| Relevé au Prompt 08. Une correction écrite directement en base par l'auteur d'une déclaration en attente ne refait pas les contrôles de cohérence. `review_reasons` est une aide : l'écran de modération montre le point sur la carte dans tous les cas. | Fait au Prompt 11 (11.2) |

## 6. Couche de sécurité (Prompt 06)

### 6.1. Points d'entrée

`src/lib/security/route-policy.ts` est le registre : routes d'API, actions serveur et zones privées, avec pour chacune qui peut entrer et à quel rythme. Ce qui n'y figure pas est refusé, deux fois : `npm run check:routes` fait échouer la CI, et `withApi` / `withAction` refusent la requête à l'exécution.

| Point d'entrée | Enveloppe obligatoire | Déclaré dans |
|---|---|---|
| Route d'API (`route.ts`) | `withApi` | `apiRoutes`, clé `"POST /api/plantations"` |
| Action serveur (fichier `"use server"`) | `withAction`. Les actions déclarées en ligne sont interdites | `serverActions`, clé `"profile.update"` |
| Page ou layout privé | `await guardPage(zone, locale)`, dans le layout **et** dans chaque page | `privateAreas` |

Zones privées aujourd'hui : `/dashboard` et `/planter` pour tout compte actif, `/admin` pour `moderator`, `admin` et `superadmin`.

### 6.2. Ordre des contrôles de `withApi`

1. Méthode HTTP, sinon 405.
2. Origine, pour tout ce qui modifie des données : `Origin` doit être présent et correspondre à `Host`, et `Sec-Fetch-Site`, s'il est là, valoir `same-origin`. Sinon 403.
3. Identité : `auth.getUser()`, puis le profil. Visiteur : 401. Compte suspendu : 403.
4. Rôle, lu dans `user_roles` à chaque requête, jamais dans le jeton. Sinon 403. Les rôles ne s'impliquent pas : une route réservée à `moderator` refuse un `admin` qui n'est pas aussi modérateur.
5. Limitation de débit, par empreinte d'adresse et, si la personne est connectée, par compte. Au-delà : 429 avec `Retry-After`. Si la base ne répond pas : 503, la requête ne passe pas.
6. Validation Zod du corps (JSON, 100 Kio au plus), des paramètres de chemin et de l'URL. Sinon 400, avec les noms des champs en défaut.
7. Exécution, puis écriture dans `audit_logs` si la route déclare `audit`.
8. Réponse `{ data, requestId }` ou `{ error: { code }, requestId }`, avec `Cache-Control: no-store`. Le message et la cause d'une erreur restent dans les journaux du serveur.

`withAction` suit les mêmes étapes, sans la première : une action serveur est toujours un POST.

Seule exception à l'identité : une route `auth: "webhook"`, permise sous `/api/webhooks/` seulement. Elle doit vérifier la signature de l'appel, sur le corps brut, avec `verifySignature`.

### 6.3. Proxy

`src/proxy.ts` renouvelle la session, renvoie un visiteur d'une zone privée vers la connexion (`?next=` validé par `safe-redirect.ts`) et pose la CSP. **Il n'autorise rien** : retirer le proxy ne doit ouvrir aucune page, puisque chaque layout et chaque page rappelle sa garde. Quand Supabase ne répond pas, il ne déconnecte personne : la page répond par une erreur.

À un compte suspendu ou sans le rôle requis, une page privée répond « introuvable ».

### 6.4. En-têtes

Définis dans `src/lib/security/headers.ts`, appliqués par `next.config.ts` et, pour la CSP, par le proxy.

| En-tête | Valeur | Pourquoi |
|---|---|---|
| `Content-Security-Policy`, pages publiques | `script-src 'self' 'unsafe-inline'` + Turnstile | Ces pages sont statiques : le même HTML pour tous, donc pas de nonce possible, et Next.js y écrit des scripts en ligne. Aucun script d'un autre site ne s'y charge, à part Turnstile (D-032) |
| `Content-Security-Policy`, pages privées | `script-src 'self' 'nonce-…' 'strict-dynamic'` + l'empreinte du script d'économie de données + Turnstile | Rendues à chaque requête : un nonce neuf à chaque fois, et un script injecté dans la page ne s'exécute pas. L'empreinte (SHA-256, D-084) autorise ce seul script constant, écrit dans le gabarit ; un test la recalcule |
| `Content-Security-Policy`, `/api` | `default-src 'none'` | Une réponse d'API n'a rien à exécuter ni à charger |
| `img-src`, `media-src`, `connect-src` | Le site, le projet Supabase ; pour les images, les tuiles OpenStreetMap | Photos, API et carte. SasPay n'y figure pas : le navigateur est redirigé vers sa page, il ne l'appelle jamais (section 21) |
| `style-src` | `'self' 'unsafe-inline'` | Next.js et React posent des styles en ligne |
| `frame-ancestors 'none'` et `X-Frame-Options: DENY` | | Contre le détournement de clic. Le second pour les navigateurs anciens |
| `object-src 'none'`, `base-uri 'self'`, `form-action 'self'` | | Pas de greffon, pas de base d'URL détournée, pas de formulaire envoyé ailleurs |
| `Strict-Transport-Security` | `max-age=63072000; includeSubDomains` | HTTPS seulement, pendant deux ans, sous-domaines compris. Sans `preload`, difficile à défaire : à décider à la mise en production |
| `X-Content-Type-Options` | `nosniff` | Un fichier envoyé comme image ne sera pas exécuté comme script |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | Un site externe ne voit que le domaine, jamais le chemin ni les paramètres |
| `Permissions-Policy` | `geolocation=(self), camera=(self)`, micro, paiement et USB coupés | Localiser et photographier un arbre, rien de plus |
| `Cross-Origin-Opener-Policy` | `same-origin` | Une fenêtre ouverte par ou depuis un autre site n'a pas de prise sur la nôtre |
| `X-Robots-Tag` | `noindex, nofollow` sur `/dashboard`, `/admin`, `/planter` et `/api` | Ni indexés, ni suivis, redirections comprises |

### 6.5. Sessions et cookies

Cookies de session : `HttpOnly`, `SameSite=Lax`, `Secure` en production, imposés quoi que propose la bibliothèque (`src/lib/supabase/cookie-options.ts`). Conséquence : le client Supabase du navigateur ne voit pas la session ; tout ce qui demande l'identité passe par le serveur.

| Client | Clé | Session | Pour |
|---|---|---|---|
| `browser.ts` | Anonyme | Aucune | Composants clients |
| `server.ts` | Anonyme | Cookies de la requête | Pages privées, routes, actions. La RLS s'applique |
| `public.ts` | Anonyme | Aucune | Pages publiques en cache |
| `admin.ts` | **Service Role** | Aucune | `src/services/` seulement : règle ESLint et `server-only` |

### 6.6. Données enregistrées et journaux

- Une adresse IP n'est enregistrée nulle part en clair : HMAC-SHA256 avec `IP_HASH_SALT`, après réduction d'une adresse IPv6 à son bloc /64. L'adresse n'est lue que derrière Vercel, dont les en-têtes font foi. **Sur un autre hébergeur, adapter `src/lib/security/ip.ts`** : sans cela, tous les visiteurs partageraient le même compteur de débit.
- `logger.ts` masque les adresses e-mail, les jetons, les clés et toute propriété au nom sensible (`password`, `token`, `cookie`…). Les métadonnées de `audit_logs` passent par le même masque.
- `dangerouslySetInnerHTML` est interdit par ESLint. Seule exception : la feuille de style constante de `no-script-styles.tsx`.
- Les textes saisis passent par `sanitizeText` avant d'être enregistrés : normalisation Unicode, caractères de contrôle et caractères invisibles trompeurs retirés.
- Turnstile (`turnstile.ts`) : un jeton non vérifié ne passe pas, y compris quand Cloudflare ne répond pas.

## 7. Authentification (Prompt 07)

Les huit actions sont dans `src/services/auth/actions.ts`, la logique dans `src/services/auth/`.

### 7.1. Limites d'essais

Deux compteurs indépendants : par adresse IP (`route-policy.ts`, appliqué par `withAction`) et par adresse e-mail (`src/services/auth/limits.ts`, qui n'enregistre que l'empreinte de l'adresse).

| Action | Par adresse IP | Par adresse e-mail | Turnstile |
|---|---|---|---|
| Inscription | 10 par heure | 5 par heure | Toujours |
| Saisie du code d'inscription | 30 par 10 min | 5 par 10 min | Non |
| Renvoi du code | 10 par heure | 5 par heure | Non |
| Connexion | 30 par 15 min | 10 par 15 min | À partir du 4e essai sur une adresse, ou du 11e depuis une IP, en 15 min |
| Mot de passe oublié | 5 par heure | 5 par heure | Toujours |
| Code et nouveau mot de passe | 15 par 15 min | 5 par 10 min | Non |
| Modification du mot de passe | 10 par 15 min, et par compte | 5 par 15 min | Non, session exigée |

### 7.2. Ce qui est dit, et à qui

- Inscription, renvoi du code et mot de passe oublié répondent de la même façon, que l'adresse ait un compte ou non. L'inscription et le mot de passe oublié ont en plus une durée de réponse minimale.
- Connexion : « adresse ou mot de passe incorrect » pour une adresse inconnue comme pour un mauvais mot de passe. « Compte suspendu » et « adresse à confirmer » ne sont dits qu'après un bon mot de passe.
- Un code faux, expiré ou déjà utilisé reçoit la même réponse.

### 7.3. Sessions

- Les jetons ne sont jamais rendus au navigateur dans une réponse : l'action serveur les pose en cookies HttpOnly, seulement après avoir vérifié que le compte est actif.
- `ptm_signed_in` est un témoin lisible par la page, qui vaut « 1 » et ne donne aucun droit : il évite aux visiteurs d'interroger `/api/auth/session` à chaque page.
- Mot de passe réinitialisé : toutes les sessions sont fermées. Mot de passe modifié : toutes sauf une neuve, rendue au navigateur qui l'a modifié. Dans les deux cas, Supabase Auth prévient la personne par e-mail.
- Déconnexion : les cookies sont effacés même si Supabase Auth ne répond pas, puis le navigateur vide `sessionStorage`, les clés `ptm*` de `localStorage` et Cache Storage.
- Un jeton d'accès déjà émis reste accepté par l'API de données jusqu'à son expiration (une heure). `getCurrentUser` interroge Supabase Auth à chaque requête : nos pages, routes et actions refusent une session révoquée tout de suite.

### 7.4. Inscription en attente

Voir D-036 : une adresse inscrite par quelqu'un d'autre avant sa propriétaire ne donne pas accès au compte.

## 8. Déclaration des plantations (Prompt 08)

### 8.1. Qui peut quoi

| Route | Qui | Sur quelles déclarations |
|---|---|---|
| `POST /api/plantations` | Compte actif | Une nouvelle, à son nom, en attente |
| `GET /api/plantations`, `GET /api/plantations/[id]` | Compte actif | Les siennes. Celle d'un autre répond 404, modération comprise |
| `PATCH /api/plantations/[id]` | Compte actif | Les siennes : en attente, refusées, ou avec une correction demandée. Elles repassent en attente |
| `POST /api/plantations/[id]/resubmit` | Compte actif | Les siennes : refusées ou à corriger |
| `DELETE /api/plantations/[id]` | Compte actif | Les siennes, tant qu'elles ne sont pas approuvées. Au journal d'audit |
| `POST /api/plantations/[id]/moderation` | `moderator`, `admin`, `superadmin` | Toutes. Rôle vérifié par `withApi`, par le service, puis par la fonction `moderate_plantation`, réservée au serveur. Au journal d'audit |

Un champ inconnu dans l'envoi est refusé : ni `user_id`, ni `status` ne se choisissent. Ce que l'API rend à l'auteur est une liste fermée de colonnes (`src/services/plantations/view.ts`), sans `user_id`, sans `review_reasons` et sans chemin de stockage.

### 8.2. Ce que subit une photo

1. Le corps de la requête n'est lu que jusqu'à la limite, quel que soit le `Content-Length` annoncé ; la photo fait 2 Mio au plus.
2. Le format est lu dans les octets : JPEG, PNG, WebP ou AVIF. Le nom du fichier et son `Content-Type` ne comptent pas.
3. Le fichier doit s'arrêter là où l'image s'arrête : des octets en plus (archive, page, script) le font refuser.
4. 6000 px de côté et 25 millions de pixels au plus ; une image que le décodeur ne lit qu'à moitié est refusée.
5. La position GPS de l'EXIF est comparée au point déclaré, puis les deux variantes sont reconstruites à partir des pixels. Aucune métadonnée ne passe.
6. Les variantes restent dans `plantation-pending`, servies à l'auteur par une adresse signée de 10 minutes. Elles ne sont copiées dans `plantation-public` qu'à l'approbation, et en sont retirées quand l'arbre quitte l'état approuvé.

### 8.3. Abus et concurrence

- 50 déclarations par personne sur 24 heures, comptées en base sous verrou, en plus des limites de débit par compte et par adresse.
- Idempotence sur `(user_id, client_id)`, sous le même verrou : des envois simultanés du même arbre ne laissent qu'une ligne et qu'une photo.
- Une décision de modération porte `seen_at`, le `updated_at` que la personne a vu : si le planteur a changé sa déclaration ou sa photo depuis, la décision est refusée (409). On n'approuve pas ce qu'on n'a pas regardé.
- Les fichiers déposés dans `plantation-pending` sans passer par l'API sont limités à 20 par personne et retirés au bout de 24 heures, à sa déclaration suivante.

## 9. Formulaire « Planter un arbre » (Prompt 09)

La page `/planter` appelle `guardPage` ; le formulaire n’ajoute aucun droit, et le serveur revalide tout ce qu’il envoie.

| Route | Qui | Ce qu’elle rend |
|---|---|---|
| `GET /api/references/tree-types` | Tout le monde | Identifiant et nom des types d’arbres actifs, dans la langue demandée. Cache d’une heure |
| `GET /api/references/countries` | Tout le monde | Code, continent et nom des pays. Cache d’une heure |
| `POST /api/references/country-at` | Compte actif | Le code du pays qui contient le point envoyé. En POST, pour que la position ne soit dans aucune adresse ; elle n’est ni enregistrée ni journalisée |

- `withApi` n’autorise un cache (`maxAgeSeconds`) que sur un GET déclaré `public`. Toute autre réponse reste en `no-store`.
- `photo_location`, la position lue dans la photo avant compression, vient du navigateur : elle ne sert qu’à ajouter ou non `photo_location_mismatch` aux raisons de vérifier, et n’est pas enregistrée (D-041).
- Le brouillon (champs et photo compressée) est en `sessionStorage`, sous une clé par compte. Il ne contient ni jeton ni adresse e-mail, et `clearLocalData()` l’efface à la déconnexion.

## 10. Espace personnel (Prompt 10)

Les pages sous `/dashboard` appellent `guardPage`, sont rendues à chaque requête et portent `noindex`. Chaque lecture filtre sur la personne connectée **en plus** de la RLS, qui laisse l’équipe de modération tout lire : « Mes arbres » ne montre à un modérateur que les siens. L’arbre d’une autre personne et un arbre qui n’existe pas donnent la même page introuvable.

### 10.1. Qui peut quoi

Toutes ces entrées passent par `withApi` ou `withAction` : origine, session, limite de débit, validation Zod.

| Entrée | Sur quoi | Contrôles propres |
|---|---|---|
| Action `profile.update` | Son profil | Six champs, nommés un à un : prénom, nom, pays, ville, biographie, langue. Ni statut, ni rôle, ni compteur, ni adresse e-mail |
| `PUT` et `DELETE /api/profile/avatar` | Sa photo de profil | Voir 10.2 |
| Actions `notifications.markRead` et `notifications.markAllRead` | Ses notifications | La RLS n’ouvre que la colonne `is_read` |
| Action `auth.logOutEverywhere` | Ses sessions | Journal : `auth.sessions.revoke`. Nos pages et notre API refusent les autres appareils tout de suite ; un jeton déjà émis reste accepté par PostgREST et Storage jusqu’à son expiration |
| Action `profile.deleteAccount` | Son compte | Mot de passe redemandé, 5 essais par quart d’heure. Journal : `account.delete`. Refusée à un superadministrateur |

Un profil n’est public qu’à partir du premier arbre approuvé de la personne (D-045). L’adresse e-mail n’est dans aucune vue publique.

### 10.2. Photo de profil

- Le bucket `avatars` est public en lecture et ne reçoit d’écriture que du serveur (D-046).
- Le navigateur recadre à 256 px avant l’envoi, pour la connexion. Le serveur ne s’y fie pas : 512 Ko au plus, signature du fichier contrôlée, ré-encodage en WebP de 256 px sans aucune métadonnée.
- Le nom du fichier est aléatoire et change à chaque photo ; la précédente est effacée.

### 10.3. Suppression du compte

La personne la demande depuis ses réglages et redonne son mot de passe. C’est immédiat et définitif (D-047).

| Donnée | Ce qu’elle devient |
|---|---|
| Adresse e-mail, mot de passe, sessions, profil, rôles, notifications | Effacés |
| Photo de profil | Effacée |
| Boutiques : nom, adresse, téléphone, description, logo | Boutiques fermées, coordonnées effacées |
| Abonnements et paiements de boutique | Gardés, sans lien avec une personne : comptabilité |
| Arbres en attente, refusés ou signalés, avec leurs photos et leur historique | Effacés |
| Arbres approuvés : espèce (y compris le nom saisi sous « Autre »), pays, continent, date de plantation | Gardés, sans auteur. Ils restent comptés |
| Arbres approuvés : message, ville, précision GPS, note de modération, raisons de vérifier, historique, identifiant d’envoi | Effacés |
| Arbres approuvés : position exacte | Remplacée par la position publique, déjà arrondie |
| Arbres approuvés : photo principale | Gardée, copiée sous `anonyme/…`, un nom qui ne contient plus l’identifiant du compte. Les photos remplacées au fil des corrections sont effacées |
| Lignes de `audit_logs` | Gardées, avec l’identifiant d’un compte qui n’existe plus |

Déroulé :

1. Le serveur copie les photos gardées sous leurs nouveaux noms. Une copie qui échoue arrête tout.
2. `delete_account`, réservée à la clé Service Role, fait tout le reste en base en une transaction. Si un arbre a été approuvé entre-temps, elle refuse et rien n’a changé.
3. Le serveur efface les dossiers du compte dans les quatre buckets. Un échec ici est journalisé : le compte est déjà supprimé, les fichiers sont à retirer à la main.

Ce que la règle ne fait pas : une photo d’arbre approuvé peut montrer la personne elle-même, ou un lieu reconnaissable. Elle reste ; la faire retirer se demande à plantelemonde@gmail.com. Les sauvegardes de la base gardent les données le temps de leur conservation.

## 11. Administration (Prompt 11)

Deux zones privées, déclarées dans `route-policy.ts` : `/admin` pour `moderator`, `admin` et `superadmin`, et `/admin/utilisateurs` pour `admin` et `superadmin` seulement. Le layout **et** chaque page appellent `guardPage` ; chaque service appelé revérifie le rôle. Tout est rendu à chaque requête et porte `noindex`. Une personne connectée qui n’a pas le rôle reçoit la page introuvable, avec le code 404.

### 11.1. Qui peut quoi

La matrice complète, sept rôles sur chaque porte, est exécutée contre la base par `tests/integration/admin/access.test.ts`.

| Entrée | moderator | admin | superadmin | Contrôles propres | Journal |
|---|:-:|:-:|:-:|---|---|
| Approuver, refuser, demander une correction, signaler (`POST /api/plantations/[id]/moderation`) | ✅ | ✅ | ✅ | Refusé si la déclaration a changé depuis qu’elle a été lue, ou si la décision est déjà prise. Approuver son propre arbre : superadmin seul (D-048) | `plantation.approve`, `.reject`, `.request_correction`, `.flag`, avec le motif |
| Action `admin.removePlantation` | ✅ | ✅ | ✅ | Motif et confirmation exigés. Efface la ligne et les fichiers des deux buckets ; le motif est envoyé à la personne | `plantation.remove` |
| Action `admin.suspendAccount` | — | ✅ | ✅ | Jamais soi-même, jamais un superadministrateur ; un administrateur, par un superadministrateur seulement. Motif exigé | `account.suspend` |
| Action `admin.reactivateAccount` | — | ✅ | ✅ | Les mêmes | `account.reactivate` |
| Actions `admin.grantRole` et `admin.revokeRole` | — | `moderator` seulement | ✅ | Se retirer un rôle demande une confirmation. Le dernier superadministrateur garde son rôle | `role.grant`, `role.revoke` |

Un accès refusé écrit `admin.access_denied` (D-052).

### 11.2. Ce que chaque écran lit

- **File d’attente :** espèce, pays, ville, date, miniature par adresse signée. Rien sur la personne qui a planté.
- **Fiche d’une déclaration :** la position exacte, réservée à l’équipe, le nom de la personne et l’historique. Pas d’adresse e-mail. Le point est toujours proposé sur la carte, que `review_reasons` signale quelque chose ou non.
- **Liste des comptes :** nom, pays, état, nombre d’arbres approuvés. Ni adresse e-mail ni rôles.
- **Fiche d’un compte :** l’adresse e-mail, lue avec la clé Service Role après vérification du rôle `admin` ou `superadmin`.
- **Tableau de bord :** des compteurs tenus par des déclencheurs (`stats_moderation`, lisible de l’équipe seule) et les dix dernières actions. La modération ne voit pas les actions sur les comptes.

### 11.3. Suspension

- Les sessions de la personne sont fermées dans la foulée : sa prochaine page ou action la renvoie à la connexion (D-049).
- `public_plantations` ne rend plus ni son identifiant ni le chemin de ses photos. Le bucket `plantation-public` reste public par adresse : qui a noté une adresse de photo avant la suspension peut encore l’ouvrir. Faire disparaître le fichier demande de supprimer la publication.

### 11.4. Premier superadministrateur

`src/scripts/create-superadmin.ts` se lance à la main, avec la clé Service Role, sur l’ordinateur de la personne responsable (`docs/SUPABASE_SETUP.md`, section 8). Aucune route ne l’appelle. Il refuse un compte non confirmé ou suspendu et inscrit `role.grant` au journal.

### 11.5. Ce qui reste

- Fermé au Prompt 18 : les décisions, les suppressions, les rôles et les statuts ne s’écrivent plus avec le jeton d’une personne de l’équipe (18.2).

## 12. Statistiques (Prompt 12)

Des pages et une route publiques, en lecture seule.

- **Ce qui est lu.** Les compteurs agrégés du Prompt 05 et les référentiels (pays, continents, espèces), par trois fonctions `statistics_*`. Elles sont `security invoker` : elles tournent avec les droits du visiteur, qui n’en a aucun sur `plantations`. Aucune fonction ne cite cette table, ce qu’un test d’intégration vérifie.
- **Ce qui est montré.** Des nombres d’arbres approuvés par pays, continent, espèce et date de plantation, et le nombre de personnes distinctes. Ni nom, ni identifiant, ni ville, ni position. Ces dimensions sont déjà publiques, arbre par arbre, dans `public_plantations`.
- **Qui interroge la base.** Le serveur seulement, avec la clé publique et sans cookie. Le navigateur ne parle pas à Supabase sur ces pages ; un test de bout en bout le vérifie.
- **La route.** `GET /api/statistics/summary` rend quatre nombres, sans paramètre. Publique, limitée à 300 appels par tranche de 10 minutes et par adresse, gardée 60 secondes par le CDN. `withApi` ne pose d’en-tête de cache partagé que sur un GET public : ni une route privée, ni une écriture, ni une erreur ne peuvent être gardées.

## 13. Carte mondiale (Prompt 13)

Une page et quatre routes publiques, en lecture seule.

- **Ce qui est lu.** Les arbres approuvés, à leur position publique arrondie. `plantations_in_bbox` et `map_cities` sont `security definer`, avec un `search_path` vide : elles ne lisent ni la position exacte, ni les arbres en attente, refusés ou signalés. Des tests d’intégration le vérifient, et le test de garde de la RLS tient la liste exacte des fonctions ouvertes au visiteur.
- **Ce qui est montré.** Pour un arbre : espèce, pays, ville, date, message, prénom et nom, miniature. La fiche est lue dans la vue `public_plantations` : un compte suspendu y perd son nom et ses photos (section 11.3). Le message est affiché comme du texte, jamais comme du HTML.
- **Les filtres ne localisent pas.** Emprise, pays, continent, espèce et date portent sur ce qui est déjà public. Resserrer l’emprise autour d’un arbre ne donne rien de plus précis que sa position arrondie.
- **Les routes.** Entrées validées par Zod (emprise bornée selon le zoom, zoom entier borné, filtres en liste fermée), limites par adresse dans `route-policy.ts`, réponses gardées une à cinq minutes par le CDN : un arbre retiré quitte la carte dans ce délai.
- **Le géocodage.** `GET /api/map/places` n’appelle qu’une adresse fixe : la saisie ne part que comme valeur du paramètre `q`. Une requête par seconde pour tout le site, délai de 6 secondes, réponse validée avant d’être rendue. Nominatim ne voit ni l’adresse IP ni les cookies du visiteur.
- **Ce que voient les tiers.** Le navigateur charge les tuiles chez OpenStreetMap, qui voit donc l’adresse IP du visiteur et la zone regardée. La position du visiteur n’est demandée qu’après un appui sur « Me situer » et n’est envoyée à aucun serveur : elle ne sert qu’à centrer la carte.

## 14. Galerie et profils publics (Prompt 14)

Deux pages et une route publiques, en lecture seule.

- **Ce qui est lu.** La galerie, par `gallery_page` : `security definer`, `search_path` vide, ouverte au visiteur et à lui seul (le test de garde de la RLS tient la liste exacte). Elle ne lit que les arbres approuvés qui ont une photo principale, dont le planteur est actif ou a supprimé son compte. Un profil, par la vue `public_profiles` (D-045) : compte actif avec au moins un arbre approuvé, colonnes non sensibles.
- **Ce qui est montré.** Une carte : photo (miniature et variante moyenne), espèce, pays, ville, date, message coupé, prénom, nom et photo du planteur, lien vers son profil. Un profil : photo, prénom et nom, pays, ville, biographie, **mois** d’inscription, nombre d’arbres approuvés, ses arbres. Jamais l’e-mail, le rôle, l’état du compte, la note de modération, les arbres non approuvés ni une position, même arrondie : la galerie ne rend aucune coordonnée. Des tests d’intégration (fonction, vue et route) et de bout en bout (HTML, JSON-LD et réponses de la route) vérifient qu’aucune de ces valeurs ne sort.
- **Un profil absent est un 404, toujours le même.** Identifiant inconnu, compte suspendu ou supprimé, compte sans arbre approuvé : même réponse, sans indexation (D-067). Les arbres d’un compte suspendu quittent la galerie et reviennent à sa réactivation (D-049). Les pages préparées sont revalidées par les décisions de modération et de suspension.
- **Entrées.** `GET /api/gallery` valide tout avec Zod, en objet strict : filtres en liste fermée, recherche nettoyée de 2 à 60 caractères, identifiant de planteur en UUID, langue en liste fermée, curseur de forme vérifiée puis décodé et revalidé (date et UUID) avant d’entrer dans une requête. La fonction SQL revalide à son tour (`22023`), borne la page à 24 et le décalage à 2 400, refuse un curseur combiné à un décalage, et passe toutes les valeurs par `USING` : aucune valeur n’est concaténée à la requête. Dans la recherche, `%`, `_` et `\` sont des caractères ordinaires.
- **Limites.** 600 appels par tranche de 10 minutes et par adresse, 12 arbres par page, délai de 10 secondes, réponses gardées 60 secondes par le CDN (puis servies périmées 120 secondes pendant la relecture). Une page de profil jamais vue est rendue à la demande : un balayage d’identifiants au hasard coûte une lecture par clé primaire chacun (D-061). À limiter au pare-feu de Vercel au Prompt 18.
- **Texte et styles.** Tout texte venu d’une personne (nom, biographie, message, ville) est écrit par React, donc échappé. Les données structurées d’un profil sont écrites en JSON dont `<`, `>`, `&` et les séparateurs de ligne sont remplacés par leur code `\uXXXX` : un « </script> » dans une biographie ne ferme pas la balise. La couleur dominante d’une photo est vérifiée (`#rrggbb`) avant d’entrer dans une propriété de style, par le service et par `MediaFrame`.
- **Indexation.** Une sélection de la galerie (`?country=`, `?continent=`, `?tree=`, `?q=`, `?sort=`) répond `X-Robots-Tag: noindex, follow`. La galerie, ses pages numérotées et les profils existants restent indexables.
- **Ce qui reste.** Un arbre refusé ou une suspension quitte les pages préparées tout de suite, mais peut rester jusqu’à trois minutes dans les réponses de la route gardées par le CDN (60 secondes, plus 120 de relecture). Les commentaires et les réactions ne sont pas construits : rien ne s’affiche, et aucune route n’existe pour les recevoir.

## 15. Pages publiques et formulaire de contact (Prompt 15)

- **Partenaires.** Table `partners` : la lecture publique ne rend que les lignes actives ; ajout, modification et suppression réservés au rôle `admin` (la modération n’en fait pas partie). La base n’accepte qu’un site en `http(s)` ; les liens sortants ont `rel="noopener noreferrer"`. Bucket `partner-logos` : lecture publique, aucune politique d’écriture (serveur seulement), PNG, WebP ou JPEG, 512 Ko, pas de SVG.
- **Messages de contact.** Table `contact_messages` : aucune écriture pour le navigateur, quel que soit le rôle ; le serveur insère avec la clé de service ; seule l’administration lit, sans pouvoir modifier. L’adresse IP n’est gardée que sous forme d’empreinte salée.
- **Envoi.** Action serveur sous `withAction` (`contact.send`) : origine vérifiée, Zod, texte nettoyé (caractères de contrôle et de sens d’écriture retirés, champs d’une ligne sans saut), champ piège, Turnstile, deux limites de débit. La réponse ne reprend rien de la saisie. La notification est en texte brut, envoyée en JSON à Resend, avec l’adresse de la personne en `reply_to` seulement ; un échec d’envoi est journalisé sans le contenu du message.
- **Lectures de l’accueil.** `latest_plantations` et `featured_planters` : `security definer`, `search_path` vide, bornées (12 et 24), ouvertes au visiteur (liste tenue par le test de garde). Elles ne rendent que ce que la galerie et les profils publics montrent déjà ; un compte suspendu en sort.
- **Ce qui reste.** La conservation des messages de contact n’a pas de durée chiffrée ni de purge : à fixer avec la politique de confidentialité, et à gérer avec l’administration (Prompt 24).

## 16. Application installable et hors ligne (Prompt 16)

- **Portée.** Le Service Worker ne sert que notre origine et les images des buckets publics de Supabase. Il n’intercepte ni connexion, ni paiement, ni webhook, ni administration, ni API privée ; une réponse `private`, `no-store` ou autre que 200 n’est jamais gardée (`tests/unit/offline/cache-policy.test.ts`).
- **En-têtes.** `/sw.js` a sa propre politique de contenu (notre origine et Supabase) et `Cache-Control: no-cache`. Les en-têtes du Prompt 06 ne changent pas ailleurs.
- **Sur l’appareil.** IndexedDB garde la file (saisie, photo compressée sans métadonnées, position) et, pour la personne connue, identifiant, nom et pays. Aucun jeton, aucune adresse e-mail. La déconnexion, « se déconnecter partout » et la suppression du compte préviennent s’il reste des arbres, puis effacent la base, les caches de données et les clés locales ; les fichiers du site installés d’avance restent.
- **Envoi différé.** `x-ptm-owner` empêche qu’un arbre parte sous un autre compte ; c’est une restriction supplémentaire, jamais une authentification. L’idempotence repose sur `client_id` (`tests/integration/plantations/offline-sync.test.ts`).
- **Limite assumée.** Qui tient le téléphone déverrouillé peut lire les arbres encore en attente, photo et position comprises : ils n’y restent que jusqu’à l’envoi.

## 17. Performance et cache (Prompt 17)

- **Cache partagé :** seules les réponses publiques déjà mises en cache portent un `ETag` et peuvent répondre 304 ; les réponses privées restent `no-store`.
- **Rapports :** Lighthouse CI n'envoie rien à un service extérieur : rapports sur la machine et en pièce jointe de la CI.
- **Mesures :** les scripts de démonstration refusent toute base qui n'est pas locale, et ne retirent que leur propre compte.

## 18. Audit de la version 1 (Prompt 18)

Audit du 19 décembre 2026, sur le code de la branche `feature/17-release-mvp` et le Supabase local. **Aucun projet de production n’existe encore** : les réglages d’un projet hébergé (Auth, SMTP, captcha, buckets) restent à contrôler avec `docs/RELEASE_CHECKLIST.md`.

### 18.1. Ce qui a été vérifié

| Contrôle | Comment | Résultat |
|---|---|:-:|
| Aucun secret dans l’historique Git | Les motifs de `check-secrets.mjs` sur l’ajout de chaque ligne, toutes branches : 57 commits, 833 chemins | ✅ aucun ; aucun fichier `.env` n’a jamais été suivi ; adresses d’auteur en `noreply` |
| Aucun secret dans le code | `npm run lint` (`check-secrets.mjs`), en CI | ✅ |
| `.env.example` à jour | Variables lues par le code comparées au fichier | ✅ |
| Aucune clé dans ce que reçoit le navigateur | `npm run check:client-secrets`, ajouté à la CI avec des valeurs repères présentes pendant le build | ✅ 93 fichiers |
| Dépendances | `npm audit`, avec et sans les dépendances de développement | ✅ 0 vulnérabilité |
| Routes et actions déclarées | `npm run check:routes` | ✅ 19 routes, 19 actions, 4 zones privées |
| RLS | Toutes les tables du schéma `public` ; matrice d’accès exécutée rôle par rôle | ✅ 19 tables |
| Politiques, table par table | Relevé de `pg_policies` et des droits ; `rate_limits` n’a aucune politique ni droit (serveur seul) | ✅ après 18.2 |
| Vues publiques | Colonnes listées par un test : en ajouter une la rend publique | ✅ |
| Fonctions à droits élevés | 11 fonctions `SECURITY DEFINER` du schéma public : `search_path` vide, exécution réservée | ✅ |
| Buckets | Voir le tableau ci-dessous | ✅ |
| Limitation de débit | Chaque entrée du registre en porte une | ✅ |
| Cookies | Session `HttpOnly`, `Secure` en production, `SameSite=Lax` | ✅ |
| Réponses d’erreur et journaux | Messages génériques avec `requestId` ; masque des adresses, jetons et clés ; aucune adresse IP en clair | ✅ |
| Test d’intrusion automatisé | `tests/e2e/intrusion.spec.ts`, sur le build de production, à chaque CI | ✅ |

| Bucket | Lecture | Écriture depuis le navigateur |
|---|---|---|
| `plantation-pending` (2 Mio, images) | Auteur et modération | L’auteur, dans son dossier, 20 fichiers au plus |
| `plantation-public` (2 Mio, WebP) | Par adresse | Aucune |
| `avatars` (512 Kio, images) | Par adresse | Aucune (l’envoi passe par le serveur) ; liste de son dossier |
| `partner-logos` (512 Kio, images) | Par adresse | Aucune |
| `shop-logos` (512 Kio, WebP) | Par adresse | Aucune (Prompt 22) |
| `product-photos` (1 Mio, WebP) | Par adresse | Aucune (Prompt 23) |

Le test d’intrusion parcourt le registre des routes, si bien qu’une nouvelle route est couverte d’office : accès anonyme à chaque entrée privée, en-tête interne de Next.js contrefait, requêtes d’une autre origine sur chaque écriture, redirection ouverte, élévation de privilèges par l’API et en parlant directement à la base, lecture des tables internes, chaînes SQL et HTML, réponses d’erreur. Les faux fichiers sont essayés par `tests/integration/plantations/api.test.ts` et `tests/integration/db/storage.test.ts`, l’énumération de comptes (inscription, connexion, mot de passe oublié) par `tests/e2e/auth.spec.ts`.

### 18.2. Constats et corrections

| Constat | Gravité | Correction |
|---|:-:|---|
| Avec son propre jeton, sans passer par le site, un modérateur pouvait approuver, refuser ou **effacer** un arbre ; un administrateur, donner un rôle ou suspendre un compte. La RLS vérifiait le droit, mais rien n’entrait au journal d’audit, personne n’était prévenu et les sessions restaient ouvertes | Moyenne (exige un compte de l’équipe) | Migration `20261219090000` : ces écritures sont réservées au serveur, par cinq fonctions qui vérifient les mêmes règles pour la personne annoncée. Tests : `tests/integration/db/server-writes.test.ts` |
| Sur les pages publiques, `script-src 'unsafe-inline'` laissait aussi s’exécuter un attribut injecté (`onerror=`) | Faible (aucune injection connue) | `script-src-attr 'none'` |
| La règle « on ne valide pas son propre arbre » ne visait que les écritures du navigateur | Faible | Elle vaut pour toute écriture qui nomme la personne qui approuve |
| Deux superadministrateurs se retirant le rôle en même temps auraient pu laisser le site sans aucun | Faible | La fonction `revoke_role` verrouille avant de compter |
| Rien ne vérifiait qu’une clé secrète ne glissait pas dans le code servi au navigateur | Prévention | `check:client-secrets` en CI |

### 18.3. Risques résiduels

| Risque | Pourquoi il reste | Ce qui le réduit |
|---|---|---|
| Pas de double authentification pour les comptes de l’équipe | Non prévue dans la version 1 | Mot de passe, Turnstile, limites d’essais, journal d’audit. **À prévoir avant d’élargir l’équipe** |
| `script-src 'unsafe-inline'` sur les pages publiques | Elles sont statiques : pas de nonce possible (D-032, D-087) | Aucun script d’un autre site sauf Turnstile, `script-src-attr 'none'`, aucun contenu d’utilisateur injecté en HTML, cookies `HttpOnly` |
| Les photos ne sont pas sauvegardées automatiquement | Le stockage n’est pas dans la sauvegarde de la base | Copie manuelle mensuelle (`docs/BACKUP_RESTORE.md`, 6) |
| Pas de restauration à un instant donné | Offre gratuite de Supabase | Sauvegarde chiffrée chaque nuit, une fois le dépôt redevenu privé |
| Une adresse de photo notée avant une suspension reste ouverte | Le bucket public se lit par adresse | Supprimer la publication retire le fichier |
| Le dépôt GitHub est public | Choix temporaire, pour les tâches de CI | Aucun secret dans l’historique ; aucune sauvegarde jointe tant qu’il est public |
| Deux vues publiques lisent avec les droits de leur propriétaire | Voulu : la table, elle, est fermée | Le conseiller de Supabase les signalera ; colonnes gardées par un test |

## 19. Réseau social (Prompt 19)

### 19.1. Qui peut quoi

| Geste | Visiteur | Connecté et actif | Suspendu | Modération |
|---|:-:|:-:|:-:|:-:|
| Lire les commentaires et les compteurs d'un arbre publié | ✅ | ✅ | ✅ | ✅ |
| Commenter, réagir sur un arbre publié | ❌ | ✅ | ❌ | ✅ |
| Retirer son commentaire | ❌ | ✅ | ❌ | ✅ |
| Signaler le contenu d'autrui | ❌ | ✅ | ❌ | ✅ |
| Lire un signalement | ❌ | les siens | les siens | ✅ tous |
| Masquer, supprimer, avertir, classer | ❌ | ❌ | ❌ | ✅ |

La fonctionnalité se coupe par `features.social` : les routes répondent 404, la cloche, les compteurs et la section des signalements disparaissent.

### 19.2. Ce que la base refuse, quel que soit le code qui appelle

- Toute écriture avec le jeton d'une personne : `comments`, `reactions`, `reports`, `plantation_social_counts`, `notification_channels` et `banned_words` n'ont aucune politique d'écriture (D-092).
- Un commentaire ou une réaction sur un arbre non publié ; un compte suspendu.
- Le même commentaire en 24 heures, un 21ᵉ commentaire ou un 11ᵉ signalement dans l'heure, un mot interdit (comparé sans accents ni majuscules).
- Signaler son propre contenu, ou un contenu qui n'est pas public.
- Traiter un signalement sans rôle de modération.

Les lectures publiques passent par `plantation_comments` et `social_counts` (`SECURITY DEFINER`, `search_path` vide) : un arbre publié seulement, les commentaires visibles de comptes actifs seulement.

### 19.3. Contenu écrit par les personnes

Le texte d'un commentaire est rendu par React, qui l'échappe : une balise s'affiche telle quelle. Aucun lien n'est rendu cliquable. Les journaux ne contiennent pas le texte.

### 19.4. Canal temps réel

Le message diffusé est vide et le nom du canal est un identifiant au hasard que le serveur ne donne qu'à sa propriétaire (D-094). Aucune table n'est publiée par Realtime.

### 19.5. Ce qui reste hors de portée

- La liste de mots interdits est courte et en français et anglais : la modération reste le filet principal.
- Un compte créé exprès peut signaler à répétition : un seul signalement ouvert par personne et par contenu, 10 par heure, et aucune action automatique.

## 20. Messagerie privée (Prompt 20)

### 20.1. Qui peut quoi

| Geste | Visiteur | Participant actif | Autre compte | Suspendu | Modération |
|---|:-:|:-:|:-:|:-:|:-:|
| Lire une conversation et ses messages | ❌ | ✅ | ❌ | ❌ | ❌ |
| Écrire | ❌ | ✅ sauf blocage ou sourdine | ❌ | ❌ | ❌ |
| Archiver ou supprimer de son côté, bloquer | ❌ | ✅ | ❌ | ❌ | ❌ |
| Signaler un message reçu | ❌ | ✅ | ❌ | ❌ | — |
| Voir un message signalé, le masquer ou le supprimer | ❌ | ❌ | ❌ | ❌ | ✅ journalisé |
| Lire le texte d'un message non signalé | ❌ | ✅ sur son appareil | ❌ | ❌ | ❌ |

La fonctionnalité se coupe par `features.messaging` (elle dépend de `features.social`).

Pour un compte suspendu, les ❌ valent sur le site, qui lui ferme pages et routes. Avec son propre jeton, la base le laisse encore relire ses conversations, comme ses notifications ; elle lui refuse toute écriture.

### 20.2. Ce que la base refuse, quel que soit le code qui appelle

- Toute écriture avec le jeton d'une personne sur `conversations`, `conversation_participants`, `messages` et `user_blocks` (D-099).
- Lire la conversation, les messages ou la ligne de participation d'autrui, même par jointure et même avec l'identifiant exact.
- Écrire sans être participant, quand l'un des deux a bloqué l'autre, en sourdine, ou au-delà des plafonds (D-102).
- Enregistrer un message en clair, ou chiffré avec une clé qui n'est pas celle du moment (D-105).
- Lire la clé publique ou le coffre d'autrui avec son propre jeton ; lire la table des clés de messages signalés, pour tout le monde.
- Enregistrer deux fois le même message : l'identifiant choisi par l'appareil est unique par auteur.
- Lire qui vous a bloqué : `user_blocks` ne se lit que par la personne qui bloque. La personne bloquée voit seulement que cette conversation lui est fermée.

### 20.3. Contenu, temps réel et téléphone

- Le texte est rendu par React, qui l'échappe ; aucun lien n'est cliquable. Le serveur ne reçoit pas le texte : l'appareil le nettoie avant de le chiffrer, et de nouveau après l'avoir déchiffré.
- Le temps réel ne transporte aucun contenu (D-100).
- Un message écrit sans réseau est gardé dans la base locale du navigateur jusqu'à son envoi, sous le compte qui l'a écrit : il ne part jamais au nom d'un autre, et la déconnexion l'efface après avertissement.

### 20.4. Chiffrement de bout en bout (D-105 à D-107)

| Élément | Où il est | Qui peut le lire |
|---|---|---|
| Clé privée | Sur les appareils de la personne (IndexedDB `ptm-keys`, non exportable) | Le site ouvert avec sa session |
| Clé privée chiffrée par le code de secours | `messaging_vaults` | Personne sans le code : PBKDF2-SHA-256 à 600 000 tours, code de 24 chiffres |
| Clés publiques, anciennes comprises | `messaging_keys` | Les deux personnes d'une conversation |
| Message | `messages`, chiffré en AES-256-GCM avec une clé propre à lui (ECDH P-256 puis HKDF) | Les deux personnes |
| Clé d'un message signalé | `reported_message_keys`, effacée quand le signalement est traité | Le serveur, pour la modération |

- Le contexte (conversation, auteur, identifiant d'envoi, clés) est authentifié avec le texte : déplacé ou modifié, un message ne s'ouvre plus.
- Un signalement n'est accepté que si la clé remise ouvre le message : la modération lit ce que la personne a reçu, et rien d'autre.
- La clé d'en face qui change est signalée à l'écran (changement de téléphone sans code, ou substitution).
- La déconnexion n'efface pas la clé de l'appareil : sans la session du compte, elle n'ouvre rien, puisque les messages ne sont pas servis. Les messages en attente, eux, sont effacés.

### 20.5. Ce qui reste hors de portée

- Le chiffrement d'un site web repose sur le code que le site sert : quelqu'un qui prendrait le contrôle du serveur ou du déploiement pourrait servir un code qui lit les messages. Il protège contre la lecture de la base, des sauvegardes et des journaux.
- Restent visibles : qui écrit à qui, quand, combien et de quelle taille.
- Pas de confidentialité persistante : la clé privée et le code de secours ouvrent tous les messages reçus avec elle. C'est le prix de pouvoir les relire sur un nouveau téléphone.
- Code de secours et appareils perdus : les messages sont illisibles pour toujours.
- Une personne qui n'a pas encore ouvert son espace personnel depuis le chiffrement n'a pas de clé : on ne peut pas lui écrire.
- Les messages écrits avant le chiffrement restent en clair dans la base et les sauvegardes.
- Le serveur ne lit plus les textes : la détection du même texte envoyé en série a disparu. Restent les plafonds, le blocage, le signalement et la mise en sourdine.
- Trois comptes créés exprès peuvent mettre quelqu'un en sourdine jusqu'au passage de la modération, qui la lève en classant les signalements.
- Les messages en attente sur un téléphone partagé sont lisibles par qui a accès à ce navigateur, tant qu'ils ne sont pas partis.
- La détection des adresses est un avertissement, pas un filtrage : une adresse écrite de façon détournée passe sans mise en garde.

## 21. Dons (Prompt 21)

Détails du prestataire : `docs/PAYMENTS.md`. Décisions : D-108 à D-113.

| Qui | Ses dons | Reçus | Transactions | Écrire |
|---|---|---|---|---|
| Visiteur | ❌ en base ; par lien signé seulement | idem | ❌ | ❌ |
| Personne connectée | les siens | les siens | ❌ | ❌ |
| Administrateur, superadministrateur | tous | tous | tous | ❌ |

Seul le serveur écrit, avec la clé de service.

**Refusé, quel que soit le code qui appelle :** confirmer un don avec le jeton d'une personne (tables et `settle_donation` fermées) ; choisir la devise, le statut ou un montant hors bornes (schéma strict, montant recalculé) ; un webhook non signé, mal signé ou de plus de cinq minutes (401, sans détail) ; un second reçu pour un même don (unicité et verrou) ; un reçu quand le montant ou la devise diffèrent ; payer avec une clé ou une adresse d'essai sur le site en ligne.

**Données :** ni numéro de carte, ni numéro de téléphone. De la réponse de SasPay, une liste fermée de champs est gardée, sans nom ni numéro. Les journaux ne contiennent ni la clé ni le secret. Le nom et l'adresse d'un donateur restent après la suppression de son compte, pour la comptabilité (le lien au compte est effacé).

**Anti-abus :** Turnstile, 20 ouvertures par heure et par adresse IP, 10 par adresse e-mail.

**Limites connues :** le rattachement d'un paiement (D-111) interroge au plus 25 pages de paiement récentes : au-delà, ce serait un paiement non rattaché, journalisé et à reprendre à la main. Quand l'e-mail d'un reçu échoue, le webhook répond en erreur et SasPay le représente cinq fois en deux heures ; après cela, l'e-mail ne repart plus, mais le reçu reste lisible par le lien et dans « Mes dons ». Le jeton d'un lien signé figure dans l'adresse, donc dans l'historique du navigateur et les journaux de Vercel : il n'ouvre que l'état et le reçu d'un seul don, pendant trente jours.

## 22. Boutiques et abonnements (Prompt 22)

| Règle | Où elle est appliquée |
|---|---|
| Ouvrir demande un compte actif et un arbre approuvé | `can_open_shop`, dans la politique RLS d'insertion et dans le service |
| Cinq boutiques, une par ville | Déclencheur et index unique |
| La personne ne change ni le statut, ni le logo, ni l'abonnement | Droits par colonne ; aucun droit d'écriture sur `shop_subscriptions` |
| Le public ne voit que les boutiques payées | Vue `public_shops`, sur `is_shop_active` |
| Montant et devise | Serveur seul ; vérifiés chez SasPay puis en base |
| Logo | Contrôlé, ré-encodé en WebP sans métadonnées, déposé par le serveur ; bucket public sans écriture du navigateur |
| Tâche du jour | `auth: "cron"`, permise sous `/api/cron/` seulement ; comparaison du secret à temps constant |

**Public par nature :** le nom, l'adresse, la ville, le numéro de téléphone et la description d'une boutique ouverte. Le formulaire le dit avant l'envoi.

À la fermeture d'une boutique, le fichier de son logo est effacé du bucket public, comme les photos de ses produits ; une correction arrivée pendant la fermeture n'en repose pas un. Une boutique suspendue par la modération ne se ferme pas, et garde le sien. Une boutique fermée avant le 2026-12-25 garde son fichier jusqu'à la suppression du compte.

**Pas fait :** la relecture juridique du texte des pages légales sur les boutiques. Le porteur de projet l'a accepté le 2026-12-25 ; il reste provisoire.

## 23. Produits et contact du vendeur (Prompt 23)

| Règle | Où elle est appliquée |
|---|---|
| Publier et corriger demandent sa boutique, ouverte en ce moment | Politiques RLS d'insertion et de correction, et service (`is_shop_active`) |
| Quinze produits actifs, deux photos | Déclencheurs, avec un verrou par boutique |
| La personne ne change ni le statut ni les photos en base | Droits par colonne ; aucun droit d'écriture sur `product_photos` |
| Le public ne voit que les produits en vente des boutiques ouvertes | Vue `public_products` et fonction `product_page`, sur `is_shop_active` |
| Photos | Contrôlées, ré-encodées en WebP sans métadonnées, déposées par le serveur ; bucket public sans écriture du navigateur |
| Recherche | Texte passé en paramètre à la fonction ; le curseur et les filtres sont revérifiés par Zod |
| Lien WhatsApp | Fonction pure, à partir d'un numéro au format E.164 lu en base ; `rel="noopener noreferrer"` |
| Chat | Le navigateur n'envoie que l'identifiant du produit ; le serveur trouve le vendeur. Messages chiffrés comme les autres (section 20.4) |
| Données structurées | `serializeStructuredData` neutralise ce qui fermerait la balise |
| Signalement et modération | `file_report`, `resolve_reports`, `moderate_product` ; un produit supprimé par la modération perd ses photos |

**Public par nature :** le nom, le prix, la description, les photos, la ville et le **numéro WhatsApp** d'un produit en vente. Le formulaire le dit avant l'envoi.

**Limites :** le nombre de clics WhatsApp vient d'une route publique, bornée à 60 appels par dix minutes et par adresse : un vendeur ne doit pas y lire plus qu'un ordre de grandeur. Le filtrage des produits interdits repose sur l'engagement du vendeur, les signalements et la modération.

**Pages légales :** les mentions légales et la politique de confidentialité parlent des boutiques et des produits ; texte accepté par le porteur de projet le 2026-12-25, toujours provisoire.

## 24. Administration complète (Prompt 24)

| Règle | Où elle est appliquée |
|---|---|
| Chaque page, route et action revérifie identité et rôle | `route-policy.ts` (`withAction`, `withApi`, `guardPage`), puis chaque service (`requireAdmin`, `requireStaff`), puis la RLS et les fonctions SQL |
| Gestes sensibles : mot de passe confirmé, dix minutes, par session | `recentAuth` dans `route-policy.ts`, `assertRecentAuth` ; table `admin_confirmations` sans accès navigateur |
| Aucune donnée d'argent pour la modération | RLS des dons, paiements, abonnements et remboursements ; services et tableau de bord |
| Une action sensible, une entrée d'audit ; journal immuable | `recordAudit`, registre `src/constants/audit.ts` ; aucun droit de modifier ni d'effacer |
| Contenu rédigé sans HTML | Blocs contrôlés par Zod et par la base (`is_localized_blocks`), rendus par React |
| Logos des partenaires | Contrôlés, ré-encodés sans métadonnées, déposés par le serveur |
| Exports | Bornés, journalisés, formules de tableur neutralisées, sans position exacte |
| Réglages | Liste fermée, contrôlée par la base |

**Essais :** `tests/integration/admin/matrix.test.ts` construit la matrice rôle × porte à partir de `route-policy.ts` : une route, une action ou une zone réservée ajoutée sans scénario le fait échouer. `behaviors.test.ts` couvre la confirmation, l'argent, le journal et les réglages.

**Limites :** la confirmation du mot de passe ne remplace pas une double authentification, qui n'est pas en place pour les comptes de l'administration. La vérification d'un vendeur est une appréciation de l'équipe, non une preuve d'identité.

## 25. Audit de la version complète (Prompt 25)

Audit du 25 décembre 2026, sur la branche `feature/24-final`, le Supabase local et le dépôt. Les réglages des services hébergés (Auth, SMTP, captcha, clés SasPay) n’ont pas été relus ici : ils restent dans `docs/RELEASE_CHECKLIST.md`.

### 25.1. Ce qui a été vérifié

| Contrôle | Comment | Résultat |
|---|---|:-:|
| Aucun secret dans l’historique Git | Motifs de `check-secrets.mjs` sur chaque ligne ajoutée, toutes branches : 171 commits, 1 101 chemins | ✅ aucun ; aucun fichier `.env` suivi ; adresses d’auteur en `noreply` |
| Aucun secret dans le code | `npm run check:secrets` | ✅ |
| Dépendances | `npm audit`, avec et sans les dépendances de développement | ✅ 0 vulnérabilité |
| Routes et actions déclarées, avec limite de débit | `npm run check:routes` | ✅ 57 routes, 37 actions, 8 zones privées |
| RLS | Catalogue de la base locale, puis `rls-guard.test.ts` et la matrice d’accès | ✅ 47 tables sur 47 |
| Fonctions à droits élevés | Catalogue : `search_path` fixé | ✅ 55 sur 55 |
| Buckets et politiques de stockage | Catalogue et `storage.test.ts`, étendu aux logos et aux photos de produits | ✅ 6 buckets, 4 politiques |
| Webhook SasPay | Signature HMAC sur « horodatage.corps », 5 minutes de tolérance, comparaison à temps constant, refus sans secret | ✅ |
| Réauthentification | Rôles, remboursement, suppressions, exports d’argent, réglages ; suppression de compte par mot de passe | ✅ conforme au Prompt 24 |
| CSP et en-têtes | `src/lib/security/headers.ts`, `tests/e2e/security.spec.ts` | ✅ voir 18.3 pour `'unsafe-inline'` |
| Journaux | Masque des secrets ; aucun `console` hors du journal, sauf le script de création du superadministrateur et l’avertissement de configuration en développement | ✅ |
| Nouvelle route `GET /api/og/[kind]/[key]` | Entrée validée, limite de débit, données des seules vues publiques, aucune police ni image d’un autre serveur | ✅ |
| Fichiers d’une boutique fermée | `shops.test.ts` : le logo est effacé du bucket public, comme les photos ; corrigé pendant cet audit | ✅ |
| Base réelle (essais d’intégration) | Suite complète sur le Supabase local : les seuls échecs sont des délais dépassés sur un poste saturé ; les fichiers concernés, rejoués seuls, passent | ✅ |

### 25.2. Risques résiduels

| Risque | Pourquoi il reste | Ce qui le réduit |
|---|---|---|
| Pas de double authentification pour les comptes de l’équipe | Non construite | Mot de passe, anti-robot, limites d’essais, confirmation avant les gestes sensibles, journal. **À prévoir avant d’élargir l’équipe** |
| `script-src 'unsafe-inline'` sur les pages statiques | Pas de nonce possible | `script-src-attr 'none'`, aucun contenu rendu en HTML, cookies `HttpOnly` |
| La clé de chiffrement d’une conversation vient du serveur | Limite du chiffrement de bout en bout construit (20.5) | Dit dans la politique de confidentialité |
| La protection de `main` et `development` tombe si le dépôt repasse en privé | Sur GitHub gratuit, les règles de branche ne s’appliquent qu’aux dépôts publics | Règle en place depuis le 2026-12-26 ; avant le retour en privé, choisir GitHub Pro ou accepter le risque (`docs/RELEASE_CHECKLIST.md`, 5) |
| Pas de préproduction ni de restauration à un instant donné | Offre gratuite de Supabase, un seul projet | Essais sur le build de production en local et en CI ; sauvegarde avant chaque migration |
| Aucune sauvegarde automatique tant que le dépôt est public ; photos non sauvegardées | Choix temporaire (CI) ; le stockage n’est pas dans la sauvegarde de la base | Sauvegarde à la main ; copie mensuelle des photos (`docs/BACKUP_RESTORE.md`) |
| Paiements réels non éprouvés | Compte marchand et clés Live pas encore en place | Essais avec un faux SasPay et en Sandbox ; montants et statuts revérifiés chez SasPay |

## 26. Statistiques de visite (D-140)

| Sujet | Règle | Vérifié par |
|---|---|---|
| Données gardées | Des totaux par jour : aucune adresse IP, aucun identifiant, aucune recherche, aucune ligne par visiteur | `tests/integration/db/visits.test.ts` |
| Compteurs anti-abus | La limite de débit note des empreintes HMAC d’adresses (`rate_limits`). Effacés à la visite suivante : après une heure pour `POST /api/visits`, après sept jours pour tout le reste ; un blocage en cours est gardé (D-141) | `visits.test.ts` |
| Qui écrit | `POST /api/visits`, public, corps validé strictement, limité à 3 000 appels par 10 minutes et par adresse ; la base n’est touchée que par `count_visit`, réservée au serveur | `tests/unit/visits/`, `visits.test.ts` |
| Qui lit | La page `/admin/frequentation` : administrateurs actifs seulement, rôle revérifié dans la mise en page, la page et le service | `tests/unit/visits/services.test.ts`, `tests/e2e/visits.spec.ts` |
| Refus du suivi | `Do Not Track` et `Global Privacy Control` : rien n’est envoyé | `tests/unit/visits/browser.test.tsx` |

**Risque résiduel :** la route est publique, quelqu’un peut gonfler les chiffres dans la limite de débit. Ces chiffres n’ouvrent aucun droit et ne servent à aucun paiement. La table ne grossit que de quelques dizaines de lignes par jour : pas de purge.
