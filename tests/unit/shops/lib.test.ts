// @vitest-environment node
// Les règles des boutiques qui ne demandent ni base ni réseau : périodes, états, contacts,
// numéros, saisie, et les secrets de la tâche planifiée.
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { shopLimits, subscriptionPrice } from "@/constants/shops";
import { processLogo } from "@/lib/images/process";
import { randomReference } from "@/lib/payments/reference";
import { isScheduledCall } from "@/lib/security/cron";
import { AppError } from "@/lib/security/errors";
import { telUrl, whatsappUrl } from "@/lib/shops/contact";
import { addMonth, nextPeriod, shopState } from "@/lib/shops/period";
import { dialCodeOf, splitPhone, toE164 } from "@/lib/shops/phone";
import { shopFormSchema, shopPageSchema, subscriptionReference } from "@/lib/validations/shop";

const at = (iso: string) => new Date(iso);
const days = (count: number) => new Date(at("2026-12-24T12:00:00Z").getTime() + count * 86_400_000);
const now = days(0);

describe("le prix", () => {
  it("est de 5 € au taux fixe, en francs CFA entiers", () => {
    expect(subscriptionPrice).toMatchObject({ euroMinor: 500, currency: "XOF" });
    expect(subscriptionPrice.amountMinor / 100).toBe(Math.round(5 * 655.957));
  });
});

describe("un mois", () => {
  it.each([
    ["2026-01-15T10:30:00.000Z", "2026-02-15T10:30:00.000Z"],
    ["2026-01-31T00:00:00.000Z", "2026-02-28T00:00:00.000Z"],
    ["2028-01-31T00:00:00.000Z", "2028-02-29T00:00:00.000Z"],
    ["2026-12-15T23:59:59.999Z", "2027-01-15T23:59:59.999Z"],
  ])("%s donne %s", (from, expected) => {
    expect(addMonth(at(from)).toISOString()).toBe(expected);
  });

  it("commence à la fin de la période en cours, ou maintenant", () => {
    expect(nextPeriod(now, days(10)).start).toEqual(days(10));
    expect(nextPeriod(now, days(-10)).start).toEqual(now);
    expect(nextPeriod(now, null)).toEqual({ start: now, end: addMonth(now) });
  });
});

describe("ce que l'écran dit d'une boutique", () => {
  const state = (
    paidUntil: Date | null,
    status: "draft" | "active" | "suspended" | "closed" = "active",
    suspensionReason: "expired" | "moderation" | null = null,
  ) => shopState({ status, suspensionReason, paidUntil }, now);

  it.each([
    ["sans paiement", state(null, "draft"), "draft"],
    ["payée pour longtemps", state(days(20)), "active"],
    ["à sept jours de la fin", state(days(7)), "expiring"],
    ["échue mais pas encore suspendue", state(days(-1)), "expired"],
    ["suspendue faute de paiement puis repayée", state(days(20), "suspended", "expired"), "active"],
    ["suspendue par la modération, même payée", state(days(20), "suspended", "moderation"), "moderated"],
    ["fermée", state(days(20), "closed"), "closed"],
  ])("%s", (_label, actual, expected) => {
    expect(actual).toBe(expected);
  });
});

describe("les liens de contact", () => {
  it("appellent le numéro et ouvrent WhatsApp avec un message encodé", () => {
    expect(telUrl("+221771234567")).toBe("tel:+221771234567");
    expect(whatsappUrl("+221771234567", "Bonjour « Awa » & co")).toBe(
      "https://wa.me/221771234567?text=Bonjour%20%C2%AB%20Awa%20%C2%BB%20%26%20co",
    );
  });

  it.each(["771234567", "+221 77 123 45 67", "javascript:alert(1)", "+0123456789", ""])("ne font rien de %j", (phone) => {
    expect(telUrl(phone)).toBeNull();
    expect(whatsappUrl(phone, "x")).toBeNull();
  });
});

describe("le numéro de téléphone", () => {
  it.each([
    ["+221", "77 123 45 67", "+221771234567"],
    ["+221", "77-123-45-67", "+221771234567"],
    ["+33", "06 12 34 56 78", "+33612345678"],
    ["+1", "(202) 555-0143", "+12025550143"],
  ])("%s %s devient %s", (dialCode, local, expected) => {
    expect(toE164(dialCode, local)).toBe(expected);
  });

  it.each([
    ["+221", "12 34"],
    ["+221", "771234567890"],
    ["+221", "77 abc"],
    ["221", "771234567"],
    ["+999", "771234567"],
  ])("refuse %s %s", (dialCode, local) => {
    expect(toE164(dialCode, local)).toBeNull();
  });

  it("donne l'indicatif d'un pays, et sépare un numéro enregistré", () => {
    expect(dialCodeOf("SN")).toBe("+221");
    expect(dialCodeOf("AQ")).toBeNull();
    expect(splitPhone("+221771234567")).toEqual({ dialCode: "+221", local: "771234567" });
    expect(splitPhone("rien")).toBeNull();
  });
});

