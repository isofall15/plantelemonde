import "server-only";

// Le reçu envoyé au donateur, en français et en anglais, et l'alerte à l'équipe quand un paiement
// ne correspond pas au don. Texte brut : rien de ce qu'a saisi une personne n'est interprété.

import { CONTACT } from "@/constants/site";
import { getEmailProvider, type Email, type EmailProvider } from "@/lib/email";
import { getServerEnv } from "@/lib/env.server";
import { formatMoney, formatReceiptNumber } from "@/lib/payments/money";
import { logger } from "@/lib/security/logger";
import { createAdminSupabase } from "@/lib/supabase/admin";

import { donationLink } from "./create";

export type ReceiptDetails = {
  donorName: string;
  donorEmail: string;
  locale: string;
  txRef: string;
  amountMinor: number;
  currency: string;
  number: number;
  issuedAt: string;
};

const texts = {
  fr: {
    subject: (number: string) => `Votre reçu ${number}`,
    lines: (d: { name: string; number: string; date: string; amount: string; ref: string; link: string }) => [
      `Bonjour ${d.name},`,
      "",
      "Merci pour votre sponsoring à PlanteleMonde. Voici votre reçu électronique.",
      "",
      `Reçu n°\u00a0: ${d.number}`,
      `Date\u00a0: ${d.date}`,
      `Montant\u00a0: ${d.amount}`,
      `Référence\u00a0: ${d.ref}`,
      "",
      "Voir et imprimer votre reçu (lien valable 30\u00a0jours)\u00a0:",
      d.link,
      "",
      "Votre sponsoring nous aide à financer la plantation d’arbres et le développement de notre communauté verte.",
      "",
      "Ensemble, reboisons le monde 🌍",
    ],
  },
  en: {
    subject: (number: string) => `Your receipt ${number}`,
    lines: (d: { name: string; number: string; date: string; amount: string; ref: string; link: string }) => [
      `Hello ${d.name},`,
      "",
      "Thank you for your sponsorship of PlanteleMonde. Here is your electronic receipt.",
      "",
      `Receipt no.: ${d.number}`,
      `Date: ${d.date}`,
      `Amount: ${d.amount}`,
      `Reference: ${d.ref}`,
      "",
      "View and print your receipt (link valid for 30 days):",
      d.link,
      "",
      "Your sponsorship helps us fund tree planting and grow our green community.",
      "",
      "Together, let’s reforest the world 🌍",
    ],
  },
} as const;

/** Les deux langues dans le même message, celle du donateur d'abord. */
export function receiptEmail(details: ReceiptDetails): Email {
  const order = details.locale === "en" ? (["en", "fr"] as const) : (["fr", "en"] as const);
  const number = formatReceiptNumber(details.number, details.issuedAt);

  const blocks = order.map((locale) =>
    texts[locale]
      .lines({
        name: details.donorName,
        number,
        date: new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" }).format(new Date(details.issuedAt)),
        amount: formatMoney(details.amountMinor, details.currency, locale),
        ref: details.txRef,
        link: donationLink("/sponsoring/recu", locale, details.txRef),
      })
      .join("\n"),
  );

  return {
    to: details.donorEmail,
    subject: `${texts[order[0]].subject(number)} / ${texts[order[1]].subject(number)} — PlanteleMonde`,
    text: `${blocks.join("\n\n———\n\n")}\n\nPlanteleMonde — ${CONTACT.email} — ${CONTACT.phone}`,
    replyTo: CONTACT.email,
  };
}

/**
 * Envoie le reçu une seule fois : l'envoi est d'abord réservé en base. S'il échoue, la réservation
 * est rendue et la fonction répond `false` : un nouvel appel du webhook réessaiera.
 */
export async function sendReceipt(donationId: string, provider: EmailProvider | null = getEmailProvider()) {
  // Sans service d'e-mail, réessayer ne servirait à rien : le reçu se lit sur le site.
  if (!provider) {
    logger.warn("donation.receipt_email_not_configured");
    return true;
  }
  const admin = createAdminSupabase();
  const claimed = await admin
    .from("receipts")
    .update({ emailed_at: new Date().toISOString() })
    .eq("donation_id", donationId)
    .is("emailed_at", null)
    .select("number, issued_at, donations!inner(donor_name, donor_email, locale, tx_ref, amount_minor, currency)")
    .maybeSingle();
  if (claimed.error) {
    logger.error("donation.receipt_email_claim_failed", { error: claimed.error });
    return false;
  }
  // Déjà envoyé, ou en train de l'être.
  if (!claimed.data) return true;

  const { number, issued_at: issuedAt, donations: donation } = claimed.data;
  try {
    await provider.send(
      receiptEmail({
        donorName: donation.donor_name,
        donorEmail: donation.donor_email,
        locale: donation.locale,
        txRef: donation.tx_ref,
        amountMinor: donation.amount_minor,
        currency: donation.currency,
        number,
        issuedAt,
      }),
    );
    return true;
  } catch (error) {
    logger.error("donation.receipt_email_failed", { error });
    await admin.from("receipts").update({ emailed_at: null }).eq("donation_id", donationId);
    return false;
  }
}

/** Ce qui distingue l'alerte d'un don de celle d'un abonnement. */
const alertTexts = {
  donation: { tag: "[Sponsoring]", consequence: "Aucun reçu n’a été émis pour ce paiement." },
  subscription: { tag: "[Boutiques]", consequence: "Aucun mois n’a été ajouté pour ce paiement." },
} as const;

/** Prévient l'équipe d'un paiement à regarder. Aucune donnée de la personne qui a payé. */
export async function alertTeam(
  details: { kind: keyof typeof alertTexts; txRef: string; reason: string; expected: string; received: string },
  provider: EmailProvider | null = getEmailProvider(),
) {
  logger.error(`${details.kind}.alert`, details);
  const { tag, consequence } = alertTexts[details.kind];
  if (!provider) return;
  try {
    await provider.send({
      to: getServerEnv().CONTACT_NOTIFICATION_TO ?? CONTACT.email,
      subject: `${tag} Paiement à vérifier : ${details.txRef}`,
      text: [
        `Référence : ${details.txRef}`,
        `Motif : ${details.reason}`,
        `Attendu : ${details.expected}`,
        `Reçu : ${details.received}`,
        "",
        `Comparez avec le tableau de bord SasPay (voir docs/RUNBOOK.md). ${consequence}`,
      ].join("\n"),
    });
  } catch (error) {
    logger.error(`${details.kind}.alert_email_failed`, { error });
  }
}
