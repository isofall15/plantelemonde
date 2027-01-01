# Paiements — SasPay

Vérifié le **2026-12-23** dans la documentation officielle, <https://docs.saspay.me>. Les essais automatisés utilisent un faux serveur (`tests/helpers/fake-saspay.ts`). Le paiement, le retour, le reçu et la conversion de devise ont été essayés dans le **bac à sable** le 2026-12-24 ; ni le webhook ni l'argent réel ne l'ont été.

Le numéro **+221 77 133 14 82** est une référence de l'organisation. Il ne reçoit aucun don par le site : l'argent arrive sur le portefeuille du compte marchand SasPay, selon ses clés et ses réglages.

## 1. Moyens de paiement, par pays

| Moyen | Disponible chez SasPay | Devise | Proposé sur le site |
|---|---|---|---|
| Wave | Sénégal, Côte d'Ivoire | XOF | Oui, sous « Mobile Money » |
| Orange Money | Sénégal, Côte d'Ivoire, Mali, Burkina Faso, Cameroun (voir les réseaux ci-dessous), RD Congo. Guinée : indiqué inactif | XOF (ou monnaie locale) | Oui, sous « Mobile Money » |
| MTN Mobile Money | Côte d'Ivoire, Bénin, Guinée, Cameroun. **Pas au Sénégal** | XOF, XAF ou GNF | Oui, sous « Mobile Money » |
| Free Money, Wizall | Sénégal | XOF | Oui, sous « Mobile Money » |
| Carte Visa et Mastercard (via Stripe) | Monde entier | **USD seulement** | Oui |
| Cryptomonnaie | Monde entier | USD | Pas sur le site, mais la page de SasPay la propose d'office. **Non essayée** |
| **PayPal** | **Non** | — | **Masqué** (`paymentMethods.paypal = false`) |

Réseaux listés par SasPay : Sénégal `wave_sn`, `orange_sn`, `freemoney_sn`, `wizall_sn` (`e_money_sn` inactif) ; Côte d'Ivoire `moov_ci`, `mtn_ci`, `orange_ci`, `wave_ci` ; Mali `mobi_cash_ml`, `moov_ml`, `orange_ml` ; Guinée `mtn_gn` (`orange_gn` inactif) ; Burkina Faso `moov_bf`, `orange_bf` ; Bénin `celtiis_bj`, `moov_bj`, `mtn_bj` ; RD Congo `airtel_cd`, `orange_cd`, `vodacom_cd` ; Cameroun `mtn_cm` (`eu_mobile_cm` inactif). Guinée-Bissau et Gambie : absentes. Certains réseaux demandent un code reçu par SMS (Orange en Côte d'Ivoire et au Burkina Faso).

**Conséquences pour le site :**

