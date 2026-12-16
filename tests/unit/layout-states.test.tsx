import { existsSync } from "node:fs";
import { resolve } from "node:path";

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import UnknownPage from "@/app/[locale]/(fallback)/[...rest]/page";
import ErrorPage from "@/app/[locale]/error";
import NotFound from "@/app/[locale]/not-found";
import { OfflineBanner } from "@/components/layout/offline-banner";
import { PageSkeleton } from "@/components/layout/page-skeleton";
import { SkipLink } from "@/components/layout/skip-link";

import { messages, renderWithIntl } from "./helpers/render-with-intl";

vi.mock("next/navigation", () => ({
  usePathname: () => "/fr",
  useParams: () => ({}),
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({}),
  redirect: () => {},
  permanentRedirect: () => {},
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

const request = vi.hoisted(() => ({ locale: "" }));

vi.mock("next-intl/server", () => ({
  setRequestLocale: (locale: string) => {
    request.locale = locale;
  },
}));

describe.each([
  ["fr", "/fr"],
  ["en", "/en"],
] as const)("page introuvable, en %s", (locale, home) => {
  const t = messages[locale].errors;

  it("explique la situation dans la langue de la personne", () => {
    renderWithIntl(<NotFound />, locale);

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(t.notFoundTitle);
    expect(screen.getByText(t.notFoundDescription)).toBeInTheDocument();
  });

  it("ramène à l'accueil de sa langue", () => {
    renderWithIntl(<NotFound />, locale);

    expect(screen.getByRole("link", { name: t.backHome })).toHaveAttribute("href", home);
  });

  it("montre une illustration légère, sans image à télécharger", () => {
    renderWithIntl(<NotFound />, locale);

    const main = screen.getByRole("main");
    expect(main.querySelector("svg")).not.toBeNull();
    expect(main.querySelector("img")).toBeNull();
  });
});

describe("adresse inconnue", () => {
  it("déclare sa langue puis répond « introuvable »", async () => {
    request.locale = "";

    await expect(UnknownPage({ params: Promise.resolve({ locale: "en" }) })).rejects.toThrow("NEXT_NOT_FOUND");
    expect(request.locale).toBe("en");
  });
});

describe.each(["fr", "en"] as const)("page d'erreur, en %s", (locale) => {
  const t = messages[locale].errors;

  it("affiche un message simple, avec une icône", () => {
    renderWithIntl(<ErrorPage error={new Error("x")} retry={() => {}} />, locale);

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(t.title);
    expect(screen.getByText(t.description)).toBeInTheDocument();
    expect(screen.getByRole("main").querySelector("svg")).not.toBeNull();
  });

  it("ne montre rien du détail de l'erreur", () => {
    const { container } = renderWithIntl(
      <ErrorPage error={new Error("mot de passe de la base : secret")} retry={() => {}} />,
      locale,
    );

    expect(container).not.toHaveTextContent("secret");
  });

  it("le bouton « Réessayer » relance la page", () => {
    const retry = vi.fn();
    renderWithIntl(<ErrorPage error={new Error("x")} retry={retry} />, locale);

    fireEvent.click(screen.getByRole("button", { name: t.retry }));

    expect(retry).toHaveBeenCalledOnce();
  });

  it("propose aussi de revenir à l'accueil", () => {
    renderWithIntl(<ErrorPage error={new Error("x")} retry={() => {}} />, locale);

    expect(screen.getByRole("link", { name: t.backHome })).toHaveAttribute("href", `/${locale}`);
  });
});

describe("chargement", () => {
  it("montre une forme d'attente, sans texte, à la place du contenu principal", () => {
    render(<PageSkeleton />);

    const main = screen.getByRole("main");
    expect(main).toHaveAttribute("aria-busy", "true");
    expect(main).toHaveAttribute("id", "contenu");
    expect(main).toHaveTextContent("");
  });

  it.each([
    "a-propos",
    "carte",
    "connexion",
    "contact",
    "don",
    "galerie",
    "inscription",
    "partenaires",
    "planter",
    "profil",
    "statistiques",
  ])("le segment %s a son loading.tsx", async (segment) => {
    const loading = (await import(`../../src/app/[locale]/${segment}/loading.tsx`)) as { default: unknown };

    expect(loading.default).toBe(PageSkeleton);
  });

  // Un loading.tsx fait commencer la réponse en 200 : ces segments ne pourraient plus répondre 404.
  it.each(["loading.tsx", "marketplace/loading.tsx", "boutique/loading.tsx"])("pas de %s", (file) => {
    expect(existsSync(resolve(process.cwd(), "src/app/[locale]", file))).toBe(false);
  });
});

describe("lien d'évitement", () => {
  it.each(["fr", "en"] as const)("en %s, mène au contenu principal", (locale) => {
    renderWithIntl(<SkipLink />, locale);

    expect(screen.getByRole("link", { name: messages[locale].a11y.skipToContent })).toHaveAttribute(
      "href",
      "#contenu",
    );
  });

  it("reste hors de l'écran tant qu'il n'a pas le focus", () => {
    renderWithIntl(<SkipLink />);

    expect(screen.getByRole("link")).toHaveClass("-translate-y-24", "focus:translate-y-0");
  });
});

describe("OfflineBanner", () => {
  it("n'affiche rien en ligne", () => {
    render(<OfflineBanner offline={false} message="Vous êtes hors ligne." />);

    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("affiche son message, avec une icône, hors ligne", () => {
    render(<OfflineBanner offline message="Vous êtes hors ligne." />);

    const banner = screen.getByRole("status");
    expect(banner).toHaveTextContent("Vous êtes hors ligne.");
    expect(banner.querySelector("svg")).not.toBeNull();
  });
});
