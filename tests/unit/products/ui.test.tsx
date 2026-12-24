// Les écrans de la marketplace : la recherche et ses filtres, les deux façons de joindre un
// vendeur, le formulaire d'un produit et l'espace du vendeur.
import { act, cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ProductEditorScreen } from "@/components/dashboard/product-editor-screen";
import { ShopProductsScreen } from "@/components/dashboard/shop-products-screen";
import { ContactButtons } from "@/components/marketplace/contact-buttons";
import { DeleteProduct } from "@/components/marketplace/delete-product";
import { ProductExplorer } from "@/components/marketplace/product-explorer";
import { ProductForm } from "@/components/marketplace/product-form";
import { ProductGrid } from "@/components/marketplace/product-grid";
import { ShopPage } from "@/components/marketplace/shop-page";
import type { ProductCard } from "@/lib/products/types";
import type { OwnProduct } from "@/services/products/own";
import type { MyShop } from "@/services/shops/read";

import { messages, renderWithIntl } from "../helpers/render-with-intl";

const api = vi.hoisted(() => vi.fn());
const router = vi.hoisted(() => ({ refresh: vi.fn(), replace: vi.fn() }));
const prepare = vi.hoisted(() => vi.fn());
const fetched = vi.hoisted(() => vi.fn());
const clicked = vi.hoisted(() => vi.fn());
const signedIn = vi.hoisted(() => ({ value: false as boolean | null }));

vi.mock("@/lib/social/client", () => ({ socialRequest: api }));
vi.mock("@/lib/offline/prepare-photo", () => ({ preparePhoto: prepare }));
vi.mock("@/lib/products/client", () => ({ fetchProducts: fetched, reportWhatsappClick: clicked }));
vi.mock("@/lib/map/client", () => ({ fetchCountries: async () => ({ countries: [{ code: "SN", name: "Sénégal" }] }) }));
vi.mock("@/components/auth/use-account", () => ({ useAccount: () => null, useSignedInHint: () => signedIn.value }));
type Href = string | { pathname: string; params?: Record<string, string> };
const path = (href: Href) =>
  typeof href === "string"
    ? href
    : Object.entries(href.params ?? {}).reduce((text, [key, value]) => text.replace(`[${key}]`, value), href.pathname);
vi.mock("@/i18n/navigation", () => ({
  useRouter: () => router,
  getPathname: ({ href }: { href: Href }) => `/fr${path(href)}`,
  Link: ({ href, prefetch, ...props }: Omit<ComponentProps<"a">, "href"> & { href: Href; prefetch?: boolean }) => (
    <a data-prefetch={String(prefetch)} href={path(href)} {...props} />
  ),
}));
vi.mock("@/components/dashboard/dashboard-shell", () => ({
  DashboardShell: ({ title, children }: { title: string; children: ReactNode }) => (
    <main>
      <h1>{title}</h1>
      {children}
    </main>
  ),
}));
vi.mock("@/components/layout/client-messages", () => ({ ClientMessages: ({ children }: { children: ReactNode }) => children }));

const t = messages.fr.dashboard.products;
// Les textes français portent des espaces insécables ; la bibliothèque d'essais les normalise à l'écran.
const spaced = (text: string) => text.replace(/\s/gu, " ");
const market = messages.fr.marketplace;
const id = "1b4e28ba-2fa1-4d3b-a3f5-ef19b5a7c1d2";
const categories = [
  { id: 1, name: "Semences" },
  { id: 14, name: "Engrais biologiques" },
];
const countries = [
  { code: "SN", name: "Sénégal", dialCode: "+221" },
  { code: "FR", name: "France", dialCode: "+33" },
];
const image = (src: string) => ({ src, width: 480 });
const photo = { thumbnail: image("https://f.test/a-480.webp"), medium: image("https://f.test/a-960.webp"), width: 960, height: 720, color: "#336633" };
const card = (changes: Partial<ProductCard> = {}): ProductCard => ({
  id,
  name: "Compost mûr",
  price: 2500,
  currency: "XOF",
  categoryId: 14,
  countryCode: "SN",
  city: "Diannah",
  shopId: "boutique-1",
  shopName: "Pépinière",
  photo: null,
  ...changes,
});
const shop = { id: "boutique-1", name: "Pépinière", state: "active", countryCode: "SN", city: "Diannah" } as MyShop;
const own = (changes: Partial<OwnProduct> = {}): OwnProduct => ({
  id,
  name: "Compost mûr",
  price: 2500,
  currency: "XOF",
  status: "published",
  photo: null,
  conversations: 2,
  whatsappClicks: 1,
  ...changes,
});
const empty = {
  name: "",
  description: "",
  price: "",
  currency: "XOF" as const,
  categoryId: "",
  countryCode: "SN",
  city: "Diannah",
  dialCode: "+221",
  phone: "771234567",
};

