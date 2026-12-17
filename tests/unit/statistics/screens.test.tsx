// La page des statistiques et le classement des pays : ce qu'ils montrent, dans chaque situation.
import { screen, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import StatisticsLoading from "@/app/[locale]/statistiques/loading";
import { BarList } from "@/components/statistics/bar-list";
import { CountriesScreen } from "@/components/statistics/countries-screen";
import { Evolution } from "@/components/statistics/evolution";
import { LineChart } from "@/components/statistics/line-chart";
import { StatisticsScreen } from "@/components/statistics/statistics-screen";
import { StatisticsSkeleton } from "@/components/statistics/statistics-skeleton";
import { statisticsFixture } from "@/components/ui/styleguide/statistics-fixture";
import type { CountryRanking, StatisticsView } from "@/services/statistics/read";

import { messages, renderWithIntl } from "../helpers/render-with-intl";

vi.mock("@/i18n/navigation", () => ({
  Link: ({
    href,
    prefetch,
    ...props
  }: Omit<ComponentProps<"a">, "href"> & { href: string | { params: { page: string } }; prefetch?: boolean }) => (
    <a href={typeof href === "string" ? href : `page-${href.params.page}`} data-prefetch={String(prefetch)} {...props} />
  ),
}));

beforeEach(() => {
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
});

const t = messages.fr.stats;
const nothing: StatisticsView = {
  summary: { trees: 0, planters: 0, week: 0, countries: 0 },
  continents: [],
  species: [],
  countries: [],
  series: { day: [], week: [], month: [] },
};

describe("LineChart", () => {
  const points = [
    { label: "15 déc.", value: 3 },
    { label: "16 déc.", value: 0 },
    { label: "17 déc.", value: 1_250 },
  ];
  const chart = () =>
    renderWithIntl(
      <LineChart id="essai" title="Arbres par jour" points={points} columns={{ period: "Jour", value: "Arbres" }} locale="en" />,
    );

  it("le dessin a une description", () => {
    chart();

    expect(screen.getByRole("img", { name: "Arbres par jour" })).toBeInTheDocument();
  });

  it("toutes les valeurs sont dans un tableau, pour qui ne voit pas la courbe", () => {
    chart();

    const table = screen.getByRole("table", { name: "Arbres par jour" });
    expect(within(table).getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual(["Jour", "Arbres"]);
    expect(within(table).getAllByRole("rowheader").map((cell) => cell.textContent)).toEqual(["15 déc.", "16 déc.", "17 déc."]);
    expect(within(table).getAllByRole("cell").map((cell) => cell.textContent)).toEqual(["3", "0", "1,250"]);
    expect(table).toHaveClass("sr-only");
  });

  it("l'axe monte jusqu'à une valeur ronde", () => {
    const { container } = chart();

    expect(container.querySelector("figure")).toHaveTextContent("2,000");
  });

  it("sans point, dessine un cadre vide sans erreur", () => {
    renderWithIntl(<LineChart id="vide" title="Rien" points={[]} columns={{ period: "Jour", value: "Arbres" }} locale="en" />);

    expect(screen.getByRole("img", { name: "Rien" })).toBeInTheDocument();
    expect(within(screen.getByRole("table")).queryAllByRole("cell")).toEqual([]);
  });
});

describe("BarList", () => {
  const items = [
    { key: "SN", label: "Sénégal", trees: 75, rank: 1 },
    { key: "ML", label: "Mali", trees: 25, rank: 2 },
  ];

  it("est une liste nommée", () => {
    renderWithIntl(<BarList label="Par pays" items={items} total={100} locale="en" />);

    expect(within(screen.getByRole("list", { name: "Par pays" })).getAllByRole("listitem")).toHaveLength(2);
  });

  it("chaque ligne écrit le rang, le nom, le nombre et la part : la barre n'est qu'une illustration", () => {
    renderWithIntl(<BarList label="Par pays" items={items} total={100} locale="en" />);

    const [first, second] = screen.getAllByRole("listitem");
    expect(first).toHaveTextContent("1Sénégal7575%");
    expect(second).toHaveTextContent("2Mali2525%");
    expect(first!.querySelector("[aria-hidden]")).toHaveTextContent("");
  });

  it.each([
    [75, "75%"],
    [1, "2%"],
    [0, "0%"],
  ])("pour %i arbres sur 100, la barre mesure %s", (trees, width) => {
    renderWithIntl(<BarList label="Par pays" items={[{ key: "x", label: "X", trees }]} total={100} locale="en" />);

    expect(screen.getByRole("listitem").querySelector<HTMLElement>("[aria-hidden] > div")!.style.inlineSize).toBe(width);
  });
});

describe("Evolution", () => {
  it.each(["fr", "en"] as const)("propose les trois périodes, en %s, la première choisie", (locale) => {
    renderWithIntl(<Evolution series={statisticsFixture.series} />, locale);

    const { periods } = messages[locale].stats.evolution;
    expect(screen.getByRole("radio", { name: periods.day })).toBeChecked();
    expect(screen.getByRole("radio", { name: periods.week })).not.toBeChecked();
    expect(screen.getByRole("radio", { name: periods.month })).not.toBeChecked();
  });

  it("chaque période a sa courbe et sa description", () => {
    renderWithIntl(<Evolution series={statisticsFixture.series} />);

    for (const title of Object.values(t.evolution.charts)) {
      expect(screen.getByRole("img", { name: title, hidden: true })).toBeInTheDocument();
    }
  });

  it.each([
    ["week", "2 164 arbres sur cette période"],
    ["month", "12 480 arbres sur cette période"],
  ])("la période %s écrit son total", (period, expected) => {
    const { container } = renderWithIntl(<Evolution series={statisticsFixture.series} />);

    expect(container.querySelector(`[data-period="${period}"] p`)!.textContent).toBe(expected);
  });

  it.each([
    [0, "Aucun arbre sur cette période"],
    [1, "1 arbre sur cette période"],
  ])("avec %i arbre, le total s'accorde", (trees, expected) => {
    const series = { ...nothing.series, day: [{ start: "2026-12-17", trees }] };
    const { container } = renderWithIntl(<Evolution series={series} />);

    expect(container.querySelector('[data-period="day"] p')!.textContent).toBe(expected);
  });
});

describe.each(["fr", "en"] as const)("page des statistiques, en %s", (locale) => {
  const stats = messages[locale].stats;
  const open = (statistics: StatisticsView | null) => renderWithIntl(<StatisticsScreen statistics={statistics} />, locale);

  it("a un seul titre de premier niveau", () => {
    open(statisticsFixture);

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(messages[locale].pages.statistics.title);
  });

  it("rappelle que seules les plantations approuvées sont comptées", () => {
    open(statisticsFixture);

    expect(screen.getByText(stats.approvedOnly)).toBeInTheDocument();
  });

  it.each([
    stats.keyFigures,
    stats.evolution.title,
    stats.byCountry.title,
    stats.continents.title,
    stats.species.title,
  ])("a sa section « %s »", (title) => {
    open(statisticsFixture);

    expect(screen.getByRole("heading", { level: 2, name: title })).toBeInTheDocument();
  });

  it("sans aucun arbre, le dit et propose de planter le premier", () => {
    open(nothing);

    expect(screen.getByText(stats.empty.title)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: stats.empty.action })).toHaveAttribute("href", "/planter");
    expect(screen.queryByText(stats.unavailable.title)).toBeNull();
  });

  it("sans chiffres lisibles, ne prétend pas qu'il y en a zéro", () => {
    const { container } = open(null);

    expect(screen.getByText(stats.unavailable.title)).toBeInTheDocument();
    expect(screen.queryByText(stats.empty.title)).toBeNull();
    expect(container.querySelector("[data-world-counter]")).toBeNull();
  });
});

