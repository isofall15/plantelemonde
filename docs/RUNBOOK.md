# Incidents courants

## 1. Contacts et responsabilités

Public : plantelemonde@gmail.com, +221 77 133 14 82.

| Rôle | Responsable | Ce qu'il décide et fait |
|---|---|---|
| Responsable du site (superadministrateur) | Ismaila FALL | Publication, rôles, suspensions d'administrateurs, restauration d'une sauvegarde, dépenses |
| Responsable technique | Ismaila FALL | Vercel, Supabase, Cloudflare, Resend, domaine, sauvegardes, journaux |
| Modération (au moins deux personnes) | Ismaila FALL, Ibrahima FALL | File des déclarations, retrait des publications frauduleuses, réponse aux planteurs |
| Messages de contact | Ismaila FALL | Lecture de `contact_messages`, réponse sous quelques jours |

Les accès (Vercel, Supabase, GitHub, registraire, Cloudflare, Resend) sont à **deux personnes au moins**, avec la double authentification, et leurs codes de secours dans un gestionnaire de mots de passe. Seconde personne : **Ibrahima FALL** ; au 26 décembre 2026, ses accès restent à ouvrir. Chez Vercel, une seconde personne demande l’offre Pro, et le nom de domaine y est rattaché.

## 2. Par où commencer

