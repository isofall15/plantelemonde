# CAHIER DES CHARGES FONCTIONNEL ET TECHNIQUE
# PROJET PLANTELEMONDE

**Plateforme internationale de plantation d'arbres, de reboisement participatif et de développement d'une communauté environnementale mondiale.**

**Nom du projet :** PlanteleMonde  
**Nom de domaine :** www.plantelemonde.com (le nom de domaine est déjà acheté sur Vercel donc il est à ma disposition) 
**Slogan principal :** « Ensemble, reboisons le monde 🌍 »  
**Signature :** « Un arbre, un geste, un avenir pour le Monde. »

**Porteur du projet :** Ismaila FALL – Fondateur et Directeur  
**Référent environnemental :** Ibrahima FALL – Doctorant chercheur  
**Localisation :** Diannah, Kafountine, Ziguinchor, Sénégal  
**Contact :** contact@plantelemonde.com  
**Téléphone :** +221 77 133 14 82  
**Version du document :** 2.0  
**Date :** Novembre 2026  

---

# 1. PRÉSENTATION GÉNÉRALE DU PROJET

## 1.1. Contexte et vision

PlanteleMonde est une plateforme numérique internationale ayant pour vocation de mobiliser les populations du monde entier autour d'une action environnementale commune : la plantation et la préservation des arbres.

La plateforme permettra à chaque personne, quelle que soit sa situation géographique, de déclarer les arbres qu'elle plante, de documenter ses actions environnementales et de contribuer à une initiative mondiale de reboisement.

Le projet ne doit pas être conçu comme un simple site Internet de présentation, mais comme un véritable écosystème numérique combinant :

- Une plateforme de déclaration et de suivi des plantations.
- Un réseau social environnemental international.
- Une cartographie mondiale des arbres plantés.
- Un système de statistiques et de suivi des performances.
- Une galerie communautaire.
- Un système de dons pour financer les activités environnementales.
- Une marketplace spécialisée dans les produits et services liés à l'environnement.
- Un espace d'administration centralisé.

## 1.2. Objectif général

Construire une plateforme internationale accessible, rapide, sécurisée, évolutive et utilisable aussi bien dans les grandes villes que dans les zones rurales disposant d'une connexion Internet très faible.

L'objectif est de faciliter la participation du plus grand nombre à la lutte contre la déforestation et au développement du couvert végétal mondial.

## 1.3. Objectifs spécifiques

La plateforme devra permettre de :

1. Enregistrer les arbres plantés partout dans le monde.
2. Géolocaliser les plantations sur une carte mondiale interactive.
3. Comptabiliser automatiquement les arbres enregistrés et approuvés.
4. Valoriser les planteurs et leurs initiatives.
5. Publier des photographies et des messages de motivation.
6. Produire des statistiques mondiales, continentales et nationales.
7. Développer une communauté internationale de planteurs.
8. Faciliter les échanges entre les membres.
9. Collecter des dons pour financer les actions environnementales.
10. Développer une marketplace spécialisée dans les produits écologiques et végétaux.
11. Mobiliser les organisations, les écoles, les entreprises, les ONG et les particuliers.

## 1.4. Objectifs de développement

L'ambition du projet est d'atteindre :

- Au moins 10 000 000 d'arbres plantés et enregistrés d'ici décembre 2027.
- Plusieurs millions de planteurs actifs à travers le monde.
- Une présence dans les différents continents.
- Un volume important de consultations, d'interactions et de transactions.
- Une communauté internationale engagée dans la protection de l'environnement.

Ces chiffres constituent des objectifs stratégiques et non des performances garanties par la plateforme.

---

# 2. ARCHITECTURE TECHNOLOGIQUE RECOMMANDÉE

## 2.1. Principes de conception

Le projet devra être développé selon une architecture moderne, modulaire et évolutive.

Les choix technologiques devront répondre aux exigences suivantes :

- Performances élevées.
- Sécurité renforcée.
- Compatibilité internationale.
- Faible consommation de données mobiles.
- Fonctionnement dégradé sans connexion Internet.
- Facilité de maintenance.
- Compatibilité avec Claude Code.
- Déploiement continu avec GitHub et Vercel.
- Capacité à supporter une croissance importante.

## 2.2. Stack technologique proposée

| Composant | Technologie | Utilisation |
|---|---|---|
| Frontend | Next.js | Interface utilisateur |
| Framework | React | Construction des composants |
| Langage | TypeScript | Typage et fiabilité du code |
| Architecture | Next.js App Router | Routage et organisation |
| Design | Tailwind CSS | Styles et responsive design |
| Composants | shadcn/ui | Interface réutilisable |
| Icônes | Lucide React | Icônes |
| Backend | Supabase | Services backend |
| Base de données | PostgreSQL | Stockage des données |
| Authentification | Supabase Auth | Gestion des comptes |
| Sécurité des données | PostgreSQL RLS | Contrôle des accès |
| Stockage | Supabase Storage | Photos et fichiers |
| Cartographie | Leaflet + React Leaflet | Carte interactive |
| Cartes géographiques | OpenStreetMap ou fournisseur de tuiles adapté | Fonds cartographiques |
| Paiements | saspay | Paiements internationaux et Mobile Money selon disponibilité |
| Emails | Service transactionnel compatible SMTP/API | Notifications |
| PWA | Serwist ou solution compatible Next.js | Fonctionnement hors ligne |
| Validation | Zod | Validation des données |
| Formulaires | React Hook Form | Gestion des formulaires |
| Versioning | Git et GitHub | Gestion du code source |
| Hébergement | Vercel | Déploiement |
| Tests | Vitest et Playwright | Tests techniques et fonctionnels |

### Précisions techniques importantes

**Next.js et React :** le projet utilisera Next.js avec React et TypeScript. Il ne faudra pas mélanger cette architecture avec Create React App.

**React-scripts :** cette dépendance appartient à Create React App et n'est pas nécessaire dans un projet Next.js. Ne pas l'ajouter artificiellement au package.json.

**Rendu dynamique :** les pages nécessitant des données privées ou une authentification devront être rendues dynamiquement. La directive Next.js correcte est :

`export const dynamic = 'force-dynamic'`

Elle doit être placée dans les fichiers de routes concernés, et non ajoutée globalement à tous les fichiers.

Les pages publiques réellement statiques pourront bénéficier de la génération statique ou de la mise en cache lorsqu'elle est pertinente.