beforeEach(() => {
  vi.clearAllMocks();
  signedIn.value = false;
  window.history.replaceState(null, "", "/fr/marketplace");
  api.mockResolvedValue({ ok: true, data: { id } });
  fetched.mockResolvedValue({ items: [card()], nextCursor: null });
  URL.createObjectURL = vi.fn(() => "blob:apercu");
  URL.revokeObjectURL = vi.fn();
  prepare.mockResolvedValue({ ok: true, photo: { blob: new Blob(["x"], { type: "image/webp" }) } });
});
afterEach(cleanup);

describe("la grille", () => {
  it("montre le prix, le lieu et la boutique, et mène à la fiche", () => {
    renderWithIntl(<ProductGrid products={[card({ photo }), card({ id: "autre", name: "Miel" })]} priority />);

    const cards = screen.getAllByRole("article");
    expect(cards).toHaveLength(2);
    expect(within(cards[0]!).getByRole("link", { name: "Compost mûr" })).toHaveAttribute("href", `/marketplace/${id}`);
    expect(cards[0]!.textContent).toMatch(/2\s500\sF\sCFA/);
    expect(cards[0]!.textContent).toContain("Diannah, Sénégal");
    expect(within(cards[0]!).getByRole("img", { name: /Photo.: Compost mûr/u })).toBeInTheDocument();
    expect(within(cards[1]!).queryByRole("img")).not.toBeInTheDocument();
  });
});

describe("la recherche et les filtres", () => {
  const explorer = () =>
    renderWithIntl(
      <ProductExplorer categories={categories} serverCursor={null}>
        <p>première page</p>
      </ProductExplorer>,
    );

  it("sans filtre, montre la page du serveur sans rien demander", () => {
    explorer();

    expect(screen.getByText("première page")).toBeInTheDocument();
    expect(fetched).not.toHaveBeenCalled();
  });

  it("écrit la recherche dans l'adresse et demande la sélection", async () => {
    const user = userEvent.setup();
    explorer();

    await user.type(screen.getByRole("searchbox"), "compost");
    await user.click(screen.getByRole("button", { name: market.filters.search.submit }));

    expect(window.location.search).toBe("?q=compost");
    expect(await screen.findByRole("link", { name: "Compost mûr" })).toBeInTheDocument();
    expect(screen.queryByText("première page")).not.toBeInTheDocument();
    expect(fetched).toHaveBeenCalledWith("q=compost", null, expect.anything());
  });

  it("filtre par catégorie, par ville et par prix, puis efface tout", async () => {
    const user = userEvent.setup();
    fetched.mockResolvedValue({ items: [], nextCursor: null });
    explorer();
    await user.click(screen.getByText(market.filters.title));

    await user.selectOptions(screen.getByLabelText(market.filters.category), "14");
    await user.type(screen.getByLabelText(market.filters.city), "Kaf");
    await user.type(screen.getByLabelText(market.filters.min), "1 000");
    await user.click(screen.getByRole("button", { name: market.filters.apply }));

    expect(window.location.search).toBe("?category=14&city=Kaf&currency=XOF&min=1000");
    expect(await screen.findByText(market.list.empty.filtered.title)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: market.filters.reset }));
    expect(window.location.search).toBe("");
    expect(screen.getByText("première page")).toBeInTheDocument();
  });
});

