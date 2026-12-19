// Les écrans de la galerie et du profil public, et leurs routes : ce qu'ils montrent, ce qu'ils taisent,
// et quand la page n'existe pas.
import { screen, within } from "@testing-library/react";
import { createFormatter, createTranslator } from "next-intl";
import type { ReactElement, ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import * as GalleryRoute from "@/app/[locale]/galerie/page";
import * as NumberedRoute from "@/app/[locale]/galerie/page/[page]/page";
import * as ProfileIndexRoute from "@/app/[locale]/profil/page";
import * as ProfileRoute from "@/app/[locale]/profil/[id]/page";
import GalleryPreview from "@/app/[locale]/styleguide/galerie/page";
import ProfilePreview from "@/app/[locale]/styleguide/profil/page";
import { GalleryScreen } from "@/components/gallery/gallery-screen";
import type { ProfileHeader as ProfileHeaderComponent } from "@/components/gallery/profile-header";
import { ProfileScreen } from "@/components/gallery/profile-screen";
import { galleryFixture, profileFixture } from "@/components/ui/styleguide/gallery-fixture";
import { galleryLimits } from "@/constants/gallery";
import type { GalleryPage, PublicProfile } from "@/lib/gallery/types";

import { messages, renderWithIntl } from "../helpers/render-with-intl";
import { seoFields } from "../helpers/seo";

const getGalleryPage = vi.hoisted(() => vi.fn());
const getPublicProfile = vi.hoisted(() => vi.fn());
const redirect = vi.hoisted(() => vi.fn());

vi.mock("@/services/gallery/read", () => ({ getGalleryPage }));
vi.mock("@/services/profile/public", () => ({ getPublicProfile }));
vi.mock("@/lib/env", () => ({ getPublicEnv: () => ({ NEXT_PUBLIC_SITE_URL: "https://site.test" }) }));
vi.mock("@/components/layout/client-messages", () => ({ ClientMessages: ({ children }: { children: ReactNode }) => children }));
// React ne rend pas un composant serveur asynchrone imbriqué dans ces tests : l'écran reçoit un
// remplaçant, et le vrai en-tête est testé seul, plus bas.
vi.mock("@/components/gallery/profile-header", () => ({
  ProfileHeader: ({ profile }: { profile: { name: string } }) => <h1>{profile.name}</h1>,
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  usePathname: () => "/fr/galerie",
  useParams: () => ({}),
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({}),
  redirect: () => {},
  permanentRedirect: () => {},
}));
vi.mock("@/i18n/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/i18n/navigation")>()),
  redirect,
}));
vi.mock("next-intl/server", () => ({
  setRequestLocale: () => {},
  getTranslations: async (options: string | { locale: "fr" | "en"; namespace: string }) => {
    const { locale, namespace } = typeof options === "string" ? { locale: "fr" as const, namespace: options } : options;
    return createTranslator({ locale, messages: messages[locale], namespace: namespace as never });
  },
  getFormatter: async () => createFormatter({ locale: "fr", timeZone: "UTC" }),
}));

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

const id = "0b9c3b62-8d5a-4f4e-9a55-5d9b0c3f7a21";
const t = messages.fr.gallery;
const p = messages.fr.publicProfile;
const locale = (value: "fr" | "en" = "fr") => Promise.resolve({ locale: value });
const numbered = (page: string, value: "fr" | "en" = "fr") => ({ params: Promise.resolve({ locale: value, page }) });
const profileProps = (value: string, language: "fr" | "en" = "fr") => ({
  params: Promise.resolve({ locale: language, id: value }),
});

const profile: PublicProfile = {
  id,
  name: "Awa Diatta",
  avatar: null,
  country: "Sénégal",
  city: "Kafountine",
  bio: "Je plante.\nPour ma fille.",
  joinedOn: "2026-11-02",
  trees: 1,
};

async function renderScreen(screen: Promise<ReactElement>) {
  return renderWithIntl(await screen);
}