**Dépendances :** utiliser des versions stables et compatibles de Next.js, React, Supabase et des bibliothèques associées. Ne pas utiliser systématiquement `--force` ou `--legacy-peer-deps` pour masquer les conflits. Résoudre les incompatibilités à la source.

## 2.3. Architecture générale

L'application sera organisée autour de trois grands ensembles :

1. **Frontend :** pages publiques, espace utilisateur, marketplace et administration.
2. **Backend :** authentification, API, règles métier, paiements, notifications et traitements.
3. **Base de données :** utilisateurs, arbres, plantations, statistiques, messages, dons et boutiques.

Supabase assurera les fonctions backend principales, tandis que les traitements nécessitant une validation sécurisée seront exécutés côté serveur.

---

# 3. CONNECTIVITÉ FAIBLE ET FONCTIONNEMENT HORS LIGNE

Cette fonctionnalité constitue une priorité absolue du projet.

PlanteleMonde doit pouvoir être utilisé dans les zones rurales et reculées où la connexion Internet est lente, instable ou temporairement inexistante.

## 3.1. Progressive Web App (PWA)

Transformer l'application en Progressive Web App installable sur les smartphones, tablettes et ordinateurs.

L'utilisateur devra pouvoir :

- Installer PlanteleMonde sur son téléphone.
- Ouvrir l'application depuis son écran d'accueil.
- Accéder aux pages publiques déjà mises en cache.
- Consulter certaines données précédemment chargées.
- Préparer une déclaration de plantation hors ligne.
- Retrouver ses informations après fermeture de l'application.

Utiliser une solution de Service Worker compatible avec Next.js, notamment Serwist ou une alternative maintenue.

## 3.2. Gestion des plantations hors ligne

Lorsqu'un utilisateur plante un arbre sans connexion :

1. Il remplit le formulaire.
2. Il ajoute la photographie.
3. Il enregistre les coordonnées GPS.
4. Les informations sont sauvegardées localement dans IndexedDB.
5. L'application indique que la plantation est en attente de synchronisation.
6. Dès que la connexion revient, les données sont envoyées au serveur.
7. Le serveur vérifie les informations.
8. La plantation est enregistrée avec son statut approprié.

Les photos devront être temporairement stockées localement et transférées lorsque le réseau sera disponible.

La synchronisation devra éviter les doublons grâce à des identifiants uniques générés localement et à une gestion des tentatives de synchronisation.

## 3.3. Optimisation des performances

Les mesures suivantes devront être appliquées :

- Compression automatique des photographies avant transfert.
- Utilisation des formats WebP ou AVIF lorsque compatibles.
- Chargement différé des images.
- Pagination des galeries et des listes.
- Limitation des données renvoyées par les API.
- Réduction des appels réseau.
- Mise en cache des ressources statiques.
- Chargement différé des composants cartographiques.
- Utilisation de tuiles cartographiques légères.
- Limitation du nombre de marqueurs affichés simultanément.
- Compression HTTP des réponses.
- Conservation locale des données publiques utiles.
- Affichage de skeleton screens pendant les chargements.

La carte devra proposer un mode simplifié pour les connexions faibles.

Il ne faudra pas télécharger simultanément les données de millions d'arbres. Les résultats seront récupérés par zone géographique, niveau de zoom et pagination.

---

# 4. AUTHENTIFICATION ET GESTION DES UTILISATEURS

## 4.1. Inscription

Tout visiteur pourra consulter librement les contenus publics.

Cependant, une inscription sera obligatoire pour planter un arbre, publier des commentaires, envoyer des messages, créer une boutique ou utiliser les fonctionnalités personnelles.

Le formulaire d'inscription comportera :

- Nom.
- Prénom(s).
- Adresse e-mail.
- Mot de passe.
- Confirmation du mot de passe.

Le pays et le continent pourront être déterminés automatiquement à partir des informations géographiques ou renseignés dans le profil.

## 4.2. Connexion

L'authentification se fera exclusivement avec :

- Adresse e-mail.
- Mot de passe.

Supabase Auth sera utilisé pour gérer les sessions et l'identité des utilisateurs.

## 4.3. Vérification de l'adresse e-mail

Après l'inscription, un code de vérification à six chiffres devra être envoyé par e-mail.

L'utilisateur devra saisir ce code pour confirmer son adresse électronique.

La vérification devra être réalisée par Supabase Auth, avec une configuration adaptée au fonctionnement par OTP.

Un code expiré ou incorrect ne devra jamais permettre la validation du compte.

## 4.4. Mot de passe oublié

Créer une procédure sécurisée de récupération du mot de passe :

1. L'utilisateur saisit son adresse e-mail.
2. Le système vérifie la demande sans révéler publiquement l'existence du compte.
3. Un mécanisme sécurisé de récupération est déclenché.
4. L'utilisateur reçoit un lien ou un code de récupération.
5. Il définit un nouveau mot de passe.

Prévoir une limitation à cinq tentatives de récupération dans une fenêtre de temps définie, avec un délai de blocage temporaire et une protection contre les abus.

## 4.5. Gestion des rôles

Les rôles suivants seront prévus :

- Visiteur : consultation publique.
- Utilisateur : participation et plantations.
- Planteur : gestion de ses plantations.
- Vendeur : gestion de ses boutiques et produits.
- Modérateur : contrôle des publications et signalements.
- Administrateur : gestion globale de la plateforme.
- Superadministrateur : contrôle complet du système.

Les autorisations seront gérées côté serveur et dans les politiques RLS, et non uniquement à travers l'interface.

---

# 5. SÉCURITÉ ET PROTECTION DES DONNÉES

La sécurité devra être intégrée dès le début du développement.

## 5.1. Sécurité Supabase

Activer Row Level Security (RLS) sur toutes les tables accessibles par les rôles applicatifs.

Créer des politiques spécifiques pour chaque table afin de définir :

- Qui peut consulter les données.
- Qui peut ajouter des données.
- Qui peut modifier des données.
- Qui peut supprimer des données.

Exigences :

- Chaque utilisateur ne doit modifier que ses propres informations.
- Chaque planteur ne doit gérer que ses propres plantations.
- Chaque vendeur ne doit gérer que ses propres boutiques et produits.
- Les données publiques doivent être accessibles en lecture seule lorsque nécessaire.
- Les données privées ne doivent jamais être accessibles anonymement.
- Les rôles d'administration doivent bénéficier de permissions spécifiques.