describe("joindre le vendeur", () => {
  const buttons = () =>
    renderWithIntl(<ContactButtons productId={id} productName="Compost « mûr »" shopName="Pépinière" whatsapp="+221771234567" />);

  it("ouvre WhatsApp avec un message préparé, et compte le clic", async () => {
    const user = userEvent.setup();
    buttons();

    const link = screen.getByRole("link", { name: market.contact.whatsapp });
    const url = new URL(link.getAttribute("href")!);
    expect(url.origin + url.pathname).toBe("https://wa.me/221771234567");
    expect(url.searchParams.get("text")).toContain("Compost « mûr »");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(link).toHaveAttribute("target", "_blank");

    link.addEventListener("click", (event) => event.preventDefault());
    await user.click(link);
    expect(clicked).toHaveBeenCalledWith(id);
  });

  it("invite un visiteur à se connecter pour le chat, puis à revenir au produit", async () => {
    const user = userEvent.setup();
    buttons();

    await user.click(screen.getByRole("button", { name: market.contact.chat }));

    expect(screen.getByRole("link", { name: messages.fr.messaging.new.login })).toHaveAttribute(
      "href",
      `/fr/connexion?next=${encodeURIComponent(`/fr/marketplace/${id}`)}`,
    );
  });

  it("ne construit aucun lien à partir d'un numéro douteux", () => {
    renderWithIntl(<ContactButtons productId={id} productName="x" shopName="y" whatsapp="javascript:alert(1)" />);

    expect(screen.queryByRole("link", { name: market.contact.whatsapp })).not.toBeInTheDocument();
  });
});

