# Avancement de PlanteleMonde

Statuts : ⬜ À faire · 🟡 En cours · ✅ Terminé · ⛔ Bloqué

Un seul prompt par session. Un prompt ne passe à ✅ que lorsque la définition de terminé de `CLAUDE.md` est respectée (le Prompt 00, sans code applicatif, fait exception).

## Phase 0 — Fondations

| Prompt | Objet | Branche | Statut | Date | Remarques |
|---|---|---|---|---|---|
| 00 | Règles permanentes et documentation | `main` | ✅ Terminé | 2026-12-16 | Aucun code applicatif. Supabase CLI absente et Docker non démarré au moment de la vérification. |
| 01 | Initialisation du projet, outillage et CI | `feature/00-init` | ✅ Terminé | 2026-12-16 | Next.js 16.5.2, TypeScript 6.0.3 (D-010). Scripts `check:i18n`, `check:routes` et `check:bundle` en squelette. Page d'accueil provisoire. `public/manifest.json` sera créé au Prompt 16. |
| 02 | Design system (charte graphique) | `feature/01-design-system` | ✅ Terminé | 2026-12-16 | Jetons, Poppins, composants, page `/styleguide`, `docs/DESIGN.md`. Captures visuelles de référence produites par la CI, validées par le porteur de projet (D-017). |
| 03 | Internationalisation | `feature/02-i18n` | ✅ Terminé | 2026-12-16 | next-intl 4.17.3, fr/en, URL localisées, `check:i18n` actif. Arabe désactivé, testé par `npm run test:e2e:rtl` (D-019). Sélecteur de langue posé sur les pages provisoires `/` et `/a-propos`, à déplacer dans l’en-tête au Prompt 04. |
| — | Habillage des pages, demandé avant le Prompt 04 | `feature/design-elegance` | ✅ Terminé | 2026-12-16 | Emblème du logo officiel, feuillage et paysage en SVG : +16 Ko par page, aucun JavaScript (D-023). Éléments réutilisables décrits dans `docs/DESIGN.md`, section 10. |
| 04 | Layout global et pages de base | `feature/03-layout` | ✅ Terminé | 2026-12-16 | En-tête, pied de page, barre du bas, menu mobile, 404, erreur, chargement et pages provisoires (D-024, D-025) : +5 Ko de JavaScript. Captures de référence de l’accueil produites par la CI, validées par le porteur de projet (D-026). Réseaux sociaux masqués tant que leurs adresses n’ont pas été fournies. À revoir au Prompt 17 : préchargement des liens (environ 20 Ko par visite) et page 404 sans JavaScript. |

## Phase 1 — Cœur de la plateforme (MVP)