describe("GalleryScreen", () => {
  it("a un titre, la promesse de vérification, la recherche, les filtres et la grille", async () => {
    await renderScreen(GalleryScreen({ page: galleryFixture, number: 1 }));

    expect(screen.getByRole("heading", { level: 1, name: t.heading })).toBeInTheDocument();
    expect(screen.getByText(t.approved)).toBeInTheDocument();
    expect(screen.getByRole("search")).toBeInTheDocument();
    expect(document.querySelector("[data-gallery-filters]")).not.toBeNull();
    expect(document.querySelectorAll("[data-gallery-card]")).toHaveLength(galleryLimits.pageSize);
  });

  it("n'a qu'un seul <main>, qui reçoit le focus du lien d'évitement", async () => {
    await renderScreen(GalleryScreen({ page: galleryFixture, number: 1 }));

    expect(screen.getAllByRole("main")).toHaveLength(1);
    expect(screen.getByRole("main")).toHaveAttribute("tabindex", "-1");
  });

  it("donne la priorité à la première photo de la première page seulement", async () => {
    await renderScreen(GalleryScreen({ page: galleryFixture, number: 1 }));
    const loading = screen.getAllByRole("img", { name: /Photo de l’arbre/ }).map((image) => image.getAttribute("loading"));

    expect(loading[0]).toBe("eager");
    expect(loading.slice(1).every((value) => value === "lazy")).toBe(true);
  });

  it("charge toutes les photos en différé sur une page numérotée", async () => {
    await renderScreen(GalleryScreen({ page: galleryFixture, number: 3 }));

    for (const image of screen.getAllByRole("img", { name: /Photo de l’arbre/ })) {
      expect(image).toHaveAttribute("loading", "lazy");
    }
  });

  it("mène à la page 2 par un lien que les moteurs de recherche suivent", async () => {
    await renderScreen(GalleryScreen({ page: galleryFixture, number: 1 }));

    expect(document.querySelector("[data-gallery-more]")).toHaveAttribute("href", "/fr/galerie/page/2");
    expect(screen.queryByRole("navigation", { name: t.pages })).not.toBeInTheDocument();
  });

  it("mène à la page précédente depuis une page numérotée : la galerie pour la page 2, la page 2 pour la 3", async () => {
    const second = await renderScreen(GalleryScreen({ page: galleryFixture, number: 2 }));
    expect(within(screen.getByRole("navigation", { name: t.pages })).getByRole("link", { name: t.more.previous })).toHaveAttribute(
      "href",
      "/fr/galerie",
    );
    second.unmount();

    await renderScreen(GalleryScreen({ page: galleryFixture, number: 3 }));
    const previous = within(screen.getByRole("navigation", { name: t.pages })).getByRole("link", { name: t.more.previous });
    expect(previous).toHaveAttribute("href", "/fr/galerie/page/2");
    expect(previous).toHaveAttribute("rel", "prev");
    expect(document.querySelector("[data-gallery-more]")).toHaveAttribute("href", "/fr/galerie/page/4");
  });

  it("n'a plus de lien vers une page suivante après la dernière page numérotée", async () => {
    await renderScreen(GalleryScreen({ page: galleryFixture, number: galleryLimits.maxPages }));

    // Le bouton « Voir plus » reste : il continue la liste sans changer de page.
    expect(document.querySelector("[data-gallery-more]")?.tagName).toBe("BUTTON");
  });

  it("n'a pas de « Voir plus » sur la dernière page", async () => {
    await renderScreen(GalleryScreen({ page: { ...galleryFixture, nextCursor: null }, number: 4 }));

    expect(document.querySelector("[data-gallery-more]")).toBeNull();
  });

  it("dit que la galerie est vide au lieu de montrer une grille vide", async () => {
    await renderScreen(GalleryScreen({ page: { items: [], nextCursor: null }, number: 1 }));

    expect(screen.getByRole("heading", { name: t.empty.none.title })).toBeInTheDocument();
    expect(document.querySelector("[data-gallery-grid]")).toBeNull();
  });

  it("prévient quand la base était injoignable au build, sans casser la page", async () => {
    await renderScreen(GalleryScreen({ page: null, number: 1 }));

    expect(screen.getByText(t.unavailable)).toBeInTheDocument();
    expect(screen.getByRole("search")).toBeInTheDocument();
  });
});