describe("la saisie d'une boutique", () => {
  const valid = {
    name: "  Pépinière  ",
    address: "Marché central",
    countryCode: "SN",
    city: "Diannah",
    dialCode: "+221",
    phone: "77 123 45 67",
    description: "Plants\nCompost",
  };
  const errorsOf = (changes: Partial<typeof valid>) => {
    const result = shopFormSchema.safeParse({ ...valid, ...changes });
    return result.success ? [] : result.error.issues.map((issue) => `${issue.path.join(".")}:${issue.message}`);
  };

  it("nettoie les textes et garde les retours à la ligne de la description", () => {
    expect(shopFormSchema.parse(valid)).toMatchObject({ name: "Pépinière", description: "Plants\nCompost" });
  });

  it.each([
    [{ name: "" }, "name:required"],
    [{ name: "A" }, "name:tooShort"],
    [{ name: "a".repeat(shopLimits.nameMax + 1) }, "name:tooLong"],
    [{ countryCode: "" }, "countryCode:required"],
    [{ city: " — " }, "city:required"],
    [{ dialCode: "" }, "dialCode:required"],
    [{ phone: " " }, "phone:required"],
    [{ phone: "appelez-moi" }, "phone:phoneInvalid"],
    [{ description: "" }, "description:required"],
    [{ description: "a".repeat(shopLimits.descriptionMax + 1) }, "description:tooLong"],
  ])("signale %j", (changes, expected) => {
    expect(errorsOf(changes)).toContain(expected);
  });

  it("lit la page de l'historique, et revient à la première quand elle n'a pas de sens", () => {
    expect(shopPageSchema.parse({ page: "3" })).toEqual({ page: 3 });
    for (const page of [undefined, "0", "-1", "abc", "1001"]) expect(shopPageSchema.parse({ page })).toEqual({ page: 1 });
  });
});

describe("le logo", () => {
  const picture = (width: number, height: number) =>
    sharp({ create: { width, height, channels: 4, background: { r: 30, g: 130, b: 50, alpha: 0.5 } } })
      .png()
      .toBuffer();

  it("devient un carré WebP sans transparence, l'image entière au milieu", async () => {
    const logo = await processLogo(await picture(900, 300));

    const { format, width, height, hasAlpha } = await sharp(logo).metadata();
    expect({ format, width, height, hasAlpha }).toEqual({ format: "webp", width: 512, height: 512, hasAlpha: false });
    // Un coin, hors de l'image, est blanc.
    const corner = await sharp(logo).extract({ left: 0, top: 0, width: 1, height: 1 }).raw().toBuffer();
    expect([...corner]).toEqual([255, 255, 255]);
  });

  it("refuse ce qui n'est pas une image, ou trop lourd", async () => {
    await expect(processLogo(new TextEncoder().encode("<svg/>"))).rejects.toBeInstanceOf(AppError);
    await expect(processLogo(new Uint8Array(shopLimits.logoMaxBytes + 1))).rejects.toBeInstanceOf(AppError);
  });
});

describe("les références et la tâche planifiée", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "http://localhost:3000");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "cle-de-test");
    vi.stubEnv("IP_HASH_SALT", "sel-de-test-unitaire");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("tire des références distinctes, au format attendu", () => {
    const first = randomReference("SUB");
    expect(subscriptionReference.safeParse(first).success).toBe(true);
    expect(randomReference("SUB")).not.toBe(first);
    expect(randomReference("DON")).toMatch(/^DON-[A-Z0-9]{16}$/);
  });

  const call = (authorization?: string) => isScheduledCall(new Headers(authorization ? { authorization } : {}));

  it("n'accepte que le secret complet", () => {
    vi.stubEnv("CRON_SECRET", "secret-de-tache-planifiee");
    expect(call("Bearer secret-de-tache-planifiee")).toBe(true);
    for (const authorization of [undefined, "Bearer secret", "secret-de-tache-planifiee", "Basic secret-de-tache-planifiee"]) {
      expect(call(authorization), String(authorization)).toBe(false);
    }
  });

  it.each(["", "trop-court"])("ferme tout quand le secret est %j", (secret) => {
    vi.stubEnv("CRON_SECRET", secret);
    expect(call(`Bearer ${secret}`)).toBe(false);
  });
});