| Prompt | Objet | Branche | Statut | Date | Remarques |
|---|---|---|---|---|---|
| 05 | Base de données noyau, RLS et stockage | `feature/04-database-core` | ✅ Terminé | 2026-12-16 | 15 tables, 2 vues publiques, 3 buckets, RLS partout, tests d’intégration sur Supabase local (D-029 à D-031). Une déclaration = un arbre (D-027). Points reportés aux Prompts 08, 10, 11 et 18 : `docs/SECURITY.md`, section 5. |
| 06 | Couche de sécurité transverse | `feature/05-security-layer` | ✅ Terminé | 2026-12-16 | Clients Supabase, gardes d’accès, `withApi` / `withAction`, `check:routes` actif, en-têtes et CSP (D-032 à D-034), voir `docs/SECURITY.md`, section 6. `/planter` demande désormais un compte : un visiteur arrive sur la page de connexion, provisoire jusqu’au Prompt 07. Nouvelle variable à renseigner sur Vercel avant déploiement : `IP_HASH_SALT`. |
| 07 | Authentification complète | `feature/06-auth` | ✅ Terminé | 2026-12-16 | Inscription et code à six chiffres par e-mail, connexion, déconnexion, mot de passe oublié, Turnstile (D-035 à D-037), voir `docs/SECURITY.md`, section 7. Testé sur Supabase local, avec les clés de test de Cloudflare. **Avant déploiement :** clés Turnstile, SMTP (Resend) et réglages Auth du projet hébergé, voir `docs/SUPABASE_SETUP.md`, section 7. Le changement de mot de passe d’une personne connectée a son action serveur ; son écran viendra avec l’espace personnel (Prompt 10). |
| 08 | Plantations : backend | `feature/07-plantations-backend` | ✅ Terminé | 2026-12-16 | API de déclaration idempotente, photos contrôlées et ré-encodées en WebP sans EXIF, historique, modération, limite de 50 arbres par jour (D-038 à D-040), voir `docs/SECURITY.md`, section 8. Pas encore d’écran : formulaire au Prompt 09, modération au Prompt 11. **Avant déploiement :** appliquer la migration `20261216140000_declaration_des_plantations.sql`. |
| 09 | Plantations : formulaire « Planter un arbre » | `feature/08-plant-form` | ✅ Terminé | 2026-12-16 | Assistant en six écrans, photo compressée dans le téléphone (1280 px, 300 Ko visés), brouillon de session, envoi derrière `PlantationSubmitter` pour le Prompt 16 (D-041 à D-043), voir `docs/SECURITY.md`, section 9. Aucune migration. « Voir mes arbres » mène à l’espace personnel, provisoire jusqu’au Prompt 10. |
| 10 | Espace personnel du planteur | `feature/09-dashboard` | ✅ Terminé | 2026-12-17 | Vue d’ensemble, mes arbres (correction et renvoi par l’assistant du Prompt 09, suppression), nouvelles de la modération, réglages, déconnexion de partout, suppression du compte avec anonymisation (D-045 à D-047, `docs/SECURITY.md`, section 10). Migration `20261217090000_espace_personnel.sql` à appliquer sur le Supabase hébergé avant la mise en ligne. Références visuelles de l’espace personnel produites par la CI et validées par le porteur de projet. |
| 11 | Administration : validation des plantations | `feature/10-admin-validation` | ✅ Terminé | 2026-12-17 | Tableau de bord, file de modération, fiche avec position exacte et carte à la demande, comptes (suspension, rôles), journal d’audit, script du premier superadministrateur (D-048 à D-052, `docs/SECURITY.md`, section 11). Migration `20261217150000_administration.sql` à appliquer sur le Supabase hébergé avant la mise en ligne ; premier superadministrateur : `docs/SUPABASE_SETUP.md`, section 8. Références visuelles de l’administration (file et fiche) produites par la CI et validées par le porteur de projet. |
| 12 | Statistiques et compteur mondial | `feature/11-statistics` | ✅ Terminé | 2026-12-17 | Page des statistiques, classement des pays, compteur animé (réutilisable pour l’accueil au Prompt 15), `GET /api/statistics/summary` (D-053 à D-056, `docs/SECURITY.md`, section 12). `check:bundle` mesure désormais les pages publiques, en CI. Migration `20261217180000_statistiques.sql` à appliquer sur le Supabase hébergé avant la mise en ligne. Références visuelles des statistiques produites par la CI et validées par le porteur de projet. |
| 13 | Carte mondiale | `feature/12-map` | ✅ Terminé | 2026-12-17 | Carte avec arbres groupés par la base, filtres partageables, recherche, fiches, mode économie de données, aperçu sous le premier écran de l’accueil (D-057 à D-060, `docs/SECURITY.md`, section 13). Migration `20261217210000_carte.sql` à appliquer sur le Supabase hébergé avant la mise en ligne. Références visuelles de la carte et de l’accueil produites par la CI et validées par le porteur de projet. Au Prompt 14 : le nom du planteur, dans la fiche d’un arbre, deviendra un lien vers son profil public. Avant un trafic important : fournisseur de tuiles dédié (D-058). |
| 14 | Galerie et profils publics | `feature/13-gallery` | ✅ Terminé | 2026-12-17 | Galerie (douze arbres par page, filtres pays, continent et espèce, recherche, « Voir plus » par curseur, pages numérotées 2 à 50 pour l’indexation) et profils publics `/profil/[id]` avec données Schema.org (D-061 à D-067, `docs/SECURITY.md`, section 14). Migration `20261218090000_galerie.sql` à appliquer sur le Supabase hébergé avant la mise en ligne. Références visuelles de la galerie et du profil public produites par la CI et validées par le porteur de projet. Les commentaires et réactions ne sont pas construits : aucun compteur n’est affiché, le pied de chaque carte est la place prévue. Le nom du planteur, dans la fiche d’un arbre de la carte, mène à son profil (promesse du Prompt 13) : `GET /api/map/plantations/[id]` rend aussi `planterId`, vide pour un compte suspendu ou supprimé. Limite connue : un lien filtré partagé montre un instant la première page non filtrée avant l’hydratation (D-065). Avant un trafic important : limiter au pare-feu les identifiants de profil tirés au hasard (D-061, Prompt 18). |
| 15 | Accueil, À propos, Partenaires, Contact | `feature/14-public-pages` | ✅ Terminé | 2026-12-18 | Accueil complet, À propos, Partenaires, Contact (formulaire protégé, `EmailProvider`), mentions légales et politique de confidentialité provisoires (D-068 à D-074, `docs/SECURITY.md`, section 15). Migration `20261218120000_pages_publiques.sql` à appliquer sur le Supabase hébergé. Références visuelles des cinq pages produites par la CI et validées par le porteur de projet. Restent : contenus à fournir (D-073) ; clés Turnstile et Resend à renseigner en production. Le test de charge de la galerie actualise désormais les statistiques avant sa jointure : sans cela, il pouvait bloquer la base pendant des heures. |
| 16 | PWA et fonctionnement hors ligne | `feature/15-pwa-offline` | ✅ Terminé | 2026-12-18 | Application installable, pages publiques lisibles sans réseau, plantation hors ligne avec envoi automatique, mise à jour à la demande (D-075 à D-081, `docs/SECURITY.md`, section 16). Aucune migration. Le contrôle « Lighthouse PWA », supprimé par Lighthouse, est remplacé par celui de Chromium (D-080). Sur iOS et les navigateurs sans Background Sync, l’envoi attend l’ouverture de l’application. Non essayé sur un vrai téléphone. |
| 17 | Optimisation réseau et budget de performance | `feature/16-performance` | ⬜ À faire | | |
| 18 | Durcissement, SEO de base et livraison de la version 1 | `feature/17-release-mvp` | ⬜ À faire | | Accès Supabase de production et Vercel à fournir. |