describe("le formulaire d'un produit", () => {
  const publish = () =>
    renderWithIntl(<ProductForm shopId="boutique-1" categories={categories} countries={countries} initial={empty} />);

  async function fill(user: ReturnType<typeof userEvent.setup>) {
    await user.type(screen.getByLabelText(t.fields.name), "Compost mûr");
    await user.type(screen.getByLabelText(t.fields.price), "2500");
    await user.selectOptions(screen.getByLabelText(t.fields.category), "14");
    await user.type(screen.getByLabelText(t.fields.description), "Sac de cinq kilos.");
  }

  const sent = () => JSON.parse(String((api.mock.calls[0]![1] as { body: FormData }).body.get("data")));

  it("n'envoie rien sans l'engagement, puis publie avec la photo préparée", async () => {
    const user = userEvent.setup();
    const { container } = publish();
    await fill(user);
    await user.upload(container.querySelector("input[type=file]")!, new File(["x"], "a.jpg", { type: "image/jpeg" }));
    await user.click(screen.getByRole("button", { name: t.create }));

    expect(await screen.findByText(t.validation.rulesRequired)).toBeInTheDocument();
    expect(api).not.toHaveBeenCalled();

    await user.click(screen.getByRole("checkbox", { name: t.fields.rules }));
    await user.click(screen.getByRole("button", { name: t.create }));

    expect(api).toHaveBeenCalledWith("/api/products", expect.objectContaining({ method: "POST" }));
    expect(sent()).toMatchObject({ shopId: "boutique-1", acceptsRules: true, price: "2500", categoryId: "14" });
    expect((api.mock.calls[0]![1] as { body: FormData }).body.getAll("photo")).toHaveLength(1);
    expect(router.replace).toHaveBeenCalledWith({ pathname: "/dashboard/boutiques/[id]/produits", params: { id: "boutique-1" } });
  });

  it("refuse une photo illisible et retire celle qu'on enlève", async () => {
    const user = userEvent.setup();
    const { container } = publish();
    const input = container.querySelector<HTMLInputElement>("input[type=file]")!;

    prepare.mockResolvedValueOnce({ ok: false, reason: "unreadable" });
    await user.upload(input, new File(["x"], "a.jpg", { type: "image/jpeg" }));
    expect(await screen.findByText(t.errors.photo)).toBeInTheDocument();

    await user.upload(input, new File(["x"], "b.jpg", { type: "image/jpeg" }));
    await user.click(await screen.findByRole("button", { name: "Retirer la photo 1" }));
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it.each([
    ["PRODUCT_LIMIT", "La boutique a déjà 15 produits."],
    ["SHOP_INACTIVE", t.errors.inactive],
    ["network", t.errors.network],
    ["PAYLOAD_TOO_LARGE", t.errors.photo],
    ["INTERNAL", t.errors.generic],
  ])("explique le refus %s", async (code, text) => {
    const user = userEvent.setup();
    api.mockResolvedValue({ ok: false, code });
    publish();
    await fill(user);
    await user.click(screen.getByRole("checkbox", { name: t.fields.rules }));
    await user.click(screen.getByRole("button", { name: t.create }));

    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("corrige un produit, sans redemander l'engagement, et dit quelles photos retirer", async () => {
    const user = userEvent.setup();
    renderWithIntl(
      <ProductForm
        shopId="boutique-1"
        categories={categories}
        countries={countries}
        initial={{ ...empty, name: "Compost", price: "2500", categoryId: "14", description: "Sac" }}
        product={{ id, photos: [{ id: "9f1c6c9e-2b1a-4d55-8f4e-0a2b7c3d4e5f", url: "https://f.test/a.webp" }] }}
      />,
    );
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Retirer la photo 1" }));
    await user.click(screen.getByRole("button", { name: t.save }));

    expect(api).toHaveBeenCalledWith(`/api/products/${id}`, expect.objectContaining({ method: "PATCH" }));
    expect(sent().removePhotos).toEqual(["9f1c6c9e-2b1a-4d55-8f4e-0a2b7c3d4e5f"]);
  });
});

describe("retirer un produit", () => {
  it("demande confirmation, et le dit quand cela échoue", async () => {
    const user = userEvent.setup();
    api.mockResolvedValueOnce({ ok: false, code: "INTERNAL" });
    renderWithIntl(<DeleteProduct productId={id} name="Compost mûr" />);

    await user.click(screen.getByRole("button", { name: t.remove.button }));
    expect(api).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: t.remove.confirm }));
    expect(await screen.findByText(t.remove.failed)).toBeInTheDocument();

    await act(() => user.click(screen.getByRole("button", { name: t.remove.confirm })));

    expect(api).toHaveBeenLastCalledWith(`/api/products/${id}`, { method: "DELETE" });
    expect(router.refresh).toHaveBeenCalled();
  });
});

describe("l'espace du vendeur", () => {
  it("compte les produits, leurs conversations et leurs clics", () => {
    renderWithIntl(<ShopProductsScreen shop={shop} products={[own()]} active={1} />);

    expect(screen.getByText("1 sur 15 produits")).toBeInTheDocument();
    expect(screen.getByText("2 conversations")).toBeInTheDocument();
    expect(screen.getByText("1 clic WhatsApp")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: t.add })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: t.view })).toHaveAttribute("href", `/marketplace/${id}`);
  });

  it("montre la photo d'un produit, avec de quoi la décrire", () => {
    renderWithIntl(<ShopProductsScreen shop={shop} products={[own({ photo })]} active={1} />);

    expect(screen.getByRole("img", { name: /Photo.: Compost mûr/u })).toBeInTheDocument();
  });

  it("ne propose plus d'ajouter à la limite, ni de corriger un produit refusé", () => {
    renderWithIntl(<ShopProductsScreen shop={shop} products={[own({ status: "rejected" })]} active={15} />);

    expect(screen.queryByRole("link", { name: t.add })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: t.edit })).not.toBeInTheDocument();
    expect(screen.getByText(t.status.rejected)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: t.remove.button })).toBeInTheDocument();
  });

  it("dit que rien n'est visible quand la boutique n'est pas ouverte", () => {
    renderWithIntl(<ShopProductsScreen shop={{ ...shop, state: "expired" }} products={[own()]} active={1} />);

    expect(screen.getByText(spaced(t.inactive))).toBeInTheDocument();
    expect(screen.getByText(t.status.hidden)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: t.view })).not.toBeInTheDocument();
  });

  it("montre le formulaire, ou pourquoi il n'est pas là", () => {
    const screenFor = (props: Partial<ComponentProps<typeof ProductEditorScreen>>) =>
      renderWithIntl(<ProductEditorScreen shop={shop} categories={categories} countries={countries} initial={empty} {...props} />);

    screenFor({});
    expect(screen.getByRole("button", { name: t.create })).toBeInTheDocument();
    cleanup();
    screenFor({ full: true });
    expect(screen.queryByRole("button", { name: t.create })).not.toBeInTheDocument();
    cleanup();
    screenFor({ shop: { ...shop, state: "draft" } });
    expect(screen.getByText(spaced(t.inactive))).toBeInTheDocument();
  });
});

describe("la page d'une boutique", () => {
  const data = { id: "b", name: "Pépinière", address: "Marché", countryCode: "SN", city: "Diannah", phone: "+221771234567", description: "Plants", logo: null };

  it("montre ses produits", () => {
    renderWithIntl(<ShopPage shop={data} products={[card()]} />);

    expect(screen.getByRole("heading", { level: 2, name: market.shop.productsTitle })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Compost mûr" })).toBeInTheDocument();
  });

  it("le dit quand elle n'en a pas", () => {
    renderWithIntl(<ShopPage shop={data} products={[]} />);

    expect(screen.getByText(market.shop.noProducts)).toBeInTheDocument();
  });
});