describe("ProfileHeader", () => {
  const render = async (value: PublicProfile) => {
    const { ProfileHeader } = await vi.importActual<{ ProfileHeader: typeof ProfileHeaderComponent }>(
      "@/components/gallery/profile-header",
    );
    return renderWithIntl(await ProfileHeader({ profile: value }));
  };

  it("montre le nom, le lieu, le nombre d'arbres approuvés, le mois d'inscription et la biographie", async () => {
    await render(profile);

    expect(screen.getByRole("heading", { level: 1, name: "Awa Diatta" })).toBeInTheDocument();
    expect(screen.getByText("Kafountine, Sénégal")).toBeInTheDocument();
    expect(screen.getByText("1 arbre approuvé")).toBeInTheDocument();
    expect(screen.getByText("Inscrit depuis novembre 2026")).toBeInTheDocument();
    expect(screen.getByText(/Je plante\./)).toHaveClass("whitespace-pre-line");
    expect(screen.getByRole("img", { name: "Awa Diatta" })).toBeInTheDocument();
  });

  it("accorde le nombre d'arbres", async () => {
    await render({ ...profile, trees: 12 });

    expect(screen.getByText("12 arbres approuvés")).toBeInTheDocument();
  });

  it("n'invente rien : sans nom, « Un planteur » ; sans lieu ni biographie, rien", async () => {
    await render({ ...profile, name: "", city: null, country: null, bio: null });

    expect(screen.getByRole("heading", { level: 1, name: p.anonymous })).toBeInTheDocument();
    expect(document.querySelector("svg.lucide-map-pin")).toBeNull();
    expect(document.querySelectorAll("p")).toHaveLength(0);
  });

  it("n'expose pas le jour d'inscription, ni aucun moyen de joindre la personne", async () => {
    await render(profile);

    expect(document.body.textContent).not.toMatch(/2026-11-02|\b02 novembre|2 novembre/);
    expect(document.querySelector('a[href^="mailto:"], a[href^="tel:"]')).toBeNull();
  });

  it("échappe la biographie", async () => {
    await render({ ...profile, bio: "<script>alert(1)</script>", name: "<b>Awa</b>" });

    expect(document.querySelector("script, b")).toBeNull();
    expect(screen.getByText("<script>alert(1)</script>")).toBeInTheDocument();
  });
});

describe("ProfileScreen", () => {
  const structuredData = '{"@type":"Person"}';
  const render = async (page: GalleryPage | null) =>
    renderWithIntl(await ProfileScreen({ profile, page, structuredData }));

  it("a le profil, un retour à la galerie et la liste des arbres", async () => {
    await render({ ...galleryFixture, nextCursor: null });

    expect(screen.getByRole("link", { name: p.back })).toHaveAttribute("href", "/fr/galerie");
    expect(screen.getByRole("heading", { level: 1, name: "Awa Diatta" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: p.listTitle })).toBeInTheDocument();
    expect(document.querySelectorAll("[data-gallery-card]")).toHaveLength(12);
  });

  it("n'a ni recherche ni filtres", async () => {
    await render({ ...galleryFixture, nextCursor: null });

    expect(screen.queryByRole("search")).not.toBeInTheDocument();
    expect(document.querySelector("[data-gallery-filters]")).toBeNull();
  });

  it("garde « Voir plus » en bouton, sans page numérotée", async () => {
    await render(galleryFixture);

    expect(document.querySelector("[data-gallery-more]")?.tagName).toBe("BUTTON");
  });

  it("dit que les photos arrivent quand la liste est vide", async () => {
    await render({ items: [], nextCursor: null });

    expect(screen.getByRole("heading", { name: p.noPhotos.title })).toBeInTheDocument();
  });

  it("prévient quand la base était injoignable au build", async () => {
    await render(null);

    expect(screen.getByText(p.unavailable)).toBeInTheDocument();
  });

  it("porte les données structurées dans une balise <script> JSON-LD", async () => {
    await render({ items: [], nextCursor: null });

    const script = document.querySelector('script[type="application/ld+json"]');
    expect(script?.textContent).toBe(structuredData);
  });
});

