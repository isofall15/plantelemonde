import "server-only";

// La tâche du jour : mettre les statuts à jour, puis rappeler les échéances proches. Rien de ce
// qui est montré au public n'en dépend : une boutique échue disparaît à l'heure dite, même si la
// tâche ne tourne pas.

import { subscriptionPrice } from "@/constants/shops";
import { getPathname } from "@/i18n/pathname";
import { getEmailProvider, type Email, type EmailProvider } from "@/lib/email";
import { getPublicEnv } from "@/lib/env";
import { formatMoney } from "@/lib/payments/money";
import { logger } from "@/lib/security/logger";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { fromDatabase } from "@/services/plantations/errors";
import { refreshPublicShops } from "@/services/shops/refresh";

/** Au plus, en un passage. Le suivant prend le reste. */
const BATCH = 200;

export type Reminder = {
  subscription_id: string;
  shop_id: string;
  shop_name: string;
  email: string;
  locale: string;
  expires_at: string;
  kind: string;
};

const texts = {
  fr: {
    subject: (shop: string) => `Votre boutique «\u00a0${shop}\u00a0»\u00a0: abonnement à renouveler`,
    lines: (d: { shop: string; date: string; price: string; link: string }) => [
      "Bonjour,",
      "",
      `L’abonnement de votre boutique «\u00a0${d.shop}\u00a0» se termine le ${d.date}.`,
      "Sans renouvellement, la boutique ne sera plus visible. Rien n’est effacé, et rien n’est prélevé automatiquement.",
      "",
      `Renouveler pour un mois (${d.price})\u00a0:`,
      d.link,
      "",
      "Ensemble, reboisons le monde 🌍",
    ],
  },
  en: {
    subject: (shop: string) => `Your shop “${shop}”: subscription to renew`,
    lines: (d: { shop: string; date: string; price: string; link: string }) => [
      "Hello,",
      "",
      `The subscription of your shop “${d.shop}” ends on ${d.date}.`,
      "Without renewal the shop will no longer be visible. Nothing is deleted, and nothing is charged automatically.",
      "",
      `Renew for one month (${d.price}):`,
      d.link,
      "",
      "Together, let’s reforest the world 🌍",
    ],
  },
} as const;

export function reminderEmail(reminder: Reminder): Email {
  const locale = reminder.locale === "en" ? "en" : "fr";
  const link = new URL(
    getPathname({ href: { pathname: "/dashboard/boutiques/[id]", params: { id: reminder.shop_id } }, locale }),
    getPublicEnv().NEXT_PUBLIC_SITE_URL,
  ).toString();
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeStyle: "short", timeZone: "UTC" }).format(
    new Date(reminder.expires_at),
  );
  const { subject, lines } = texts[locale];

  return {
    to: reminder.email,
    subject: subject(reminder.shop_name),
    text: lines({
      shop: reminder.shop_name,
      date: `${date} (UTC)`,
      price: formatMoney(subscriptionPrice.amountMinor, subscriptionPrice.currency, locale),
      link,
    }).join("\n"),
  };
}

/** Chaque rappel est réservé en base avant de partir : deux passages n'écrivent pas deux fois. */
export async function sendRenewalReminders(provider: EmailProvider | null = getEmailProvider()) {
  const outcome = { sent: 0, failed: 0 };
  if (!provider) {
    logger.warn("subscription.reminders_not_configured");
    return outcome;
  }
  const admin = createAdminSupabase();
  const due = await admin.rpc("due_subscription_reminders", { p_limit: BATCH });
  if (due.error) throw fromDatabase(due.error);

  for (const reminder of due.data) {
    const column = reminder.kind === "day" ? "reminded_day_at" : "reminded_week_at";
    const claimed = await admin
      .from("shop_subscriptions")
      .update(column === "reminded_day_at" ? { reminded_day_at: new Date().toISOString() } : { reminded_week_at: new Date().toISOString() })
      .eq("id", reminder.subscription_id)
      .is(column, null)
      .select("id");
    if (claimed.error) throw fromDatabase(claimed.error);
    if (claimed.data.length === 0) continue;

    try {
      await provider.send(reminderEmail(reminder));
      outcome.sent += 1;
    } catch (error) {
      // La réservation est rendue : le passage suivant réessaiera.
      logger.error("subscription.reminder_failed", { error });
      outcome.failed += 1;
      await admin
        .from("shop_subscriptions")
        .update(column === "reminded_day_at" ? { reminded_day_at: null } : { reminded_week_at: null })
        .eq("id", reminder.subscription_id);
    }
  }
  return outcome;
}

export async function runSubscriptionTasks(provider: EmailProvider | null = getEmailProvider()) {
  const expired = await createAdminSupabase().rpc("expire_subscriptions");
  if (expired.error) throw fromDatabase(expired.error);
  const suspended = expired.data;
  if (suspended > 0) refreshPublicShops();

  return { suspended, ...(await sendRenewalReminders(provider)) };
}