- L'ancien site affichait des euros et PayPal. SasPay n'a ni l'un ni l'autre : le Mobile Money se paie en **francs CFA**, la carte en **dollars**.
- La page de paiement de SasPay propose elle-même les réseaux disponibles. Le site n'en choisit aucun : il indique seulement le Sénégal comme pays de départ.
- **La page de SasPay laisse changer de moyen, et convertit.** Des francs payés par carte deviennent des dollars ; des dollars payés en Mobile Money deviennent des francs (Orange Money y est même coché d'avance). Ni l'API ni les réglages ne permettent de l'interdire. La conversion est admise après vérification (section 2), et le don comme le reçu indiquent **ce qui a été réellement payé** (D-114).
- **Frais : à la charge de PlanteleMonde, jamais du donateur** (D-115). La personne paie exactement son don, les frais sont retranchés de ce qui est reçu. Cela se règle chez SasPay, **Paramètres > Frais et tarifs > Réglages des frais** : **Encaissements (payin) : « Déduits »**, et « Override client par transaction » **désactivé**, en Sandbox comme en Live. Vérifié en Sandbox le 2026-12-24, en Mobile Money : 2 000 F débités, 105 F de frais, 1 895 F reçus ; la page de carte n'ajoute pas de frais non plus. Un compte neuf, lui, les ajoute au don. Les **retraits** coûtent en plus 5 % (tableau des tarifs du compte, Sénégal). Le site demande aussi `fee_charge_mode: DEDUCTED` à chaque paiement, mais SasPay ignore cette demande en silence : le réglage du compte fait foi.
- Montant minimal : la documentation n'en donne pas. Le site impose 500 XOF et 2 USD (`donationLimits`, `src/constants/limits.ts`). Une source non officielle cite 200 XOF.

Couper un moyen : `paymentMethods` dans `src/constants/features.ts`, puis redéployer. Un moyen coupé disparaît de la page et le serveur le refuse.

## 2. Déroulement d'un don

1. La page envoie au serveur le moyen, le montant, le nom, l'adresse et la preuve anti-robot.
2. Le serveur calcule le montant, enregistre le don `pending` avec une référence `DON-…`, et ouvre une page de paiement (`POST /checkout-sessions/`).
3. La personne paie sur la page de SasPay. Aucune donnée de carte ne passe par PlanteleMonde, et le navigateur n'appelle jamais SasPay.
4. SasPay appelle `POST /api/webhooks/saspay`. La signature est vérifiée (401 sinon), puis le contenu est oublié : le serveur relit la transaction (`GET /payments/{id}/verify/`).
5. La base compare montant et devise, sous verrou (`settle_donation`). Égaux et `SUCCESS` : don `succeeded`, reçu numéroté, e-mail. Différents : `anomaly`, alerte à l'équipe, aucun reçu. **Seule exception**, entre XOF et USD : la page ouverte pour ce don (`GET /checkout-sessions/{id}/`) désigne cette transaction et porte toujours le montant choisi, et le taux est entre 450 et 750 F pour un dollar. Le choix d'origine reste dans `payment_transactions`.
6. La page de retour affiche ce que la base dit. Tant que le don attend, le serveur interroge lui-même SasPay, au plus toutes les 5 secondes.

SasPay ne met pas notre référence dans le webhook. Le serveur retrouve le don en demandant l'état des pages de paiement récentes (`GET /checkout-sessions/{id}/status/`) : seule celle qui désigne la transaction fait foi.

SasPay ne renvoie la personne vers le site qu'**après un succès**. Après un échec, elle reste sur la page de SasPay, qui propose de réessayer.

## 3. Mettre en service

La page de don affiche « Le sponsoring en ligne ouvre bientôt » tant que les clés manquent.

### 3.1. Essais (bac à sable, sans argent)

L'essai se fait **sur l'ordinateur de développement** : les préversions Vercel n'ont pas de base de données (valeurs factices), et le site en ligne refuse le bac à sable. SasPay ne pouvant pas joindre cet ordinateur, aucun webhook n'arrive : la page de retour interroge elle-même SasPay. L'essai couvre donc la page de paiement, le retour et le reçu, **pas le webhook**.

1. Sur <https://app.saspay.me>, passer sur **Sandbox**, puis **Développeurs > Clés API** : copier la clé secrète.
2. Docker Desktop ouvert : `npm run db:start`, puis `npx supabase status` pour l'adresse et les clés locales.
3. Copier `.env.example` en `.env.local` (ignoré par Git), et le remplir :

| Variable | Valeur |
|---|---|
| `NEXT_PUBLIC_SITE_URL` | `http://localhost:3000` |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | celles de `supabase status` |
| `IP_HASH_SALT` | un texte de 16 caractères ou plus |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | les clés de test de Cloudflare, données dans `.env.example` |
| `SASPAY_SECRET_KEY` | la clé **Sandbox** |
| `SASPAY_WEBHOOK_SECRET` | un texte quelconque, puisqu'aucun webhook n'arrive |
| `SASPAY_API_URL` | vide (le bac à sable est la valeur par défaut) |

4. `npm run dev`, ouvrir <http://localhost:3000/fr/sponsoring> et faire un essai. Le dernier chiffre du numéro de téléphone décide : `0` succès, `1` échec, `2` solde insuffisant, `9` reste en attente.

SasPay accepte l'adresse de retour en `localhost` (essayé le 2026-12-24).

### 3.2. Argent réel

1. **Obtenir une confirmation écrite de SasPay** (**Aide & support**, ou contact@saspay.me) et vérifier la catégorie déclarée du compte. Leurs [conditions d'utilisation](https://saspay.me/conditions-utilisation), lues le 2026-12-24, n'interdisent pas les dons mais n'en parlent pas. Un compte aux informations inexactes peut être suspendu, et une infraction à leurs règles gèle les fonds et les retraits pendant les vérifications.
2. Se renseigner sur les autorisations à obtenir au Sénégal pour une collecte de dons : les mêmes conditions en laissent la responsabilité au marchand. **Non vérifié.**
3. Compte **Live** vérifié par SasPay, ouvert aux **particuliers comme aux entreprises** (section 3 des conditions). La documentation technique ne détaille que le cas d'une entreprise (numéros RCCM et IFU).
4. **D'abord le secret du webhook.** SasPay essaie l'adresse avant de l'enregistrer, et le site refuse tout appel non signé. Créer un secret long au hasard, le poser dans Vercel (*Production*, `SASPAY_WEBHOOK_SECRET`), **redéployer**, puis, dans **Développeurs > Webhooks** en Live, ajouter `https://www.plantelemonde.com/api/webhooks/saspay` **avec ce même secret** dans *Secret de signature*. Seul, il n'ouvre pas les dons. *Fait le 26 décembre 2026 : adresse acceptée.*
5. Vercel, environnement *Production* : `SASPAY_SECRET_KEY` du compte Live et `SASPAY_API_URL=https://api.saspay.me/api/v1`. **Redéployer** : la page de don est construite à l'avance. **Les dons et les abonnements des boutiques sont alors ouverts.** *Fait le 26 décembre 2026.*
6. **Refaire en Live le réglage des frais** (section 1), puis faire un petit don réel : sur la page de SasPay, **le total à payer doit être égal au don**, sans ligne de frais ajoutés. Vérifier ensuite le reçu et le tableau de bord SasPay. **C'est le premier essai du webhook.** *Le 26 décembre 2026 : premier don réel réussi chez SasPay, reçu arrivé par e-mail.*

Sur le site en ligne, l'adresse d'essai est **refusée** : un paiement d'essai y donnerait un reçu sans argent. Une clé d'essai sur l'adresse réelle, ou l'inverse, ferme aussi les dons. La raison est écrite dans les journaux (`payments.misconfigured`).

Les reçus partent par e-mail avec Resend (`EMAIL_API_KEY`, `EMAIL_FROM`). Les alertes d'anomalie vont à `CONTACT_NOTIFICATION_TO`, sinon à l'adresse de contact du site (`plantelemonde@gmail.com`).

## 4. Ce qui n'est pas fait

- **Remboursement** : l'API n'en propose aucun. Un remboursement se fait chez SasPay ; l'état `refunded` est posé à la main (`docs/RUNBOOK.md`, section 6).
- **Arabe** : la page de don suit la langue d'aperçu existante ; le reçu par e-mail est en français et en anglais.

## 5. Abonnements des boutiques

**Prix :** 5 € par mois et par boutique, débités **3 280 F CFA** (D-116). Le montant est fixé par le serveur.

**Déroulement** : le même que celui d'un don, avec la même vérification et le même webhook. La référence commence par `SUB-`, la base confirme par `settle_subscription`, et la page de retour est celle de la boutique. Un paiement confirmé ouvre un mois, à la suite de la période en cours s'il y en a une.

| Cas | Ce que fait le site |
|---|---|
| Montant ou devise différents | Rien n'est ouvert ; alerte à l'équipe ; le vendeur lit que son paiement doit être vérifié |
| Second paiement du même mois | Mis de côté ; alerte : à rembourser chez SasPay |
| Boutique fermée entre-temps | Rien n'est ouvert ; alerte : à rembourser |
| Boutique suspendue par la modération | Le mois est enregistré, la boutique reste suspendue |

**Pourquoi pas de renouvellement automatique** (D-117) : SasPay ne propose ni abonnement, ni mandat de prélèvement, ni carte enregistrée (documentation relue le 2026-12-24). Avec Mobile Money, le payeur valide chaque débit sur son téléphone : rien ne peut être prélevé sans lui. Le vendeur renouvelle donc lui-même, prévenu par courriel 7 jours puis 1 jour avant la fin. Si le courriel n'est pas configuré (`EMAIL_API_KEY`, `EMAIL_FROM`), aucun rappel ne part ; l'espace du vendeur affiche toujours l'échéance.

**Mise en service :** les abonnements s'ouvrent avec les mêmes clés SasPay que les dons (section 3). Dès qu'elles sont posées en Live, **les vendeurs peuvent payer**, même avant que les produits existent (Prompt 23). Il faut en plus :

1. appliquer la migration `20261224150000_boutiques.sql` à la base de production ;
2. ajouter `CRON_SECRET` (32 caractères aléatoires ou plus) dans Vercel, environnement *Production*, puis redéployer. Sans lui, la tâche du jour est refusée : ni rappels, ni mise à jour des statuts. Les boutiques échues disparaissent quand même.

**Non essayé avec le vrai SasPay :** seuls le faux prestataire des essais a joué un abonnement.
