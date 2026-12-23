# Paiements — SasPay

Vérifié le **2026-12-23** dans la documentation officielle, <https://docs.saspay.me>. Rien ici n'a encore été essayé avec un vrai compte : les essais automatisés utilisent un faux serveur qui suit cette documentation (`tests/helpers/fake-saspay.ts`).

Le numéro **+221 77 133 14 82** est une référence de l'organisation. Il ne reçoit aucun don par le site : l'argent arrive sur le portefeuille du compte marchand SasPay, selon ses clés et ses réglages.

## 1. Moyens de paiement, par pays

| Moyen | Disponible chez SasPay | Devise | Proposé sur le site |
|---|---|---|---|
| Wave | Sénégal, Côte d'Ivoire | XOF | Oui, sous « Mobile Money » |
| Orange Money | Sénégal, Côte d'Ivoire, Mali, Burkina Faso, Cameroun (voir les réseaux ci-dessous), RD Congo. Guinée : indiqué inactif | XOF (ou monnaie locale) | Oui, sous « Mobile Money » |
| MTN Mobile Money | Côte d'Ivoire, Bénin, Guinée, Cameroun. **Pas au Sénégal** | XOF, XAF ou GNF | Oui, sous « Mobile Money » |
| Free Money, Wizall | Sénégal | XOF | Oui, sous « Mobile Money » |
| Carte Visa et Mastercard (via Stripe) | Monde entier | **USD seulement** | Oui |
| Cryptomonnaie | Monde entier | USD | Non (hors du cahier des charges) |
| **PayPal** | **Non** | — | **Masqué** (`paymentMethods.paypal = false`) |

Réseaux listés par SasPay : Sénégal `wave_sn`, `orange_sn`, `freemoney_sn`, `wizall_sn` (`e_money_sn` inactif) ; Côte d'Ivoire `moov_ci`, `mtn_ci`, `orange_ci`, `wave_ci` ; Mali `mobi_cash_ml`, `moov_ml`, `orange_ml` ; Guinée `mtn_gn` (`orange_gn` inactif) ; Burkina Faso `moov_bf`, `orange_bf` ; Bénin `celtiis_bj`, `moov_bj`, `mtn_bj` ; RD Congo `airtel_cd`, `orange_cd`, `vodacom_cd` ; Cameroun `mtn_cm` (`eu_mobile_cm` inactif). Guinée-Bissau et Gambie : absentes. Certains réseaux demandent un code reçu par SMS (Orange en Côte d'Ivoire et au Burkina Faso).

**Conséquences pour le site :**

- L'ancien site affichait des euros et PayPal. SasPay n'a ni l'un ni l'autre : le Mobile Money se paie en **francs CFA**, la carte en **dollars**.
- La page de paiement de SasPay propose elle-même les réseaux disponibles. Le site n'en choisit aucun : il indique seulement le Sénégal comme pays de départ.
- Une carte choisie sur la page de SasPay alors que le don a été ouvert en francs serait convertie en dollars par SasPay : le montant et la devise ne correspondraient plus, et le don passerait « à vérifier », sans reçu. La page de don demande donc de choisir « Carte bancaire » avant. **À vérifier avec le bac à sable.**
- Montant minimal : la documentation n'en donne pas. Le site impose 500 XOF et 2 USD (`donationLimits`, `src/constants/limits.ts`). Une source non officielle cite 200 XOF.

Couper un moyen : `paymentMethods` dans `src/constants/features.ts`, puis redéployer. Un moyen coupé disparaît de la page et le serveur le refuse.

## 2. Déroulement d'un don

1. La page envoie au serveur le moyen, le montant, le nom, l'adresse et la preuve anti-robot.
2. Le serveur calcule le montant, enregistre le don `pending` avec une référence `DON-…`, et ouvre une page de paiement (`POST /checkout-sessions/`).
3. La personne paie sur la page de SasPay. Aucune donnée de carte ne passe par PlanteleMonde, et le navigateur n'appelle jamais SasPay.
4. SasPay appelle `POST /api/webhooks/saspay`. La signature est vérifiée (401 sinon), puis le contenu est oublié : le serveur relit la transaction (`GET /payments/{id}/verify/`).
5. La base compare montant et devise, sous verrou (`settle_donation`). Égaux et `SUCCESS` : don `succeeded`, reçu numéroté, e-mail. Différents : `anomaly`, alerte à l'équipe, aucun reçu.
6. La page de retour affiche ce que la base dit. Tant que le don attend, le serveur interroge lui-même SasPay, au plus toutes les 5 secondes.

SasPay ne met pas notre référence dans le webhook. Le serveur retrouve le don en demandant l'état des pages de paiement récentes (`GET /checkout-sessions/{id}/status/`) : seule celle qui désigne la transaction fait foi.

SasPay ne renvoie la personne vers le site qu'**après un succès**. Après un échec, elle reste sur la page de SasPay, qui propose de réessayer.

## 3. Mettre en service

La page de don affiche « Les dons en ligne ouvrent bientôt » tant que les clés manquent.

### 3.1. Essais (bac à sable, sans argent)

1. Créer un compte sur <https://app.saspay.me>, et choisir **Sandbox** dans le menu. Aucune vérification d'identité n'est demandée.
2. Section **Développeur** : copier la clé secrète.
3. **Développeur > Webhooks** : créer un webhook vers `https://<adresse de préproduction>/api/webhooks/saspay`, événements `transaction.success`, `transaction.failed` et `transaction.cancelled`. Copier le secret : **il n'est montré qu'une fois**.
4. Sur la préproduction (Vercel, environnement *Preview*) : `SASPAY_SECRET_KEY`, `SASPAY_WEBHOOK_SECRET`, et `SASPAY_API_URL` vide (le bac à sable est la valeur par défaut). Redéployer.
5. Faire un don d'essai. En bac à sable, le dernier chiffre du numéro de téléphone décide : `0` succès, `1` échec, `2` solde insuffisant, `9` reste en attente.

### 3.2. Argent réel

1. Compte **Live** vérifié par SasPay. La documentation ne décrit la vérification que pour une entreprise ou une association enregistrée (numéros RCCM et IFU).
2. Vercel, environnement *Production* : `SASPAY_SECRET_KEY` et `SASPAY_WEBHOOK_SECRET` du compte Live, et `SASPAY_API_URL=https://api.saspay.me/api/v1`. **Redéployer** : la page de don est construite à l'avance.
3. Webhook Live vers `https://www.plantelemonde.com/api/webhooks/saspay`.
4. Faire un petit don réel, vérifier le reçu et le tableau de bord SasPay.

Sur le site en ligne, l'adresse d'essai est **refusée** : un paiement d'essai y donnerait un reçu sans argent. Une clé d'essai sur l'adresse réelle, ou l'inverse, ferme aussi les dons. La raison est écrite dans les journaux (`payments.misconfigured`).

Les reçus partent par e-mail avec Resend (`EMAIL_API_KEY`, `EMAIL_FROM`). Les alertes d'anomalie vont à `CONTACT_NOTIFICATION_TO`, sinon à l'adresse de contact du site, **qui ne reçoit encore aucun courrier** (`docs/PROGRESS.md`) : renseigner la variable.

## 4. Ce qui n'est pas fait

- **Remboursement** : l'API n'en propose aucun. Un remboursement se fait chez SasPay ; l'état `refunded` est posé à la main (`docs/RUNBOOK.md`, section 6).
- **Abonnements** : les tables les prévoient (`payment_kind`), le Prompt 22 les construira.
- **Arabe** : la page de don suit la langue d'aperçu existante ; le reçu par e-mail est en français et en anglais.
