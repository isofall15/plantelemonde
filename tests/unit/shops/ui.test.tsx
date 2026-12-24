// Les écrans des boutiques : ce qui manque pour ouvrir, ce qui part au serveur, et ce que chaque
// état affiche. Aucune confirmation de paiement ne vient d'ici : tout est lu au serveur.
import { act, cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { NewShopScreen } from "@/components/dashboard/new-shop-screen";
import { ShopScreen } from "@/components/dashboard/shop-screen";
import { ShopsScreen } from "@/components/dashboard/shops-screen";
import { CloseShop } from "@/components/marketplace/close-shop";
import { ShopForm } from "@/components/marketplace/shop-form";
import { ShopPage } from "@/components/marketplace/shop-page";
import { SubscriptionPanel } from "@/components/marketplace/subscription-panel";
import { subscriptionRules } from "@/constants/shops";
import type { ShopState } from "@/lib/shops/period";
import type { MyShop } from "@/services/shops/read";

import { messages, renderWithIntl } from "../helpers/render-with-intl";

const api = vi.hoisted(() => vi.fn());
const router = vi.hoisted(() => ({ refresh: vi.fn(), replace: vi.fn() }));
const logo = vi.hoisted(() => vi.fn<(file: Blob) => Promise<Blob | null>>());

vi.mock("@/lib/social/client", () => ({ socialRequest: api }));
vi.mock("@/lib/utils/avatar-image", () => ({ squareLogo: logo }));
type Href = string | { pathname: string; params?: Record<string, string>; query?: Record<string, string> };
vi.mock("@/i18n/navigation", () => ({
  useRouter: () => router,
  Link: ({ href, prefetch, ...props }: Omit<ComponentProps<"a">, "href"> & { href: Href; prefetch?: boolean }) => (
    <a
      data-prefetch={String(prefetch)}
      href={typeof href === "string" ? href : `${href.pathname.replace("[id]", href.params?.id ?? "")}?${new URLSearchParams(href.query)}`}
      {...props}
    />
  ),
}));
// Le cadre de l'espace personnel et l'envoi des textes au navigateur ont leurs propres essais.
vi.mock("@/components/dashboard/dashboard-shell", () => ({
  DashboardShell: ({ title, children }: { title: string; children: ReactNode }) => (
    <main>
      <h1>{title}</h1>
      {children}
    </main>
  ),
}));
vi.mock("@/components/layout/client-messages", () => ({ ClientMessages: ({ children }: { children: ReactNode }) => children }));

const t = messages.fr.dashboard.shops;
const nbsp = (text: string) => text.replace(/\s/g, " ");
const countries = [
  { code: "SN", name: "Sénégal", dialCode: "+221" },
  { code: "FR", name: "France", dialCode: "+33" },
  { code: "AQ", name: "Antarctique", dialCode: null },
];
const empty = { name: "", description: "", address: "", countryCode: "", city: "", dialCode: "+221", phone: "" };
const filled = {
  name: "Pépinière",
  description: "Plants",
  address: "Marché",
  countryCode: "SN",
  city: "Diannah",
  dialCode: "+221",
  phone: "771234567",
};
const shop = (state: ShopState, changes: Partial<MyShop> = {}): MyShop => ({
  id: "boutique-1",
  name: "Pépinière du fleuve",
  address: "Marché",
  countryCode: "SN",
  city: "Diannah",
  phone: "+221771234567",
  description: "Plants",
  logo: null,
  state,
  paidUntil: state === "draft" ? null : "2027-01-20T10:00:00Z",
  ...changes,
});

beforeEach(() => {
  api.mockReset();
  router.refresh.mockReset();
  router.replace.mockReset();
  logo.mockReset();
  URL.createObjectURL = vi.fn(() => "blob:logo");
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("ouvrir une boutique", () => {
  const show = (conditions: { approvedTree: boolean; openShops: number }) =>
    renderWithIntl(
      <NewShopScreen conditions={{ maximum: 5, ...conditions }} countries={countries} initial={filled} />,
    );

  it("sans arbre approuvé, dit ce qui manque et mène à la plantation", () => {
    show({ approvedTree: false, openShops: 0 });

    expect(screen.getByText(nbsp(t.conditions.tree), { normalizer: nbsp })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: t.conditions.plant })).toHaveAttribute("href", "/planter");
    expect(screen.queryByRole("button", { name: t.create })).not.toBeInTheDocument();
  });

  it("au plafond, ne propose plus le formulaire", () => {
    show({ approvedTree: true, openShops: 5 });

    expect(screen.getByText(/5 boutiques/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: t.create })).not.toBeInTheDocument();
  });

  it("propose le formulaire quand les conditions sont réunies", () => {
    show({ approvedTree: true, openShops: 1 });

    expect(screen.getByRole("button", { name: t.create })).toBeInTheDocument();
  });
});

