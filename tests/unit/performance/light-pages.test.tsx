// Ce qui allège les pages : pas de préchargement des liens, des photos à la taille du téléphone,
// et les seules polices utiles à l'avance.
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { PageSkeleton } from "@/components/layout/page-skeleton";
import { SiteLogo } from "@/components/layout/site-logo";
import { StatisticsSkeleton } from "@/components/statistics/statistics-skeleton";
import { cardImageSizes, sheetImageSizes } from "@/constants/gallery";
import { productImageSizes, productSheetImageSizes } from "@/constants/products";
import { Link } from "@/i18n/navigation";
import { headerRules } from "@/lib/security/headers";

const { fontCalls } = vi.hoisted(() => ({ fontCalls: [] as Record<string, unknown>[] }));

vi.mock("next/font/google", () => ({
  Poppins: (options: Record<string, unknown>) => {
    fontCalls.push(options);
    return { variable: "--police", className: "police" };
  },
}));

vi.mock("next-intl/navigation", () => ({
  createNavigation: () => ({
    Link: ({ prefetch, children }: { prefetch?: boolean; children: React.ReactNode }) => (
      <a href="#" data-prefetch={String(prefetch)}>
        {children}
      </a>
    ),
  }),
}));

/** La largeur que le navigateur cherche, en pixels du fichier, pour un téléphone donné. */
const wanted = (screenWidth: number, density: number, sizes: string = cardImageSizes) => {
  const last = sizes.split(", ").at(-1)!;
  const size = last.endsWith("vw") ? (screenWidth * Number.parseFloat(last)) / 100 : Number.parseFloat(last);
  return size * density;
};

describe("liens", () => {
  it("ne précharge la page liée que si on le demande", () => {
    render(
      <>
        <Link href="/galerie">sans rien</Link>
        <Link href="/galerie" prefetch>
          demandé
        </Link>
      </>,
    );

    expect(screen.getByText("sans rien")).toHaveAttribute("data-prefetch", "false");
    expect(screen.getByText("demandé")).toHaveAttribute("data-prefetch", "true");
  });
});

describe("photos de la galerie sur téléphone", () => {
  it.each([
    [320, 2],
    [360, 3],
    [390, 3],
    [412, 2.625],
  ])("écran de %d px, densité %d : la petite version (480 px) suffit", (width, density) => {
    expect(wanted(width, density)).toBeLessThanOrEqual(480);
  });
});

describe("photos des produits et des fiches sur téléphone", () => {
  it.each([
    ["grille des produits", productImageSizes],
    ["fiche d’un produit", productSheetImageSizes],
    ["fiche d’un arbre", sheetImageSizes],
  ])("%s : la petite version (480 px) suffit", (_name, sizes) => {
    expect(sizes).toEqual(expect.any(String));
    expect(wanted(412, 2.625, sizes)).toBeLessThanOrEqual(480);
  });
});

describe("images du dépôt", () => {
  it.each(["/icons/:path*", "/logos/:path*", "/images/:path*"])("%s se garde un jour, puis se revérifie", (source) => {
    const headers = headerRules().find((rule) => rule.source === source)?.headers;

    expect(headers).toEqual([{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }]);
  });
});

describe("formes d'attente", () => {
  // Plus courtes que l'écran, elles laisseraient voir le pied de page, que le contenu repousserait.
  it.each([
    ["des pages", PageSkeleton],
    ["des statistiques", StatisticsSkeleton],
  ])("celle %s occupe au moins un écran", (_name, Skeleton) => {
    const { container } = render(<Skeleton />);

    expect(container.querySelector("main")).toHaveClass("min-h-dvh");
  });
});

describe("polices", () => {
  it("seule la graisse principale est préchargée ; les autres viennent avec la feuille de style", async () => {
    await import("@/styles/fonts");

    const preloaded = fontCalls.filter((call) => call.preload !== false);
    expect(preloaded.map((call) => call.weight)).toEqual([["400"]]);
    // Les quatre graisses de la charte restent disponibles, et aucune n'est déclarée deux fois.
    expect(fontCalls.flatMap((call) => call.weight as string[]).toSorted()).toEqual(["400", "500", "600", "700"]);
    for (const call of fontCalls) expect(call).toMatchObject({ subsets: ["latin"], display: "swap" });
  });
});

describe("emblème", () => {
  // Décoratif : il laisse passer devant lui la feuille de style, la police et le contenu.
  it.each(["hero", "header"] as const)("en variante %s, il se charge en second", (variant) => {
    const { container } = render(<SiteLogo variant={variant} />);

    expect(container.querySelector("img")).toHaveAttribute("fetchpriority", "low");
  });
});
