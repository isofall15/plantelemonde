# Sécurité de PlanteleMonde

> État : modèle cible. Déjà en place depuis le Prompt 01 : validation des variables d'environnement, secrets lus dans un module `server-only`, en-tête `X-Powered-By` désactivé, détection de secrets en CI. Les constats de l'audit et les risques résiduels seront ajoutés au Prompt 18.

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

- la différence exacte entre `user` et `planter`, et le moment où `planter` est attribué (Prompt 05) ;
- le moment où `seller` est attribué ou retiré, notamment à l'expiration d'un abonnement (Prompt 22) ;
- l'éventuelle création d'un rôle financier, soumise à validation du porteur de projet (Prompt 24).