describe("/galerie", () => {
  it("se prépare à l'avance et se relit chaque minute", () => {
    expect(GalleryRoute.revalidate).toBe(60);
  });

  it.each(["fr", "en"] as const)("a ses métadonnées, en %s", async (language) => {
    const { title, description } = messages[language].pages.gallery;
    const fields = seoFields({ locale: language, paths: { fr: "/fr/galerie", en: "/en/gallery" }, title, description });
    await expect(GalleryRoute.generateMetadata({ params: locale(language) } as never)).resolves.toEqual({ title, description, ...fields });
  });

  it("montre la première page, dans la langue de l'adresse", async () => {
    getGalleryPage.mockResolvedValue(galleryFixture);

    const element = (await GalleryRoute.default({ params: locale("en") } as never)) as ReactElement;

    expect(getGalleryPage).toHaveBeenCalledExactlyOnceWith("en", 1);
    expect(element.type).toBe(GalleryScreen);
    expect(element.props).toEqual({ page: galleryFixture, number: 1 });
  });
});

describe("/galerie/page/[page]", () => {
  it("prépare ses pages à la première visite, et les relit chaque minute", () => {
    expect(NumberedRoute.revalidate).toBe(60);
    expect(NumberedRoute.generateStaticParams()).toEqual([]);
  });

  it("montre la page demandée", async () => {
    getGalleryPage.mockResolvedValue(galleryFixture);

    const element = (await NumberedRoute.default(numbered("3", "en") as never)) as ReactElement;

    expect(getGalleryPage).toHaveBeenCalledExactlyOnceWith("en", 3);
    expect(element.props).toEqual({ page: galleryFixture, number: 3 });
  });

  it.each(["0", "1", "51", "abc", "02", "-2", "2.5", "1e1"])(
    "« %s » n'est pas une page numérotée, et la base n'est pas interrogée",
    async (page) => {
      await expect(NumberedRoute.default(numbered(page) as never)).rejects.toThrow("NEXT_NOT_FOUND");
      expect(getGalleryPage).not.toHaveBeenCalled();
    },
  );

  it("n'existe pas au-delà de la dernière page remplie", async () => {
    getGalleryPage.mockResolvedValue({ items: [], nextCursor: null });

    await expect(NumberedRoute.default(numbered("9") as never)).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("n'existe pas quand la base était injoignable au build", async () => {
    getGalleryPage.mockResolvedValue(null);

    await expect(NumberedRoute.default(numbered("2") as never)).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("a ses métadonnées avec le numéro de page", async () => {
    const title = "Gallery, page 4";
    const description = "Photos of the trees planted with PlanteleMonde, page 4.";
    const paths = { fr: "/fr/galerie/page/4", en: "/en/gallery/page/4" };
    await expect(NumberedRoute.generateMetadata(numbered("4", "en") as never)).resolves.toEqual({
      title,
      description,
      ...seoFields({ locale: "en", paths, title, description }),
    });
    await expect(NumberedRoute.generateMetadata(numbered("abc") as never)).resolves.toEqual({});
  });
});

describe("/profil/[id]", () => {
  it("prépare ses pages à la première visite, et les relit chaque minute", () => {
    expect(ProfileRoute.revalidate).toBe(60);
    expect(ProfileRoute.generateStaticParams()).toEqual([]);
  });

  it("montre le profil, ses premiers arbres et ses données structurées", async () => {
    getPublicProfile.mockResolvedValue(profile);
    getGalleryPage.mockResolvedValue(galleryFixture);

    const element = (await ProfileRoute.default(profileProps(id, "en") as never)) as ReactElement<{
      structuredData: string;
    }>;

    expect(getPublicProfile).toHaveBeenCalledExactlyOnceWith(id, "en");
    expect(getGalleryPage).toHaveBeenCalledExactlyOnceWith("en", 1, { planter: id });
    expect(element.type).toBe(ProfileScreen);
    const data = JSON.parse(element.props.structuredData) as Record<string, unknown>;
    expect(data).toMatchObject({
      "@type": "Person",
      name: "Awa Diatta",
      url: `https://www.plantelemonde.com/en/profile/${id}`,
      memberOf: { name: "PlanteleMonde" },
    });
  });

  it("répond « introuvable » pour un profil absent : inconnu, suspendu, supprimé ou sans arbre approuvé", async () => {
    getPublicProfile.mockResolvedValue(null);

    await expect(ProfileRoute.default(profileProps(id) as never)).rejects.toThrow("NEXT_NOT_FOUND");
    expect(getGalleryPage).not.toHaveBeenCalled();
  });

  it.each(["awa", "1", "../admin", "0b9c3b62-8d5a-4f4e-9a55", `${id}x`])(
    "« %s » n'est pas un identifiant, et la base n'est pas interrogée",
    async (value) => {
      await expect(ProfileRoute.default(profileProps(value) as never)).rejects.toThrow("NEXT_NOT_FOUND");
      expect(getPublicProfile).not.toHaveBeenCalled();
    },
  );

  it("a ses métadonnées : le nom, et la biographie coupée ou, à défaut, le nombre d'arbres", async () => {
    getPublicProfile.mockResolvedValue({ ...profile, bio: "mot ".repeat(100) });
    const { description, title } = (await ProfileRoute.generateMetadata(profileProps(id) as never)) as {
      title: string;
      description: string;
    };
    expect(title).toBe("Awa Diatta");
    expect(Array.from(description).length).toBeLessThanOrEqual(galleryLimits.descriptionChars);

    getPublicProfile.mockResolvedValue({ ...profile, bio: null });
    const texts = { title: "Awa Diatta", description: "Awa Diatta has planted 1 tree with PlanteleMonde." };
    const paths = { fr: `/fr/profil/${id}`, en: `/en/profile/${id}` };
    await expect(ProfileRoute.generateMetadata(profileProps(id, "en") as never)).resolves.toEqual({
      ...texts,
      ...seoFields({ locale: "en", paths, ...texts, image: profile.avatar ?? undefined, type: "profile" }),
    });
  });

  it("n'est pas indexé quand le profil n'existe pas", async () => {
    getPublicProfile.mockResolvedValue(null);

    await expect(ProfileRoute.generateMetadata(profileProps(id) as never)).resolves.toEqual({
      robots: { index: false, follow: false },
    });
    await expect(ProfileRoute.generateMetadata(profileProps("pas-un-id") as never)).resolves.toEqual({
      robots: { index: false, follow: false },
    });
  });
});

describe("/profil", () => {
  it("renvoie vers la galerie : un profil a toujours un identifiant", async () => {
    await ProfileIndexRoute.default({ params: locale("en") } as never);

    expect(redirect).toHaveBeenCalledExactlyOnceWith({ href: "/galerie", locale: "en" });
  });
});

describe("aperçus avec des arbres fixes", () => {
  it("sont introuvables en production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("STYLEGUIDE_ENABLED", "");

    await expect(GalleryPreview({ params: locale() } as never)).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(ProfilePreview({ params: locale() } as never)).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("s'affichent quand le styleguide est activé, sans relire la base", async () => {
    vi.stubEnv("STYLEGUIDE_ENABLED", "1");

    const gallery = (await GalleryPreview({ params: locale() } as never)) as ReactElement;
    const preview = (await ProfilePreview({ params: locale() } as never)) as ReactElement;

    expect(gallery.props).toEqual({ page: galleryFixture, number: 1 });
    expect(preview.props).toMatchObject({ profile: profileFixture });
    expect(getGalleryPage).not.toHaveBeenCalled();
    expect(getPublicProfile).not.toHaveBeenCalled();
  });

  // Un profil ne liste que les arbres de la personne : l'aperçu, qu'on relit et qu'on capture, aussi.
  it("le profil d'aperçu ne montre que les arbres de la personne du profil", async () => {
    vi.stubEnv("STYLEGUIDE_ENABLED", "1");

    const preview = (await ProfilePreview({ params: locale() } as never)) as ReactElement<{ page: GalleryPage }>;
    const planters = preview.props.page.items.map(({ planter }) => planter && `${planter.id} ${planter.name}`);

    expect(planters).toEqual(Array(profileFixture.trees).fill(`${profileFixture.id} ${profileFixture.name}`));
  });
});