describe("page des statistiques", () => {
  const open = (statistics: StatisticsView) => renderWithIntl(<StatisticsScreen statistics={statistics} />);
  const withSummary = (summary: Partial<StatisticsView["summary"]>): StatisticsView => ({
    ...statisticsFixture,
    summary: { ...statisticsFixture.summary, ...summary },
  });

  it("affiche le total des arbres et les trois chiffres clés", () => {
    const { container } = open(statisticsFixture);

    expect(container.querySelector("[data-world-counter] [data-counter]")!.textContent).toBe("12\u00a0480");
    expect([...container.querySelectorAll("dl dd")].map((figure) => figure.textContent)).toEqual(["1 936", "214", "17"]);
  });

  it.each([
    [{ trees: 1, planters: 1, countries: 1 }, "arbre planté", "planteur"],
    [{ trees: 2, planters: 2, countries: 2 }, "arbres plantés", "planteurs"],
  ])("accorde les libellés (%o)", (summary, trees, planters) => {
    open(withSummary(summary));

    expect(screen.getByText(trees)).toBeInTheDocument();
    expect(screen.getByText(planters)).toBeInTheDocument();
  });

  it("regroupe les espèces hors des huit premières", () => {
    open(statisticsFixture);

    const list = screen.getByRole("list", { name: t.species.title });
    expect(within(list).getAllByRole("listitem")).toHaveLength(9);
    expect(within(list).getAllByRole("listitem").at(-1)).toHaveTextContent(`${t.species.rest}287`);
  });

  it("ne crée pas de ligne « autres » quand tout est déjà listé", () => {
    open({ ...withSummary({ trees: 50 }), species: [{ id: 1, name: "Neem", trees: 50 }] });

    expect(screen.queryByText(t.species.rest)).toBeNull();
  });

  it("mène au classement complet quand il y a plus de pays que de lignes", () => {
    open(statisticsFixture);

    const link = screen.getByRole("link", { name: t.byCountry.all });
    expect(link).toHaveAttribute("href", "page-1");
    expect(link).toHaveAttribute("data-prefetch", "false");
  });

  it("ne le propose pas quand tous les pays sont déjà là", () => {
    open(withSummary({ countries: statisticsFixture.countries.length }));

    expect(screen.queryByRole("link", { name: t.byCountry.all })).toBeNull();
  });

  it.each([true, false])("se rend aussi quand le compteur est tenu à jour (%s)", (live) => {
    const { container } = renderWithIntl(<StatisticsScreen statistics={statisticsFixture} live={live} />);

    expect(container.querySelector("[data-counter]")!.textContent).toBe("12\u00a0480");
  });
});