Les tables publiques et privées devront être distinguées. Il ne faut pas appliquer une politique de lecture publique à toutes les tables indistinctement.

## 5.2. Sécurité des API

Toutes les API devront comporter :

- Validation des données côté serveur.
- Vérification de l'identité de l'utilisateur.
- Vérification des autorisations.
- Validation des paramètres.
- Protection contre les injections.
- Gestion sécurisée des erreurs.
- Limitation des requêtes.
- Journalisation des événements sensibles.

Utiliser Zod pour contrôler les données reçues.

Ne jamais faire confiance aux informations provenant directement du navigateur.

## 5.3. Protection des secrets

Les clés suivantes devront être protégées :

- Clés Supabase.
- Clés saspay.
- Clés des services d'e-mail.
- Secrets de session.
- Clés API externes.

Les clés privées ne doivent jamais être exposées dans le code frontend.

La clé Supabase Service Role ne doit jamais être utilisée dans le navigateur.

Créer un fichier `.env.example` pour documenter les variables nécessaires sans y inscrire de véritables secrets.

## 5.4. Sécurité supplémentaire

Prévoir :

- Protection CSRF lorsque nécessaire.
- Cookies sécurisés, HttpOnly et SameSite.
- Protection contre les attaques XSS.
- Contrôle du type et de la taille des fichiers.
- Vérification du contenu des images.
- Limitation des tentatives de connexion.
- Protection contre les robots.
- Vérification des webhooks de paiement.
- Journalisation des actions administratives.
- Sauvegardes régulières de la base de données.
- Procédure de restauration.

---

# 6. STRUCTURE GÉNÉRALE DES PAGES

Le site devra être responsive et accessible depuis les smartphones, tablettes et ordinateurs.

Les pages publiques seront accessibles sans authentification, tandis que les fonctionnalités personnelles nécessiteront une connexion.

## 6.1. Page d'accueil

La page d'accueil devra comprendre :

1. Un bandeau principal avec le slogan.
2. Un compteur mondial animé du nombre d'arbres plantés.
3. Un bouton « Planter un arbre maintenant ».
4. Une présentation de la mission.
5. Les principaux chiffres de la plateforme.
6. Une carte mondiale miniature.
7. Les dernières plantations approuvées.
8. Une galerie de planteurs.
9. Les partenaires.
10. Un appel à l'action pour rejoindre la communauté.
11. Un bouton permanent « Faire un don ».

## 6.2. Page Planter un arbre

Cette page permettra aux utilisateurs authentifiés de déclarer une nouvelle plantation.

Le formulaire comprendra :

- Nom du planteur, renseigné automatiquement.
- Continent.
- Pays.
- Ville ou localité.
- Type d'arbre.
- Date de plantation.
- Photographie.
- Latitude GPS.
- Longitude GPS.
- Message de motivation.

Le système devra récupérer automatiquement les coordonnées GPS lorsque l'utilisateur autorise la géolocalisation.

Une saisie manuelle devra être possible lorsque le GPS n'est pas disponible.

Après soumission :

- Vérification des informations.
- Enregistrement sécurisé.
- Attribution d'un identifiant unique.
- Mise en attente de validation si nécessaire.
- Notification de confirmation.
- Mise à jour des statistiques après approbation.

Les plantations non vérifiées ne devront pas être intégrées au compteur officiel.

## 6.3. Page Carte mondiale

Afficher les arbres plantés sur une carte interactive mondiale.

Technologie recommandée : Leaflet avec React Leaflet.

Chaque marqueur pourra afficher :

- Photographie.
- Type d'arbre.
- Nom du planteur.
- Pays.
- Date de plantation.
- Message associé.

Fonctionnalités :

- Zoom.
- Déplacement sur la carte.
- Recherche géographique.
- Filtres par pays.
- Filtres par continent.
- Filtres par type d'arbre.
- Affichage des plantations récentes.

Pour préserver les performances, utiliser des regroupements de marqueurs (clustering), des requêtes géographiques et une pagination adaptée au niveau de zoom.

La localisation publique pourra être approximative afin de protéger la vie privée des planteurs.

## 6.4. Page Galerie

Présenter les photographies des plantations approuvées.

Chaque publication comportera :

- Photo.
- Nom du planteur.
- Pays.
- Type d'arbre.
- Date.
- Message de motivation.
- Nombre de réactions.
- Nombre de commentaires.

Prévoir :

- Grille responsive.
- Pagination.
- Filtres.
- Recherche.
- Accès au profil du planteur.

## 6.5. Page Statistiques

Afficher les statistiques environnementales.

Indicateurs obligatoires :

- Nombre total d'arbres approuvés.
- Nombre total de planteurs.
- Nombre d'arbres par continent.
- Nombre d'arbres par pays.
- Nombre d'arbres plantés cette semaine.
- Nombre d'arbres par type.
- Évolution des plantations dans le temps.

Les données devront être calculées à partir des plantations approuvées uniquement.

Prévoir des graphiques simples, lisibles et légers.

## 6.6. Page À propos

Cette page présentera :

- La mission.
- La vision.
- Les objectifs.
- Les engagements environnementaux.
- L'histoire du projet.
- Le fondateur.
- Le référent environnemental.
- Les membres de l'équipe.
- Les partenaires.
- Les coordonnées.

## 6.7. Page Partenaires

Organiser les partenaires en trois catégories :

1. ONG et associations.
2. Organisations et entreprises.
3. Écoles et universités.

Chaque partenaire pourra être présenté avec :

- Logo.
- Nom.
- Description.
- Site Internet.
- Catégorie.

Les contenus seront administrables depuis le tableau de bord.

## 6.8. Page Contact

Afficher :

- Adresse.
- Téléphone.
- E-mail.
- Réseaux sociaux.
- Horaires de disponibilité.

Formulaire :

- Nom complet.
- Adresse e-mail.
- Sujet.
- Message.

Les soumissions devront être protégées contre le spam.

## 6.9. Page Don

Créer une page dédiée à la collecte des dons.

Le contenu devra reprendre la présentation de la page de référence :

https://plantelemonde.vercel.app/fr/don

Le bouton « Don » devra être facilement identifiable dans le menu principal et rester accessible sur les différentes pages.

Les visiteurs pourront soutenir les activités de PlanteleMonde grâce à :

- PayPal.
- Mobile Money.
- Cartes bancaires.

Les montants pourront être prédéfinis ou libres.

