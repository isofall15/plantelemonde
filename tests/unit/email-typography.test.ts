// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

import { findFrenchTypographyErrors } from "../../scripts/check-i18n.mjs";

// Les e-mails ne passent pas par les fichiers de traduction : `check:i18n` ne les voit pas.
// Leur français suit pourtant les mêmes règles que celui du site.

// Les adresses (liens signés) suivent la syntaxe des adresses, pas celle du français.
const errorsIn = (text: string) =>
  text
    .split("\n")
    .filter((line) => !line.startsWith("http"))
    .flatMap((line) => findFrenchTypographyErrors(line));

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("typographie française des e-mails", () => {
  it("le reçu d'un don", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://www.plantelemonde.com");
    // Le lien du reçu est signé avec une clé dérivée de la clé de service.
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://exemple.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "cle-publique");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "cle-de-service-d-essai");
    vi.stubEnv("IP_HASH_SALT", "y".repeat(32));
    const { receiptEmail } = await import("@/services/payments/emails");

    const email = receiptEmail({
      donorName: "Awa Diop",
      donorEmail: "awa@exemple.com",
      locale: "fr",
      txRef: "don_0123456789abcdef",
      amountMinor: 5000,
      currency: "XOF",
      number: 12,
      issuedAt: "2026-12-25T10:00:00Z",
    });

    const french = email.text.split("———")[0] ?? "";
    expect(french).toContain("Merci pour votre sponsoring");
    expect(errorsIn(french)).toEqual([]);
    expect(errorsIn(email.subject.split(" / ")[0] ?? "")).toEqual([]);
  });

  it("le rappel d'un abonnement", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://www.plantelemonde.com");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://exemple.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "cle-publique");
    const { reminderEmail } = await import("@/services/subscriptions/tasks");

    const email = reminderEmail({
      subscription_id: "11111111-1111-4111-8111-111111111111",
      shop_id: "22222222-2222-4222-8222-222222222222",
      shop_name: "Les graines d’Awa",
      email: "awa@exemple.com",
      locale: "fr",
      expires_at: "2027-01-01T10:00:00Z",
      kind: "week",
    });

    expect(email.text).toContain("abonnement");
    expect(errorsIn(email.subject)).toEqual([]);
    expect(errorsIn(email.text)).toEqual([]);
  });
});