describe.each(["fr", "en"] as const)("classement des pays, en %s", (locale) => {
  const stats = messages[locale].stats;
  const ranking: CountryRanking = { page: 1, pages: 1, trees: 100, rows: [{ code: "SN", name: "Sénégal", trees: 100, rank: 1 }] };
  const open = (value: CountryRanking | null) => renderWithIntl(<CountriesScreen ranking={value} />, locale);

  it("a son titre et un retour vers les statistiques", () => {
    open(ranking);

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(stats.ranking.title);
    expect(screen.getByRole("link", { name: stats.ranking.back })).toHaveAttribute("href", "/statistiques");
  });

  it("avec une seule page, pas de pagination", () => {
    const { container } = open(ranking);

    expect(container.querySelector("nav")).toBeNull();
  });

  it.each([
    [1, [stats.ranking.next]],
    [2, [stats.ranking.previous, stats.ranking.next]],
    [3, [stats.ranking.previous]],
  ])("page %i sur 3 : %j", (page, links) => {
    open({ ...ranking, page, pages: 3 });

    const nav = screen.getByRole("navigation", { name: stats.ranking.pages });
    expect(within(nav).getAllByRole("link").map((link) => link.textContent)).toEqual(links);
  });

  it("les liens mènent aux pages voisines", () => {
    open({ ...ranking, page: 2, pages: 3 });

    expect(screen.getByRole("link", { name: stats.ranking.previous })).toHaveAttribute("href", "page-1");
    expect(screen.getByRole("link", { name: stats.ranking.next })).toHaveAttribute("href", "page-3");
  });

  it("au-delà de la dernière page, le dit et ramène au début", () => {
    open({ ...ranking, page: 9, rows: [] });

    expect(screen.getByText(stats.ranking.missing.title)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: stats.ranking.missing.action })).toHaveAttribute("href", "page-1");
  });

  it("sans aucun arbre, le dit", () => {
    open({ ...ranking, trees: 0, rows: [] });

    expect(screen.getByText(stats.empty.title)).toBeInTheDocument();
  });

  it("sans chiffres lisibles, le dit", () => {
    open(null);

    expect(screen.getByText(stats.unavailable.title)).toBeInTheDocument();
  });
});

describe("attente", () => {
  it("la page des statistiques attend sous sa propre forme", () => {
    expect(StatisticsLoading).toBe(StatisticsSkeleton);
  });

  it("la forme d'attente n'a pas de texte, à la place du contenu principal", () => {
    renderWithIntl(<StatisticsSkeleton />);

    const main = screen.getByRole("main");
    expect(main).toHaveAttribute("aria-busy", "true");
    expect(main).toHaveAttribute("id", "contenu");
    expect(main).toHaveTextContent("");
  });
});