Chaque paiement confirmé devra générer :

- Un enregistrement de transaction.
- Un reçu électronique.
- Un e-mail de confirmation.

Les paiements devront être confirmés par webhook signé et vérifié côté serveur.

---

# 7. RÉSEAU SOCIAL ENVIRONNEMENTAL

PlanteleMonde devra intégrer une dimension communautaire permettant aux planteurs de communiquer et de partager leurs initiatives.

## 7.1. Profils utilisateurs

Chaque utilisateur disposera d'un profil personnel contenant :

- Photo de profil.
- Nom et prénom.
- Pays.
- Ville.
- Biographie.
- Date d'inscription.
- Nombre d'arbres plantés.
- Liste de ses plantations.
- Messages publiés.

## 7.2. Commentaires et réactions

Les utilisateurs authentifiés pourront :

- Commenter une plantation.
- Encourager un planteur.
- Réagir aux publications.
- Signaler un contenu inapproprié.

## 7.3. Messagerie instantanée

Mettre en place une messagerie privée entre les utilisateurs authentifiés.

Fonctionnalités :

- Conversations privées.
- Envoi et réception de messages.
- Historique des discussions.
- Notifications de nouveaux messages.
- Horodatage.
- Gestion des conversations.

Utiliser les fonctionnalités temps réel de Supabase lorsque cela est pertinent.

La messagerie devra intégrer des protections contre le spam et les abus.

---

# 8. ESPACE PERSONNEL DU PLANTEUR

Chaque utilisateur disposera d'un tableau de bord personnel.

Il pourra consulter :

- Son nombre d'arbres plantés.
- Ses plantations approuvées.
- Ses plantations en attente.
- Ses plantations refusées.
- Ses statistiques personnelles.
- Ses publications.
- Ses commentaires.
- Ses conversations.
- Ses notifications.
- Ses boutiques.
- Ses abonnements.

Il pourra modifier ses informations personnelles et gérer ses plantations selon les permissions définies.

---

# 9. MODULE DONS ET FINANCEMENT

## 9.1. Objectif

Permettre aux particuliers, entreprises et organisations de contribuer financièrement aux actions de PlanteleMonde.

## 9.2. Paiements

Utiliser saspay comme passerelle de paiement principale, sous réserve de disponibilité des moyens de paiement et de validation du compte marchand dans les pays concernés.

Moyens de paiement à prévoir :

- Wave.
- Orange Money.
- MTN Mobile Money.
- Cartes bancaires.
- PayPal.

La prise en charge de chaque moyen de paiement devra être vérifiée selon les pays et les conditions des prestataires.

Le numéro organisationnel de référence est :

+221 77 133 14 82.

Le routage réel des paiements devra être effectué par les comptes marchands et les API des prestataires, et non par une simple inscription du numéro dans l'interface.

## 9.3. Gestion des dons

Prévoir :

- Montant libre.
- Montants suggérés.
- Devise.
- Nom du donateur.
- Adresse e-mail.
- Historique des dons.
- Statut de paiement.
- Reçu automatique.

Les transactions devront être traçables et protégées contre les validations frauduleuses.

---

# 10. MODULE MARKETPLACE

## 10.1. Présentation

Créer une marketplace internationale spécialisée dans les produits et services liés aux arbres, à la nature, à l'agriculture durable et à l'environnement.

Elle permettra aux planteurs de créer des boutiques et de présenter leurs produits à une audience internationale.

La consultation des produits sera publique.

Aucun paiement d'achat de produit ne sera effectué sur la plateforme dans la première version. Les acheteurs contacteront directement les vendeurs.

## 10.2. Conditions d'ouverture d'une boutique

Pour ouvrir une boutique, l'utilisateur devra :

- Posséder un compte authentifié.
- Avoir au moins un arbre approuvé.
- Souscrire à un abonnement mensuel de 10 euros par boutique.
- Fournir les informations obligatoires.

Chaque utilisateur pourra créer jusqu'à cinq boutiques dans des localités différentes.

Chaque boutique disposera de son propre abonnement indépendant.

## 10.3. Informations de la boutique

Formulaire de création :

- Nom de la boutique.
- Adresse ou localisation.
- Pays.
- Ville.
- Numéro de téléphone avec indicatif international.
- Description.
- Photo ou logo de la boutique.

## 10.4. Gestion des abonnements

Tarif : 10 euros par mois et par boutique.

Le paiement sera effectué par Mobile Money ou carte bancaire selon les moyens disponibles.

saspay sera utilisé comme solution initiale, avec une possibilité d'intégrer Stripe ultérieurement.

Prévoir :

- Activation automatique après paiement confirmé.
- Date de début.
- Date d'expiration.
- Historique des paiements.
- Renouvellement.
- Suspension automatique à expiration.
- Réactivation après paiement.

Le contrôle de l'abonnement devra être effectué côté serveur.

## 10.5. Gestion des produits

Chaque boutique pourra publier jusqu'à 15 produits simultanément.

Les produits pourront être modifiés ou supprimés par leur propriétaire.

Informations obligatoires :

- Nom du produit.
- Prix.
- Devise.
- Description.
- Deux photographies maximum.
- Catégorie.
- Pays.
- Ville.
- Numéro WhatsApp.

Les produits devront respecter les activités et la vocation environnementale de PlanteleMonde.

L'administration pourra refuser, suspendre ou supprimer tout produit non conforme.

## 10.6. Catégories de produits

Créer une liste déroulante contenant les catégories suivantes :

1. Semences.
2. Graines.
3. Fruits.
4. Céréales.
5. Kits de germination.
6. Huiles naturelles.
7. Infusions et herboristerie.
8. Librairie spécialisée.
9. Outils d'observation.
10. Bijoux en matières végétales.
11. Pépinières.
12. Jeunes plants et arbustes.
13. Plantes médicinales.
14. Engrais biologiques.
15. Pesticides biologiques.
16. Fourrages.

Prévoir des filtres et une recherche par catégorie, pays, ville et prix.

## 10.7. Contact vendeur

Chaque produit devra afficher deux boutons :

**Contacter par WhatsApp :** ouverture directe d'une conversation WhatsApp avec le vendeur.

**Contacter par chat :** ouverture d'une conversation privée dans la messagerie PlanteleMonde.

## 10.8. Tableau de bord vendeur

Le vendeur pourra :

