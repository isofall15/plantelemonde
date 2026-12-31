// Les pages des dons : leurs métadonnées, ce qu'elles lisent de l'adresse, et qui peut les voir.
import { beforeEach, describe, expect, it, vi } from "vitest";

import * as DonationsPage from "@/app/[locale]/(dashboard)/dashboard/sponsoring/page";
import * as DonatePage from "@/app/[locale]/sponsoring/page";
import * as ReceiptPage from "@/app/[locale]/sponsoring/recu/page";
import * as ReturnPage from "@/app/[locale]/sponsoring/retour/page";

import { messages } from "../helpers/render-with-intl";
import { seoFields } from "../helpers/seo";

const guardPage = vi.hoisted(() => vi.fn(async () => ({ id: "awa" })));
const currentUser = vi.hoisted(() => vi.fn());
const open = vi.hoisted(() => vi.fn(() => true));
const service = vi.hoisted(() => ({ followDonation: vi.fn(), readDonation: vi.fn(), listMyDonations: vi.fn() }));

vi.mock("@/lib/auth/page-guard", () => ({ guardPage }));
vi.mock("@/lib/auth/current-user", () => ({ getCurrentUser: currentUser }));
vi.mock("@/services/payments/create", () => ({ donationsOpen: open }));
vi.mock("@/services/payments/read", () => service);
vi.mock("@/components/donate/donate-screen", () => ({ DonateScreen: () => null }));
vi.mock("@/components/donate/result-screen", () => ({ ResultScreen: () => null }));
vi.mock("@/components/donate/receipt-screen", () => ({ ReceiptScreen: () => null }));
vi.mock("@/components/dashboard/donations-screen", () => ({ DonationsScreen: () => null }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  redirect: () => {},
  permanentRedirect: () => {},
}));
const request = vi.hoisted(() => ({ locale: "fr" }));
vi.mock("next-intl/server", async () => {
  const { createTranslator } = await import("next-intl");
  const all = (await import("../helpers/render-with-intl")).messages;
  return {
    setRequestLocale: (locale: string) => {
      request.locale = locale;
    },
    getTranslations: async (options: string | { locale?: "fr" | "en"; namespace?: string }) => {
      const locale = (typeof options === "string" ? request.locale : (options.locale ?? request.locale)) as "fr" | "en";
      const namespace = typeof options === "string" ? options : options.namespace;
      return createTranslator({ locale, messages: all[locale], namespace: namespace as never });
    },
  };
});

const ref = "DON-AAAAAAAAAAAAAAAA";
const props = (locale: "fr" | "en", query: Record<string, string> = {}) => ({
  params: Promise.resolve({ locale }),
  searchParams: Promise.resolve(query),
});
type Element = { props: Record<string, unknown> };
const run = async (page: unknown, given: ReturnType<typeof props>) =>
  (await (page as (input: unknown) => Promise<Element>)(given)).props;

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://www.plantelemonde.com");
  currentUser.mockResolvedValue(null);
  open.mockReturnValue(true);
});

describe("la page de don", () => {
  it.each(["fr", "en"] as const)("a ses métadonnées, en %s", async (locale) => {
    const { title, description } = messages[locale].pages.donate;

    expect(await DonatePage.generateMetadata(props(locale) as never)).toEqual({
      title,
      description,
      ...seoFields({ locale, paths: { fr: "/fr/sponsoring", en: "/en/sponsor" }, title, description }),
    });
  });

  it("ouvre le formulaire selon la configuration du serveur", async () => {
    expect(await run(DonatePage.default, props("fr"))).toEqual({ open: true });
    open.mockReturnValue(false);
    expect(await run(DonatePage.default, props("fr"))).toEqual({ open: false });
  });
});

describe("la page de retour", () => {
  it("ne lit de l'adresse que la référence et le jeton : « status » n'a aucun effet", async () => {
    service.followDonation.mockResolvedValue({ txRef: ref, status: "pending" });

    const shown = await run(ReturnPage.default, props("fr", { ref, t: "jeton", status: "succeeded", amount: "1" }));

    expect(service.followDonation).toHaveBeenCalledWith({ txRef: ref, token: "jeton", userId: null }, expect.any(Headers));
    expect(shown).toEqual({ donation: { txRef: ref, status: "pending" }, token: "jeton" });
  });

  it("ne cherche rien pour une adresse mal formée", async () => {
    const shown = await run(ReturnPage.default, props("fr", { ref: "n'importe quoi" }));

    expect(shown).toEqual({ donation: null, token: undefined });
    expect(service.followDonation).not.toHaveBeenCalled();
  });

  it("n'est ni indexée ni mise en cache", async () => {
    expect(ReturnPage.dynamic).toBe("force-dynamic");
    expect(await ReturnPage.generateMetadata(props("en") as never)).toEqual({
      title: messages.en.donate.result.pageTitle,
      description: messages.en.donate.result.description,
      robots: { index: false, follow: false },
    });
  });
});

describe("la page du reçu", () => {
  const receipt = { number: 1, issuedAt: "2026-12-23T00:00:00Z" };

  it("montre le reçu à qui a le droit de le lire", async () => {
    currentUser.mockResolvedValue({ id: "awa" });
    service.readDonation.mockResolvedValue({ txRef: ref, receipt });

    expect(await run(ReceiptPage.default, props("fr", { ref }))).toEqual({ donation: { txRef: ref, receipt } });
    expect(service.readDonation).toHaveBeenCalledWith({ txRef: ref, token: undefined, userId: "awa" });
  });

  it.each([
    ["une adresse mal formée", { ref: "x" }, { txRef: ref, receipt }],
    ["un accès refusé", { ref }, null],
    ["un don sans reçu", { ref }, { txRef: ref, receipt: null }],
  ])("répond « introuvable » pour %s", async (_name, query, found) => {
    service.readDonation.mockResolvedValue(found);

    await expect(run(ReceiptPage.default, props("fr", query as Record<string, string>))).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("n'est ni indexée ni mise en cache", async () => {
    expect(ReceiptPage.dynamic).toBe("force-dynamic");
    expect(await ReceiptPage.generateMetadata(props("fr") as never)).toEqual({
      title: messages.fr.donate.receipt.pageTitle,
      description: messages.fr.donate.receipt.description,
      robots: { index: false, follow: false },
    });
  });
});

describe("la page « mes dons »", () => {
  it("vérifie la personne avant de lire ses dons", async () => {
    service.listMyDonations.mockResolvedValue({ items: [], hasMore: false });

    expect(await run(DonationsPage.default, props("en", { page: "2" }))).toEqual({
      donations: { items: [], hasMore: false },
      page: 2,
    });
    expect(guardPage).toHaveBeenCalledExactlyOnceWith("/dashboard", "en");
    expect(service.listMyDonations).toHaveBeenCalledWith("awa", 2);
  });

  it("ne lit rien quand la garde refuse", async () => {
    guardPage.mockRejectedValueOnce(new Error("NEXT_REDIRECT"));

    await expect(run(DonationsPage.default, props("fr"))).rejects.toThrow("NEXT_REDIRECT");
    expect(service.listMyDonations).not.toHaveBeenCalled();
  });

  it("n'est pas mise en cache et a son titre", async () => {
    expect(DonationsPage.dynamic).toBe("force-dynamic");
    expect(await DonationsPage.generateMetadata(props("fr") as never)).toEqual({
      title: messages.fr.dashboard.donations.pageTitle,
      description: messages.fr.dashboard.donations.description,
    });
  });
});