describe("le formulaire", () => {
  const user = () => userEvent.setup();

  it("signale les champs manquants sans rien envoyer", async () => {
    renderWithIntl(<ShopForm countries={countries} initial={empty} />);

    await user().click(screen.getByRole("button", { name: t.create }));

    expect((await screen.findAllByText(t.validation.required)).length).toBeGreaterThanOrEqual(5);
    expect(api).not.toHaveBeenCalled();
  });

  it("fait suivre l'indicatif au pays, tant que la personne ne l'a pas choisi", async () => {
    renderWithIntl(<ShopForm countries={countries} initial={empty} />);
    const dialCode = screen.getByLabelText(t.fields.dialCode);

    await user().selectOptions(screen.getByLabelText(t.fields.country), "FR");
    expect(dialCode).toHaveValue("+33");
    await user().selectOptions(dialCode, "+221");
    await user().selectOptions(screen.getByLabelText(t.fields.country), "AQ");
    await user().selectOptions(screen.getByLabelText(t.fields.country), "FR");
    expect(dialCode).toHaveValue("+221");
  });

  it("envoie la saisie et le logo réduit, puis mène à la boutique créée", async () => {
    logo.mockResolvedValue(new Blob(["x"], { type: "image/webp" }));
    api.mockResolvedValue({ ok: true, data: { id: "boutique-9" } });
    const { container } = renderWithIntl(<ShopForm countries={countries} initial={filled} />);

    await user().upload(container.querySelector("input[type=file]") as HTMLInputElement, new File(["a"], "a.png", { type: "image/png" }));
    expect(screen.getByRole("img", { name: t.fields.logoAlt })).toHaveAttribute("src", "blob:logo");
    await user().click(screen.getByRole("button", { name: t.create }));

    const [path, options] = api.mock.calls[0] as [string, { method: string; body: FormData }];
    expect(path).toBe("/api/shops");
    expect(options.method).toBe("POST");
    expect(JSON.parse(options.body.get("data") as string)).toEqual(filled);
    expect((options.body.get("logo") as File).name).toBe("logo.webp");
    expect(router.replace).toHaveBeenCalledWith({ pathname: "/dashboard/boutiques/[id]", params: { id: "boutique-9" } });
  });

  it("dit qu'une image illisible ne peut pas servir", async () => {
    logo.mockResolvedValue(null);
    const { container } = renderWithIntl(<ShopForm countries={countries} initial={filled} />);

    await user().upload(container.querySelector("input[type=file]") as HTMLInputElement, new File(["a"], "a.png", { type: "image/png" }));

    expect(screen.getByRole("alert")).toHaveTextContent(t.errors.logo);
  });

  it("enregistre une correction et relit la page", async () => {
    api.mockResolvedValue({ ok: true, data: { id: "boutique-1" } });
    renderWithIntl(<ShopForm countries={countries} initial={filled} shopId="boutique-1" currentLogo="https://fichiers.test/l.webp" />);

    await user().click(screen.getByRole("button", { name: t.save }));

    expect(api).toHaveBeenCalledWith("/api/shops/boutique-1", expect.objectContaining({ method: "PATCH" }));
    expect(screen.getByRole("status")).toHaveTextContent(t.saved);
    expect(router.refresh).toHaveBeenCalled();
  });

  it.each([
    [{ code: "network" }, t.errors.network],
    [{ code: "TREE_REQUIRED" }, t.errors.treeRequired],
    [{ code: "SHOP_LIMIT" }, "5"],
    [{ code: "SHOP_LOCALITY_TAKEN" }, t.errors.locality],
    [{ code: "PAYLOAD_TOO_LARGE" }, t.errors.logo],
    [{ code: "RATE_LIMITED", retryAfterSeconds: 120 }, "2 minutes"],
    [{ code: "INTERNAL" }, t.errors.generic],
  ])("explique le refus %j", async (failure, expected) => {
    api.mockResolvedValue({ ok: false, ...failure });
    renderWithIntl(<ShopForm countries={countries} initial={filled} />);

    await user().click(screen.getByRole("button", { name: t.create }));

    expect(nbsp(screen.getByRole("alert").textContent ?? "")).toContain(nbsp(expected));
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("marque le numéro que le serveur ne reconnaît pas", async () => {
    api.mockResolvedValue({ ok: false, code: "VALIDATION_FAILED", fields: ["body.phone"] });
    renderWithIntl(<ShopForm countries={countries} initial={filled} />);

    await user().click(screen.getByRole("button", { name: t.create }));

    expect(screen.getByLabelText(t.fields.phone)).toHaveAttribute("aria-invalid", "true");
  });
});

describe("le paiement de l'abonnement", () => {
  const panel = (changes: Partial<ComponentProps<typeof SubscriptionPanel>> = {}) =>
    renderWithIntl(<SubscriptionPanel shopId="boutique-1" open canPay renewal={false} returned={null} {...changes} />);

  it("ouvre la page de paiement avec la langue seule : le montant vient du serveur", async () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign });
    api.mockResolvedValue({ ok: true, data: { checkoutUrl: "https://pay.saspay.me/x" } });
    panel();

    await userEvent.setup().click(screen.getByRole("button", { name: t.subscription.pay }));

    expect(api).toHaveBeenCalledWith("/api/shops/boutique-1/subscription", { method: "POST", body: { locale: "fr" } });
    expect(assign).toHaveBeenCalledWith("https://pay.saspay.me/x");
    vi.unstubAllGlobals();
  });

  it.each([
    ["network", t.errors.network],
    ["TREE_REQUIRED", t.errors.treeRequired],
    ["RATE_LIMITED", "1 minute"],
    ["INTERNAL", t.errors.generic],
  ])("explique le refus %s", async (code, expected) => {
    api.mockResolvedValue({ ok: false, code });
    panel({ renewal: true });

    await userEvent.setup().click(screen.getByRole("button", { name: t.subscription.renew }));

    expect(nbsp(screen.getByRole("alert").textContent ?? "")).toContain(nbsp(expected));
  });

  it("annonce l'ouverture prochaine tant que SasPay n'est pas configuré", () => {
    panel({ open: false });

    expect(screen.getByText(t.subscription.soon)).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  const later = () => act(async () => void (await vi.advanceTimersByTimeAsync(subscriptionRules.pollMs)));

  it("au retour, suit le paiement puis relit la page", async () => {
    vi.useFakeTimers();
    api.mockResolvedValueOnce({ ok: false, code: "network" }).mockResolvedValue({ ok: true, data: { status: "active" } });
    panel({ returned: "SUB-AAAAAAAAAAAAAAAA" });
    expect(screen.getByRole("status")).toHaveTextContent(t.subscription.waiting);

    await later();
    await later();

    expect(api.mock.calls[0]![0]).toBe("/api/shops/boutique-1/subscription?ref=SUB-AAAAAAAAAAAAAAAA");
    expect(nbsp(screen.getByRole("status").textContent ?? "")).toContain(nbsp(t.subscription.succeeded));
    expect(router.refresh).toHaveBeenCalledOnce();
  });

  it.each([
    ["cancelled", t.subscription.failed],
    ["review", t.subscription.review],
  ])("dit ce qu'il en est quand le paiement est « %s »", async (status, expected) => {
    vi.useFakeTimers();
    api.mockResolvedValue({ ok: true, data: { status } });
    panel({ returned: "SUB-AAAAAAAAAAAAAAAA" });

    await later();

    expect(screen.getByRole("status")).toHaveTextContent(expected);
  });

  it("cesse d'interroger après quelques essais, et dit que cela prend du temps", async () => {
    vi.useFakeTimers();
    api.mockResolvedValue({ ok: true, data: { status: "pending" } });
    panel({ returned: "SUB-AAAAAAAAAAAAAAAA" });

    for (let index = 0; index <= subscriptionRules.pollTries; index += 1) await later();

    expect(api).toHaveBeenCalledTimes(subscriptionRules.pollTries);
    expect(screen.getByRole("status")).toHaveTextContent(t.subscription.slow);
  });
});

describe("fermer une boutique", () => {
  const open = async () => {
    const user = userEvent.setup();
    renderWithIntl(<CloseShop shopId="boutique-1" />);
    await user.click(screen.getByRole("button", { name: t.close.button }));
    return user;
  };

  it("demande confirmation avant d'envoyer", async () => {
    api.mockResolvedValue({ ok: true, data: null });
    const user = await open();
    expect(api).not.toHaveBeenCalled();

    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: t.close.confirm }));

    expect(api).toHaveBeenCalledWith("/api/shops/boutique-1/close", { method: "POST", body: {} });
    expect(router.refresh).toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("reste ouverte et le dit quand la fermeture échoue ; « Annuler » n'envoie rien", async () => {
    api.mockResolvedValue({ ok: false, code: "network" });
    const user = await open();

    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: t.close.confirm }));
    expect(screen.getByRole("alert")).toHaveTextContent(t.close.failed);
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: t.close.cancel }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(api).toHaveBeenCalledOnce();
  });
});