## Phase 2 — Extensions

| Prompt | Objet | Branche | Statut | Date | Remarques |
|---|---|---|---|---|---|
| 19 | Réseau social : commentaires, réactions, signalements, notifications | `feature/18-social` | ⬜ À faire | | Dépend d'une version 1 en ligne et stable. |
| 20 | Messagerie privée | `feature/19-messaging` | ⬜ À faire | | |
| 21 | Dons et paiements | `feature/20-donations` | ⬜ À faire | | Documentation officielle et accès saspay à fournir. |
| 22 | Marketplace A : boutiques et abonnements | `feature/21-marketplace-shops` | ⬜ À faire | | |
| 23 | Marketplace B : produits et tableau de bord vendeur | `feature/22-marketplace-products` | ⬜ À faire | | |
| 24 | Administration complète | `feature/23-admin-complete` | ⬜ À faire | | |
| 25 | Finalisation : langues futures, audit global et mise en production | `feature/24-final` | ⬜ À faire | | |

## Questions ouvertes

À retirer d'ici une fois tranchées, et à consigner dans `docs/DECISIONS.md`.

| # | Question | À trancher avant |
|---|---|---|
| Q7 | Langues de la lecture vocale : français et anglais depuis le Prompt 09 (D-043). Restent le wolof et le diola, qui demandent des enregistrements audio : aucun téléphone n’a ces voix. | Prompt 15 |
| Q8 | Mineurs (écoles) ; mentions légales, CGU, politique de confidentialité, déclaration CDP. Au Prompt 15 : mentions légales et politique de confidentialité rédigées à titre provisoire, à faire valider ; le reste est ouvert. | Prompt 15 |
| Q11 | saspay : prestataire exact, documentation officielle, mécanisme de signature des webhooks (`verif-hash` dans le Prompt 21 est l'en-tête de Flutterwave). | Prompt 21 |
| Q12 | Abonnement de 10 € : devise débitée en Mobile Money, et mode de renouvellement (automatique ou manuel). | Prompt 22 |