1. **Noter** l'heure, ce qui est vu, par qui, sur quelle page.
2. **Regarder les journaux** : Vercel > Logs. Chaque erreur de l'API porte un `requestId`, aussi renvoyé à la personne. Supabase > Logs pour la base et l'authentification.
3. **Vérifier les services** : [status.supabase.com](https://status.supabase.com), [vercel-status.com](https://www.vercel-status.com), [cloudflarestatus.com](https://www.cloudflarestatus.com).
4. Si une publication récente en est la cause : Vercel > Deployments, choisir la précédente, **Promote to Production** (voir `docs/RELEASE_CHECKLIST.md`, retour arrière). La base, elle, ne revient pas en arrière.

Sur l'offre gratuite, Supabase met un projet en pause après une semaine sans activité : le site affiche alors des erreurs partout. Le relancer depuis le tableau de bord.

## 3. Le compteur ou les statistiques sont faux

**Ce qu'on voit.** Le total, un pays ou un continent ne correspond pas au nombre d'arbres approuvés.

**D'abord attendre une minute** : les pages publiques sont mises en cache et se rafraîchissent d'elles-mêmes.

**Vérifier**, dans l'éditeur SQL de Supabase :

```sql
select (select approved_count from public.stats_global) as compteur,
       (select count(*) from public.plantations where status = 'approved') as arbres_approuves;
```

**Corriger** : recalcule tous les compteurs à partir des arbres. Sans risque, on peut le relancer.

```sql
select public.rebuild_stats();
```

La table des plantations est bloquée en écriture le temps du calcul (quelques secondes). Si l'écart revient, c'est un défaut à corriger : noter quelle action le précède, et ouvrir un ticket.

## 4. Un compte suspendu à tort

1. Administration > **Comptes**, chercher le nom ou l'adresse e-mail exacte.
2. Ouvrir le compte, **Réactiver ce compte**, écrire le motif. L'action entre au journal.
3. La personne se reconnecte : ses sessions ont été fermées à la suspension. Ses arbres sont toujours là ; son nom et ses photos réapparaissent sous une minute.
4. La prévenir.

Seul un superadministrateur réactive un administrateur. Pour savoir qui a suspendu et pourquoi :

```sql
select created_at, actor_id, action, metadata
  from public.audit_logs
 where entity_id = '<identifiant du compte>' and action like 'account.%'
 order by created_at desc;
```

## 5. Un arbre gardé sur le téléphone ne part pas

Les arbres déclarés sans réseau attendent **dans le téléphone de la personne** (20 au plus), pas sur le serveur : personne d'autre ne peut les voir ni les envoyer. Ils partent au retour du réseau, le site étant ouvert.

Dans **Mon espace**, « Gardés sur ce téléphone », chaque arbre dit où il en est :

| Affiché | Ce que la personne fait |
|---|---|
| En attente | Rien : ouvrir le site avec du réseau |
| Se reconnecter | Se connecter **avec le même compte** ; l'arbre part tout seul |
| À corriger | Le message dit quoi (information ou photo refusée) : supprimer cet arbre, puis le déclarer à nouveau. Compte suspendu : voir section 4 |
| Envoi arrêté | Après 8 essais sans réponse : toucher « Réessayer » quand le réseau est bon |

**Attention :** vider les données du navigateur, ou désinstaller l'application, efface les arbres en attente. Ne jamais le conseiller avant qu'ils soient partis.

Si beaucoup de personnes sont bloquées en même temps, l'envoi est refusé côté serveur : chercher `POST /api/plantations` dans les journaux Vercel. Un même arbre n'est jamais créé deux fois, même envoyé plusieurs fois.

## 6. Un paiement bloqué

Tant que les clés SasPay ne sont pas posées, la page « Sponsoriser un arbre » dit que le sponsoring ouvre bientôt : toute demande d'argent faite par le site est alors fausse. Mise en service : `docs/PAYMENTS.md`, section 3.

**Retrouver le don.** Demander la référence `DON-…` (elle est dans l'adresse de retour et sur le reçu), puis, dans l'éditeur SQL de Supabase :

```sql
select d.status, d.amount_minor / 100 as montant, d.currency, d.created_at,
       t.status as transaction, t.provider_transaction_id, t.confirmed_amount_minor / 100 as recu, t.method
from public.donations d join public.payment_transactions t on t.donation_id = d.id
where d.tx_ref = 'DON-…';
```

Les événements sont aussi dans le journal d'audit (`donation.*`, `payment.unknown_transaction`).

| État | Que faire |
|---|---|
| `pending` | Regarder le tableau de bord SasPay. Payé là-bas : vérifier les journaux Vercel (`POST /api/webhooks/saspay` : 401 = mauvais secret, 503 = SasPay, clés ou e-mail). SasPay représente un événement refusé pendant deux heures ; ensuite, demander au donateur de rouvrir la page où il est revenu après avoir payé (`…/don/retour?ref=…&t=…`), ce qui relance la vérification. |
| `failed` | Aucun argent n'a été reçu. Le donateur peut recommencer. |
| `anomaly` | Argent reçu d'un autre montant ou dans une autre devise. Comparer avec SasPay, contacter le donateur, rembourser chez SasPay ou enregistrer le don à la main après accord. |
| `succeeded`, mais second paiement signalé | Rembourser le paiement en trop chez SasPay. |
| Paiement chez SasPay sans don | `payment.unknown_transaction` dans le journal : le rapprocher par montant et heure. |

**Rembourser** se fait chez SasPay (l'API ne le permet pas), puis noter le don :

```sql
update public.donations set status = 'refunded' where tx_ref = 'DON-…' and status = 'succeeded';
```

**Reçu resté sans e-mail** (`emailed_at` vide dans `receipts`) : au-delà de deux heures, il ne repart plus seul. Le donateur le lit dans « Mes dons » ou par son lien ; lui écrire depuis la boîte de l'équipe.

**Changer une clé qui a fuité :** « Changer le secret » (webhook) ou nouvelle clé chez SasPay, puis Vercel et redéploiement.

## 7. Personne ne reçoit son code par e-mail

1. Vérifier l'envoi chez Resend (Logs) : adresse refusée, domaine non vérifié, quota atteint.
2. Vérifier **Authentication > Rate Limits** dans Supabase : la limite d'e-mails par heure est commune à tous les visiteurs.
3. Vérifier le SMTP (`docs/SUPABASE_SETUP.md`, 7.2).

## 8. Personne ne peut s'inscrire ni se connecter

Le plus souvent, Turnstile : clés absentes ou de deux widgets différents entre Vercel et Supabase, ou domaine non inscrit sur le widget. Les journaux portent alors `turnstile.not_configured`, `turnstile.unreachable` ou `turnstile.service_error`. Sans vérification possible, le site refuse : c'est voulu.

## 9. Une publication frauduleuse est en ligne

Administration > ouvrir la déclaration > **Supprimer la publication**, avec un motif : la photo quitte le bucket public, les compteurs suivent et la personne est prévenue. La suppression est définitive. En cas de doute, **Signaler** d'abord : l'arbre quitte le public sans être effacé.

## 10. Une clé a fuité

1. La remplacer **immédiatement** chez son fournisseur (Supabase, Cloudflare, Resend, saspay).
2. Mettre la nouvelle valeur dans Vercel, puis redéployer.
3. `IP_HASH_SALT` peut changer sans dommage : les compteurs d'essais repartent de zéro.
4. Regarder `audit_logs` et les journaux depuis la date possible de la fuite.
5. Une clé parue dans Git reste dans l'historique : la remplacer suffit, effacer l'historique ne suffit pas.

## 11. Des données ont été perdues

Ne rien écrire de plus. Suivre `docs/BACKUP_RESTORE.md`, section 4, sur un projet neuf d'abord.

## 12. Les boutiques

**Un abonnement payé, une boutique toujours fermée.** Demander la référence `SUB-…` (elle est dans l'adresse de retour), puis :

```sql
select s.name, s.status, s.suspension_reason, b.status as abonnement, b.expires_at,
       t.status as transaction, t.provider_transaction_id, t.confirmed_amount_minor / 100 as recu
from public.shop_subscriptions b
join public.shops s on s.id = b.shop_id
join public.payment_transactions t on t.subscription_id = b.id
where b.tx_ref = 'SUB-…';
```

`pending` : comme un don en attente (section 6) ; rouvrir l'adresse de retour relance la vérification. `anomaly` : argent reçu qui ne correspond pas, ou boutique fermée ; rembourser chez SasPay ou s'accorder avec le vendeur.

**Suspendre ou rétablir une boutique :** **Administration > Boutiques**. À défaut, dans l'éditeur SQL de Supabase, avec l'identifiant d'un modérateur ou d'un administrateur, et celui de la boutique (dans l'adresse de sa page) :

```sql
select public.moderate_shop('ID-DE-LA-PERSONNE', 'ID-DE-LA-BOUTIQUE', true);   -- suspendre
select public.moderate_shop('ID-DE-LA-PERSONNE', 'ID-DE-LA-BOUTIQUE', false);  -- rétablir
```

La page publique suit en une minute au plus.

**La tâche du jour ne passe pas** (aucun rappel reçu) : Vercel, **Observability > Schedules**, onglet **Cron Jobs**, puis les journaux de `GET /api/cron/subscriptions`. 401 : `CRON_SECRET` absente ou trop courte (16 caractères au moins) ; redéployer après l'avoir ajoutée. `subscription.reminders_not_configured` : `EMAIL_API_KEY` ou `EMAIL_FROM` manque. Un envoi en échec est réessayé au passage suivant.

## 13. Les produits

**Un produit signalé** arrive dans **Administration > Signalements**. « Masquer » le suspend (il reste chez le vendeur, invisible du public) ; « Supprimer » le refuse et efface ses photos ; « Avertir » prévient seulement ; « Classer sans suite » ferme le signalement.

**Rétablir un produit suspendu :** **Administration > Produits**. À défaut, dans l'éditeur SQL de Supabase, avec l'identifiant d'un modérateur ou d'un administrateur, et celui du produit (dans l'adresse de sa fiche) :

```sql
select public.moderate_product('ID-DE-LA-PERSONNE', 'ID-DU-PRODUIT', false);  -- rétablir
select public.moderate_product('ID-DE-LA-PERSONNE', 'ID-DU-PRODUIT', true);   -- suspendre
```

**Un vendeur ne voit plus ses produits en ligne :** son abonnement a expiré (section 12). Ils reviennent dès qu'il paie.

**Retirer la marketplace du site :** `features.marketplace` à `false` dans `src/constants/features.ts`, puis redéployer. Les données restent en base.

## 14. L'administration

**Mise en ligne du Prompt 24 :** faite le 2026-12-25. La migration `20261225090000_administration_complete.sql` a été appliquée à la production après une sauvegarde (`docs/BACKUP_RESTORE.md`), avant la fusion.

**Fermer une fonction tout de suite** (abus, panne chez un prestataire) : **Administration > Réglages** : dons, boutiques, commentaires, messagerie. L'effet est visible en trente secondes au plus, sans redéploiement.

**Rétablir un produit ou une boutique suspendus :** **Administration > Produits** ou **Boutiques**.

**Savoir qui a fait quoi :** **Administration > Journal**, par action, par adresse de la personne et par date.

**Noter un remboursement :** faites-le d'abord chez SasPay, puis **Administration > Finances > Paiements** (ou **Anomalies**) avec la référence donnée par le prestataire.

**« Confirmez avec votre mot de passe » revient sans cesse :** la confirmation vaut dix minutes et pour le seul navigateur où elle a été faite. Après plusieurs essais ratés, attendre quinze minutes.

## 15. La surveillance du matin signale un échec

Chaque matin, GitHub Actions (« Surveillance du site ») parcourt le site en ligne en lecture seule : rien n'est créé ni modifié. Un échec arrive par le courrier habituel de GitHub.

1. Ouvrir l'exécution en échec (GitHub > **Actions** > **Surveillance du site**) : le nom de l'essai dit quelle page ou quelle réponse manque.
2. Ouvrir la page soi-même. Si elle répond, relancer à la main (**Run workflow**) : une coupure passagère ne se reproduit pas.
3. Si l'échec persiste, suivre la section 2.

La surveillance s'arrête d'elle-même après soixante jours sans aucun commit : la réactiver dans l'onglet **Actions**. Elle ne remplace pas la lecture des journaux de Vercel et de Supabase, à faire chaque semaine.

## 16. Une page manque dans les moteurs de recherche, ou un partage n'a pas d'image

- **Plan du site :** `/sitemap.xml` pour les pages, les actualités et les planteurs ; `/catalogue/sitemap/0.xml` pour les boutiques et les produits en ligne. `/robots.txt` cite les deux. Ils sont recalculés chaque heure : une boutique ou un produit suspendu en sort de lui-même.
- **Image de partage :** `/api/og/article/<adresse de l'actualité>` ou `/api/og/shop/<identifiant>`. Un titre en écriture non latine reçoit l'image générale du site. Les réseaux sociaux gardent une image en mémoire plusieurs jours.
- **Une page privée trouvée dans un moteur :** ne doit pas arriver. Noter son adresse, demander sa suppression dans la console du moteur, et corriger avant toute autre chose.

## 17. La page « Visites » reste vide ou paraît fausse

- **Vide après la mise en ligne :** vérifier que la migration `20261227100000_statistiques_de_visite.sql` est appliquée à la base de production, puis ouvrir une page publique et recharger **Administration > Visites**. Les visites d’avant la mise en ligne n’existent pas.
- **Ses propres essais ne comptent pas :** un navigateur qui demande de ne pas être suivi, l’administration et l’espace personnel ne sont pas comptés. Une page rechargée compte une page vue, mais pas un nouveau visiteur le même jour.
- **Chiffres gonflés d’un coup :** chercher `POST /api/visits` dans les journaux de Vercel. Les totaux d’un jour s’effacent dans l’éditeur SQL : `delete from public.visit_counts where day = 'AAAA-MM-JJ';`