- Consulter ses boutiques.
- Ajouter un produit.
- Modifier un produit.
- Supprimer un produit.
- Voir ses produits publiés.
- Consulter ses abonnements.
- Consulter ses paiements.
- Suivre les dates d'expiration.
- Consulter les interactions disponibles.

## 10.9. Évolution future

Préparer l'architecture pour permettre ultérieurement :

- Les paiements directs sur la marketplace.
- La gestion des commandes.
- Les commissions.
- Les livraisons.
- Les évaluations des vendeurs.
- Les avis clients.

Ces fonctionnalités ne doivent pas alourdir la première version.

---

# 11. ESPACE ADMINISTRATION

L'administration devra disposer d'un tableau de bord centralisé et sécurisé.

## 11.1. Tableau de bord général

Afficher :

- Nombre total d'utilisateurs.
- Nombre de planteurs.
- Nombre d'arbres approuvés.
- Nombre de plantations en attente.
- Nombre de pays représentés.
- Nombre de boutiques.
- Nombre d'abonnements actifs.
- Nombre de dons.
- Montant total des dons confirmés.
- Activité récente.

## 11.2. Gestion des utilisateurs

L'administrateur pourra :

- Consulter les utilisateurs.
- Rechercher un utilisateur.
- Consulter son profil.
- Suspendre un compte.
- Réactiver un compte.
- Gérer les rôles selon ses permissions.

## 11.3. Gestion des plantations

L'administration devra pouvoir :

- Consulter les plantations.
- Vérifier les photographies.
- Contrôler les coordonnées GPS.
- Approuver une plantation.
- Refuser une plantation.
- Demander une correction.
- Supprimer une publication frauduleuse.

## 11.4. Gestion des contenus

Prévoir la gestion de :

- Pages publiques.
- Articles et actualités.
- Partenaires.
- Équipe.
- Galerie.
- Commentaires.
- Signalements.
- Catégories.

## 11.5. Gestion marketplace

L'administration pourra :

- Consulter les boutiques.
- Vérifier les vendeurs.
- Contrôler les produits.
- Suspendre une boutique.
- Supprimer un produit non conforme.
- Consulter les abonnements.
- Consulter les transactions.

## 11.6. Gestion financière

Prévoir des interfaces de consultation des dons, abonnements, remboursements éventuels et transactions.

Les informations financières devront être accessibles uniquement aux rôles autorisés.

## 11.7. Journalisation

Conserver un historique des actions importantes :

- Connexions administratives.
- Modifications de permissions.
- Validation des plantations.
- Suppression de contenus.
- Actions financières.
- Suspension des comptes.

---

# 12. BASE DE DONNÉES

Utiliser PostgreSQL via Supabase.

La structure devra être normalisée, documentée et évolutive.

Tables principales recommandées :

| Table | Fonction |
|---|---|
| profiles | Profils des utilisateurs |
| user_roles | Rôles et permissions |
| countries | Pays |
| continents | Continents |
| tree_types | Types d'arbres |
| plantations | Déclarations de plantations |
| plantation_photos | Photographies des plantations |
| comments | Commentaires |
| reactions | Réactions |
| conversations | Conversations |
| messages | Messages privés |
| notifications | Notifications |
| donations | Dons |
| payment_transactions | Transactions financières |
| partners | Partenaires |
| contact_messages | Messages de contact |
| shops | Boutiques |
| shop_subscriptions | Abonnements des boutiques |
| products | Produits |
| product_categories | Catégories |
| product_photos | Photographies des produits |
| reports | Signalements |
| audit_logs | Journal des actions sensibles |

## 12.1. Structure des plantations

Chaque plantation devra notamment comporter :

- ID unique.
- Identifiant du planteur.
- Type d'arbre.
- Pays.
- Continent.
- Ville ou localité.
- Latitude.
- Longitude.
- Date de plantation.
- Date de déclaration.
- Message.
- Statut de validation.
- Date d'approbation.
- Identifiant de la photographie.

## 12.2. Statuts des plantations

Prévoir les statuts :

- pending : en attente.
- approved : approuvée.
- rejected : refusée.
- flagged : signalée.

Seules les plantations approuvées devront alimenter les statistiques officielles.

## 12.3. Optimisation de la base

Pour supporter une croissance importante :

- Ajouter des index sur les colonnes fréquemment recherchées.
- Indexer les identifiants des utilisateurs.
- Indexer les dates.
- Utiliser des index géographiques PostGIS pour les recherches spatiales.
- Prévoir des vues ou fonctions SQL pour les statistiques.
- Utiliser des requêtes paginées.
- Éviter les requêtes N+1.
- Prévoir des traitements asynchrones pour les opérations lourdes.

Ne pas recalculer les statistiques mondiales à chaque chargement de page.

Prévoir des compteurs agrégés actualisés de manière contrôlée.

---

# 13. INTERNATIONALISATION

La plateforme sera internationale dès sa conception.

## 13.1. Langues

Langues prioritaires :

- Français : fr.
- Anglais : en.

Langues futures :

- Espagnol : es.
- Portugais : pt.
- Arabe : ar.

## 13.2. Exigences techniques

Utiliser une solution i18n compatible avec Next.js, par exemple next-intl.

Prévoir :

- Fichiers de traduction JSON.
- Sélecteur de langue dans le header.
- Détection initiale de la langue du navigateur.
- Conservation du choix de l'utilisateur.
- Formats de dates localisés.
- Formats numériques localisés.
- Gestion des devises.
- Support RTL pour l'arabe.
- URLs localisées.

Exemples :

- plantelemonde.com/fr/
- plantelemonde.com/en/
- plantelemonde.com/es/

Aucun texte visible destiné à l'utilisateur ne devra être codé en dur dans les composants.

---

# 14. CHARTE GRAPHIQUE ET DESIGN

## 14.1. Philosophie visuelle

Le design devra s'inspirer de la sobriété élégante d'Apple.com tout en conservant une identité environnementale forte.

L'interface devra transmettre :

- Confiance.
- Simplicité.
- Modernité.
- Engagement écologique.
- Accessibilité.
- Professionnalisme.

## 14.2. Palette de couleurs officielle

| Variable | Couleur | Utilisation |
|---|---|---|
| Primary | #1A7A4A | Couleur principale |
| Primary Light | #2E9E65 | Survol et accents |
| Background | #F8FAF9 | Fond général |
| Surface | #FFFFFF | Cartes et panneaux |
| Text Dark | #1A2B22 | Texte principal |
| Text Gray | #4A5568 | Texte secondaire |
| Accent | #F0A500 | Mise en valeur |
| Border | #C0D9CB | Bordures |
| Error | #E53E3E | Erreurs |
| Success | #38A169 | Succès |