describe("mes boutiques", () => {
  it("sans boutique, propose d'en ouvrir une et donne le prix", () => {
    renderWithIntl(<ShopsScreen shops={[]} />);

    expect(screen.getByText(t.empty)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: t.open })).toHaveAttribute("href", "/dashboard/boutiques/nouvelle");
    expect(nbsp(document.body.textContent ?? "")).toContain("3 280 F CFA");
  });

  it("montre l'état de chacune, avec son mot", () => {
    renderWithIntl(
      <ShopsScreen
        shops={[
          shop("active", { id: "a", logo: "https://fichiers.test/a.webp" }),
          shop("expired", { id: "b" }),
          shop("draft", { id: "c" }),
        ]}
      />,
    );

    const items = screen.getAllByRole("listitem");
    expect(items[0]).toHaveTextContent(t.state.active);
    expect(items[0]).toHaveTextContent("20 janvier 2027");
    expect(items[1]).toHaveTextContent(t.state.expired);
    expect(items[2]).toHaveTextContent(t.state.draft);
    expect(within(items[0]!).getByRole("link")).toHaveAttribute("href", "/dashboard/boutiques/a?");
  });
});

describe("gérer une boutique", () => {
  const payment = {
    id: "p1",
    createdAt: "2026-12-20T10:00:00Z",
    amountMinor: 328_000,
    currency: "XOF",
    status: "active" as const,
    periodStart: "2026-12-20T10:00:00Z",
    expiresAt: "2027-01-20T10:00:00Z",
  };
  const show = (state: ShopState, changes: Partial<ComponentProps<typeof ShopScreen>> = {}) =>
    renderWithIntl(
      <ShopScreen
        shop={shop(state)}
        payments={[]}
        hasMore={false}
        page={1}
        countries={countries}
        initial={filled}
        subscriptionsOpen
        approvedTree
        returned={null}
        {...changes}
      />,
    );

  it("ouverte : page publique, renouvellement anticipé et historique paginé", () => {
    show("active", { payments: [payment, { ...payment, id: "p2", status: "cancelled" as never, periodStart: null, expiresAt: null }], hasMore: true, page: 2 });

    expect(screen.getByRole("link", { name: t.view })).toHaveAttribute("href", "/boutique/boutique-1?");
    expect(screen.getByRole("button", { name: t.subscription.renew })).toBeInTheDocument();
    expect(screen.getByText(t.history.status.cancelled)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: t.history.older })).toHaveAttribute("href", "/dashboard/boutiques/boutique-1?page=3");
    expect(screen.getByRole("link", { name: t.history.newer })).toHaveAttribute("href", "/dashboard/boutiques/boutique-1?");
  });

  it("brouillon : invite à payer, sans lien public", () => {
    show("draft");

    expect(screen.getByRole("button", { name: t.subscription.pay })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: t.view })).not.toBeInTheDocument();
  });

  it("échue : le dit, et permet de la rouvrir", () => {
    show("expired");

    expect(screen.getByRole("alert")).toHaveTextContent(t.alert.expired.slice(0, 30));
    expect(screen.getByRole("button", { name: t.subscription.renew })).toBeInTheDocument();
  });

  it("suspendue par la modération : ni paiement, ni fermeture", () => {
    show("moderated");

    expect(screen.queryByRole("button", { name: t.subscription.renew })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: t.close.button })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: t.save })).toBeInTheDocument();
  });

  it("fermée : plus rien à modifier", () => {
    show("closed");

    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.getByText(t.alert.closed)).toBeInTheDocument();
  });

  it("sans arbre approuvé, pas de paiement", () => {
    show("draft", { approvedTree: false });

    expect(screen.queryByRole("button", { name: t.subscription.pay })).not.toBeInTheDocument();
    expect(screen.getByText(t.errors.treeRequired)).toBeInTheDocument();
  });
});

describe("la page publique", () => {
  const data = {
    id: "boutique-1",
    name: "Pépinière du fleuve",
    address: "Près du marché",
    countryCode: "SN",
    city: "Diannah",
    phone: "+221771234567",
    description: "Jeunes plants",
    logo: null,
  };

  it("permet d'appeler et d'écrire sur WhatsApp", () => {
    renderWithIntl(<ShopPage shop={data} />);

    expect(screen.getByRole("heading", { level: 1, name: data.name })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: messages.fr.marketplace.shop.call })).toHaveAttribute("href", "tel:+221771234567");
    const whatsapp = screen.getByRole("link", { name: messages.fr.marketplace.shop.whatsapp });
    expect(whatsapp.getAttribute("href")).toMatch(/^https:\/\/wa\.me\/221771234567\?text=Bonjour/);
    expect(whatsapp).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getByText(/Diannah, Sénégal/)).toBeInTheDocument();
  });

  it("montre le logo quand il y en a un, et aucun lien pour un numéro douteux", () => {
    renderWithIntl(<ShopPage shop={{ ...data, logo: "https://fichiers.test/l.webp", phone: "inconnu" }} />, "en");

    expect(screen.getByRole("img", { name: "Logo of Pépinière du fleuve" })).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});