## 14.3. Typographie

Police recommandée : Poppins ou Nunito Sans.

| Élément | Taille | Graisse |
|---|---|---|
| H1 | 48–56 px | 700 |
| H2 | 32–36 px | 600 |
| H3 | 24–28 px | 600 |
| Corps | 16–18 px | 400 |
| Boutons | 14–16 px | 500–600 |
| Légendes | 12–14 px | 400 |

Adapter les tailles aux petits écrans.

## 14.4. Composants réutilisables

Créer une bibliothèque de composants :

- Header.
- Footer.
- Menu mobile.
- Boutons.
- Cartes de plantations.
- Cartes de produits.
- Cartes de partenaires.
- Modales.
- Formulaires.
- Compteurs animés.
- Graphiques.
- Badges.
- Notifications.
- Loaders.
- Skeleton screens.

## 14.5. Responsive design

Approche mobile-first.

Points de rupture :

- Mobile : moins de 768 px.
- Tablette : 768 à 1024 px.
- Desktop : plus de 1024 px.

Prévoir un menu hamburger sur mobile et des grilles adaptatives.

## 14.6. Accessibilité

Respecter les recommandations WCAG 2.1 niveau AA :

- Contraste suffisant.
- Textes alternatifs.
- Navigation clavier.
- Focus visible.
- Labels explicites.
- Attributs ARIA appropriés.
- Accessibilité des formulaires.
- Descriptions textuelles des graphiques.

---

# 15. SEO ET VISIBILITÉ INTERNATIONALE

Le référencement naturel est important pour atteindre une audience internationale.

Prévoir :

- Métadonnées par page.
- Titres et descriptions localisés.
- URLs propres.
- Sitemap XML.
- Robots.txt.
- Balises canonical.
- Balises hreflang.
- Open Graph.
- Données structurées Schema.org adaptées.
- Optimisation des images.
- Pages indexables.
- Pages publiques accessibles aux moteurs de recherche.

Les pages privées, administratives et personnelles devront être protégées contre l'indexation.

---

# 16. DÉPLOIEMENT ET INFRASTRUCTURE

## 16.1. GitHub

Le code source sera conservé dans un dépôt GitHub privé.

Organiser le travail avec :

- Branche main pour la production.
- Branche development pour le développement.
- Branches feature pour les nouvelles fonctionnalités.
- Pull requests pour les modifications importantes.

## 16.2. Vercel

Vercel assurera :

- L'hébergement frontend.
- Le déploiement continu.
- La distribution CDN.
- Les environnements de prévisualisation.
- La gestion du domaine.
- Les variables d'environnement.

## 16.3. Supabase

Supabase assurera :

- PostgreSQL.
- Authentification.
- Stockage.
- Temps réel.
- Politiques RLS.
- Fonctions SQL.
- Fonctions Edge lorsque nécessaires.

## 16.4. Fichiers de configuration

Prévoir les fichiers nécessaires :

- package.json.
- package-lock.json.
- tsconfig.json.
- next.config.ts.
- postcss.config.mjs.
- eslint.config.mjs.
- .gitignore.
- .env.example.
- middleware.ts ou proxy.ts selon la version de Next.js retenue.
- vercel.json uniquement si une configuration spécifique est nécessaire.
- Configuration PWA.
- Configuration Tailwind.
- Configuration Supabase.
- Scripts de migration SQL.
- Scripts de déploiement.

Ne pas ajouter des configurations inutiles qui pourraient créer des conflits.

## 16.5. Déploiement

Le processus devra être :

1. Développement local.
2. Vérification TypeScript.
3. Exécution des tests.
4. Vérification du build.
5. Push sur GitHub.
6. Déploiement automatique sur Vercel.
7. Vérification en environnement de préproduction.
8. Publication en production.

La base de données de production devra être distincte de celle de développement.

---

# 17. STRUCTURE DE L'ARBORESCENCE DU PROJET

L'application sera construite avec Next.js App Router et TypeScript.

Arborescence indicative :

```text
plantelemonde/
│
├── public/
│   ├── images/
│   ├── logos/
│   ├── icons/
│   ├── fonts/
│   └── manifest.json
│
├── src/
│   │
│   ├── app/
│   │   ├── [locale]/
│   │   │   ├── layout.tsx
│   │   │   ├── page.tsx
│   │   │   ├── planter/
│   │   │   ├── carte/
│   │   │   ├── galerie/
│   │   │   ├── statistiques/
│   │   │   ├── a-propos/
│   │   │   ├── partenaires/
│   │   │   ├── contact/
│   │   │   ├── don/
│   │   │   ├── marketplace/
│   │   │   ├── boutique/
│   │   │   ├── profil/
│   │   │   ├── connexion/
│   │   │   └── inscription/
│   │   │
│   │   ├── dashboard/
│   │   │   ├── page.tsx
│   │   │   ├── plantations/
│   │   │   ├── messages/
│   │   │   ├── notifications/
│   │   │   ├── boutiques/
│   │   │   └── parametres/
│   │   │
│   │   ├── admin/
│   │   │   ├── page.tsx
│   │   │   ├── utilisateurs/
│   │   │   ├── plantations/
│   │   │   ├── boutiques/
│   │   │   ├── produits/
│   │   │   ├── dons/
│   │   │   ├── partenaires/
│   │   │   ├── signalements/
│   │   │   └── parametres/
│   │   │
│   │   └── api/
│   │       ├── plantations/
│   │       ├── payments/
│   │       ├── donations/
│   │       ├── shops/
│   │       ├── products/
│   │       └── webhooks/
│   │
│   ├── components/
│   │   ├── ui/
│   │   ├── layout/
│   │   ├── home/
│   │   ├── plantations/
│   │   ├── map/
│   │   ├── gallery/
│   │   ├── statistics/
│   │   ├── marketplace/
│   │   ├── dashboard/
│   │   └── admin/
│   │
│   ├── lib/
│   │   ├── supabase/
│   │   ├── auth/
│   │   ├── security/
│   │   ├── validations/
│   │   ├── payments/
│   │   ├── geolocation/
│   │   ├── offline/
│   │   ├── email/
│   │   └── utils/
│   │
│   ├── hooks/
│   ├── services/
│   ├── types/
│   ├── constants/
│   ├── i18n/
│   └── styles/
│
├── supabase/
│   ├── migrations/
│   ├── seed.sql
│   └── config.toml
│
├── tests/
│   ├── unit/
│   ├── integration/
│   └── e2e/
│
├── .env.example
├── .gitignore
├── package.json
├── package-lock.json
├── tsconfig.json
├── next.config.ts
├── middleware.ts
├── postcss.config.mjs
├── eslint.config.mjs
└── README.md
```

Cette structure constitue une base évolutive. Elle pourra être ajustée au fur et à mesure du développement, sans multiplier inutilement les fichiers et les dépendances.

---

# 18. PLAN DE DÉVELOPPEMENT ET FEUILLE DE ROUTE

Le développement devra être effectué progressivement, avec une validation de chaque étape avant de passer à la suivante.

## PHASE 1 : Préparation du projet

Objectifs :

- Vérifier l'environnement de développement.
- Créer le dépôt GitHub.
- Initialiser Next.js.
- Configurer TypeScript.
- Installer les dépendances.
- Configurer Tailwind CSS.
- Préparer Vercel.
- Préparer Supabase.
- Créer les variables d'environnement.

Livrable : application initialisée et compilable.

## PHASE 2 : Identité visuelle et architecture

Objectifs :

- Définir les couleurs.
- Configurer les polices.
- Construire le header.
- Construire le footer.
- Créer les composants communs.
- Mettre en place le responsive design.
- Préparer les traductions.

Livrable : interface générale fonctionnelle.

## PHASE 3 : Base de données et sécurité

Objectifs :

- Créer les tables.
- Définir les relations.
- Ajouter les index.
- Activer les RLS.
- Écrire les politiques d'accès.
- Configurer Supabase Storage.
- Créer les migrations SQL.

Livrable : base de données structurée et sécurisée.

## PHASE 4 : Authentification

Objectifs :

- Inscription.
- Connexion.
- Vérification e-mail à six chiffres.
- Déconnexion.
- Récupération du mot de passe.
- Gestion des sessions.
- Gestion des rôles.
- Protection des routes.

Livrable : système d'authentification opérationnel.

## PHASE 5 : Module plantations

Objectifs :

- Formulaire de plantation.
- Récupération GPS.
- Upload des photographies.
- Enregistrement.
- Validation administrative.
- Gestion des statuts.
- Historique personnel.

Livrable : système de déclaration et de validation des arbres.

## PHASE 6 : Carte et statistiques

Objectifs :

- Intégration Leaflet.
- Affichage des plantations.
- Filtres géographiques.
- Regroupement des marqueurs.
- Compteur mondial.
- Statistiques par pays.
- Statistiques par continent.
- Statistiques temporelles.

Livrable : cartographie et statistiques opérationnelles.

## PHASE 7 : Galerie et réseau social

Objectifs :

- Profils utilisateurs.
- Publications.
- Commentaires.
- Réactions.
- Notifications.
- Messagerie privée.

Livrable : communauté environnementale fonctionnelle.

## PHASE 8 : Marketplace

Objectifs :

- Création des boutiques.
- Vérification des conditions d'éligibilité.
- Abonnements.
- Paiements.
- Publication des produits.
- Catégories.
- Recherche et filtres.
- Contact WhatsApp.
- Messagerie vendeur.

Livrable : marketplace opérationnelle.

## PHASE 9 : Module dons

Objectifs :

- Formulaire de dons.
- Intégration des moyens de paiement.
- Vérification des transactions.
- Webhooks.
- Historique.
- Reçus électroniques.

Livrable : système de collecte de dons sécurisé.

## PHASE 10 : Administration

Objectifs :

- Tableau de bord.
- Gestion des utilisateurs.
- Validation des plantations.
- Gestion des boutiques.
- Modération des contenus.
- Gestion des dons.
- Gestion des partenaires.
- Journalisation.

Livrable : espace d'administration complet.

## PHASE 11 : PWA et optimisation réseau

Objectifs :

- Installation PWA.
- Service Worker.
- Cache des ressources.
- IndexedDB.
- Déclarations hors ligne.
- Synchronisation différée.
- Compression des images.
- Optimisation des API.
- Optimisation cartographique.

Livrable : application adaptée aux connexions faibles.

## PHASE 12 : Tests et déploiement

Objectifs :

- Tests fonctionnels.
- Tests de sécurité.
- Tests des permissions.
- Tests des paiements.
- Tests mobiles.
- Tests hors ligne.
- Tests de performance.
- Vérification SEO.
- Déploiement Vercel.
- Configuration du domaine.
- Mise en production.

Livrable : première version publique de PlanteleMonde.

---

# 19. MÉTHODE DE TRAVAIL AVEC CLAUDE CODE

Le développement sera réalisé avec Claude Code.

Il faudra impérativement travailler par étapes et éviter de demander la création de toute l'application en une seule instruction.

Règles à respecter :

1. Lire et comprendre le cahier des charges avant toute modification.
2. Vérifier les fichiers existants avant d'en créer de nouveaux.
3. Respecter l'architecture générale.
4. Ne pas supprimer des fonctionnalités déjà opérationnelles.
5. Éviter les répétitions de composants et de fonctions.
6. Utiliser TypeScript de manière rigoureuse.
7. Commenter les parties complexes du code.
8. Documenter les variables d'environnement.
9. Tester chaque fonctionnalité avant de continuer.
10. Vérifier les erreurs TypeScript et ESLint.
11. Exécuter le build après chaque étape importante.
12. Effectuer des commits Git réguliers.
13. Ne jamais exposer les secrets.
14. Vérifier les politiques RLS après chaque nouvelle table.
15. Maintenir une documentation technique à jour.

Chaque module devra être développé, testé et validé indépendamment.

---

# 20. EXIGENCES DE QUALITÉ ET CRITÈRES DE VALIDATION

La première version ne sera considérée comme exploitable que si les conditions suivantes sont satisfaites :

**Fonctionnalités**

- Inscription et connexion fonctionnelles.
- Vérification e-mail fonctionnelle.
- Déclaration d'une plantation opérationnelle.
- Validation administrative opérationnelle.
- Compteur mondial cohérent.
- Carte fonctionnelle.
- Galerie accessible.
- Statistiques fiables.
- Dons fonctionnels.
- Marketplace opérationnelle.
- Administration sécurisée.

**Sécurité**

- RLS activée sur les tables concernées.
- Permissions vérifiées côté serveur.
- Secrets protégés.
- API sécurisées.
- Transactions vérifiées par webhook.
- Contrôle des fichiers uploadés.

**Performances**

- Interface adaptée aux mobiles.
- Images optimisées.
- Chargement progressif.
- Pagination des données.
- Carte optimisée.
- Fonctionnement dégradé hors ligne.

**Déploiement**

- Build de production réussi.
- Déploiement Vercel fonctionnel.
- Domaine configuré.
- Variables d'environnement correctement renseignées.
- Sauvegardes et migrations documentées.

---

# 21. PRINCIPES FONDAMENTAUX À RESPECTER

Le développement de PlanteleMonde devra toujours respecter les principes suivants :

1. **Simplicité :** l'utilisateur doit pouvoir planter un arbre sans difficulté.
2. **Accessibilité :** la plateforme doit être utilisable dans tous les environnements.
3. **Légèreté :** limiter la consommation de données et de ressources.
4. **Sécurité :** protéger les comptes, les données et les transactions.
5. **Fiabilité :** les statistiques doivent représenter les plantations réellement validées.
6. **Évolutivité :** prévoir une croissance internationale.
7. **Modularité :** chaque fonctionnalité doit pouvoir évoluer indépendamment.
8. **Maintenabilité :** le code doit être clair et documenté.
9. **Responsabilité environnementale :** la plateforme doit encourager des plantations réelles et vérifiables.
10. **Expérience utilisateur :** chaque action doit être simple, rapide et compréhensible.

---

# 22. CONSIGNE FINALE POUR LA CONSTRUCTION DU PROJET

Le présent cahier des charges constitue le document de référence pour la conception, le développement, les tests et le déploiement de PlanteleMonde.

L'objectif n'est pas simplement de créer un site Internet présentant des arbres, mais de construire une infrastructure numérique internationale capable de fédérer des millions de personnes autour d'une action environnementale concrète.

La priorité doit être donnée à la fiabilité, à la sécurité, à la simplicité d'utilisation et à la capacité de fonctionnement dans les zones à faible connectivité.

Le développement devra suivre une progression méthodique, en privilégiant une première version fonctionnelle et stable avant l'ajout des fonctionnalités secondaires.

**Toute fonctionnalité devra être pensée en tenant compte de son impact sur les performances, la sécurité, les coûts d'exploitation et la capacité de la plateforme à évoluer.**

**Résultat attendu : faire de PlanteleMonde une plateforme internationale de référence pour la mobilisation citoyenne, la traçabilité des plantations et la promotion du reboisement à l'échelle mondiale.**

---

**PLANTELEMONDE**

*« Un arbre, un geste, un avenir pour le Monde. »*

*Ensemble, reboisons le monde 🌍*

23. Mes recommandations techniques supplémentaires
Quelques points méritent une attention particulière avant de confier le développement à Claude Code.
Sujet	Ma recommandation
Framework	Next.js App Router
Base de données	Supabase PostgreSQL
Cartographie	Leaflet + PostGIS
Fonctionnement hors ligne	PWA + IndexedDB + Service Worker
Paiement	saspay en priorité
Authentification	Supabase Auth
Sécurité	RLS + validation serveur
Déploiement	GitHub + Vercel

Trois décisions importantes :
1. Ne cherche pas à rendre toutes les pages dynamiques. Les pages publiques doivent bénéficier du cache et du rendu statique lorsque cela est possible. Les pages privées doivent être protégées et dynamiques.
2. Pour les millions d'arbres, PostGIS, les index géographiques, la pagination et les regroupements de marqueurs seront indispensables. Leaflet seul ne suffit pas à gérer efficacement une telle quantité de données.
3. Le fonctionnement hors ligne doit être conçu dès le début, et non ajouté à la fin. Il faut notamment anticiper les conflits de synchronisation et les doublons de plantations.
24. Une dernière recommandation : ne pas développer tous les modules simultanément
Je te recommande de commencer par une première version comprenant uniquement :
- Inscription et connexion.
- Déclaration des arbres.
- Validation administrative.
- Compteur mondial.
- Carte mondiale.
- Galerie.
- Statistiques.
- PWA et synchronisation hors ligne.
Ensuite, ajouter le réseau social, les dons et la marketplace.

Cela permettra de lancer rapidement le cœur du projet et de commencer à attirer de vrais planteurs avant de consacrer du temps aux fonctionnalités commerciales.


Remarque : les choses à vraiment respecter sérieusement : 
✔️ ne commet aucune faute de grammaire, ni de vocabulaire, ni d'orthographe, ni de syntaxe. 
✔️ Respecter scrupuleusement la typographie, les couleurs etc; spécifier harmoniser et respecter les différences entre les tailles des titres, des sous - titres, des paragraphes ; respecter les ponctuations.
✔️ Harmoniser les affichages des images (des contours parfaitement bien faites avec border Radius bien fait sans exagération) 
✔️ Les couleurs des textes en parfaites corrélation avec les couleurs de typographie et les couleurs primaires les plus adéquate pour la lisibilité du site (il faut que le site soit clairement lisible). 
✔️ Respecter la responsivité des pages et donner même la priorité aux affichages mobiles.
✔️ Optimiser au maximum possible pour que l'application soit la plus légère possible car les zones à faible couverture réseau son mes priorités. 
✔️ Il faut rendre l'interface attrayante et la plus simple possible à utiliser pour faciliter la compréhension à une personne qui ne sait ni lire, ni écrire.
✔️ Il faut créer les pages d'authentification et d'inscription quelle soient le plus simples possible mais doivent forcément marcher dès la phase de test.
✔️ Pour la page d'inscription, il faut que les informations correspondent à celles de la table planteur (profil) pour que l'inscription se fait une seule fois. Il faut également que le formulaire envoie forcément les informations dans la base de données. 
✔️ Fait tout pour qu'il n'y est absolument aucun bugs sur l'inscription (Signup) et l'authentification (login) 
✔️ Configurer l'option mot de passe oublié, récupérer ou modifier mot de passe. 
✔️ Tester, corriger toutes les fonctionnalités jusqu'à ce que tout marche surtout les boutons d'action (cliquables).
✔️ Il faut scrupuleusement respecter les recommandations émises et conseils émises précédents pour avoir une meilleure version de la logique de développement de l'application.
